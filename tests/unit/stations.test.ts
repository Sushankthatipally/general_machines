import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { explainLimits } from "@/lib/explain";
import { STATIONS } from "@/lib/rules/stations";
import { suggestUses } from "@/lib/suggest";
import { nearestStation } from "@/lib/rules/evaluate";
import type { BuildingTypeId, EngineResult, LngLat } from "@/lib/types";
import { inputAt, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

// BTS Asok
const ASOK: LngLat = [100.560545, 13.736868];
/** A 40 x 40 m plot whose centre is dx metres east of Asok, facing a road on its south edge. */
const plotEast = (dx: number, type: BuildingTypeId, w = 12) =>
  inputAt(
    ASOK,
    [
      [dx - 20, -20],
      [dx + 20, -20],
      [dx + 20, 20],
      [dx - 20, 20],
    ],
    [road(0, w)],
    { buildingType: type },
  );
function run(dx: number, type: BuildingTypeId, w = 12): Ok {
  const r = computeFeasibility(plotEast(dx, type, w));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}
const rule = (r: Ok, id: string) => r.rules.find((x) => x.ruleId === id)!;
const check = (r: Ok, id: string) => r.designs[0].checks.find((c) => c.ruleId === id)!;

describe("stations", () => {
  it("the station table matches public/data/stations.geojson", () => {
    const geo = JSON.parse(readFileSync("public/data/stations.geojson", "utf8")) as {
      features: { properties: { network: string; name: string }; geometry: { coordinates: [number, number] } }[];
    };
    expect(STATIONS.map(([network, name, lng, lat]) => ({ network, name, lng, lat }))).toEqual(
      geo.features.map((f) => ({ network: f.properties.network, name: f.properties.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })),
    );
  });

  it("finds the nearest station and its distance", () => {
    const s = nearestStation(ASOK);
    expect(s.distanceM).toBeLessThan(150);
    const far = nearestStation([100.56 + 0.01, 13.736868]);
    expect(far.distanceM).toBeGreaterThan(500);
  });

  it("clause 15 (8): a hotel within 500 m of a station may have over 50 rooms on a 12 m road", () => {
    const near = run(300, "hotel");
    expect(near.metrics.maxFloorAreaSqm).toBe(9600);
    expect(near.metrics.maxFloorAreaRuleId).toBe("far");
    expect(near.designs[0].rooms).toBeGreaterThan(50);
    expect(check(near, "hotel-rooms").status).toBe("pass");
    expect(rule(near, "hotel-rooms").valueText).toMatch(/^Over 50 rooms allowed: within 500 m of .+ \(\d+ m\)$/);
  });

  it("a hotel 700 m from a station on a 12 m road stays at 50 rooms, and the reason names the station", () => {
    const far = run(1000, "hotel");
    expect(far.metrics.maxFloorAreaSqm).toBe(2509);
    expect(far.metrics.maxFloorAreaReason).toMatch(
      /^Over 50 rooms needs a 16 m road or a station within 500 m; this road is 12\.0 m and the nearest station, .+, is \d+ m away, so 50 rooms at most\.$/,
    );
    expect(far.designs[0].rooms).toBe(50);
  });

  it("clause 15 (12): an office within 500 m of a station may reach 10,000 sqm on any road, so FAR binds on 1 rai", () => {
    const near = run(300, "office");
    expect(near.metrics.maxFloorAreaSqm).toBe(9600);
    expect(near.metrics.maxFloorAreaRuleId).toBe("far");
    expect(check(near, "office-floor-area").status).toBe("pass");
    expect(check(near, "office-station").status).toBe("pass");
    expect(rule(near, "office-station").valueText).toMatch(/^Within 500 m of .+ \(\d+ m\): up to 10,000 sqm$/);
    const far = run(1000, "office");
    expect(far.metrics.maxFloorAreaSqm).toBe(2000);
    expect(check(far, "office-station").status).toBe("pass");
    expect(check(far, "office-station").actual).toMatch(/^Nearest station .+ is \d+ m away$/);
  });

  it("clause 15 (11): mixed-use shops have no size limit within 500 m of a station", () => {
    const near = run(300, "mixed-use", 6);
    expect(check(near, "commerce-floor-area").limit).toMatch(/^No limit within 500 m of /);
    const ex = explainLimits(near, plotEast(300, "mixed-use", 6)).find((e) => e.ruleId === "commerce-floor-area");
    expect(ex!.text).toMatch(/with no shop size limit within 500 m of /);
  });

  it("suggestions say when a station unlocks a hotel or office, and what then limits it", () => {
    // 40 x 40 m plot about 90 m from BTS Saphan Khwai
    const at = (w: number) =>
      suggestUses(
        inputAt(
          [100.5498, 13.7937],
          [
            [60, -20],
            [100, -20],
            [100, 20],
            [60, 20],
          ],
          [road(0, w)],
        ),
      );
    const wide = at(12);
    const hotel = wide.find((x) => x.buildingType === "hotel")!;
    expect(hotel.count).toBeGreaterThan(50);
    expect(hotel.reason).toBe("Hotel: over 50 rooms allowed within 500 m of Saphan Khwai (90 m). FAR 6 on 1,600 sqm of land.");
    expect(wide.find((x) => x.buildingType === "office")!.reason).toBe(
      "Office: up to 10,000 sqm allowed within 500 m of Saphan Khwai (90 m). FAR 6 on 1,600 sqm of land.",
    );
    expect(wide.find((x) => x.buildingType === "mixed-use")!.reason).toBe(
      "Shops with condo above: no shop size limit within 500 m of Saphan Khwai (90 m). FAR 6 on 1,600 sqm of land.",
    );
    expect(wide.find((x) => x.buildingType === "condo")!.reason).toBe("Condo: FAR 6 on 1,600 sqm of land.");

    // on an 8 m road no high-rise is allowed, so height, not FAR, stops every type
    const narrow = at(8);
    expect(narrow.find((x) => x.buildingType === "hotel")!.reason).toBe(
      "Hotel: over 50 rooms allowed within 500 m of Saphan Khwai (90 m). Tower stops at 19.8 m (6 floors, 6,720 sqm). Another floor would reach 23 m and make it a high-rise.",
    );
    expect(narrow.find((x) => x.buildingType === "condo")!.reason).toBe(
      "Condo: tower stops at 22.4 m (7 floors, 7,840 sqm). Another floor would reach 23 m and make it a high-rise.",
    );
  });
});
