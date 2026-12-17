import { describe, expect, it, beforeAll } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildArScene, exportGlb, TABLETOP_SCALE } from "@/lib/ar/model";
import type { Design, Envelope, Floor, LngLat } from "@/lib/types";
import { lngLat } from "./helpers";

// GLTFExporter reads blobs with FileReader, which Node does not have.
beforeAll(() => {
  if (typeof globalThis.FileReader !== "undefined") return;
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((buf) => {
        this.result = `data:${blob.type};base64,${Buffer.from(buf).toString("base64")}`;
        this.onloadend?.();
      });
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
});

const PLOT: LngLat[] = lngLat([
  [0, 0],
  [40, 0],
  [40, 40],
  [0, 40],
]);
// A 20 x 10 m plate centred in the plot (x 10..30, y 15..25).
const PLATE: LngLat[] = lngLat([
  [10, 15],
  [30, 15],
  [30, 25],
  [10, 25],
]);

function floor(index: number): Floor {
  return { index, baseM: index * 3.2, topM: (index + 1) * 3.2, polygons: [[PLATE]], areaSqm: 200 };
}

const DESIGN: Design = {
  id: "slab",
  name: "Slab",
  regime: "low-rise",
  isReference: false,
  floors: [floor(0), floor(1), floor(2)],
  totalFloorAreaSqm: 600,
  heightM: 9.6,
  footprintSqm: 200,
  far: 0.375,
  openSpaceSqm: 1400,
  units: 12,
  parkingSpaces: 0,
  checks: [],
  passes: true,
};

const ENVELOPE: Envelope = {
  regime: "low-rise",
  available: true,
  slices: [
    { heightM: 0, polygons: [[PLOT]], areaSqm: 1600 },
    { heightM: 1, polygons: [[PLOT]], areaSqm: 1600 },
    { heightM: 9, polygons: [[PLATE]], areaSqm: 200 },
  ],
  maxHeightM: 20,
};

function floorBoxes(root: THREE.Object3D): THREE.Box3[] {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name.startsWith("floor-")) meshes.push(o as THREE.Mesh);
  });
  meshes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return meshes.map((m) => new THREE.Box3().setFromObject(m));
}

describe("AR model", () => {
  it("builds one mesh per floor at the floor's height, in metres, Y up", () => {
    const boxes = floorBoxes(buildArScene(DESIGN, PLOT, { scale: 1 }));
    expect(boxes).toHaveLength(3);
    boxes.forEach((b, i) => {
      expect(b.min.y).toBeCloseTo(i * 3.2, 2);
      expect(b.max.y).toBeCloseTo((i + 1) * 3.2, 2);
      // plot centroid is at (20, 20): plate spans x -10..10 east, north 15..25 -> z -5..5
      expect(b.min.x).toBeCloseTo(-10, 1);
      expect(b.max.x).toBeCloseTo(10, 1);
      expect(b.min.z).toBeCloseTo(-5, 1);
      expect(b.max.z).toBeCloseTo(5, 1);
    });
  });

  it("puts north towards -Z", () => {
    const north: LngLat[] = lngLat([
      [10, 30],
      [30, 30],
      [30, 40],
      [10, 40],
    ]);
    const d: Design = { ...DESIGN, floors: [{ ...floor(0), polygons: [[north]] }] };
    const [b] = floorBoxes(buildArScene(d, PLOT, { scale: 1 }));
    expect(b.max.z).toBeCloseTo(-10, 1);
    expect(b.min.z).toBeCloseTo(-20, 1);
  });

  it("shrinks everything for the tabletop scale", () => {
    const boxes = floorBoxes(buildArScene(DESIGN, PLOT, { scale: TABLETOP_SCALE }));
    expect(boxes[2].max.y).toBeCloseTo(9.6 * TABLETOP_SCALE, 4);
  });

  it("draws the plot outline at the plot's full size on the ground", () => {
    const root = buildArScene(DESIGN, PLOT, { scale: 1 });
    root.updateMatrixWorld(true);
    const plot = root.getObjectByName("plot");
    expect(plot).toBeDefined();
    const b = new THREE.Box3().setFromObject(plot!);
    expect(b.max.x - b.min.x).toBeCloseTo(40, 1);
    expect(b.max.z - b.min.z).toBeCloseTo(40, 1);
    expect(b.min.y).toBeCloseTo(0, 3);
    // model-viewer hides thin see-through flat meshes as baked shadows, so the plot must be opaque.
    expect(((plot as THREE.Mesh).material as THREE.Material).transparent).toBe(false);
  });

  it("adds the plot outline and, when given, the envelope", () => {
    const names = (root: THREE.Object3D) => {
      const out: string[] = [];
      root.traverse((o) => out.push(o.name));
      return out;
    };
    expect(names(buildArScene(DESIGN, PLOT, { scale: 1 }))).toContain("plot");
    expect(names(buildArScene(DESIGN, PLOT, { scale: 1 }))).not.toContain("envelope");
    expect(names(buildArScene(DESIGN, PLOT, { scale: 1, envelope: ENVELOPE }))).toContain("envelope");
  });

  it("exports a GLB that loads back with one mesh per floor and the right heights", async () => {
    const glb = await exportGlb(buildArScene(DESIGN, PLOT, { scale: 1, envelope: ENVELOPE }));
    expect(new TextDecoder().decode(new Uint8Array(glb, 0, 4))).toBe("glTF");
    const gltf = await new GLTFLoader().parseAsync(glb, "");
    const boxes = floorBoxes(gltf.scene);
    expect(boxes).toHaveLength(3);
    boxes.forEach((b, i) => {
      expect(b.min.y).toBeCloseTo(i * 3.2, 2);
      expect(b.max.y).toBeCloseTo((i + 1) * 3.2, 2);
    });
    expect(glb.byteLength).toBeLessThan(200_000);
  });
});
