import { describe, expect, it } from "vitest";
import { makeFrame } from "@/lib/geometry/frame";
import { overlapSqm, ringAreaSqm } from "@/lib/landsearch/geo";
import { openLandGeoJSON, plotInputsFor, searchOpenLand } from "@/lib/landsearch/search";
import type { OpenLandData, OpenLandParcel } from "@/lib/landsearch/data";
import type { LngLat } from "@/lib/types";

const frame = makeFrame([[100.51, 13.79]]);

/** A parcel with its front on y = 0 from x to x + front, running north for depth metres. */
function parcel(id: string, x: number, front: number, depth: number, roadWidth = 8, extra: Partial<OpenLandParcel> = {}): OpenLandParcel {
  const ring = [
    [x, 0],
    [x + front, 0],
    [x + front, depth],
    [x, depth],
  ].map(([px, py]) => frame.toLngLat({ x: px, y: py })) as LngLat[];
  return {
    id,
    ring,
    areaSqm: Math.round(front * depth),
    frontM: front,
    depthM: depth,
    road: { name: "Soi Test", widthM: roadWidth, widthSource: "road-class", highway: "residential" },
    station: { name: "Bang Pho", network: "MRT", distanceM: 400 },
    ...extra,
  };
}

function data(parcels: OpenLandParcel[]): OpenLandData {
  return { about: "", sources: [], bbox: [100.5, 13.78, 100.52, 13.8], results: parcels };
}

describe("searchOpenLand", () => {
  const d = data([
    parcel("a", 0, 10, 10), // 100 sqm
    parcel("b", 100, 10, 12), // 120 sqm
    parcel("c", 200, 9, 10, 20), // 90 sqm on a wider road
    parcel("d", 300, 20, 30), // 600 sqm
    parcel("e", 500, 20, 15, 6), // 300 sqm
  ]);

  it("ranks whole parcels closest to the target first, then plots carved out of bigger areas", () => {
    const r = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, d);
    expect(r.map((m) => [m.parcel.id, m.areaSqm, m.carved])).toEqual([
      ["a", 100, false],
      ["c", 90, false],
      ["b", 120, false],
      ["d", 100, true],
      ["e", 100, true],
    ]);
  });

  it("breaks size ties by the wider road, then by distance to near", () => {
    const tie = data([parcel("x", 0, 10, 10, 8), parcel("y", 400, 10, 10, 8), parcel("z", 800, 10, 10, 12)]);
    const near = frame.toLngLat({ x: 405, y: 5 });
    expect(searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100, near }, tie).map((m) => m.parcel.id)).toEqual(["z", "y", "x"]);
  });

  it("drops parcels on roads narrower than asked", () => {
    const r = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100, roadMinWidth: 10 }, d);
    expect(r.map((m) => m.parcel.id)).toEqual(["c"]);
  });

  it("carves a plot of the asked size out of a bigger open area, on its road front", () => {
    const r = searchOpenLand({ minSqm: 200, maxSqm: 280, targetSqm: 250 }, d);
    const ids = r.map((m) => m.parcel.id);
    expect(ids).toContain("d");
    const carved = r.find((m) => m.parcel.id === "d")!;
    expect(carved.carved).toBe(true);
    expect(carved.areaSqm).toBe(250);
    expect(ringAreaSqm(carved.ring)).toBeCloseTo(250, 0);
    // The front edge stays on the parcel's front (y = 0) and inside it.
    const front = carved.ring.slice(0, 2).map((p) => frame.toLocal(p));
    for (const p of front) {
      expect(p.y).toBeCloseTo(0, 3);
      expect(p.x).toBeGreaterThanOrEqual(300 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(320 + 1e-6);
    }
    // "e" is 300 sqm: bigger than the top of the range, so it is carved too.
    expect(r.find((m) => m.parcel.id === "e")!.carved).toBe(true);
  });

  it("does not carve when there is no top", () => {
    const r = searchOpenLand({ minSqm: 250, targetSqm: 250 }, d);
    expect(r.map((m) => m.parcel.id)).toEqual(["e", "d"]);
    expect(r.every((m) => !m.carved)).toBe(true);
  });

  it("caps the number of results", () => {
    expect(searchOpenLand({ minSqm: 0, targetSqm: 100, limit: 2 }, d)).toHaveLength(2);
  });

  it("leaves out results that overlap the excluded plot by more than 30% of the smaller one", () => {
    const sq = (x0: number, x1: number, y1: number) =>
      [
        [x0, 0],
        [x1, 0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) => frame.toLngLat({ x, y })) as LngLat[];
    const q = { minSqm: 80, maxSqm: 140, targetSqm: 100 };
    // The plot is "a" itself: a goes, the others stay.
    expect(searchOpenLand({ ...q, excludeRing: sq(0, 10, 10) }, d).map((m) => m.parcel.id)).not.toContain("a");
    // 20% of "a" overlaps: a stays.
    expect(searchOpenLand({ ...q, excludeRing: sq(8, 30, 10) }, d).map((m) => m.parcel.id)).toContain("a");
    // 40% of "a" overlaps: a goes.
    expect(searchOpenLand({ ...q, excludeRing: sq(6, 30, 10) }, d).map((m) => m.parcel.id)).not.toContain("a");
    // A big plot that covers a small result: judged on the smaller area, so a goes.
    expect(searchOpenLand({ ...q, excludeRing: sq(-50, 50, 50) }, d).map((m) => m.parcel.id)).not.toContain("a");
    // A carved plot is judged on the carved ring: "d" (x 300 to 320) carved to 100 sqm sits at about x 304 to 316.
    expect(searchOpenLand({ ...q, excludeRing: sq(300, 304, 30) }, d).map((m) => m.parcel.id)).toContain("d");
    expect(searchOpenLand({ ...q, excludeRing: sq(305, 315, 30) }, d).map((m) => m.parcel.id)).not.toContain("d");
  });

  it("finds nothing when nothing fits", () => {
    expect(searchOpenLand({ minSqm: 5000, maxSqm: 7000, targetSqm: 6000 }, d)).toEqual([]);
  });
});

