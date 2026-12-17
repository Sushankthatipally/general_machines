import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildDesignObject, facadeParts, type FloorParts } from "@/lib/facade";
import type { BuildingTypeId, Design, Floor, LngLat } from "@/lib/types";
import { lngLat } from "./helpers";

const TYPES: BuildingTypeId[] = ["condo", "serviced-apartment", "hotel", "office", "mixed-use"];
const PLOT: LngLat[] = lngLat([
  [0, 0],
  [60, 0],
  [60, 60],
  [0, 60],
]);

const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] =>
  lngLat([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);

function floor(index: number, ring: LngLat[], h = 3.2, use?: "retail"): Floor {
  return { index, baseM: index * h, topM: (index + 1) * h, polygons: [[ring]], areaSqm: 0, ...(use ? { use } : {}) };
}

function design(floors: Floor[]): Design {
  return {
    id: "tower-podium",
    name: "Tower",
    regime: "high-rise",
    isReference: false,
    floors,
    totalFloorAreaSqm: 0,
    heightM: floors[floors.length - 1].topM,
    footprintSqm: 0,
    far: 0,
    openSpaceSqm: 0,
    units: 0,
    parkingSpaces: 0,
    checks: [],
    passes: true,
  };
}

/** 40 floors of a 32 x 32 m plate: the budget case. */
const TOWER = design(Array.from({ length: 40 }, (_, i) => floor(i, rect(14, 14, 46, 46))));
/** A 3-floor podium on most of the plot, then a 20 x 14 m tower stepping back above it. */
const STEPPED = design([
  ...[0, 1, 2].map((i) => floor(i, rect(4, 4, 56, 50), 3.4, i < 2 ? "retail" : undefined)),
  ...[3, 4, 5, 6, 7].map((i) => floor(i, rect(18, 20, 38, 34), 3.4)),
]);

function stats(group: THREE.Group) {
  let calls = 0;
  let triangles = 0;
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    calls++;
    const tris = (o.geometry.index?.count ?? o.geometry.getAttribute("position").count) / 3;
    triangles += o instanceof THREE.InstancedMesh ? tris * o.count : tris;
  });
  return { calls, triangles };
}

/** Plan bounds of everything in one floor's parts, in scene x and z. */
function partBounds(parts: FloorParts) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const b of Object.values(parts.tris)) {
    for (let i = 0; i < b.pos.length; i += 3) box.expandByPoint(v.set(b.pos[i], b.pos[i + 1], b.pos[i + 2]));
  }
  for (const m of parts.mullions) {
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) box.expandByPoint(v.set(x, y, z).applyMatrix4(m));
  }
  return box;
}

/** The floor polygon's bounds in the same scene axes (x east, z south). */
function floorBounds(f: Floor) {
  const group = buildDesignObject(design([{ ...f, index: 1 }]), "condo", PLOT, { lod: "low" });
  // The low build is plain walls on the outer line, so its box is the polygon's box.
  return new THREE.Box3().setFromObject(group);
}

describe("buildDesignObject budgets", () => {
  for (const type of TYPES) {
    it(`keeps a 40-floor ${type} tower under 150 draw calls and 200k triangles`, () => {
      const s = stats(buildDesignObject(TOWER, type, PLOT));
      expect(s.calls).toBeLessThan(150);
      expect(s.triangles).toBeLessThan(200_000);
      expect(s.triangles).toBeGreaterThan(5_000);
    });
  }

  it("draws the low level of detail in a handful of calls", () => {
    const s = stats(buildDesignObject(TOWER, "hotel", PLOT, { lod: "low" }));
    expect(s.calls).toBeLessThanOrEqual(3);
    expect(s.triangles).toBeLessThan(2_000);
  });
});

describe("outline", () => {
  for (const type of TYPES) {
    it(`never grows past any floor's footprint (${type}, stepped podium)`, () => {
      const { floors } = facadeParts(STEPPED, type, PLOT);
      floors.forEach((parts, i) => {
        const got = partBounds(parts);
        const want = floorBounds(STEPPED.floors[i]);
        expect(got.min.x).toBeGreaterThanOrEqual(want.min.x - 1e-3);
        expect(got.max.x).toBeLessThanOrEqual(want.max.x + 1e-3);
        expect(got.min.z).toBeGreaterThanOrEqual(want.min.z - 1e-3);
        expect(got.max.z).toBeLessThanOrEqual(want.max.z + 1e-3);
        expect(got.min.y).toBeGreaterThanOrEqual(STEPPED.floors[i].baseM - 1e-3);
        expect(got.max.y).toBeLessThanOrEqual(STEPPED.floors[i].topM + 1e-3);
      });
    });
  }

  it("keeps roof equipment inside the top floor", () => {
    for (const type of TYPES) {
      const { roof } = facadeParts(TOWER, type, PLOT);
      const got = partBounds(roof);
      const want = floorBounds(TOWER.floors[39]);
      expect(got.min.x).toBeGreaterThanOrEqual(want.min.x - 1e-3);
      expect(got.max.x).toBeLessThanOrEqual(want.max.x + 1e-3);
      expect(got.min.z).toBeGreaterThanOrEqual(want.min.z - 1e-3);
      expect(got.max.z).toBeLessThanOrEqual(want.max.z + 1e-3);
    }
  });

  it("puts north toward -z and keeps the plot frame origin", () => {
    // A plate in the north-east quarter of the plot (plot centre is 30, 30).
    const group = buildDesignObject(design([floor(0, rect(40, 40, 50, 50))]), "office", PLOT);
    const b = new THREE.Box3().setFromObject(group);
    expect(b.min.x).toBeCloseTo(10, 1);
    expect(b.max.x).toBeCloseTo(20, 1);
    expect(b.min.z).toBeCloseTo(-20, 1);
    expect(b.max.z).toBeCloseTo(-10, 1);
  });
});

describe("type looks", () => {
  it("gives retail floors the shopfront and other floors none", () => {
    const { floors } = facadeParts(STEPPED, "mixed-use", PLOT);
    floors.forEach((parts, i) => {
      const shop = parts.tris.shopfront?.pos.length ?? 0;
      if (STEPPED.floors[i].use === "retail") expect(shop).toBeGreaterThan(0);
      else expect(shop).toBe(0);
    });
    const meshes: string[] = [];
    buildDesignObject(STEPPED, "mixed-use", PLOT).traverse((o) => meshes.push(o.name));
    expect(meshes).toContain("facade-shopfront");
  });

  it("gives condos balconies with glass rails, and offices none", () => {
    const names = (type: BuildingTypeId) => {
      const out: string[] = [];
      buildDesignObject(TOWER, type, PLOT).traverse((o) => out.push(o.name));
      return out;
    };
    expect(names("condo")).toContain("facade-balustrade");
    expect(names("office")).not.toContain("facade-balustrade");
  });

  it("puts a pool on a big hotel roof, a water tank on a condo", () => {
    expect(facadeParts(TOWER, "hotel", PLOT).roof.tris.pool).toBeDefined();
    expect(facadeParts(TOWER, "condo", PLOT).roof.tris.tank).toBeDefined();
    // A 15 x 15 m hotel roof is under 400 sqm: plant boxes, no pool.
    const small = design([floor(0, rect(20, 20, 35, 35)), floor(1, rect(20, 20, 35, 35))]);
    expect(facadeParts(small, "hotel", PLOT).roof.tris.pool).toBeUndefined();
  });
});
