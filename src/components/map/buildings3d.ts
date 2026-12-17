/**
 * Neighbouring buildings of the demo area drawn with three.js inside MapLibre: one merged mesh
 * (walls and roofs), thin edge lines, and a sun light placed from Bangkok's sun position.
 * Walls carry facade tiles (windows, shophouse fronts, shopfronts, glass) from one texture array,
 * picked per building from its height and a hash of its id; UVs are in bays and floors so windows
 * keep their real size.
 *
 * Geometry is built in metres in a local frame (x east, y north, z up) around an origin, and the
 * model matrix maps it into MapLibre's mercator space. Every triangle is wound counter-clockwise as
 * seen from outside, so only outward faces draw and interiors are culled.
 */
import * as THREE from "three";
import { MercatorCoordinate, type CustomLayerInterface, type Map as MlMap } from "maplibre-gl";
import { FLOOR_M, TILE_BAY, facadeAtlas, neighbourLook } from "@/lib/facade/neighbours";
import type { LngLat } from "@/lib/types";

export type BuildingLook = "light" | "dark" | "satellite";

interface Palette {
  /** Building colours are multiplied by this (dark mode dims them). */
  shade: number;
  edge: number;
  edgeOpacity: number;
  /** Warm light from lit windows, zero by day. */
  glow: number;
}

const PALETTES: Record<BuildingLook, Palette> = {
  light: { shade: 1, edge: 0x5f584e, edgeOpacity: 0.22, glow: 0 },
  dark: { shade: 0.28, edge: 0x9aa1ba, edgeOpacity: 0.18, glow: 0.7 },
  satellite: { shade: 1, edge: 0x3f3c38, edgeOpacity: 0.3, glow: 0 },
};

/** With the height tint on, buildings whose height is estimated are drawn this much closer to white. */
const ESTIMATED_FADE = 0.18;
const NIGHT_WINDOW = new THREE.Color(1, 0.74, 0.42);

/** Per-vertex part: roof, wall, or a ground floor shop strip (painted in its own colours). */
const ROOF = 0;
const WALL = 1;
const SHOP = 2;

/** Height sources that count as mapped; anything else is an estimate. */
export const MAPPED_SOURCES = ["osm_height", "osm_levels"];
const MAPPED = new Set(MAPPED_SOURCES);

export interface Sun {
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}

/** Approximate sun position (NOAA-style formulas); good to about a degree, plenty for shading. */
export function sunPosition(date: Date, lat: number, lng: number): Sun {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const lambda = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (gmst * 15 + lng) * rad - ra;
  const phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { azimuth: ((az / rad) % 360 + 360) % 360, altitude: alt / rad };
}

/** The sun used for shading: real direction, but never lower than 30 degrees so walls stay readable at night. */
export function shadingSun(now = new Date(), at: LngLat = [100.5125, 13.7875]): Sun {
  const s = sunPosition(now, at[1], at[0]);
  return { azimuth: s.azimuth, altitude: Math.max(30, Math.min(75, s.altitude)) };
}

export interface BuildingsLayer extends CustomLayerInterface {
  /** Frees the geometry for good (the layer itself can be removed and added back, as on a style swap). */
  dispose(): void;
  /** Hides the buildings at these feature indices (the ones standing on the drawn plot). */
  setHidden(indices: Set<number>): void;
  /** Shows or hides all buildings with a mapped height, and all with an estimated one. */
  setKinds(kinds: { mapped: boolean; estimated: boolean }): void;
  setLook(look: BuildingLook): void;
  /** Tints buildings with an estimated height slightly lighter, for a legend that explains it. Off by default. */
  setHeightTint(on: boolean): void;
}

interface Range {
  start: number;
  count: number;
}

