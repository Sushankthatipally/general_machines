/**
 * Our plot, design building and (optionally) legal envelope, built in the photoreal scene's
 * frame (+X west, +Y up, +Z north, origin at the plot frame centre). Heights are metres
 * above groundY, the tile ground height found under the plot.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeFrame, type Frame } from "../geometry/frame";
import { buildDesignObject } from "../facade";
import type { BuildingTypeId, Design, Envelope, LngLat, MultiPolygon } from "../types";
import { toScene } from "./placement";

/** Natural is the building as designed; cobalt leans the walls toward the main map's design colour. */
export type Tint = "cobalt" | "natural";

export interface OverlayOptions {
  groundY: number;
  /** Picks the facade style: hotel windows, condo balconies, office glass, mixed-use shopfronts. */
  buildingType: BuildingTypeId;
  envelope?: Envelope;
  tint?: Tint;
  /** The plot edge on the road, so the lobby faces it. */
  roadEdge?: [LngLat, LngLat];
}

const COBALT = "#2f45d8";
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
    // The shared building is in x east, y up, z south; half a turn about Y gives this scene's -X east, +Z north.
    const building = buildDesignObject(design, opts.buildingType, ring, {
      roadEdge: opts.roadEdge,
      tint: opts.tint === "cobalt" ? COBALT : undefined,
    });
    building.rotation.y = Math.PI;
    building.position.y = opts.groundY;
    root.add(building);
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
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => mats.add(x));
    else if (m) mats.add(m);
  });
  for (const m of mats) m.dispose();
}
