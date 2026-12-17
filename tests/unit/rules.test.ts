import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { buildFrontages } from "@/lib/geometry/frontage";
import { preparePlot } from "@/lib/geometry/plot";
import { shapeArea } from "@/lib/geometry/shape";
import { DEFAULT_ASSUMPTIONS, makeSlicers, openSpaceNeeds, type Context } from "@/lib/rules/evaluate";
import { RULES, frontSetbackM } from "@/lib/rules/y8";
import type { EngineResult, RuleId } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function run(...args: Parameters<typeof input>): Ok {
  const r = computeFeasibility(input(...args));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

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

const rule = (r: Ok, id: string) => r.rules.find((x) => x.ruleId === id)!;

describe("ya-8 rules for a condo", () => {
  it("AE1: 1,600 sqm on a 30 m road gives 9,600 sqm max and at least 480 sqm open space, 240 permeable", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(r.metrics.plotAreaSqm).toBe(1600);
    expect(r.metrics.maxFloorAreaSqm).toBe(9600);
    expect(r.metrics.requiredOpenSpaceSqm).toBe(480);
    expect(r.metrics.requiredPermeableSqm).toBe(240);
    expect(rule(r, "far").valueText).toBe("max 9,600 sqm");
  });

  it("the headline floor area is the binding cap: under 10,000 sqm on a 6 m road, with FAR kept for reference", () => {
    const r = run(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      [road(0, 6)],
    );
    expect(r.metrics.maxFloorAreaSqm).toBe(9999);
    expect(r.metrics.farCapSqm).toBe(60000);
    expect(r.metrics.maxFloorAreaRuleId).toBe("high-rise-frontage");
    expect(r.metrics.maxFloorAreaReason).toMatch(/under 10,000 sqm/);
    expect(r.metrics.maxFloorAreaReason).toMatch(/6\.0 m/);
    for (const d of r.designs) expect(d.totalFloorAreaSqm).toBeLessThanOrEqual(r.metrics.maxFloorAreaSqm);
  });

  it("FAR is the binding cap on 1 rai on a 30 m road", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(r.metrics.maxFloorAreaSqm).toBe(9600);
    expect(r.metrics.farCapSqm).toBe(9600);
    expect(r.metrics.maxFloorAreaRuleId).toBe("far");
    expect(r.metrics.maxFloorAreaReason).toMatch(/FAR 6/);
  });

  it("a high-rise plot on a road under 18 m is capped at 30,000 sqm", () => {
    const r = run(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      [road(0, 12)],
    );
    expect(r.metrics.maxFloorAreaSqm).toBe(30000);
    expect(r.metrics.farCapSqm).toBe(60000);
    expect(r.metrics.maxFloorAreaRuleId).toBe("high-rise-frontage");
    expect(r.metrics.maxFloorAreaReason).toMatch(/18 m/);
  });

  it("AE2: an 8 m road rules out high-rise and the envelope stays under 23 m", () => {
    const r = run(SQ40, [road(0, 8)]);
    expect(r.metrics.regimeAvailable["high-rise"]).toBe(false);
    expect(r.envelopes["high-rise"].available).toBe(false);
    expect(r.envelopes["high-rise"].unavailableReason).toMatch(/10 m/);
    expect(rule(r, "high-rise-frontage").status).toBe("fail");
    expect(r.envelopes["low-rise"].maxHeightM).toBeLessThan(23);
    expect(r.metrics.maxHeightM).toBeLessThan(23);
  });

  it("a 6 m road gives a condo front setback of 6 m from the centreline, 3 m from the plot edge", () => {
    expect(frontSetbackM(6)).toBe(3);
    const ctx = ctxFor(SQ40, [{ edgeIndex: 0, widthM: 6 }]);
    const plate = makeSlicers(ctx)["low-rise"](1, { buildingTopM: 1 });
    // 2 m side setback on three sides, 3 m at the road
    expect(shapeArea(plate)).toBeCloseTo(36 * 35, 0);
    expect(rule(run(SQ40, [road(0, 6)]), "front-setback").valueText).toMatch(/^3\.0 m from the plot edge/);
  });

  it("a 15 m road gives a front setback of 1.5 m from the boundary", () => {
    expect(frontSetbackM(15)).toBe(1.5);
    expect(frontSetbackM(25)).toBe(2);
    expect(rule(run(SQ40, [road(0, 15)]), "front-setback").valueText).toMatch(/^1\.5 m/);
  });

  it("the road height rule on a 10 m road with the 6 m ring caps height at 32 m at the front line, higher further back", () => {
    const ctx = ctxFor(SQ40, [{ edgeIndex: 0, widthM: 10 }]);
    const hr = makeSlicers(ctx)["high-rise"];
    expect(shapeArea(hr(32))).toBeCloseTo(28 * 28, 0);
    // at 34 m the front line moves to 7 m from the road edge
    expect(shapeArea(hr(34))).toBeCloseTo(28 * 27, 0);
    // the back of the plate (34 m from the road edge) allows 2 x (34 + 10) = 88 m
    expect(shapeArea(hr(87))).toBeGreaterThan(0);
    expect(shapeArea(hr(88.5))).toBe(0);
  });

  it("switching off the side setback enlarges every slice and marks the rule ignored", () => {
    const on = run(SQ40, [road(0, 12)]);
    const off = run(SQ40, [road(0, 12)], { disabledRules: ["side-setback"] });
    expect(rule(off, "side-setback").status).toBe("ignored");
    const areaAt = (r: Ok, h: number) => {
      const s = r.envelopes["low-rise"].slices.filter((x) => x.heightM <= h).pop()!;
      return s.areaSqm;
    };
    for (const h of [0, 5, 10, 15, 20]) expect(areaAt(off, h)).toBeGreaterThan(areaAt(on, h));
  });

  it("a switched-off setback that the 6 m high-rise clearance overrides says it has no effect on the high-rise envelope", () => {
    for (const id of ["side-setback", "front-setback"]) {
      const r = run(SQ40, [road(0, 30)], { disabledRules: [id] });
      expect(rule(r, id).status).toBe("ignored");
      expect(rule(r, id).detail).toBe(
        "Switched off, but no effect on the high-rise envelope: the 6 m high-rise clearance is stricter. The low-rise envelope still changes.",
      );
    }
  });

  it("a switched-off rule with no effect on any envelope says so", () => {
    const r = run(SQ40, [road(0, 8)], { disabledRules: ["clear-space"] });
    expect(rule(r, "clear-space").status).toBe("ignored");
    expect(rule(r, "clear-space").detail).toBe("Switched off, but no effect here: other rules are stricter on every edge.");
  });

  it("a switched-off rule that changes the envelope is just ignored by you", () => {
    const r = run(SQ40, [road(0, 8)], { disabledRules: ["front-setback"] });
    expect(rule(r, "front-setback").detail).toBe("Ignored by you");
  });

  it("AE8: 40 x 40 on a 30 m road in the high-rise regime gives a 784 sqm ground slice", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(r.envelopes["high-rise"].available).toBe(true);
    expect(r.envelopes["high-rise"].slices[0].heightM).toBe(0);
    expect(r.envelopes["high-rise"].slices[0].areaSqm).toBe(784);
  });

  it("AE6: 8,000 sqm on 1 rai needs 480 sqm open space, the building-law row binding", () => {
    const needs = openSpaceNeeds(1600, 8000, 1100);
    expect(needs.requiredSqm).toBe(480);
    const row = (id: string) => needs.rows.find((r) => r.id === id)!;
    expect(row("osr").needSqm).toBe(400);
    expect(row("osr").binding).toBe(false);
    expect(row("open-space-land").binding).toBe(true);
    expect(row("open-space-floor").needSqm).toBe(330);
  });

  it("a 10 m road edge only 11 m long fails frontage, so high-rise is unavailable with that reason", () => {
    const r = run(
      [
        [0, 0],
        [11, 0],
        [30, 40],
        [-20, 40],
      ],
      [road(0, 10)],
    );
    expect(r.envelopes["high-rise"].available).toBe(false);
    expect(r.envelopes["high-rise"].unavailableReason).toMatch(/11\.0 m long.*12 m/);
  });

  it("with no road edge, road rules ask for input and high-rise is unavailable", () => {
    const r = run(SQ40, []);
    expect(rule(r, "front-setback").status).toBe("needs-input");
    expect(r.metrics.regimeAvailable["high-rise"]).toBe(false);
    expect(r.metrics.regimeAvailable["low-rise"]).toBe(true);
  });

  it("rejects a road edge that is not on the plot", () => {
    const r = computeFeasibility(input(SQ40, [road(7, 10)]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid-road-edge");
  });

  it("every rule record has a source clause and a confidence, and every result has a record", () => {
    for (const rec of RULES) {
      expect(rec.source.clause.length).toBeGreaterThan(0);
      expect(rec.source.document.length).toBeGreaterThan(0);
      expect(["verified", "secondary", "assumption"]).toContain(rec.confidence);
    }
    const r = run(SQ40, [road(0, 30)]);
    expect(r.rules.map((x) => x.ruleId).sort()).toEqual(r.ruleRecords.map((x) => x.id).sort());
  });

  it("only envelope rules can be switched off", () => {
    const r = run(SQ40, [road(0, 30)], { disabledRules: ["far", "front-setback"] });
    expect(rule(r, "far").status).not.toBe("ignored");
    expect(rule(r, "front-setback").status).toBe("ignored");
    for (const rec of RULES) expect(rec.toggleable).toBe(rec.kind === "envelope");
  });
});

