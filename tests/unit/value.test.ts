import { describe, expect, it } from "vitest";
import data from "../../public/data/land-value.json";
import { defaultAssumptions, landValue, proForma } from "@/lib/value";
import type { ValueData } from "@/lib/value/types";

const d = data as unknown as ValueData;

describe("landValue", () => {
  it("uses the frontage road rate: 1,600 sqm is 400 sq wah", () => {
    const r = landValue({ plotAreaSqm: 1600, frontageRoads: ["ถนนสามเสน"] }, d);
    expect(r.plotAreaSqWah).toBe(400);
    expect(r.match).toBe("frontage");
    expect(r.roadUsed?.nameEn).toBe("Samsen Road");
    expect(r.appraisalPerSqWah).toBe(260000);
    expect(r.appraisedValueTHB).toBe(400 * 260000);
  });

  it("matches English names without the Road suffix or case", () => {
    const r = landValue({ plotAreaSqm: 400, frontageRoads: ["samsen road"] }, d);
    expect(r.roadUsed?.nameTh).toBe("ถนนสามเสน");
  });

  it("falls back to the nearest road with a rate and says so", () => {
    const r = landValue(
      {
        plotAreaSqm: 1788,
        frontageRoads: ["Nakhon Chai Si Road"],
        nearbyRoads: [
          { name: "ถนนราชวิถี", distanceM: 900 },
          { name: "ถนนสามเสน", distanceM: 400 },
        ],
      },
      d,
    );
    expect(r.match).toBe("nearest");
    expect(r.roadUsed?.nameEn).toBe("Samsen Road");
    expect(r.notes.join(" ")).toMatch(/Nakhon Chai Si Road/);
    expect(r.notes.join(" ")).toMatch(/nearest/i);
  });

  it("returns no appraisal when nothing matches, still gives the market range", () => {
    const r = landValue({ plotAreaSqm: 400, frontageRoads: ["Unknown Road"] }, d);
    expect(r.match).toBe("none");
    expect(r.appraisedValueTHB).toBeNull();
    expect(r.marketValueTHB.mid).toBe(100 * d.market.mid);
  });

  it("lists the sources it relied on", () => {
    const r = landValue({ plotAreaSqm: 400, frontageRoads: ["ถนนสามเสน"] }, d);
    const ids = new Set(r.sources.map((s) => s.id));
    for (const id of r.roadUsed!.sourceIds) expect(ids.has(id)).toBe(true);
    for (const id of d.market.sourceIds) expect(ids.has(id)).toBe(true);
  });
});

