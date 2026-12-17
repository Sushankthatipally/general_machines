import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildArScene, exportGlb, TABLETOP_SCALE } from "@/lib/ar/model";
import type { Design, Envelope, Floor, LngLat } from "@/lib/types";
import { lngLat } from "./helpers";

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

/** The box of the facade walls and glass (the building without roof equipment). */
function facadeBox(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && /^facade-(glass|wall|slab)$/.test(o.name)) box.union(new THREE.Box3().setFromObject(o));
  });
  return box;
}

describe("AR model", () => {
  it("builds the design's facade on its exact footprint, in metres, Y up", () => {
    const b = facadeBox(buildArScene(DESIGN, PLOT, { scale: 1 }));
    expect(b.min.y).toBeCloseTo(0, 2);
    // Floors top out at 9.6 m; the roof parapet adds about a metre.
    expect(b.max.y).toBeGreaterThanOrEqual(9.6);
    expect(b.max.y).toBeLessThan(11);
    // plot centroid is at (20, 20): plate spans x -10..10 east, north 15..25 -> z -5..5
    expect(b.min.x).toBeCloseTo(-10, 1);
    expect(b.max.x).toBeCloseTo(10, 1);
    expect(b.min.z).toBeCloseTo(-5, 1);
    expect(b.max.z).toBeCloseTo(5, 1);
  });

  it("styles the building by type", () => {
    const names = (type: "condo" | "office") => {
      const out: string[] = [];
      buildArScene(DESIGN, PLOT, { scale: 1, buildingType: type }).traverse((o) => out.push(o.name));
      return out;
    };
    expect(names("office")).toContain("facade-mullions");
    expect(names("condo")).toContain("facade-tank");
    expect(names("office")).not.toContain("facade-tank");
  });

  it("puts north towards -Z", () => {
    const north: LngLat[] = lngLat([
      [10, 30],
      [30, 30],
      [30, 40],
      [10, 40],
    ]);
    const d: Design = { ...DESIGN, floors: [{ ...floor(0), polygons: [[north]] }] };
    const b = facadeBox(buildArScene(d, PLOT, { scale: 1 }));
    expect(b.max.z).toBeCloseTo(-10, 1);
    expect(b.min.z).toBeCloseTo(-20, 1);
  });

  it("shrinks everything for the tabletop scale", () => {
    const full = facadeBox(buildArScene(DESIGN, PLOT, { scale: 1 }));
    const small = facadeBox(buildArScene(DESIGN, PLOT, { scale: TABLETOP_SCALE }));
    expect(small.max.y).toBeCloseTo(full.max.y * TABLETOP_SCALE, 4);
    expect(small.max.x).toBeCloseTo(full.max.x * TABLETOP_SCALE, 4);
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

  it("exports a GLB that loads back with the facade at the right size", async () => {
    const glb = await exportGlb(buildArScene(DESIGN, PLOT, { scale: 1, envelope: ENVELOPE }));
    expect(new TextDecoder().decode(new Uint8Array(glb, 0, 4))).toBe("glTF");
    const gltf = await new GLTFLoader().parseAsync(glb, "");
    const b = facadeBox(gltf.scene);
    expect(b.min.y).toBeCloseTo(0, 2);
    expect(b.max.y).toBeGreaterThanOrEqual(9.6);
    expect(b.min.x).toBeCloseTo(-10, 1);
    expect(b.max.x).toBeCloseTo(10, 1);
    expect(glb.byteLength).toBeLessThan(400_000);
  });
});
