import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { PRESETS } from "@/lib/presets";
import type { EngineResult } from "@/lib/types";

type Ok = Extract<EngineResult, { ok: true }>;

function run(id: string): Ok {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`no preset ${id}`);
  const r = computeFeasibility(p.input);
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

describe("presets", () => {
  it("every preset computes without errors, with two designs and a named road", () => {
    expect(PRESETS.length).toBe(7);
    for (const p of PRESETS) {
      const r = computeFeasibility(p.input);
      expect(r.ok, p.id).toBe(true);
      if (r.ok) expect(r.designs.length).toBe(2);
      for (const road of p.input.roads) expect(road.edgeIndex).toBeLessThan(p.input.ring.length);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.description).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it("1 rai on a wide road: about 1,600 sqm, high-rise allowed, the tower reaches FAR 6", () => {
    const r = run("wide-road");
    expect(Math.abs(r.metrics.plotAreaSqm - 1600)).toBeLessThanOrEqual(5);
    expect(r.metrics.regimeAvailable["high-rise"]).toBe(true);
    const tower = r.designs.find((d) => d.id === "tower-podium")!;
    expect(tower.totalFloorAreaSqm).toBeGreaterThan(0.98 * r.metrics.maxFloorAreaSqm);
    expect(tower.passes).toBe(true);
  });

  it("narrow soi, 8 m: no high-rise, everything under 23 m", () => {
    const r = run("narrow-soi");
    expect(r.metrics.regimeAvailable["high-rise"]).toBe(false);
    expect(r.metrics.maxHeightM).toBeLessThan(23);
    for (const d of r.designs) expect(d.heightM).toBeLessThan(23);
  });

  it("L-shaped and trapezoid plots give passing designs", () => {
    for (const id of ["l-shape", "trapezoid"]) {
      const r = run(id);
      for (const d of r.designs) expect(d.passes, `${id} ${d.id}`).toBe(true);
    }
  });

  it("corner plot: the two-roads rule applies", () => {
    const r = run("corner");
    expect(r.rules.find((x) => x.ruleId === "corner-plot")!.valueText).toMatch(/^Applies/);
  });

  it("tiny plot: designs fail with a clear reason", () => {
    const r = run("tiny");
    for (const d of r.designs) {
      expect(d.passes).toBe(false);
      expect(d.failReason).toMatch(/no floor fits/i);
    }
  });

  it("office on a 12 m road: capped at 2,000 sqm", () => {
    const r = run("office-12m");
    expect(r.metrics.maxFloorAreaSqm).toBe(2000);
    for (const d of r.designs) expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(2000);
  });
});
