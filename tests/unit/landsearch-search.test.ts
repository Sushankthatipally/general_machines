import { describe, expect, it } from "vitest";
import { makeFrame } from "@/lib/geometry/frame";
import { ringAreaSqm } from "@/lib/landsearch/geo";
import { openLandGeoJSON, plotInputsFor, searchOpenLand, targetOf } from "@/lib/landsearch/search";
import { parseLandQuery } from "@/lib/landsearch/query";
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
    station: { name: "Bang Pho", network: "MRT", distanceM: 400, walkMin: 7 },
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
  const ids = (q: Parameters<typeof searchOpenLand>[0]) => searchOpenLand(q, d).hits.map((h) => h.id);

  it("ranks whole parcels closest to the target first, then plots carved out of bigger areas", () => {
    const { hits, nearestSizes } = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, d);
    expect(hits.map((h) => [h.id, h.areaSqm, h.carvedFromSqm])).toEqual([
      ["a", 100, undefined],
      ["c", 90, undefined],
      ["b", 120, undefined],
      ["d", 100, 600],
      ["e", 100, 300],
    ]);
    expect(nearestSizes).toEqual([]);
  });

  it("works out the target of an 'about' range without being told", () => {
    const q = parseLandQuery("100 sqm")!;
    expect(targetOf({ minSqm: q.minSqm, maxSqm: q.maxSqm })).toBe(100);
    expect(targetOf({ minSqm: 1600, maxSqm: 3200 })).toBe(2400);
    expect(targetOf({ minSqm: 1000 })).toBe(1000);
    expect(targetOf({ minSqm: 0, maxSqm: 500 })).toBe(500);
    expect(ids({ minSqm: q.minSqm, maxSqm: q.maxSqm }).slice(0, 3)).toEqual(["a", "c", "b"]);
  });

  it("fills the contract fields of a hit", () => {
    const [h] = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, d).hits;
    expect(h.frontage).toEqual({ edgeIndex: 0, roadName: "Soi Test", widthM: 8, widthSource: "road-class" });
    expect(h.stationWalkMin).toBe(7);
    expect(h.station).toEqual({ name: "Bang Pho", network: "MRT", distanceM: 400 });
    const c = frame.toLocal(h.centroid);
    expect(c.x).toBeCloseTo(5, 3);
    expect(c.y).toBeCloseTo(5, 3);
  });

  it("breaks size ties by the wider road, then by distance to near", () => {
    const tie = data([parcel("x", 0, 10, 10, 8), parcel("y", 400, 10, 10, 8), parcel("z", 800, 10, 10, 12)]);
    const near = frame.toLngLat({ x: 405, y: 5 });
    const { hits } = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100, near }, tie);
    expect(hits.map((h) => h.id)).toEqual(["z", "y", "x"]);
    expect(hits[1].nearM).toBe(0);
  });

  it("drops parcels on roads narrower than asked", () => {
    expect(ids({ minSqm: 80, maxSqm: 140, targetSqm: 100, roadMinWidth: 10 })).toEqual(["c"]);
  });

  it("carves a plot of the asked size out of a bigger open area, on its road front", () => {
    const { hits } = searchOpenLand({ minSqm: 200, maxSqm: 280, targetSqm: 250 }, d);
    const carved = hits.find((h) => h.id === "d")!;
    expect(carved.carvedFromSqm).toBe(600);
    expect(carved.areaSqm).toBe(250);
    expect(ringAreaSqm(carved.ring)).toBeCloseTo(250, 0);
    // The front edge stays on the parcel's front (y = 0) and inside it.
    for (const p of carved.ring.slice(0, 2).map((q) => frame.toLocal(q))) {
      expect(p.y).toBeCloseTo(0, 3);
      expect(p.x).toBeGreaterThanOrEqual(300 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(320 + 1e-6);
    }
    // "e" is 300 sqm: bigger than the top of the range, so it is carved too.
    expect(hits.find((h) => h.id === "e")!.carvedFromSqm).toBe(300);
  });

  it("does not carve when there is no top", () => {
    const { hits } = searchOpenLand({ minSqm: 250 }, d);
    expect(hits.map((h) => h.id)).toEqual(["e", "d"]);
    expect(hits.every((h) => h.carvedFromSqm === undefined)).toBe(true);
  });

  it("caps the number of hits", () => {
    expect(searchOpenLand({ minSqm: 0, targetSqm: 100, limit: 2 }, d).hits).toHaveLength(2);
  });

  it("offers the nearest available sizes when nothing fits", () => {
    expect(searchOpenLand({ minSqm: 5000, maxSqm: 7000 }, d)).toEqual({ hits: [], nearestSizes: [600, 300, 120] });
    expect(searchOpenLand({ minSqm: 80, maxSqm: 140, roadMinWidth: 30 }, d)).toEqual({ hits: [], nearestSizes: [] });
  });
});

describe("plotInputsFor", () => {
  it("fronts edge 0 on the parcel's road, as a drawn plot would", () => {
    const [h] = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([parcel("a", 0, 10, 10)])).hits;
    expect(plotInputsFor(h)).toEqual({
      ring: h.ring,
      roads: [{ edgeIndex: 0, widthM: 8, widthSource: "road-class", roadName: "Soi Test" }],
    });
  });

  it("names an unnamed road by its width", () => {
    const p = parcel("a", 0, 10, 10, 6);
    p.road = { widthM: 6, widthSource: "road-class", highway: "residential" };
    const [h] = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([p])).hits;
    expect(h.frontage.roadName).toBeUndefined();
    expect(plotInputsFor(h).roads[0].roadName).toBe("Unnamed soi (6 m)");
  });
});

describe("openLandGeoJSON", () => {
  it("makes one closed polygon per hit, marking the focused one", () => {
    const { hits } = searchOpenLand({ minSqm: 80, maxSqm: 140, targetSqm: 100 }, data([parcel("a", 0, 10, 10), parcel("b", 100, 10, 12)]));
    const fc = openLandGeoJSON(hits, "b");
    expect(fc.features).toHaveLength(2);
    const g = fc.features[0].geometry as GeoJSON.Polygon;
    expect(g.coordinates[0][0]).toEqual(g.coordinates[0][4]);
    expect(fc.features.map((f) => f.properties)).toEqual([
      { id: "a", rank: 1, areaSqm: 100, focused: false },
      { id: "b", rank: 2, areaSqm: 120, focused: true },
    ]);
  });
});
