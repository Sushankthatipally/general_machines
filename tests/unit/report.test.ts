import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { landValue, proForma, defaultAssumptions as moneyDefaults, type ValueData } from "@/lib/value";
import { computeFeasibility } from "@/lib/engine";
import {
  buildReport,
  elevation,
  envelopeOutline,
  mainEdge,
  mergeSpans,
  moneySummary,
  plotTitle,
  raiNganWah,
  shortCite,
  simplifyOutline,
  siteFrame,
  sitePlan,
  type OkResult,
} from "@/components/report/data";
import type { PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

function ok(i: PlotInput): OkResult {
  const r = computeFeasibility(i);
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

const named = (edgeIndex: number, widthM: number, roadName: string) => ({ ...road(edgeIndex, widthM), roadName });

describe("report: units and labels", () => {
  it("writes Thai land units", () => {
    expect(raiNganWah(1600).text).toBe("1-0-0 rai");
    expect(raiNganWah(1788)).toMatchObject({ rai: 1, ngan: 0, wah: 47 });
    expect(raiNganWah(2400).textTh).toBe("1 ไร่ 2 งาน 0 ตารางวา");
  });

  it("titles the plot from its road names", () => {
    expect(plotTitle(input(SQ40, [named(0, 12, "Soi Ari")])).en).toBe("Plot on Soi Ari");
    expect(plotTitle(input(SQ40, [named(0, 12, "A Road"), named(1, 20, "B Road")])).en).toBe("Plot on A Road and B Road");
    expect(plotTitle(input(SQ40, [])).en).toBe("Plot in Bangkok");
  });

  it("shortens citations for tables", () => {
    expect(shortCite({ document: "Bangkok City Plan 2556 (Royal Gazette vol. 130, part 41 Kor, 16 May 2013)", clause: "clause 15" })).toBe(
      "Bangkok City Plan 2556, clause 15",
    );
    expect(shortCite({ document: "Ministerial Regulation 55 (2000); Bangkok ordinance", clause: "MR55 clause 41; Bangkok clause 50" })).toBe(
      "MR55 clause 41; Bangkok clause 50",
    );
    expect(shortCite({ document: "Ministerial Regulation 33 (1992), as amended by No. 50 (1997)", clause: "clause 2" })).toBe(
      "Ministerial Regulation 33, clause 2",
    );
  });
});

describe("report: geometry helpers", () => {
  it("merges overlapping spans", () => {
    expect(mergeSpans([{ from: 5, to: 8 }, { from: 0, to: 2 }, { from: 1, to: 3 }])).toEqual([
      { from: 0, to: 3 },
      { from: 5, to: 8 },
    ]);
  });

  it("simplifies an outline to its corners", () => {
    const pts: [number, number][] = [
      [0, 0],
      [0, 10],
      [0.04, 10],
      [0.04, 12],
      [5, 12],
      [5, 6],
      [5, 0],
    ];
    expect(simplifyOutline(pts)).toEqual([
      [0, 0],
      [0, 12],
      [5, 12],
      [5, 0],
    ]);
  });

  it("puts the main road along the bottom and the plot above it", () => {
    // Road on the north edge (edge 2 runs from [40,40] to [0,40]).
    const i = input(SQ40, [road(2, 12)]);
    const f = siteFrame(i);
    expect(f.edgeIndex).toBe(2);
    const pts = i.ring.map((p) => f.toSite(p));
    expect(Math.min(...pts.map((p) => p.v))).toBeCloseTo(0, 3);
    expect(Math.max(...pts.map((p) => p.v))).toBeCloseTo(40, 1);
    // Looking from a north road, north points straight down.
    expect(Math.abs(f.northDeg)).toBeCloseTo(180, 1);
    // South road: north points up.
    expect(siteFrame(input(SQ40, [road(0, 12)])).northDeg).toBeCloseTo(0, 1);
  });

  it("picks the widest road as the main edge, the longest edge without one", () => {
    expect(mainEdge(input(SQ40, [road(0, 10), road(1, 20)]))).toBe(1);
    const long: [number, number][] = [
      [0, 0],
      [60, 0],
      [60, 20],
      [0, 20],
    ];
    expect([0, 2]).toContain(mainEdge(input(long, [])));
  });

  it("draws the road band outside the plot", () => {
    const i = input(SQ40, [named(0, 12, "Soi Ari")]);
    const r = ok(i);
    const plan = sitePlan(i, r, r.designs[0]);
    expect(plan.roads).toHaveLength(1);
    expect(Math.min(...plan.roads[0].band.map((p) => p.v))).toBeCloseTo(-12, 3);
    expect(plan.roads[0].label.text).toContain("Soi Ari");
    expect(plan.buildable.length).toBeGreaterThan(0);
    expect(plan.footprint.length).toBeGreaterThan(0);
  });
});

describe("report: elevations", () => {
  const i = input(SQ40, [road(0, 12)]);
  const r = ok(i);

  it("stacks one block per floor up to the design height", () => {
    for (const d of r.designs) {
      const e = elevation(i, r, d, "u");
      expect(e.heightM).toBe(d.heightM);
      expect(Math.max(...e.blocks.map((b) => b.topM))).toBeCloseTo(d.heightM, 6);
      expect(e.blocks.length).toBeGreaterThanOrEqual(d.floors.length);
      // Every block sits on the plot.
      for (const b of e.blocks) {
        expect(b.from).toBeGreaterThanOrEqual(e.plot.from - 0.01);
        expect(b.to).toBeLessThanOrEqual(e.plot.to + 0.01);
      }
    }
  });

  it("outlines the envelope from the ground to its top, around the design", () => {
    const d = r.designs[0];
    const env = r.envelopes[d.regime];
    for (const axis of ["u", "v"] as const) {
      const outline = envelopeOutline(env, siteFrame(i), axis);
      const hs = outline.map((p) => p[1]);
      expect(Math.min(...hs)).toBe(0);
      expect(Math.max(...hs)).toBeCloseTo(env.maxHeightM, 1);
      const e = elevation(i, r, d, axis);
      const xs = outline.map((p) => p[0]);
      for (const b of e.blocks) {
        expect(b.from).toBeGreaterThanOrEqual(Math.min(...xs) - 0.1);
        expect(b.to).toBeLessThanOrEqual(Math.max(...xs) + 0.1);
      }
    }
  });

  it("marks shop floors on a mixed-use design", () => {
    const m = input(SQ40, [road(0, 20)], { buildingType: "mixed-use" });
    const mr = ok(m);
    const e = elevation(m, mr, mr.designs[0], "u");
    expect(e.blocks.some((b) => b.retail)).toBe(true);
    expect(e.blocks.some((b) => !b.retail)).toBe(true);
  });
});

describe("report: buildReport", () => {
  it("carries the headline numbers and the binding cap with its source", () => {
    const i = input(SQ40, [named(0, 12, "Soi Ari")]);
    const r = ok(i);
    const rep = buildReport(i, r);
    expect(rep.plotAreaSqm).toBe(r.metrics.plotAreaSqm);
    expect(rep.raiDecimal).toBeCloseTo(r.metrics.plotAreaSqm / 1600, 2);
    expect(rep.headlines[0].value).toBe(r.metrics.maxFloorAreaSqm.toLocaleString("en-US"));
    expect(rep.binding?.reason).toBe(r.metrics.maxFloorAreaReason);
    expect(rep.binding?.citation).toMatch(/City Plan/);
    expect(rep.rules).toHaveLength(r.ruleRecords.length);
    expect(rep.rules.every((x) => x.citation.length > 0)).toBe(true);
    expect(rep.sources.length).toBeGreaterThan(1);
    expect(rep.title).toBe("Plot on Soi Ari");
  });

  it("names the office floor-area rule when it binds", () => {
    const i = input(SQ40, [road(0, 12)], { buildingType: "office" });
    const r = ok(i);
    const rep = buildReport(i, r);
    expect(r.metrics.maxFloorAreaRuleId).toBe("office-floor-area");
    expect(rep.binding?.citation).toMatch(/15/);
    expect(rep.headlines[0].note).toMatch(/FAR alone allows/);
  });

  it("selects the requested design and builds its permits path", () => {
    const i = input(SQ40, [road(0, 12)]);
    const r = ok(i);
    const second = r.designs[1];
    const rep = buildReport(i, r, second.id);
    expect(rep.selectedId).toBe(second.id);
    expect(rep.designs.filter((d) => d.selected).map((d) => d.id)).toEqual([second.id]);
    expect(rep.designs.map((d) => d.id)).toEqual([...r.designs, r.reference].map((d) => d.id));
    expect(rep.permits.length).toBeGreaterThan(0);
    expect(rep.permits.map((p) => p.order)).toEqual(rep.permits.map((_, k) => k + 1));
    // An unknown design falls back to the first counted one.
    expect(buildReport(i, r, "nope" as never).selectedId).toBe(r.designs[0].id);
  });

  it("counts passing checks and cites each check", () => {
    const i = input(SQ40, [road(0, 12)]);
    const r = ok(i);
    const d = buildReport(i, r).designs[0];
    const scored = r.designs[0].checks.filter((c) => c.status === "pass" || c.status === "fail");
    expect(d.scoredCount).toBe(scored.length);
    expect(d.passCount).toBe(scored.filter((c) => c.status === "pass").length);
    expect(d.checks.filter((c) => c.citation).length).toBe(d.checks.length);
    expect(d.stats.find((s) => s.label === "Units")?.value).toBe(r.designs[0].units.toLocaleString("en-US"));
  });

  it("lists switched-off rules and the assumptions used", () => {
    const i = input(SQ40, [road(0, 12)], { disabledRules: ["side-setback"], assumptions: { floorToFloorM: 3.5 } });
    const rep = buildReport(i, ok(i));
    expect(rep.ignoredRules).toEqual(["Side and rear setback"]);
    expect(rep.rules.find((x) => x.id === "side-setback")?.status).toBe("ignored");
    expect(rep.assumptions.find((a) => a.label === "Floor to floor height")?.value).toBe("3.5 m");
  });
});

describe("report: land and money", () => {
  const data = JSON.parse(readFileSync("public/data/land-value.json", "utf8")) as ValueData;
  const rated = data.roads[0];

  it("prices the selected design with the default assumptions, like the app panel", () => {
    const i = input(SQ40, [named(0, 12, rated.nameEn)]);
    const r = ok(i);
    const d = r.designs[1];
    const m = moneySummary(i, r, d, data, []);
    expect(m?.designName).toBe(d.name);
    const lv = landValue({ plotAreaSqm: r.metrics.plotAreaSqm, frontageRoads: [rated.nameEn], nearbyRoads: [] }, data);
    expect(m?.land.appraisedValueTHB).toBe(lv.appraisedValueTHB);
    expect(m?.land.match).toBe("frontage");
    const pf = proForma(
      { totalFloorAreaSqm: d.totalFloorAreaSqm, sellableSqm: d.sellableSqm },
      "condo",
      { plotAreaSqm: r.metrics.plotAreaSqm, appraisedValueTHB: lv.appraisedValueTHB },
      moneyDefaults("condo", data),
      data.fees.transferFeePct,
    );
    expect(m?.proForma).toEqual(pf);
    expect(m?.proForma.disclaimer).toMatch(/not valuation or investment advice/);
    expect(m?.basis.map((b) => b.label)).toContain("Selling price");
    expect(m?.sources.length).toBeGreaterThan(0);
  });

  it("shows cost only for a type that is not sold", () => {
    const i = input(SQ40, [road(0, 12)], { buildingType: "office" });
    const r = ok(i);
    const m = moneySummary(i, r, r.designs[0], data, []);
    expect(m?.proForma.revenueTHB).toBeNull();
    expect(m?.basis.map((b) => b.label)).not.toContain("Selling price");
  });

  it("is empty without a design", () => {
    const i = input(SQ40, [road(0, 12)]);
    expect(moneySummary(i, ok(i), undefined, data, [])).toBeNull();
  });
});
