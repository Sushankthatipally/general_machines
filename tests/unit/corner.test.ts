import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { buildFrontages } from "@/lib/geometry/frontage";
import { preparePlot } from "@/lib/geometry/plot";
import { shapeArea } from "@/lib/geometry/shape";
import { DEFAULT_ASSUMPTIONS, cornerRelief, makeSlicers, type Context } from "@/lib/rules/evaluate";
import type { EngineResult, RuleId } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function ctxFor(ring: [number, number][], roads: { edgeIndex: number; widthM: number }[], disabled: RuleId[] = []): Context {
  const p = preparePlot(ring.map(([x, y]) => ({ x, y })));
  if (!p.ok) throw new Error(p.error.message);
  return {
    plot: p.plot,
    frontages: buildFrontages(p.plot, roads),
    roadEdges: new Set(roads.map((r) => r.edgeIndex)),
    buildingType: "condo",
    disabled: new Set(disabled),
    assumptions: DEFAULT_ASSUMPTIONS,
  };
}

function run(...args: Parameters<typeof input>): Ok {
  const r = computeFeasibility(input(...args));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

// 40 x 40 plot: 30 m road along the bottom (edge 0), 4 m soi along the right side (edge 1).
const corner = [road(0, 30), road(1, 4)];

describe("corner plots (MR55 clauses 45 and 46)", () => {
  it("a 4 m soi beside a 30 m road uses the 30 m road's height plane, so the tower is not capped by the soi", () => {
    const ctx = ctxFor(SQ40, [
      { edgeIndex: 0, widthM: 30 },
      { edgeIndex: 1, widthM: 4 },
    ]);
    expect(cornerRelief(ctx).applies).toBe(true);
    const hr = makeSlicers(ctx)["high-rise"];
    // 6 m ring on every side; the soi's own plane (h/2 - 4 = 26 m at 60 m) is replaced
    expect(shapeArea(hr(60))).toBeCloseTo(28 * 28, 0);
  });

  it("switching the corner rule off brings back the soi's height plane", () => {
    const ctx = ctxFor(
      SQ40,
      [
        { edgeIndex: 0, widthM: 30 },
        { edgeIndex: 1, widthM: 4 },
      ],
      ["corner-plot"],
    );
    const hr = makeSlicers(ctx)["high-rise"];
    // at 60 m the soi band is 26 m deep: x from 6 to 14, y from 6 to 34
    expect(shapeArea(hr(60))).toBeCloseTo(8 * 28, 0);
  });

  it("both front setbacks still apply", () => {
    const ctx = ctxFor(SQ40, [
      { edgeIndex: 0, widthM: 30 },
      { edgeIndex: 1, widthM: 4 },
    ]);
    const lr = makeSlicers(ctx)["low-rise"];
    // 1-storey building: 2 m from the 30 m road, 6 - 2 = 4 m from the soi, 2 m elsewhere
    expect(shapeArea(lr(3, { buildingTopM: 3 }))).toBeCloseTo((40 - 2 - 4) * (40 - 2 - 2), 0);
  });

  it("past 60 m from the wider road the narrow road's own plane applies again", () => {
    // wide road along the bottom, 50 m soi on the right, an arm reaching 80 m back
    const ring: [number, number][] = [
      [0, 0],
      [40, 0],
      [40, 50],
      [20, 50],
      [20, 80],
      [0, 80],
    ];
    const off: RuleId[] = ["high-rise-clearance", "clear-space", "front-setback"];
    const roads = [
      { edgeIndex: 0, widthM: 30 },
      { edgeIndex: 1, widthM: 4 },
    ];
    const relaxed = makeSlicers(ctxFor(ring, roads, off))["high-rise"];
    // at 60 m the soi plane cuts x > 14, but only where y > 60: 6 x 20 = 120 sqm off 2,600
    expect(shapeArea(relaxed(60))).toBeCloseTo(2600 - 120, 0);
    const strict = makeSlicers(ctxFor(ring, roads, [...off, "corner-plot"]))["high-rise"];
    expect(shapeArea(strict(60))).toBeCloseTo(2600 - 26 * 50 - 6 * 30, 0);
  });

  it("does not apply when the frontage on the wider road is over 60 m", () => {
    const ctx = ctxFor(
      [
        [0, 0],
        [70, 0],
        [70, 40],
        [0, 40],
      ],
      [
        { edgeIndex: 0, widthM: 30 },
        { edgeIndex: 1, widthM: 4 },
      ],
    );
    const relief = cornerRelief(ctx);
    expect(relief.applies).toBe(false);
    expect(relief.reason).toMatch(/60 m/);
  });

  it("does not apply when the side along the narrower road is over 60 m", () => {
    const ctx = ctxFor(
      [
        [0, 0],
        [40, 0],
        [40, 70],
        [0, 70],
      ],
      [
        { edgeIndex: 0, widthM: 30 },
        { edgeIndex: 1, widthM: 4 },
      ],
    );
    expect(cornerRelief(ctx).applies).toBe(false);
  });

  it("does not apply to two roads of the same width", () => {
    expect(cornerRelief(ctxFor(SQ40, [{ edgeIndex: 0, widthM: 12 }, { edgeIndex: 1, widthM: 12 }])).applies).toBe(false);
  });

  it("end to end: the corner tower reaches FAR on 1 rai, and the rule list says why", () => {
    const r = run(SQ40, corner);
    const rule = r.rules.find((x) => x.ruleId === "corner-plot")!;
    expect(rule.status).toBe("info");
    expect(rule.valueText).toMatch(/30\.0 m road/);
    const tower = r.designs.find((d) => d.id === "tower-podium")!;
    expect(tower.regime).toBe("high-rise");
    expect(tower.totalFloorAreaSqm).toBeGreaterThan(9500);
    expect(tower.passes).toBe(true);
    const strict = run(SQ40, corner, { disabledRules: ["corner-plot"] });
    expect(strict.designs.find((d) => d.id === "tower-podium")!.totalFloorAreaSqm).toBeLessThan(tower.totalFloorAreaSqm);
    expect(r.ruleRecords.find((x) => x.id === "corner-plot")!.confidence).toBe("secondary");
  });

  it("a single road edge says the corner rule does not apply", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(r.rules.find((x) => x.ruleId === "corner-plot")!.valueText).toMatch(/one road/i);
  });
});
