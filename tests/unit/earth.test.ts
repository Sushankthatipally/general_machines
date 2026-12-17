import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer/three";
import { makeFrame } from "@/lib/geometry/frame";
import { earthOrigin, fromScene, groundPoint, plotOffset, groundFromHits, toScene } from "@/lib/earth/placement";
import { buildOverlay } from "@/lib/earth/overlay";
import { readMapsKey } from "@/lib/earth/key";
import type { Design, Envelope, Floor, LngLat } from "@/lib/types";
import { lngLat } from "./helpers";

const PLOT: LngLat[] = lngLat([
  [0, 0],
  [40, 0],
  [40, 40],
  [0, 40],
]);
// A 20 x 10 m plate: x 10..30 east, y 15..25 north of the helper origin.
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
    { heightM: 9, polygons: [[PLATE]], areaSqm: 200 },
  ],
  maxHeightM: 20,
};

/** Where the tiles end up after the library re-centres them on the plot origin. */
function tilesFrameMatrix(ring: LngLat[]): THREE.Matrix4 {
  const o = earthOrigin(ring);
  const m = new THREE.Matrix4();
  // The default frame is the three.js object frame, the one the re-centring uses.
  WGS84_ELLIPSOID.getObjectFrame(o.latRad, o.lonRad, 0, 0, 0, 0, m);
  return m.invert();
}

function worldBox(obj: THREE.Object3D): THREE.Box3 {
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj);
}

describe("photoreal placement", () => {
  it("uses the plot frame centre as the tiles origin", () => {
    const o = earthOrigin(PLOT);
    const f = makeFrame(PLOT);
    expect(o.lng).toBeCloseTo(f.origin[0], 10);
    expect(o.lat).toBeCloseTo(f.origin[1], 10);
    expect(o.latRad).toBeCloseTo((f.origin[1] * Math.PI) / 180, 12);
    expect(o.lonRad).toBeCloseTo((f.origin[0] * Math.PI) / 180, 12);
  });

  it("puts a lng/lat point where the re-centred Google tiles put the same point", () => {
    const frame = makeFrame(PLOT);
    const toTiles = tilesFrameMatrix(PLOT);
    for (const p of [...PLOT, ...PLATE]) {
      const ecef = new THREE.Vector3();
      WGS84_ELLIPSOID.getCartographicToPosition((p[1] * Math.PI) / 180, (p[0] * Math.PI) / 180, 0, ecef);
      const expected = ecef.applyMatrix4(toTiles);
      const got = toScene(frame, p, 0);
      expect(got.distanceTo(expected)).toBeLessThan(0.02);
    }
  });

  it("maps east to -X, north to +Z and height to +Y", () => {
    const frame = makeFrame(PLOT);
    const centre = frame.toLocal(PLOT[0]);
    const east = toScene(frame, frame.toLngLat({ x: centre.x + 10, y: centre.y }), 0);
    const base = toScene(frame, PLOT[0], 0);
    expect(east.x - base.x).toBeCloseTo(-10, 6);
    expect(east.z - base.z).toBeCloseTo(0, 6);
    const north = toScene(frame, frame.toLngLat({ x: centre.x, y: centre.y + 10 }), 0);
    expect(north.z - base.z).toBeCloseTo(10, 6);
    expect(toScene(frame, PLOT[0], 7).y).toBe(7);
  });

  it("takes the lowest ray hit as the ground and ignores misses", () => {
    expect(groundFromHits([-24.1, -26.5, null, -25])).toBe(-26.5);
    expect(groundFromHits([null, null])).toBeNull();
    expect(groundFromHits([])).toBeNull();
  });

  it("ignores hits on coarse globe tiles far below any real ground", () => {
    // Early, low-detail tiles cut the globe with flat facets that sit kilometres under the surface.
    expect(groundFromHits([-119131, -27.4, -26.9])).toBe(-27.4);
    expect(groundFromHits([-119131, -5400])).toBeNull();
    expect(groundFromHits([12000])).toBeNull();
  });
});

