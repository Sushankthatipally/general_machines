import type { BuildingTypeId } from "@/lib/types";
import type {
  LandValue,
  LandValueInput,
  ProForma,
  ProFormaAssumptions,
  ProFormaDesign,
  ProFormaLand,
  RoadRate,
  ValueData,
  ValueSource,
} from "./types";

export type * from "./types";

const SQM_PER_SQ_WAH = 4;
export const DISCLAIMER =
  "These are rough estimates from public data and editable assumptions. They are not valuation or investment advice.";

/** Lowercase, drop the road word and spaces so "Samsen Road", "samsen" and "ถนนสามเสน" compare. */
function norm(name: string): string {
  return name
    .toLowerCase()
    .replace(/ถนน/g, "")
    .replace(/\b(road|rd\.?)\b/g, "")
    .replace(/[\s.\-]+/g, "");
}

function findRate(name: string, roads: RoadRate[]): RoadRate | null {
  const n = norm(name);
  if (!n) return null;
  return roads.find((r) => norm(r.nameTh) === n || norm(r.nameEn) === n) ?? null;
}

function pickSources(data: ValueData, ids: string[]): ValueSource[] {
  const seen = new Set(ids);
  return data.sources.filter((s) => seen.has(s.id));
}

export function landValue(input: LandValueInput, data: ValueData): LandValue {
  const wah = input.plotAreaSqm / SQM_PER_SQ_WAH;
  const notes: string[] = [];
  let roadUsed: RoadRate | null = null;
  let match: LandValue["match"] = "none";

  for (const name of input.frontageRoads) {
    const hit = findRate(name, data.roads);
    if (hit) {
      roadUsed = hit;
      match = "frontage";
      break;
    }
  }
  if (!roadUsed) {
    const sorted = [...(input.nearbyRoads ?? [])].sort((a, b) => a.distanceM - b.distanceM);
    for (const near of sorted) {
      const hit = findRate(near.name, data.roads);
      if (hit) {
        roadUsed = hit;
        match = "nearest";
        const front = input.frontageRoads.filter(Boolean).join(", ") || "the plot's road";
        notes.push(
          `No appraisal rate for ${front}. Used the nearest road with a rate, ${hit.nameEn}, about ${Math.round(near.distanceM)} m away.`,
        );
        break;
      }
    }
  }
  if (!roadUsed) {
    notes.push("No appraisal rate found for the roads near this plot.");
  } else {
    notes.push(`${roadUsed.nameEn} rate is the ${roadUsed.basis.toLowerCase()}. Side streets are usually lower, so treat it as an upper bound.`);
  }

  const m = data.market;
  const rate = roadUsed?.appraisalPerSqWah ?? null;
  const ids = [...(roadUsed?.sourceIds ?? []), ...m.sourceIds];
  return {
    plotAreaSqWah: wah,
    appraisalPerSqWah: rate,
    appraisedValueTHB: rate === null ? null : wah * rate,
    roadUsed,
    match,
    marketRange: m,
    marketValueTHB: { low: wah * m.low, mid: wah * m.mid, high: wah * m.high },
    notes,
    sources: pickSources(data, ids),
  };
}

export function defaultAssumptions(type: BuildingTypeId, data: ValueData): ProFormaAssumptions {
  return {
    landBasis: "market",
    appraisedFactor: 2,
    marketPerSqWah: data.market.mid,
    constructionPerSqm: data.construction[type].mid,
    softCostPct: 0.12,
    pricePerSqm: data.sellingPrice[type]?.mid ?? 0,
    salesCostPct: 0.04,
    targetMarginPct: 0.2,
  };
}

const SOLD: BuildingTypeId[] = ["condo", "mixed-use"];

export function proForma(
  design: ProFormaDesign,
  type: BuildingTypeId,
  land: ProFormaLand,
  a: ProFormaAssumptions,
  transferFeePct = 0.02,
): ProForma {
  const notes: string[] = [];
  const wah = land.plotAreaSqm / SQM_PER_SQ_WAH;

  let landCost: number;
  if (a.landBasis === "market") {
    landCost = wah * a.marketPerSqWah;
  } else if (land.appraisedValueTHB === null) {
    landCost = 0;
    notes.push("No appraisal rate for this plot, so land cost is 0. Switch to market or enter a rate.");
  } else {
    landCost = land.appraisedValueTHB * a.appraisedFactor;
  }
  const fees = (land.appraisedValueTHB ?? 0) * transferFeePct;
  const construction = design.totalFloorAreaSqm * a.constructionPerSqm;
  const soft = construction * a.softCostPct;

  let revenue: number | null = null;
  if (SOLD.includes(type)) {
    revenue = (design.sellableSqm ?? 0) * a.pricePerSqm;
    if (type === "mixed-use") notes.push("Retail floors are not priced. Revenue is the residential sellable area only.");
    if (!design.sellableSqm) notes.push("This design has no sellable area, so revenue is 0.");
  } else {
    notes.push(
      `Cost only for ${type}: it is held or operated rather than sold by area, so no revenue, margin or residual land value is shown.`,
    );
  }

  const salesCost = revenue === null ? null : revenue * a.salesCostPct;
  const totalCost = landCost + fees + construction + soft + (salesCost ?? 0);
  const margin = revenue === null ? null : revenue - totalCost;
  const residual =
    revenue === null
      ? null
      : revenue - (salesCost ?? 0) - construction - soft - revenue * a.targetMarginPct;
  notes.push("Construction cost is on gross floor area above ground. Basements and parking structures are not added.");

  return {
    buildingType: type,
    landBasis: a.landBasis,
    landCostTHB: landCost,
    acquisitionFeesTHB: fees,
    constructionCostTHB: construction,
    softCostTHB: soft,
    revenueTHB: revenue,
    salesCostTHB: salesCost,
    totalCostTHB: totalCost,
    grossMarginTHB: margin,
    grossMarginPct: margin === null || !revenue ? null : margin / revenue,
    residualLandValueTHB: residual,
    residualPerSqWah: residual === null || wah === 0 ? null : residual / wah,
    notes,
    disclaimer: DISCLAIMER,
  };
}
