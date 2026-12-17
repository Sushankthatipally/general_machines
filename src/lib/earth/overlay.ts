/**
 * Our plot, design floors and (optionally) legal envelope, built in the photoreal scene's
 * frame (+X west, +Y up, +Z north, origin at the plot frame centre). Heights are metres
 * above groundY, the tile ground height found under the plot.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeFrame, type Frame } from "../geometry/frame";
import type { Design, Envelope, LngLat, MultiPolygon } from "../types";
import { toScene } from "./placement";

/** Cobalt matches the main map's design colour; natural is a warm render white that sits in the photo city. */
export type Tint = "cobalt" | "natural";

export interface OverlayOptions {
  groundY: number;
  envelope?: Envelope;
  tint?: Tint;
}

/** Floors alternate between two close shades so each storey reads, as on the main map. */
const TINTS: Record<Tint, { floors: [number, number]; reference: number; edge: number; edgeOpacity: number }> = {
  cobalt: { floors: [0x3a50e0, 0x2f45d8], reference: 0x7f8cf5, edge: 0xffffff, edgeOpacity: 0.4 },
  natural: { floors: [0xf4f1ea, 0xe2ddd2], reference: 0xd8dcf2, edge: 0x2b2f3a, edgeOpacity: 0.6 },
};
/** Shop floors in a mixed-use podium, the same teal as the map. */
const RETAIL_COLOR = 0x0e9f8a;
const PLOT_COLOR = 0xffc83d;
const ENVELOPE_COLOR = 0x4f5bd5;
const FENCE_M = 1.5;
/** Envelope slices whose areas differ by less than this are drawn as one block. */
const SAME_AREA_SQM = 0.5;

/**
 * Plan shapes laid out so that after the extrusion is turned upright, a point lands at
 * (-east, height, north). ExtrudeGeometry builds in XY along +Z; rotating -90 degrees
 * about X sends (u, v, w) to (u, w, -v), so the plan uses u = -east and v = -north.
 */
function shapesFor(frame: Frame, polygons: MultiPolygon): THREE.Shape[] {
  const toVec = (ring: LngLat[]) =>
    ring.map((p) => {
      const { x, y } = frame.toLocal(p);
      return new THREE.Vector2(-x, -y);
    });
  return polygons
    .filter((poly) => poly[0]?.length >= 3)
    .map(([outer, ...holes]) => {
      const shape = new THREE.Shape(toVec(outer));
      for (const hole of holes) if (hole.length >= 3) shape.holes.push(new THREE.Path(toVec(hole)));
      return shape;
    });
}

function prism(frame: Frame, polygons: MultiPolygon, baseY: number, topY: number): THREE.BufferGeometry | null {
  const shapes = shapesFor(frame, polygons);
  const depth = topY - baseY;
  if (!shapes.length || !(depth > 0)) return null;
  const geo = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, baseY, 0);
  return geo;
}

function plotOutline(frame: Frame, ring: LngLat[], groundY: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "plot-outline";

  const pts = ring.map((p) => toScene(frame, p, groundY + 0.3));
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    // Drawn over everything so the plot stays visible behind trees and existing buildings.
    new THREE.LineBasicMaterial({ color: PLOT_COLOR, depthTest: false, transparent: true }),
  );
  line.renderOrder = 10;
  group.add(line);

  // A low translucent fence along the boundary reads better than a 1 px line from afar.
  const positions: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = toScene(frame, ring[i], groundY);
    const b = toScene(frame, ring[(i + 1) % ring.length], groundY);
    const top = FENCE_M;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y + top, b.z);
    positions.push(a.x, a.y, a.z, b.x, b.y + top, b.z, a.x, a.y + top, a.z);
  }
  const fenceGeo = new THREE.BufferGeometry();
  fenceGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const fence = new THREE.Mesh(
    fenceGeo,
    new THREE.MeshBasicMaterial({
      color: PLOT_COLOR,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  fence.name = "plot-fence";
  group.add(fence);
  return group;
}

/** The legal envelope as a faint shell with its edges drawn, so the design inside stays visible. */
function envelopeMesh(frame: Frame, env: Envelope, groundY: number): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  const { slices } = env;
  let start = 0;
  for (let i = 1; i <= slices.length; i++) {
    const next = slices[i];
    if (next && Math.abs(next.areaSqm - slices[start].areaSqm) < SAME_AREA_SQM) continue;
    const top = next ? next.heightM : env.maxHeightM;
    const geo = prism(frame, slices[start].polygons, groundY + slices[start].heightM, groundY + top);
    if (geo) parts.push(geo.index ? geo.toNonIndexed() : geo);
    start = i;
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) return null;
  const mesh = new THREE.Mesh(
    merged,
    new THREE.MeshStandardMaterial({ color: ENVELOPE_COLOR, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  mesh.name = "envelope";
  mesh.renderOrder = 5;
  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(merged, 20),
    new THREE.LineBasicMaterial({ color: ENVELOPE_COLOR, transparent: true, opacity: 0.85 }),
  );
  wire.name = "envelope-wire";
  wire.renderOrder = 6;
  mesh.add(wire);
  return mesh;
}

export function buildOverlay(ring: LngLat[], design: Design | null, opts: OverlayOptions): THREE.Group {
  const frame = makeFrame(ring);
  const root = new THREE.Group();
  root.name = "overlay";
  if (ring.length < 3) return root;

  root.add(plotOutline(frame, ring, opts.groundY));

  if (design) {
    const tint = TINTS[opts.tint ?? "cobalt"];
    const colors = design.isReference ? [tint.reference, tint.reference] : tint.floors;
    const mats = colors.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0 }));
    // Made only when used, so disposeTree finds every material it has to free.
    const retailMat = design.floors.some((f) => f.use === "retail") ? new THREE.MeshStandardMaterial({ color: RETAIL_COLOR, roughness: 0.75 }) : null;
    // The edges of each floor slab are the floor lines.
    const edgeMat = new THREE.LineBasicMaterial({ color: tint.edge, transparent: true, opacity: tint.edgeOpacity });
    for (const f of design.floors) {
      const geo = prism(frame, f.polygons, opts.groundY + f.baseM, opts.groundY + f.topM);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, f.use === "retail" && retailMat ? retailMat : mats[f.index % mats.length]);
      mesh.name = `floor-${f.index}`;
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
      root.add(mesh);
    }
  }

  if (opts.envelope?.available) {
    const env = envelopeMesh(frame, opts.envelope, opts.groundY);
    if (env) root.add(env);
  }
  return root;
}

/** Frees every geometry and material under root. */
export function disposeTree(root: THREE.Object3D): void {
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const o = obj as THREE.Mesh;
    o.geometry?.dispose();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => mats.add(x));
    else if (m) mats.add(m);
  });
  for (const m of mats) m.dispose();
}
