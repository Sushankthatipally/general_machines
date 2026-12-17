import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildWalkGraph,
  categorise,
  computeContext,
  contextFacts,
  contextGeoJSON,
  inBox,
  metres,
  overpassQuery,
  parseBakedPoi,
  parseFlood,
  parseOverpass,
  parseStations,
  ringCentroid,
  walkDistances,
  walkMinutes,
  type Poi,
  type Station,
} from "@/lib/context";
import type { LngLat } from "@/lib/types";

const data = (f: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public/data", f), "utf8"));
const DEG_LAT = (6371008.8 * Math.PI) / 180; // metres per degree of latitude on the sphere metres() uses

describe("distance maths", () => {
  it("measures 1 km north as 1 km", () => {
    const a: LngLat = [100.5, 13.75];
    expect(metres(a, [100.5, 13.75 + 1000 / DEG_LAT])).toBeCloseTo(1000, -1);
  });
  it("is symmetric and zero for the same point", () => {
    const a: LngLat = [100.51, 13.78];
    const b: LngLat = [100.52, 13.79];
    expect(metres(a, a)).toBe(0);
    expect(metres(a, b)).toBeCloseTo(metres(b, a), 6);
  });
  it("walks 80 m a minute, at least one minute", () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(400)).toBe(5);
    expect(walkMinutes(1000)).toBe(13);
  });
  it("finds the centroid of a square plot", () => {
    const c = ringCentroid([
      [100, 13],
      [100.002, 13],
      [100.002, 13.002],
      [100, 13.002],
    ]);
    expect(c[0]).toBeCloseTo(100.001, 9);
    expect(c[1]).toBeCloseTo(13.001, 9);
  });
});

describe("walking network", () => {
  // An L of roads: west-east along lat 13.78, then north along lng 100.51.
  const L = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { highway: "residential" }, geometry: { type: "LineString", coordinates: [[100.5, 13.78], [100.51, 13.78]] } },
      { type: "Feature", properties: { highway: "residential" }, geometry: { type: "LineString", coordinates: [[100.51, 13.78], [100.51, 13.79]] } },
      { type: "Feature", properties: { highway: "motorway" }, geometry: { type: "LineString", coordinates: [[100.5, 13.78], [100.51, 13.79]] } },
    ],
  };
  const g = buildWalkGraph(L);

  it("walks round the corner, not through the block, and skips motorways", () => {
    const from: LngLat = [100.5, 13.78];
    const to: LngLat = [100.51, 13.79];
    const [d] = walkDistances(g, from, [to]);
    const legs = metres(from, [100.51, 13.78]) + metres([100.51, 13.78], to);
    expect(d).not.toBeNull();
    expect(d!).toBeCloseTo(legs, -1);
    expect(d!).toBeGreaterThan(metres(from, to) * 1.3);
  });

  it("adds the walk to and from the road", () => {
    const off = 50 / DEG_LAT;
    const [d] = walkDistances(g, [100.505, 13.78 - off], [[100.506, 13.78 - off]]);
    expect(d!).toBeCloseTo(50 + metres([100.505, 13.78], [100.506, 13.78]) + 50, -1);
  });

  it("gives null when a point is far from every road", () => {
    const [d] = walkDistances(g, [100.505, 13.78], [[100.6, 13.9]]);
    expect(d).toBeNull();
  });
});

const station = (name: string, lng: number, lat: number): Station => ({ name, network: "BTS", line: "Sukhumvit Line", colour: "#7FBF3F", lng, lat });
const poi = (id: string, cat: Poi["cat"], lng: number, lat: number, name?: string): Poi => ({ id, cat, kind: cat, lng, lat, ...(name ? { name } : {}) });

describe("ranking", () => {
  const origin: LngLat = [100.5, 13.75];
  const north = (m: number): LngLat => [100.5, 13.75 + m / DEG_LAT];
  const pois = [
    poi("a", "school", ...north(900), "Far school"),
    poi("b", "school", ...north(200), "Near school"),
    poi("c", "school", ...north(500), "Mid school"),
    poi("d", "school", ...north(300)),
    poi("e", "school", ...north(1500), "Too far"),
    poi("f", "park", ...north(100), "Small park"),
  ];
  const stations = [station("S far", ...north(2500)), station("S near", ...north(1200)), station("S mid", ...north(1800)), station("S out", ...north(4000))];
  const ctx = computeContext({ origin, pois, stations, poiSource: "baked" });

  it("counts within 1 km and lists the nearest 3 in order", () => {
    const schools = ctx.categories.find((c) => c.id === "school")!;
    expect(schools.count).toBe(4);
    expect(schools.nearest.map((i) => i.name)).toEqual(["Near school", "School (no name in OSM)", "Mid school"]);
    expect(schools.nearest[0].method).toBe("estimate");
    expect(schools.nearest[0].walkM).toBeCloseTo(200 * 1.3, 0);
  });

  it("lists the nearest stations even when none is within 1 km", () => {
    const st = ctx.categories.find((c) => c.id === "station")!;
    expect(st.count).toBe(0);
    expect(st.nearest.map((i) => i.name)).toEqual(["S near", "S mid", "S far"]);
    expect(st.nearest[0].detail).toBe("BTS Sukhumvit Line");
  });

  it("keeps a fixed category order and empty categories", () => {
    expect(ctx.categories.map((c) => c.id)).toEqual(["station", "school", "hospital", "shopping", "park", "university"]);
    expect(ctx.categories.find((c) => c.id === "hospital")!.count).toBe(0);
  });

  it("exports map points for every listed place", () => {
    const fc = contextGeoJSON(ctx);
    const names = fc.features.map((f) => f.properties.name);
    expect(names).toContain("Near school");
    expect(names).not.toContain("Too far");
    expect(names).toContain("S far");
    expect(fc.features.every((f) => f.geometry.type === "Point")).toBe(true);
  });

  it("states facts the chat can cite, with sources", () => {
    const f = contextFacts(ctx);
    expect(f.nearby[0].category).toBe("Rail stations");
    expect(f.nearby[0].nearest[0]).toMatchObject({ name: "S near", walkMin: walkMinutes(1200 * 1.3), method: "straight line x 1.3" });
    expect(f.sources.some((s) => s.licence === "ODbL 1.0")).toBe(true);
    expect(f.flood).toBeNull();
  });
});

