import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { officeCapSqm } from "@/lib/rules/y8";
import type { EngineResult } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function office(ring: [number, number][], roads: ReturnType<typeof road>[]): Ok {
  const r = computeFeasibility(input(ring, roads, { buildingType: "office" }));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

const rect = (w: number, h: number): [number, number][] => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h],
];
const check = (r: Ok, design: number, id: string) => r.designs[design].checks.find((c) => c.ruleId === id)!;

describe("office in ya-8", () => {
  it("caps office floor area by the road it faces (clause 15 (12))", () => {
    expect(officeCapSqm(8)).toBe(1000);
    expect(officeCapSqm(11.9)).toBe(1000);
    expect(officeCapSqm(12)).toBe(2000);
    expect(officeCapSqm(15.9)).toBe(2000);
    expect(officeCapSqm(16)).toBe(5000);
    expect(officeCapSqm(29.9)).toBe(5000);
    expect(officeCapSqm(30)).toBe(10000);
    expect(officeCapSqm(80)).toBe(10000);
  });

  it("1 rai on a 30 m road: max 9,600 sqm by FAR, open space 480 sqm (5% of floor area binds over 10% of land)", () => {
    const r = office(SQ40, [road(0, 30)]);
    expect(r.metrics.maxFloorAreaSqm).toBe(9600);
    expect(r.metrics.requiredOpenSpaceSqm).toBe(480);
    expect(r.metrics.requiredPermeableSqm).toBe(240);
    for (const d of r.designs) {
      expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(9600);
      expect(d.passes).toBe(true);
      for (const f of d.floors) expect(f.topM - f.baseM).toBeCloseTo(3.6, 6);
      expect(d.units).toBe(0);
    }
  });

  it("3,200 sqm on a 12 m road: every office design stays within 2,000 sqm", () => {
    const r = office(rect(80, 40), [road(0, 12)]);
    expect(r.metrics.maxFloorAreaSqm).toBe(2000);
    expect(r.metrics.maxFloorAreaRuleId).toBe("office-floor-area");
    expect(r.metrics.maxFloorAreaReason).toMatch(/12\.0 m road/);
    for (let i = 0; i < r.designs.length; i++) {
      expect(r.designs[i].totalFloorAreaSqm).toBeLessThanOrEqual(2000);
      expect(r.designs[i].totalFloorAreaSqm).toBeGreaterThan(1000);
      expect(check(r, i, "office-floor-area").status).toBe("pass");
      expect(check(r, i, "office-station").status).toBe("not-checked");
      expect(check(r, i, "office-floor-area").note).toMatch(/station/);
    }
    // 2,000 sqm fits under 23 m, so no design pays for the high-rise 6 m ring
    for (const d of r.designs) expect(d.regime).toBe("low-rise");
  });

  it("an 8 m road allows 1,000 sqm of office, a big plot on a 30 m road 10,000 sqm and no more", () => {
    for (const d of office(rect(80, 40), [road(0, 8)]).designs) expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(1000);
    const big = office(rect(80, 80), [road(0, 30)]);
    expect(big.metrics.maxFloorAreaSqm).toBe(10000);
    for (const d of big.designs) expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(10000);
  });

  it("office uses 10% open-space records and drops condo-only rules", () => {
    const r = office(SQ40, [road(0, 30)]);
    const ids = r.ruleRecords.map((x) => x.id);
    expect(ids).toContain("open-space-land-office");
    expect(ids).toContain("open-space-floor-office");
    expect(ids).toContain("parking-office");
    for (const id of ["land-use", "open-space-land", "parking", "parking-large", "eia"]) expect(ids).not.toContain(id);
    expect(check(r, 0, "open-space-land-office").limit).toBe("at least 160 sqm");
    expect(check(r, 0, "parking-office").status).toBe("not-checked");
    expect(r.rules.map((x) => x.ruleId).sort()).toEqual([...ids].sort());
    expect(r.warnings.join(" ")).not.toMatch(/Office rules are not in yet/);
  });

  it("office records quote the Gazette tiers and are verified", () => {
    const r = office(SQ40, [road(0, 30)]);
    const rec = r.ruleRecords.find((x) => x.id === "office-floor-area")!;
    expect(rec.confidence).toBe("verified");
    expect(rec.source.clause).toMatch(/15 \(12\)/);
    expect(rec.whatItDoes).toMatch(/เขตทางไม่น้อยกว่า/);
  });

  it("switching building type changes the outputs", () => {
    const condo = computeFeasibility(input(SQ40, [road(0, 12)]));
    const off = computeFeasibility(input(SQ40, [road(0, 12)], { buildingType: "office" }));
    if (!condo.ok || !off.ok) throw new Error("engine failed");
    expect(off.metrics.maxFloorAreaSqm).toBe(2000);
    expect(condo.metrics.maxFloorAreaSqm).toBe(9600);
    expect(off.designs[0].totalFloorAreaSqm).not.toBe(condo.designs[0].totalFloorAreaSqm);
  });
});