describe("verified corrections", () => {
  it("only city plan clause 15 records are verified; building-law records are secondary", () => {
    const verified = RULES.filter((r) => r.confidence === "verified").map((r) => r.id).sort();
    expect(verified).toEqual(["commerce-floor-area", "far", "hotel-rooms", "land-use", "office-floor-area", "office-station", "osr", "permeable"]);
    for (const r of RULES) if (!verified.includes(r.id)) expect(r.confidence).toBe("secondary");
  });

  it("road link to another 10 m road is a manual check, never a pass", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(rule(r, "road-link").valueText).toMatch(/not checked from map data/i);
    const tower = r.designs.find((d) => d.heightM >= 23)!;
    expect(tower.checks.find((c) => c.ruleId === "road-link")!.status).toBe("not-checked");
  });

  it("EIA reads likely needed, check", () => {
    const r = run(SQ40, [road(0, 30)]);
    expect(rule(r, "eia").valueText).toMatch(/^Likely needed, check/);
    const c = r.designs[0].checks.find((x) => x.ruleId === "eia")!;
    expect(c.status).toBe("not-checked");
    expect(c.note).toMatch(/Likely needed, check/);
  });

  it("parking: the unit rule says why it does not apply, the large-building rule is computed", () => {
    // one average unit size of 35 sqm (no mix): no unit is 60 sqm or more
    const r = run(SQ40, [road(0, 30)], { assumptions: { avgUnitSqm: 35 } });
    expect(rule(r, "parking").valueText).toMatch(/under 60 sqm/);
    expect(r.ruleRecords.find((x) => x.id === "parking-large")!.confidence).toBe("secondary");
    const tower = r.designs.find((d) => d.id === "tower-podium")!;
    // 15 m or taller with over 1,000 sqm is a large building: 1 space per 120 sqm
    expect(tower.parkingSpaces).toBe(Math.ceil(tower.totalFloorAreaSqm / 120));
    const row = tower.checks.find((c) => c.ruleId === "parking-large")!;
    expect(row.status).toBe("not-checked");
    expect(row.note).toMatch(/unconfirmed/i);
    expect(tower.checks.find((c) => c.ruleId === "parking")!.status).toBe("pass");
  });

  it("parking: units of 60 sqm or more need 1 space per unit, taking the larger count", () => {
    const r = run(SQ40, [road(0, 30)], { assumptions: { avgUnitSqm: 80 } });
    const tower = r.designs.find((d) => d.id === "tower-podium")!;
    expect(tower.parkingSpaces).toBe(Math.max(tower.units, Math.ceil(tower.totalFloorAreaSqm / 120)));
  });
});

describe("envelope slices", () => {
  it("every slice lies inside the exact plate over its whole height interval", async () => {
    const { buildEnvelope, frontageStatus } = await import("@/lib/rules/evaluate");
    const { subtractShapes } = await import("@/lib/geometry/shape");
    for (const roads of [[{ edgeIndex: 0, widthM: 30 }], [{ edgeIndex: 0, widthM: 30 }, { edgeIndex: 1, widthM: 4 }], [{ edgeIndex: 0, widthM: 8 }]]) {
      const ctx = ctxFor(SQ40, roads);
      const slicers = makeSlicers(ctx);
      for (const regime of ["low-rise", "high-rise"] as const) {
        const env = buildEnvelope(ctx, regime, slicers[regime], frontageStatus(ctx));
        env.slices.forEach((s, i) => {
          const next = env.slices[i + 1]?.heightM ?? env.maxHeightM;
          for (let h = s.heightM; h < next; h += 0.25) {
            const exact = slicers[regime](h, { buildingTopM: regime === "high-rise" ? Math.max(h, 23) : h });
            expect(shapeArea(subtractShapes(s.shape, exact))).toBeLessThan(0.05);
          }
        });
      }
    }
  });
});
