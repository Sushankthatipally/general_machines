import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseOpenLand } from "@/lib/landsearch/data";
import { ringAreaSqm } from "@/lib/landsearch/geo";

const baked = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public/data/open-land.json"), "utf8"));

describe("parseOpenLand", () => {
  it("reads the baked file", () => {
    const d = parseOpenLand(baked);
    expect(d.results.length).toBeGreaterThan(100);
    expect(d.about).toMatch(/check on site/i);
    expect(d.sources.join(" ")).toMatch(/OpenStreetMap/);
    const ids = new Set(d.results.map((r) => r.id));
    expect(ids.size).toBe(d.results.length);
  });

  it("has rectangles of the stated size, inside the demo box, on a road", () => {
    const d = parseOpenLand(baked);
    const [w, s, e, n] = d.bbox;
    for (const r of d.results) {
      expect(r.ring).toHaveLength(4);
      expect(r.areaSqm).toBeGreaterThanOrEqual(80);
      expect(Math.abs(ringAreaSqm(r.ring) - r.areaSqm) / r.areaSqm).toBeLessThan(0.02);
      for (const [lng, lat] of r.ring) {
        expect(lng).toBeGreaterThan(w - 0.002);
        expect(lng).toBeLessThan(e + 0.002);
        expect(lat).toBeGreaterThan(s - 0.002);
        expect(lat).toBeLessThan(n + 0.002);
      }
      expect(r.road.widthM).toBeGreaterThan(0);
      expect(r.station.distanceM).toBeGreaterThanOrEqual(0);
    }
  });

  it("gives a walk time only for stations within 2 km", () => {
    const d = parseOpenLand(baked);
    const walk = d.results.filter((r) => r.station.walkMin !== undefined);
    expect(walk.length).toBeGreaterThan(50);
    for (const r of walk) {
      expect(r.station.distanceM).toBeLessThanOrEqual(2000);
      // distanceM is rounded to 10 m, the walk time is not.
      expect(Math.abs(r.station.walkMin! - (r.station.distanceM * 1.3) / 80)).toBeLessThanOrEqual(1);
    }
  });

  it("is small enough to load on demand", () => {
    expect(JSON.stringify(baked).length).toBeLessThan(300_000);
  });

  it("rejects a file of the wrong shape", () => {
    expect(() => parseOpenLand({ results: [{ id: "x" }] })).toThrow();
    expect(() => parseOpenLand(null)).toThrow();
  });
});
