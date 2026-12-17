import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { DEFAULT_UNIT_MIX, unitsFor } from "@/lib/design/units";
import type { EngineResult, PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function run(extra: Partial<PlotInput> = {}): Ok {
  const r = computeFeasibility(input(SQ40, [road(0, 30)], extra));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

const tower = (r: Ok) => r.designs.find((d) => d.id === "tower-podium")!;

describe("sellable area and unit mix", () => {
  it("default mix is 30/50/20 of studio 28, 1-bed 35 and 2-bed 60 sqm", () => {
    expect(DEFAULT_UNIT_MIX).toEqual([
      { type: "studio", sizeSqm: 28, share: 0.3 },
      { type: "1-bed", sizeSqm: 35, share: 0.5 },
      { type: "2-bed", sizeSqm: 60, share: 0.2 },
    ]);
  });

  it("splits 9,599 sqm at 75% into 189 units: 57 studios, 94 1-beds, 38 2-beds", () => {
    // sellable 7,199 sqm; average unit 37.9 sqm; 189 units by largest remainder
    const u = unitsFor(9599, 0.75, 35, DEFAULT_UNIT_MIX);
    expect(u.sellableSqm).toBe(7199);
    expect(u.units).toBe(189);
    expect(u.mix!.map((m) => m.count)).toEqual([57, 94, 38]);
    expect(u.mix!.reduce((s, m) => s + m.count * m.sizeSqm, 0)).toBeLessThanOrEqual(7199);
    expect(u.parkingUnits).toBe(38);
  });

  it("the default mix drives units, parking and EIA in each design", () => {
    const d = tower(run());
    expect(d.totalFloorAreaSqm).toBe(9599);
    expect(d.sellableSqm).toBe(7199);
    expect(d.units).toBe(189);
    expect(d.unitMix!.map((m) => m.count)).toEqual([57, 94, 38]);
    // 38 two-bed units need 38 spaces, but the large-building rule needs ceil(9,599 / 120) = 80
    expect(d.parkingSpaces).toBe(80);
    const unitRow = d.checks.find((c) => c.ruleId === "parking")!;
    expect(unitRow.actual).toMatch(/38 spaces for 38 units of 60 sqm or more/);
    expect(d.checks.find((c) => c.ruleId === "eia")!.actual).toMatch(/189 units/);
  });

  it("a mix of only 2-bed units needs a space for every unit", () => {
    const d = tower(run({ unitMix: [{ type: "2-bed", sizeSqm: 60, share: 1 }] }));
    expect(d.units).toBe(Math.floor(7199 / 60));
    expect(d.parkingSpaces).toBe(119);
  });

  it("with only an average unit size and no mix, keeps one unit size", () => {
    const d = tower(run({ assumptions: { avgUnitSqm: 35 } }));
    expect(d.units).toBe(Math.floor((9599 * 0.75) / 35));
    expect(d.unitMix).toBeUndefined();
    expect(d.sellableSqm).toBe(7199);
  });

  it("offices get sellable area but no unit mix", () => {
    const r = computeFeasibility(input(SQ40, [road(0, 30)], { buildingType: "office" }));
    if (!r.ok) throw new Error("engine failed");
    for (const d of r.designs) {
      expect(d.unitMix).toBeUndefined();
      expect(d.units).toBe(0);
      expect(d.sellableSqm).toBe(Math.round(d.totalFloorAreaSqm * 0.75));
    }
  });

  it("an unusable mix falls back to the default and says so", () => {
    const r = run({ unitMix: [{ type: "studio", sizeSqm: 0, share: 1 }] });
    expect(tower(r).unitMix!.map((m) => m.type)).toEqual(["studio", "1-bed", "2-bed"]);
    expect(r.warnings.join(" ")).toMatch(/unit mix/i);
  });

  it("shares that do not add up to 1 are scaled", () => {
    const u = unitsFor(9599, 0.75, 35, [
      { type: "studio", sizeSqm: 28, share: 3 },
      { type: "1-bed", sizeSqm: 35, share: 5 },
      { type: "2-bed", sizeSqm: 60, share: 2 },
    ]);
    expect(u.units).toBe(189);
  });
});