describe("flood", () => {
  const flood = parseFlood(data("context-flood.json"));
  it("reports the nearest flagged cell inside the baked area", () => {
    const origin: LngLat = [100.5125, 13.7875];
    const ctx = computeContext({ origin, pois: [], stations: [], flood, poiSource: "baked" });
    expect(ctx.flood?.covered).toBe(true);
    const best = Math.min(...flood.points.map((p) => metres(origin, [p[0], p[1]])));
    expect(ctx.flood?.nearestM).toBeCloseTo(best, 6);
    expect(ctx.flood?.observed).toBe("2026-09-27");
  });
  it("says it does not cover a plot outside the baked area", () => {
    const ctx = computeContext({ origin: [100.75, 13.7], pois: [], stations: [], flood, poiSource: "live" });
    expect(ctx.flood).toMatchObject({ covered: false });
  });
});

describe("baked file loader", () => {
  const baked = parseBakedPoi(data("context-poi.json"));
  it("loads the demo file with sources and known categories", () => {
    expect(baked.licence).toBe("ODbL 1.0");
    expect(baked.pois.length).toBeGreaterThan(50);
    for (const p of baked.pois) expect(["school", "hospital", "shopping", "park", "university"]).toContain(p.cat);
    expect(inBox([100.5125, 13.7875], baked.bbox)).toBe(true);
    expect(inBox([100.6, 13.7], baked.bbox)).toBe(false);
  });
  it("rejects a file of the wrong shape", () => {
    expect(() => parseBakedPoi({ pois: "nope" })).toThrow();
  });
  it("loads the stations file", () => {
    const st = parseStations(data("stations.geojson"));
    expect(st.length).toBeGreaterThan(100);
    expect(st[0]).toHaveProperty("line");
  });
  it("finds real walking routes on the demo roads", () => {
    const g = buildWalkGraph(data("roads.geojson"));
    const origin: LngLat = [100.5125, 13.7875];
    const near = baked.pois.filter((p) => metres(origin, [p.lng, p.lat]) < 800);
    const d = walkDistances(g, origin, near.map((p) => [p.lng, p.lat] as LngLat));
    expect(d.filter((x) => x !== null).length).toBeGreaterThan(0);
    d.forEach((x, i) => x !== null && expect(x).toBeGreaterThanOrEqual(metres(origin, [near[i].lng, near[i].lat]) - 1));
  });
});

describe("live Overpass", () => {
  it("builds an around query for every category", () => {
    const q = overpassQuery([100.6, 13.7], 1100);
    expect(q).toContain("around:1100,13.7,100.6");
    for (const k of ["school", "hospital", "university", "mall", "marketplace", "park"]) expect(q).toContain(k);
    expect(q).toContain("out center tags");
  });
  it("sorts Overpass elements into categories and drops the rest", () => {
    const pois = parseOverpass({
      elements: [
        { type: "node", id: 1, lon: 100.6, lat: 13.7, tags: { amenity: "marketplace", name: "ตลาด", "name:en": "Market" } },
        { type: "way", id: 2, center: { lon: 100.61, lat: 13.71 }, tags: { amenity: "college" } },
        { type: "node", id: 3, lon: 100.6, lat: 13.7, tags: { amenity: "cafe", name: "Cafe" } },
      ],
    });
    expect(pois).toEqual([
      { id: "node/1", cat: "shopping", kind: "market", lng: 100.6, lat: 13.7, name: "Market", nameTh: "ตลาด" },
      { id: "way/2", cat: "university", kind: "college", lng: 100.61, lat: 13.71 },
    ]);
    expect(categorise({ shop: "department_store" })).toEqual({ cat: "shopping", kind: "department_store" });
  });
});
