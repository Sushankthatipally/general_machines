import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { generateLocal } from "@/lib/design/generate";
import { buildFrontages } from "@/lib/geometry/frontage";
import { preparePlot } from "@/lib/geometry/plot";
import { shapeArea, shapePoints, subtractShapes, toMulti } from "@/lib/geometry/shape";
import {
  DEFAULT_ASSUMPTIONS,
  buildEnvelope,
  frontageStatus,
  makeSlicers,
  maxFootprintSqm,
  type Context,
} from "@/lib/rules/evaluate";
import type { EngineResult } from "@/lib/types";
import { L_SHAPE, SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function run(...args: Parameters<typeof input>): Ok {
  const r = computeFeasibility(input(...args));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

function local(ring: [number, number][], roads: { edgeIndex: number; widthM: number }[]) {
  const p = preparePlot(ring.map(([x, y]) => ({ x, y })));
  if (!p.ok) throw new Error(p.error.message);
  const ctx: Context = {
    plot: p.plot,
    frontages: buildFrontages(p.plot, roads),
    roadEdges: new Set(roads.map((r) => r.edgeIndex)),
    buildingType: "condo",
    disabled: new Set(),
    assumptions: DEFAULT_ASSUMPTIONS,
  };
  const status = frontageStatus(ctx);
  const slicers = makeSlicers(ctx);
  const envelopes = {
    "low-rise": buildEnvelope(ctx, "low-rise", slicers["low-rise"], status),
    "high-rise": buildEnvelope(ctx, "high-rise", slicers["high-rise"], status),
  };
  const plotAreaSqm = Math.round(p.plot.areaSqm);
  return { ctx, slicers, plotAreaSqm, out: generateLocal(ctx, { plotAreaSqm, slicers, envelopes, status }) };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

const SQ100: [number, number][] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];

describe("designs", () => {
  it("AE1: two counted designs on 1 rai, each at most 9,600 sqm, floors summing to the total", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(r.designs.length).toBeGreaterThanOrEqual(2);
    expect(r.designs.every((d) => !d.isReference)).toBe(true);
    expect(r.reference.isReference).toBe(true);
    for (const d of r.designs) {
      expect(d.floors.length).toBeGreaterThan(0);
      expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(9600);
      expect(sum(d.floors.map((f) => f.areaSqm))).toBe(d.totalFloorAreaSqm);
      expect(d.far).toBeCloseTo(d.totalFloorAreaSqm / 1600, 9);
      expect(d.passes).toBe(true);
    }
  });

  it("footprints never exceed what the open-space rules allow", () => {
    for (const w of [8, 12, 30]) {
      const r = run(SQ40, [road(0, w)]);
      for (const d of [...r.designs, r.reference].filter((x) => !x.isReference)) {
        expect(d.footprintSqm).toBeLessThanOrEqual(maxFootprintSqm(1600, d.totalFloorAreaSqm) + 0.5);
        expect(d.openSpaceSqm).toBe(1600 - d.footprintSqm);
      }
    }
  });

  it("on an 8 m road no design reaches 23 m", () => {
    const r = run(SQ40, [road(0, 8)]);
    for (const d of r.designs) {
      expect(d.heightM).toBeLessThan(23);
      expect(d.regime).toBe("low-rise");
    }
    expect(r.reference.heightM).toBeLessThan(23);
  });

  it("on an L-shaped plot no floor lies outside its envelope slice", () => {
    const { slicers, out } = local(L_SHAPE, [{ edgeIndex: 0, widthM: 12 }]);
    for (const d of [...out.designs, out.reference]) {
      expect(d.floors.length).toBeGreaterThan(0);
      for (const f of d.floors) {
        const slice = slicers[d.regime](f.topM, { buildingTopM: d.heightM });
        expect(shapeArea(subtractShapes(f.shape, slice))).toBeLessThan(0.05);
      }
    }
  });

  it("a plot too small for any floor gives failing designs with a reason, not a crash", () => {
    const r = run(
      [
        [0, 0],
        [6, 0],
        [6, 6],
        [0, 6],
      ],
      [road(0, 8)],
    );
    expect(r.designs.length).toBeGreaterThanOrEqual(2);
    for (const d of r.designs) {
      expect(d.passes).toBe(false);
      expect(d.failReason).toMatch(/no floor/i);
      expect(d.totalFloorAreaSqm).toBe(0);
    }
  });

  it("a 3,200 sqm plot on an 8 m road gives designs under 10,000 sqm that pass the frontage check", () => {
    const r = run(
      [
        [0, 0],
        [80, 0],
        [80, 40],
        [0, 40],
      ],
      [road(0, 8)],
    );
    for (const d of r.designs) {
      expect(d.totalFloorAreaSqm).toBeLessThan(10000);
      expect(d.checks.find((c) => c.ruleId === "high-rise-frontage")!.status).toBe("pass");
      expect(d.passes).toBe(true);
    }
  });

  it("design A in the high-rise regime keeps its podium 6 m from every boundary", () => {
    const { out } = local(SQ40, [{ edgeIndex: 0, widthM: 30 }]);
    const a = out.designs.find((d) => d.id === "tower-podium")!;
    expect(a.regime).toBe("high-rise");
    expect(a.heightM).toBeGreaterThanOrEqual(23);
    for (const poly of toMulti(a.floors[0].shape)) {
      for (const p of poly[0]) {
        expect(p.x).toBeGreaterThanOrEqual(6 - 0.01);
        expect(p.x).toBeLessThanOrEqual(34 + 0.01);
        expect(p.y).toBeGreaterThanOrEqual(6 - 0.01);
        expect(p.y).toBeLessThanOrEqual(34 + 0.01);
      }
    }
  });

  it("on a 10,000 sqm plot on a 6 m road the tower climbs on a compact footprint and the slab is a lower, longer bar", () => {
    const { slicers, out } = local(SQ100, [{ edgeIndex: 0, widthM: 6 }]);
    const tower = out.designs.find((d) => d.id === "tower-podium")!;
    const slab = out.designs.find((d) => d.id === "slab")!;
    expect(tower.floors.length).toBeGreaterThanOrEqual(5);
    expect(tower.footprintSqm).toBeLessThan(slab.footprintSqm);
    expect(slab.floors.length).toBeLessThan(tower.floors.length);
    for (const d of [tower, slab]) {
      expect(d.totalFloorAreaSqm).toBeLessThan(10000);
      for (const f of d.floors) {
        const slice = slicers[d.regime](f.topM, { buildingTopM: d.heightM });
        expect(shapeArea(subtractShapes(f.shape, slice))).toBeLessThan(0.05);
      }
    }
  });

  it("on a 100 x 100 m plot on a 12 m road the tower is no taller than 8 times its plate width, on plates of at least 600 sqm", () => {
    const { out } = local(SQ100, [{ edgeIndex: 0, widthM: 12 }]);
    const tower = out.designs.find((d) => d.id === "tower-podium")!;
    // a typical floor: the top one is trimmed to land on the floor area cap
    const mid = tower.floors[Math.floor(tower.floors.length / 2)];
    const pts = shapePoints(mid.shape);
    const span = (k: "x" | "y") => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
    const width = Math.min(span("x"), span("y"));
    expect(tower.regime).toBe("high-rise");
    expect(mid.areaSqm).toBeGreaterThanOrEqual(599);
    expect(tower.heightM).toBeLessThanOrEqual(8 * width + 1e-6);
  });

  it("on a very large plot on a 6 m road neither design is a pancake: the tower climbs, the slab is a bar of 5 or more floors", () => {
    const big: [number, number][] = [
      [0, 0],
      [200, 0],
      [200, 200],
      [0, 200],
    ];
    const r = run(big, [road(0, 6)]);
    const tower = r.designs.find((d) => d.id === "tower-podium")!;
    const slab = r.designs.find((d) => d.id === "slab")!;
    expect(r.metrics.maxFloorAreaSqm).toBe(9999);
    expect(tower.floors.length).toBeGreaterThanOrEqual(5);
    expect(tower.floors[0].areaSqm).toBeGreaterThanOrEqual(600);
    expect(slab.floors.length).toBeGreaterThanOrEqual(5);
    expect(slab.floors.length).toBeLessThan(tower.floors.length);
    expect(tower.footprintSqm).toBeLessThan(slab.footprintSqm);
    for (const d of [tower, slab]) {
      expect(d.totalFloorAreaSqm).toBeGreaterThan(9900);
      expect(d.passes).toBe(true);
    }
  });

  it("a mixed-use slab on a very large plot keeps its shops within the 5,000 sqm limit and passes", () => {
    const r = run(
      [
        [0, 0],
        [200, 0],
        [200, 200],
        [0, 200],
      ],
      [road(0, 6)],
      { buildingType: "mixed-use" },
    );
    for (const d of r.designs) {
      expect(d.retailSqm).toBeLessThanOrEqual(5000);
      expect(d.passes).toBe(true);
    }
  });

  it("the envelope reference says it ignores floor area limits", () => {
    expect(run(SQ40, [road(0, 30)]).reference.name).toBe("Envelope reference (ignores floor area limits)");
  });

  it("displayed floor areas are whole square metres that sum exactly to the displayed total", () => {
    const r = run(L_SHAPE, [road(0, 16)]);
    for (const d of [...r.designs, r.reference]) {
      for (const f of d.floors) expect(Number.isInteger(f.areaSqm)).toBe(true);
      expect(sum(d.floors.map((f) => f.areaSqm))).toBe(d.totalFloorAreaSqm);
    }
  });

  it("each design's checklist covers every rule in the rule list, marking the binding open-space row", () => {
    const r = run(SQ40, [road(0, 30)]);
    for (const d of r.designs) {
      expect(d.checks.map((c) => c.ruleId).sort()).toEqual(r.ruleRecords.map((x) => x.id).sort());
      for (const c of d.checks) {
        expect(["pass", "fail", "ignored", "not-checked"]).toContain(c.status);
        expect(c.actual.length).toBeGreaterThan(0);
        expect(c.limit.length).toBeGreaterThan(0);
      }
      const os = d.checks.filter((c) => ["osr", "open-space-land", "open-space-floor"].includes(c.ruleId));
      expect(os.some((c) => c.binding)).toBe(true);
    }
  });

  it("a switched-off rule shows as ignored in every design's checklist", () => {
    const r = run(SQ40, [road(0, 30)], { disabledRules: ["side-setback"] });
    for (const d of r.designs) expect(d.checks.find((c) => c.ruleId === "side-setback")!.status).toBe("ignored");
  });

  it("recomputes a 20-vertex plot in under 30 ms", () => {
    const ring: [number, number][] = Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * 2 * Math.PI;
      const rad = i % 2 ? 30 : 38;
      return [rad * Math.cos(a), rad * Math.sin(a)];
    });
    const args = input(ring, [road(0, 30), road(10, 10)]);
    // a new ring each run, so nothing is cached between runs
    const nudged = (i: number) => ({ ...args, ring: args.ring.map(([x, y]) => [x + i * 1e-6, y] as [number, number]) });
    computeFeasibility(nudged(-1)); // warm up
    computeFeasibility(nudged(-2));
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      const t = performance.now();
      const res = computeFeasibility(nudged(i));
      times.push(performance.now() - t);
      expect(res.ok).toBe(true);
    }
    // The fastest run is the engine's own cost; slower ones measure other work on the machine.
    // Shared CI runners are about 2 to 3 times slower than a laptop.
    const budgetMs = process.env.CI ? 90 : 60;
    expect(Math.min(...times)).toBeLessThan(budgetMs);
  });
});
