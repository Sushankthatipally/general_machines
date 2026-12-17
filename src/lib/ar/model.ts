/**
 * Builds a small three.js scene of one design for the AR viewer, and exports it as GLB.
 *
 * Coordinates: lng/lat are turned into metres around the plot centroid (the same
 * local frame the engine uses). glTF is Y up, so east is +X, up is +Y and north is -Z.
 * The building is the shared facade model for its type, plus a thin plot outline and,
 * if asked, the legal envelope as one translucent mesh.
 */
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildDesignObject } from "../facade";
import { makeFrame, type Frame } from "../geometry/frame";
import type { BuildingTypeId, Design, Envelope, LngLat, MultiPolygon, RoadEdge } from "../types";

/** Real size: one metre in the model is one metre in the room. */
export const REAL_SCALE = 1;
/** Tabletop: 1 : 200, so a 60 m tower stands 30 cm tall. */
export const TABLETOP_SCALE = 1 / 200;

export interface ArSceneOptions {
  scale: number;
  envelope?: Envelope;
  /** Picks the facade look. */
  buildingType?: BuildingTypeId;
  /** The plot edge on the road, so the entrance faces it. */
  roadEdge?: [LngLat, LngLat];
}

/** The plot edge on the widest road, or undefined when no road is set. */
export function roadEdgeOf(ring: LngLat[], roads: RoadEdge[]): [LngLat, LngLat] | undefined {
  const road = [...roads].sort((a, b) => b.widthM - a.widthM)[0];
  if (!road || !ring[road.edgeIndex]) return undefined;
  return [ring[road.edgeIndex], ring[(road.edgeIndex + 1) % ring.length]];
}
// Opaque on purpose: model-viewer hides thin see-through flat meshes as if they were baked shadows.
const PLOT_COLOR = 0xc3c8f2;
const ENVELOPE_COLOR = 0x4f5bd5;
const PLOT_THICKNESS_M = 0.05;
/** Envelope slices whose areas differ by less than this are drawn as one block. */
const SAME_AREA_SQM = 0.5;

function shapesFor(frame: Frame, polygons: MultiPolygon): THREE.Shape[] {
  return polygons
    .filter((poly) => poly[0]?.length >= 3)
    .map(([outer, ...holes]) => {
      const toVec = (ring: LngLat[]) =>
        ring.map((p) => {
          const { x, y } = frame.toLocal(p);
          return new THREE.Vector2(x, y);
        });
      const shape = new THREE.Shape(toVec(outer));
      for (const hole of holes) if (hole.length >= 3) shape.holes.push(new THREE.Path(toVec(hole)));
      return shape;
    });
}

/** A prism from baseM to topM, with the plan in the local frame. Null if there is nothing to draw. */
function prism(frame: Frame, polygons: MultiPolygon, baseM: number, topM: number): THREE.BufferGeometry | null {
  const shapes = shapesFor(frame, polygons);
  const depth = topM - baseM;
  if (!shapes.length || !(depth > 0)) return null;
  const geo = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 4 });
  // Extrusion runs along +Z with the plan in XY (x east, y north). Turn it so it runs along +Y.
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, baseM, 0);
  return geo;
}

function envelopeGeometry(frame: Frame, env: Envelope): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const { slices } = env;
  let start = 0;
  for (let i = 1; i <= slices.length; i++) {
    const next = slices[i];
    if (next && Math.abs(next.areaSqm - slices[start].areaSqm) < SAME_AREA_SQM) continue;
    const top = next ? next.heightM : env.maxHeightM;
    const geo = prism(frame, slices[start].polygons, slices[start].heightM, top);
    if (geo) parts.push(geo.index ? geo.toNonIndexed() : geo);
    start = i;
  }
  if (!parts.length) return null;
  return mergeGeometries(parts);
}

export function buildArScene(design: Design, plotRing: LngLat[], opts: ArSceneOptions): THREE.Group {
  const frame = makeFrame(plotRing);
  const root = new THREE.Group();
  root.name = design.id;
  root.scale.setScalar(opts.scale);

  root.add(buildDesignObject(design, opts.buildingType ?? "condo", plotRing, { roadEdge: opts.roadEdge }));

  const plotGeo = prism(frame, [[plotRing]], 0, PLOT_THICKNESS_M);
  if (plotGeo) {
    const plot = new THREE.Mesh(
      plotGeo,
      new THREE.MeshStandardMaterial({ color: PLOT_COLOR, roughness: 1 }),
    );
    plot.name = "plot";
    root.add(plot);
  }

  if (opts.envelope?.available) {
    const geo = envelopeGeometry(frame, opts.envelope);
    if (geo) {
      const env = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: ENVELOPE_COLOR,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        }),
      );
      env.name = "envelope";
      root.add(env);
    }
  }
  return root;
}

/**
 * GLTFExporter reads its buffers with FileReader, which Node does not have.
 * On the server, give it the smallest stand-in that covers the binary path.
 */
function ensureFileReader() {
  if (typeof globalThis.FileReader !== "undefined") return;
  class BlobReader {
    result: ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = BlobReader;
}

/** AR viewers do not all read glTF instancing, so instanced parts become plain merged meshes. */
function bakeInstances(root: THREE.Object3D) {
  const instanced: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) instanced.push(o);
  });
  const m = new THREE.Matrix4();
  for (const im of instanced) {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      parts.push(im.geometry.clone().applyMatrix4(m));
    }
    const merged = parts.length ? mergeGeometries(parts) : null;
    parts.forEach((g) => g.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, im.material);
      mesh.name = im.name;
      im.parent?.add(mesh);
    }
    im.parent?.remove(im);
    im.geometry.dispose();
  }
}

export async function exportGlb(root: THREE.Object3D): Promise<ArrayBuffer> {
  ensureFileReader();
  bakeInstances(root);
  const out = await new GLTFExporter().parseAsync(root, { binary: true });
  if (!(out instanceof ArrayBuffer)) throw new Error("GLB export did not return binary data");
  return out;
}

/** Builds the design and returns a blob: URL to its GLB. The caller revokes it. */
export async function designGlbUrl(design: Design, plotRing: LngLat[], opts: ArSceneOptions): Promise<string> {
  const glb = await exportGlb(buildArScene(design, plotRing, opts));
  return URL.createObjectURL(new Blob([glb], { type: "model/gltf-binary" }));
}