describe("plotInputsFor", () => {
  it("fronts edge 0 on the parcel's road, as a drawn plot would", () => {
    const [m] = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([parcel("a", 0, 10, 10)]));
    expect(plotInputsFor(m)).toEqual({
      ring: m.ring,
      roads: [{ edgeIndex: 0, widthM: 8, widthSource: "road-class", roadName: "Soi Test" }],
    });
  });

  it("names an unnamed road by its width", () => {
    const p = parcel("a", 0, 10, 10, 6);
    p.road = { widthM: 6, widthSource: "road-class", highway: "residential" };
    const [m] = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([p]));
    expect(plotInputsFor(m).roads[0].roadName).toBe("Unnamed soi (6 m)");
  });
});

describe("openLandGeoJSON", () => {
  it("makes one closed polygon per result, marking the focused one", () => {
    const r = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([parcel("a", 0, 10, 10), parcel("b", 100, 10, 12)]));
    const fc = openLandGeoJSON(r, "b");
    expect(fc.features).toHaveLength(2);
    const g = fc.features[0].geometry as GeoJSON.Polygon;
    expect(g.coordinates[0][0]).toEqual(g.coordinates[0][4]);
    expect(fc.features.map((f) => f.properties)).toEqual([
      { id: "a", rank: 1, areaSqm: 100, focused: false },
      { id: "b", rank: 2, areaSqm: 120, focused: true },
    ]);
  });
});

describe("overlapSqm", () => {
  const ll = (pts: [number, number][]) => pts.map(([x, y]) => frame.toLngLat({ x, y })) as LngLat[];
  it("measures the shared area of a concave ring and a rectangle", () => {
    // L shape: 20 x 20 square without its top-right 10 x 10 quarter.
    const l = ll([[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]]);
    expect(overlapSqm(l, ll([[5, 5], [15, 5], [15, 15], [5, 15]]))).toBeCloseTo(75, 1);
    expect(overlapSqm(l, ll([[12, 12], [18, 12], [18, 18], [12, 18]]))).toBeCloseTo(0, 6);
  });
});