describe("photoreal corner editing", () => {
  it("turns a scene point back into the same lng/lat", () => {
    const frame = makeFrame(PLOT);
    for (const p of PLOT) {
      const v = toScene(frame, p, 3);
      const back = fromScene(frame, v.x, v.z);
      expect(back[0]).toBeCloseTo(p[0], 9);
      expect(back[1]).toBeCloseTo(p[1], 9);
    }
  });

  it("offsets a moved plot from the scene origin, so the tiles need not reload", () => {
    const scene = makeFrame(PLOT);
    // The same plot shifted 50 m east and 30 m north.
    const moved = lngLat([
      [50, 30],
      [90, 30],
      [90, 70],
      [50, 70],
    ]);
    const off = plotOffset(scene, moved);
    expect(off.x).toBeCloseTo(-50, 1);
    expect(off.z).toBeCloseTo(30, 1);
    expect(plotOffset(scene, PLOT).x).toBeCloseTo(0, 6);
  });

  it("finds where a pointer ray meets the ground", () => {
    const hit = groundPoint(new THREE.Ray(new THREE.Vector3(0, 100, 0), new THREE.Vector3(1, -1, 0).normalize()), -20);
    expect(hit!.x).toBeCloseTo(120, 6);
    expect(hit!.y).toBeCloseTo(-20, 6);
    // Looking at the sky never moves a corner.
    expect(groundPoint(new THREE.Ray(new THREE.Vector3(0, 100, 0), new THREE.Vector3(0, 1, 0)), -20)).toBeNull();
  });
});

describe("photoreal overlay", () => {
  // The helper origin is the plot's south-west corner, the frame centre is 20 m east and north of it.
  const plateWest = -(10 - 20);
  const plateEast = -(30 - 20);

  it("stands the shared facade building on the ground at its plan position, turned into the tiles frame", () => {
    const groundY = -27.5;
    const root = buildOverlay(PLOT, DESIGN, { groundY, buildingType: "condo" });
    const obj = root.getObjectByName("design");
    expect(obj).toBeDefined();
    const box = worldBox(obj!);
    expect(box.min.y).toBeCloseTo(groundY, 1);
    expect(box.max.y).toBeGreaterThanOrEqual(groundY + 9.6 - 0.01);
    // Facades never grow past the floor outline (roof parapets and canopies aside, within a metre).
    expect(box.min.x).toBeGreaterThan(plateEast - 1.5);
    expect(box.max.x).toBeLessThan(plateWest + 1.5);
    expect(box.min.z).toBeGreaterThan(15 - 20 - 1.5);
    expect(box.max.z).toBeLessThan(25 - 20 + 1.5);
    // East of the plate centre is -X, north is +Z.
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(-(20 - 20), 0);
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(20 - 20, 0);
  });

  it("draws the plot outline and only adds the envelope when asked", () => {
    const without = buildOverlay(PLOT, DESIGN, { groundY: 0, buildingType: "condo" });
    expect(without.getObjectByName("plot-outline")).toBeDefined();
    expect(without.getObjectByName("envelope")).toBeUndefined();
    const withEnv = buildOverlay(PLOT, DESIGN, { groundY: 0, buildingType: "condo", envelope: ENVELOPE });
    const env = withEnv.getObjectByName("envelope");
    expect(env).toBeDefined();
    const box = worldBox(env!);
    expect(box.min.y).toBeCloseTo(0, 3);
    expect(box.max.y).toBeCloseTo(20, 3);
    expect(box.min.x).toBeCloseTo(-20, 1);
    expect(box.max.x).toBeCloseTo(20, 1);
  });

  it("draws the envelope as a see-through shell with a wireframe", () => {
    const root = buildOverlay(PLOT, DESIGN, { groundY: 0, buildingType: "condo", envelope: ENVELOPE });
    const env = root.getObjectByName("envelope") as THREE.Mesh;
    const mat = env.material as THREE.MeshStandardMaterial;
    expect(mat.transparent).toBe(true);
    expect(mat.opacity).toBeLessThan(0.2);
    expect(root.getObjectByName("envelope-wire")).toBeDefined();
  });

  it("tints the walls toward cobalt when asked and leaves them natural otherwise", () => {
    const wallColours = (root: THREE.Object3D) => {
      const out: number[] = [];
      root.getObjectByName("design")!.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m?.color) out.push(m.color.getHex());
      });
      return out.sort().join(",");
    };
    const natural = buildOverlay(PLOT, DESIGN, { groundY: 0, buildingType: "condo", tint: "natural" });
    const cobalt = buildOverlay(PLOT, DESIGN, { groundY: 0, buildingType: "condo", tint: "cobalt" });
    expect(wallColours(cobalt)).not.toBe(wallColours(natural));
  });

  it("draws the plot alone when there is no design", () => {
    const root = buildOverlay(PLOT, null, { groundY: 0, buildingType: "condo" });
    expect(root.getObjectByName("plot-outline")).toBeDefined();
    expect(root.getObjectByName("design")).toBeUndefined();
  });
});

describe("maps key", () => {
  it("is null when unset or blank", () => {
    expect(readMapsKey(undefined)).toBeNull();
    expect(readMapsKey("")).toBeNull();
    expect(readMapsKey("   ")).toBeNull();
    expect(readMapsKey(" abc ")).toBe("abc");
  });
});