describe("proForma", () => {
  const land = { plotAreaSqm: 1600, appraisedValueTHB: 100_000_000 };
  const design = { totalFloorAreaSqm: 10000, sellableSqm: 7000 };
  const a = {
    landBasis: "appraised" as const,
    appraisedFactor: 2,
    marketPerSqWah: 400000,
    constructionPerSqm: 30000,
    softCostPct: 0.1,
    pricePerSqm: 150000,
    salesCostPct: 0.04,
    targetMarginPct: 0.2,
  };

  it("condo: land x factor, build cost on GFA, revenue on sellable area", () => {
    const p = proForma(design, "condo", land, a);
    expect(p.landCostTHB).toBe(200_000_000);
    expect(p.acquisitionFeesTHB).toBe(2_000_000);
    expect(p.constructionCostTHB).toBe(300_000_000);
    expect(p.softCostTHB).toBe(30_000_000);
    expect(p.revenueTHB).toBe(1_050_000_000);
    expect(p.salesCostTHB).toBe(42_000_000);
    expect(p.totalCostTHB).toBe(200e6 + 2e6 + 300e6 + 30e6 + 42e6);
    expect(p.grossMarginTHB).toBe(1_050e6 - 574e6);
    expect(p.grossMarginPct).toBeCloseTo(476 / 1050, 6);
  });

  it("condo: residual land value leaves the target margin", () => {
    const p = proForma(design, "condo", land, a);
    // 1,050m - sales 42m - build 330m - margin 210m = 468m
    expect(p.residualLandValueTHB).toBe(468_000_000);
    expect(p.residualPerSqWah).toBe(468_000_000 / 400);
  });

  it("market basis uses THB per sq wah", () => {
    const p = proForma(design, "condo", land, { ...a, landBasis: "market" });
    expect(p.landCostTHB).toBe(400 * 400000);
  });

  it("appraised basis with no appraisal gives a note and zero land", () => {
    const p = proForma(design, "condo", { plotAreaSqm: 1600, appraisedValueTHB: null }, a);
    expect(p.landCostTHB).toBe(0);
    expect(p.notes.join(" ")).toMatch(/no appraisal/i);
  });

  it.each(["office", "hotel", "serviced-apartment"] as const)("%s shows cost only", (t) => {
    const p = proForma(design, t, land, a);
    expect(p.revenueTHB).toBeNull();
    expect(p.grossMarginTHB).toBeNull();
    expect(p.residualLandValueTHB).toBeNull();
    expect(p.constructionCostTHB).toBe(300_000_000);
    expect(p.notes.join(" ")).toMatch(/cost only/i);
  });

  it("mixed-use sells the residential sellable area and says retail is excluded", () => {
    const p = proForma(design, "mixed-use", land, a);
    expect(p.revenueTHB).toBe(1_050_000_000);
    expect(p.notes.join(" ")).toMatch(/retail/i);
  });

  it("always carries the estimate disclaimer", () => {
    expect(proForma(design, "condo", land, a).disclaimer).toMatch(/estimate/i);
  });
});

describe("defaultAssumptions", () => {
  it("reads mid values from the data", () => {
    const a = defaultAssumptions("condo", d);
    expect(a.constructionPerSqm).toBe(d.construction.condo.mid);
    expect(a.marketPerSqWah).toBe(d.market.mid);
    expect(a.pricePerSqm).toBe(d.sellingPrice.condo!.mid);
    expect(a.landBasis).toBe("market");
  });
});

import { formatTHB, formatPerWah } from "@/lib/value/format";
import { linesFromGeoJson, nearbyRoads } from "@/lib/value/nearby";

describe("formatTHB", () => {
  it("shortens millions and billions, keeps thousands in full", () => {
    expect(formatTHB(412_500_000)).toBe("฿412.5M");
    expect(formatTHB(400_000_000)).toBe("฿400M");
    expect(formatTHB(1_240_000_000)).toBe("฿1.2B");
    expect(formatTHB(260_000)).toBe("฿260,000");
    expect(formatTHB(-12_500_000)).toBe("-฿12.5M");
    expect(formatPerWah(260000)).toBe("฿260,000 / sq wah");
  });
});

describe("nearbyRoads", () => {
  const ring: [number, number][] = [
    [100.5, 13.78],
    [100.5004, 13.78],
    [100.5004, 13.7804],
    [100.5, 13.7804],
  ];
  const lines = linesFromGeoJson({
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { name: "ถนนสามเสน" }, geometry: { type: "LineString", coordinates: [[100.501, 13.77], [100.501, 13.79]] } },
      { type: "Feature", properties: { name: "ถนนราชวิถี" }, geometry: { type: "LineString", coordinates: [[100.51, 13.77], [100.51, 13.79]] } },
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[100.5, 13.77], [100.5, 13.79]] } },
    ],
  });
  it("lists named roads nearest first, one per name, skipping unnamed", () => {
    const r = nearbyRoads(ring, lines);
    expect(r.map((x) => x.name)).toEqual(["ถนนสามเสน", "ถนนราชวิถี"]);
    expect(r[0].distanceM).toBeLessThan(r[1].distanceM);
  });
  it("returns nothing for no plot", () => expect(nearbyRoads([], lines)).toEqual([]));
});
