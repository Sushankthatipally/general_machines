import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { suggestUses } from "@/lib/suggest";
import type { BuildingTypeId, EngineResult, PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function run(type: BuildingTypeId, ring: [number, number][], w: number, extra: Partial<PlotInput> = {}): Ok {
  const r = computeFeasibility(input(ring, [road(0, w)], { buildingType: type, ...extra }));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

const SQ100: [number, number][] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
const ids = (r: Ok) => r.ruleRecords.map((x) => x.id);
const check = (r: Ok, i: number, id: string) => r.designs[i].checks.find((c) => c.ruleId === id)!;

describe("hotel", () => {
  it("on a 12 m road is capped at 50 rooms: 2,509 sqm is the most that holds 50 rooms of 32 sqm at 65% net", () => {
    const r = run("hotel", SQ40, 12);
    expect(r.metrics.maxFloorAreaSqm).toBe(2509);
    expect(r.metrics.maxFloorAreaRuleId).toBe("hotel-rooms");
    expect(r.metrics.maxFloorAreaReason).toBe("Over 50 rooms needs a 16 m road; this road is 12.0 m, so 50 rooms at most.");
    expect(r.rules.find((x) => x.ruleId === "hotel-rooms")!.valueText).toBe("Up to 50 rooms (2,509 sqm) on a 12.0 m road");
    for (let i = 0; i < r.designs.length; i++) {
      const d = r.designs[i];
      expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(2509);
      expect(d.rooms).toBeLessThanOrEqual(50);
      expect(d.units).toBe(0);
      expect(check(r, i, "hotel-rooms").status).toBe("pass");
      for (const f of d.floors) expect(f.topM - f.baseM).toBeCloseTo(3.3, 6);
    }
    // 2,509 x 0.65 = 1,631 sqm of rooms = 50 rooms of 32 sqm; 2,510 sqm would round to 1,632 = 51 rooms
    expect(r.designs[0].totalFloorAreaSqm).toBeGreaterThan(2462);
    expect(r.designs[0].rooms).toBe(50);
  });

  it("on a 16 m road may exceed 50 rooms: FAR binds, 9,600 sqm gives 195 rooms", () => {
    const r = run("hotel", SQ40, 16);
    expect(r.metrics.maxFloorAreaSqm).toBe(9600);
    expect(r.metrics.maxFloorAreaRuleId).toBe("far");
    const tower = r.designs[0];
    expect(tower.totalFloorAreaSqm).toBe(9600);
    expect(tower.rooms).toBe(195);
    expect(check(r, 0, "hotel-rooms").status).toBe("pass");
    expect(check(r, 0, "hotel-eia").status).toBe("not-checked");
  });

  it("uses the 30% open-space records and hotel parking and EIA checks, not the condo ones", () => {
    const r = run("hotel", SQ40, 16);
    expect(ids(r)).toEqual(expect.arrayContaining(["open-space-land", "open-space-floor", "hotel-rooms", "hotel-parking", "hotel-eia"]));
    for (const id of ["land-use", "parking", "eia", "office-floor-area", "open-space-land-office"]) expect(ids(r)).not.toContain(id);
    expect(r.metrics.requiredOpenSpaceSqm).toBe(480);
  });
});

describe("mixed-use", () => {
  it("puts shops on the bottom 2 floors and homes above, under the 5,000 sqm shop cap on a 6 m road", () => {
    const r = run("mixed-use", SQ100, 6);
    const d = r.designs[0];
    const shops = d.floors.filter((f) => f.use === "retail");
    expect(shops.map((f) => f.index)).toEqual([0, 1]);
    expect(d.retailSqm).toBe(shops[0].areaSqm + shops[1].areaSqm);
    expect(d.retailSqm).toBeLessThanOrEqual(5000);
    expect(check(r, 0, "commerce-floor-area").status).toBe("pass");
    expect(check(r, 0, "commerce-floor-area").limit).toBe("max 5,000 sqm on a 6.0 m road");
    // homes come from the floor area above the shops: 75% net at 37.9 sqm a home for the default mix
    expect(d.units).toBe(Math.floor(Math.round((d.totalFloorAreaSqm - d.retailSqm!) * 0.75) / 37.9));
    for (const f of d.floors) expect(f.topM - f.baseM).toBeCloseTo(3.4, 6);
  });

  it("follows condo rules for the whole building and has no shop limit on a 30 m road", () => {
    const r = run("mixed-use", SQ40, 30);
    expect(r.metrics.maxFloorAreaSqm).toBe(9600);
    expect(ids(r)).toEqual(expect.arrayContaining(["land-use", "open-space-land", "parking", "eia", "commerce-floor-area"]));
    expect(check(r, 0, "commerce-floor-area").limit).toBe("No limit on a 30.0 m road");
  });
});

describe("serviced apartment", () => {
  it("is housing under the building rules, with the hotel licence question as a check", () => {
    const r = run("serviced-apartment", SQ40, 12);
    const condo = run("condo", SQ40, 12);
    expect(r.metrics).toEqual(condo.metrics);
    expect(r.designs[0].units).toBe(condo.designs[0].units);
    expect(ids(r)).toContain("serviced-licence");
    const lic = check(r, 0, "serviced-licence");
    expect(lic.status).toBe("not-checked");
    expect(lic.note).toBe("With a hotel licence this would be over 50 rooms on a 12.0 m road, which needs 16 m.");
  });
});

describe("suggestUses", () => {
  it("ranks every type for 1 rai on a 12 m road, with the hotel and office limits in one line", () => {
    const s = suggestUses(input(SQ40, [road(0, 12)]));
    expect(s.map((x) => x.buildingType).sort()).toEqual(["condo", "hotel", "mixed-use", "office", "serviced-apartment"]);
    for (let i = 1; i < s.length; i++) {
      if (s[i].passes === s[i - 1].passes) expect(s[i].floorAreaSqm).toBeLessThanOrEqual(s[i - 1].floorAreaSqm);
    }
    const hotel = s.find((x) => x.buildingType === "hotel")!;
    expect(hotel.passes).toBe(true);
    expect(hotel.countLabel).toBe("rooms");
    expect(hotel.count).toBe(50);
    expect(hotel.limitRuleId).toBe("hotel-rooms");
    expect(hotel.reason).toBe("Hotel: over 50 rooms needs a 16 m road; this road is 12.0 m, so 50 rooms at most.");
    const office = s.find((x) => x.buildingType === "office")!;
    expect(office.floorAreaSqm).toBeLessThanOrEqual(2000);
    expect(office.countLabel).toBeNull();
    expect(office.reason).toBe("Office: up to 2,000 sqm on a 12.0 m road; more needs a 16 m road.");
    const condo = s.find((x) => x.buildingType === "condo")!;
    expect(condo.floorAreaSqm).toBeGreaterThan(9000);
    expect(condo.reason).toBe("Condo: FAR 6 on 1,600 sqm of land.");
    expect(s[s.length - 1].floorAreaSqm).toBeLessThanOrEqual(2509);
  });

  it("reports a type that fits nowhere as failing, with the reason", () => {
    const tiny: [number, number][] = [
      [0, 0],
      [6, 0],
      [6, 6],
      [0, 6],
    ];
    const s = suggestUses(input(tiny, [road(0, 8)]));
    for (const x of s) {
      expect(x.passes).toBe(false);
      expect(x.floorAreaSqm).toBe(0);
      expect(x.reason).toMatch(/^[A-Z][^:]+: no floor fits/);
    }
  });
});