export function createBuildingsLayer(
  id: string,
  fc: GeoJSON.FeatureCollection,
  origin: LngLat,
  sun: Sun,
  look: BuildingLook,
): BuildingsLayer {
  const o = MercatorCoordinate.fromLngLat(origin, 0);
  const s = o.meterInMercatorCoordinateUnits();
  const modelMatrix = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z ?? 0).scale(new THREE.Vector3(s, -s, s));

  // Local metres: x east, y north.
  const local = (p: LngLat): [number, number] => {
    const m = MercatorCoordinate.fromLngLat(p, 0);
    return [(m.x - o.x) / s, (o.y - m.y) / s];
  };

  const pos: number[] = [];
  const nrm: number[] = [];
  const fuv: number[] = []; // facade UVs in bays (u) and floors (v)
  const ftile: number[] = []; // facade tile per vertex, -1 for roofs
  const part: number[] = []; // ROOF, WALL or SHOP per vertex
  const owner: number[] = []; // building index per vertex
  const wallColor: number[] = [];
  const roofColor: number[] = [];
  const edges: number[] = [];
  const meshRanges: Range[] = [];
  const edgeRanges: Range[] = [];
  const isMapped: boolean[] = [];

  const v = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  let building = 0;
  const NO_UV = [0, 0];
  const pushTri = (
    a: number[],
    b: number[],
    c: number[],
    n: number[],
    k: number,
    tile = -1,
    ua: number[] = NO_UV,
    ub: number[] = NO_UV,
    uc: number[] = NO_UV,
  ) => {
    // Counter-clockwise seen from outside (checked in the browser: MapLibre's matrix keeps it front-facing).
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    v.crossVectors(ab, ac);
    const flip = v.x * n[0] + v.y * n[1] + v.z * n[2] < 0;
    const [p1, p2] = flip ? [c, b] : [b, c];
    const [u1, u2] = flip ? [uc, ub] : [ub, uc];
    pos.push(...a, ...p1, ...p2);
    fuv.push(...ua, ...u1, ...u2);
    for (let i = 0; i < 3; i++) {
      nrm.push(n[0], n[1], n[2]);
      part.push(k);
      ftile.push(tile);
      owner.push(building);
    }
  };
  /** A wall quad from (x1, y1) to (x2, y2) between heights z0 and z1, tiled in whole bays and floors. */
  const pushWall = (x1: number, y1: number, x2: number, y2: number, z0: number, z1: number, v0: number, v1: number, n: number[], k: number, tile: number) => {
    const bays = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / TILE_BAY[tile as keyof typeof TILE_BAY]));
    const a0 = [x1, y1, z0];
    const b0 = [x2, y2, z0];
    const a1 = [x1, y1, z1];
    const b1 = [x2, y2, z1];
    pushTri(a0, b0, b1, n, k, tile, [0, v0], [bays, v0], [bays, v1]);
    pushTri(a0, b1, a1, n, k, tile, [0, v0], [bays, v1], [0, v1]);
  };

  fc.features.forEach((f) => {
    const meshStart = pos.length / 3;
    const edgeStart = edges.length / 3;
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const h = Math.max(2, Number(p.height) || 6);
    isMapped.push(MAPPED.has(String(p.height_source)));
    const look = neighbourLook(String(p.id ?? f.id ?? building), h);
    wallColor.push(look.wall);
    roofColor.push(look.roof);
    const floorH = h / look.floors;
    const g = f.geometry;
    const polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
    for (const poly of polys as LngLat[][][]) {
      const rings = poly.map((ring) => {
        const pts = ring.map(local);
        if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
        return pts;
      });
      if (!rings[0] || rings[0].length < 3) continue;
      // Walls, with outward normals whatever the ring direction. A courtyard (hole) wall faces into the hole.
      rings.forEach((ring, ringIndex) => {
        let area = 0;
        for (let i = 0; i < ring.length; i++) {
          const [x1, y1] = ring[i];
          const [x2, y2] = ring[(i + 1) % ring.length];
          area += x1 * y2 - x2 * y1;
        }
        const ccw = area > 0;
        const isHole = ringIndex > 0;
        for (let i = 0; i < ring.length; i++) {
          const [x1, y1] = ring[i];
          const [x2, y2] = ring[(i + 1) % ring.length];
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          // Right of each edge is outside a CCW ring; holes face the other way.
          const sign = (ccw ? 1 : -1) * (isHole ? -1 : 1);
          const n = [(sign * (y2 - y1)) / len, (sign * -(x2 - x1)) / len, 0];
          if (look.ground !== null) {
            pushWall(x1, y1, x2, y2, 0, floorH, 0, 1, n, SHOP, look.ground);
            pushWall(x1, y1, x2, y2, floorH, h, 1, look.floors, n, WALL, look.upper);
          } else {
            pushWall(x1, y1, x2, y2, 0, h, 0, look.floors, n, WALL, look.upper);
          }
          edges.push(x1, y1, h, x2, y2, h, x1, y1, 0, x1, y1, h);
        }
      });
      // Roof.
      const contour = rings[0].map(([x, y]) => new THREE.Vector2(x, y));
      const holes = rings.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
      const all = [...contour, ...holes.flat()];
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
        pushTri([all[i].x, all[i].y, h], [all[j].x, all[j].y, h], [all[k].x, all[k].y, h], [0, 0, 1], ROOF);
      }
    }
    building++;
    meshRanges.push({ start: meshStart, count: pos.length / 3 - meshStart });
    edgeRanges.push({ start: edgeStart, count: edges.length / 3 - edgeStart });
  });

  const meshPos = new Float32Array(pos);
  const meshOriginal = meshPos.slice();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(meshPos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute("fuv", new THREE.Float32BufferAttribute(fuv, 2));
  geometry.setAttribute("ftile", new THREE.Float32BufferAttribute(ftile, 1));
  const colors = new Float32Array(part.length * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const edgePos = new Float32Array(edges);
  const edgeOriginal = edgePos.slice();
  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute("position", new THREE.BufferAttribute(edgePos, 3));

  // Faces are pushed back a little in depth so the outline lines on their edges always show.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  // Facade tiles from the texture array multiply the vertex colour; window glass glows at night.
  const glow = { value: new THREE.Color(0, 0, 0) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeTex = { value: facadeAtlas() };
    shader.uniforms.facadeGlow = glow;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 fuv;\nattribute float ftile;\nvarying vec2 vFuv;\nvarying float vTile;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFuv = fuv;\nvTile = ftile;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform highp sampler2DArray facadeTex;\nuniform vec3 facadeGlow;\nvarying vec2 vFuv;\nvarying float vTile;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float facadeWin = 0.0;
        if (vTile > -0.5) {
          // Gradients from the unwrapped UVs keep the right mip level across tile edges.
          vec4 ft = textureGrad(facadeTex, vec3(fract(vFuv), vTile), dFdx(vFuv), dFdy(vFuv));
          diffuseColor.rgb *= ft.rgb;
          // About half the windows are lit at night, picked per window.
          float lit = step(0.45, fract(sin(dot(floor(vFuv), vec2(12.9898, 78.233)) + vTile * 7.0) * 43758.5453));
          facadeWin = ft.a * lit;
        }`,
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += facadeGlow * facadeWin;");
  };
  material.customProgramCacheKey = () => "neighbour-facade";
  const edgeMaterial = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  const lines = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  mesh.frustumCulled = false;
  lines.frustumCulled = false;
  lines.renderOrder = 1;

  const scene = new THREE.Scene();
  scene.add(mesh, lines);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9a948a, 0.95);
  hemi.position.set(0, 0, 1); // sky straight up in this z-up frame
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 0.8);
  const alt = (sun.altitude * Math.PI) / 180;
  const az = (sun.azimuth * Math.PI) / 180;
  sunLight.position.set(Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt));
  scene.add(hemi, sunLight);

  const camera = new THREE.Camera();
  let renderer: THREE.WebGLRenderer | null = null;
  let map: MlMap | null = null;
  const projection = new THREE.Matrix4();

  let currentLook = look;
  let heightTint = false;
  const paint = (lk: BuildingLook) => {
    currentLook = lk;
    const pal = PALETTES[lk];
    const white = new THREE.Color(0xffffff);
    const c = new THREE.Color();
    // One colour per building and part, worked out once, then spread over its vertices.
    const cache = new Map<number, THREE.Color>();
    for (let i = 0; i < part.length; i++) {
      const b = owner[i];
      const key = b * 3 + part[i];
      let col = cache.get(key);
      if (!col) {
        col = new THREE.Color(part[i] === ROOF ? roofColor[b] : part[i] === WALL ? wallColor[b] : 0xffffff).multiplyScalar(pal.shade);
        if (heightTint && !isMapped[b]) col.lerp(white, ESTIMATED_FADE);
        cache.set(key, col);
      }
      c.copy(col);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geometry.attributes.color.needsUpdate = true;
    glow.value.copy(NIGHT_WINDOW).multiplyScalar(pal.glow);
    edgeMaterial.color.set(pal.edge);
    edgeMaterial.opacity = pal.edgeOpacity;
    // Sky fill plus one sun: roofs stay below white, sunlit walls are bright, shaded walls darker.
    // Physical light units: diffuse is divided by pi, hence values near 3.
    hemi.intensity = lk === "dark" ? 1.7 : 2.6;
    sunLight.intensity = lk === "dark" ? 1.6 : 2.4;
  };
  paint(look);

  let hidden = new Set<number>();
  let onPlot = new Set<number>();
  let kinds = { mapped: true, estimated: true };
  const collapse = (arr: Float32Array, original: Float32Array, r: Range, hide: boolean) => {
    const from = r.start * 3;
    const to = (r.start + r.count) * 3;
    if (hide) arr.fill(0, from, to);
    else arr.set(original.subarray(from, to), from);
  };

  // Hidden = on the plot, or of a kind the legend switched off. Only buildings whose state changes are touched.
  const apply = () => {
    const next = new Set<number>(onPlot);
    if (!kinds.mapped || !kinds.estimated) {
      isMapped.forEach((m, i) => {
        if (m ? !kinds.mapped : !kinds.estimated) next.add(i);
      });
    }
    for (const i of new Set([...hidden, ...next])) {
      const hide = next.has(i);
      if (hide === hidden.has(i)) continue;
      collapse(meshPos, meshOriginal, meshRanges[i], hide);
      collapse(edgePos, edgeOriginal, edgeRanges[i], hide);
    }
    hidden = next;
    geometry.attributes.position.needsUpdate = true;
    edgeGeometry.attributes.position.needsUpdate = true;
    map?.triggerRepaint();
  };

  return {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
    },
    onRemove() {
      // A style swap removes custom layers; keep the geometry so the layer can be added back.
      renderer?.dispose();
      renderer = null;
      map = null;
    },
    dispose() {
      geometry.dispose();
      edgeGeometry.dispose();
      material.dispose();
      edgeMaterial.dispose();
    },
    render(gl, options) {
      if (!renderer) return;
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      projection.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]);
      camera.projectionMatrix.copy(projection).multiply(modelMatrix);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
    },
    setHidden(indices) {
      onPlot = new Set(indices);
      apply();
    },
    setKinds(k) {
      kinds = { ...k };
      apply();
    },
    setLook(lk) {
      paint(lk);
      map?.triggerRepaint();
    },
    setHeightTint(on) {
      heightTint = on;
      paint(currentLook);
      map?.triggerRepaint();
    },
  };
}
