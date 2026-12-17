import type { BuildingTypeId } from "@/lib/types";

export type ValueConfidence = "official" | "secondary" | "listing" | "assumption";

export interface ValueSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** Publication date of the source, YYYY-MM-DD or YYYY-MM. */
  date: string;
  note?: string;
}

export interface Range {
  low: number;
  mid: number;
  high: number;
}

export interface RoadRate {
  nameTh: string;
  nameEn: string;
  /** Official appraisal in THB per square wah (1 sq wah = 4 sqm). */
  appraisalPerSqWah: number;
  /** What the number covers, e.g. the highest segment of the road. */
  basis: string;
  round: string;
  confidence: ValueConfidence;
  sourceIds: string[];
}

export interface MarketRange extends Range {
  area: string;
  unit: "THB per sq wah";
  asOf: string;
  confidence: ValueConfidence;
  note: string;
  sourceIds: string[];
}

export interface Benchmark extends Range {
  unit: string;
  asOf: string;
  confidence: ValueConfidence;
  note: string;
  sourceIds: string[];
}

export interface ValueData {
  round: string;
  roads: RoadRate[];
  market: MarketRange;
  /** Construction cost per sqm of gross floor area, by building type. */
  construction: Record<BuildingTypeId, Benchmark>;
  /** Selling price per sqm of sellable area, for types that are sold. */
  sellingPrice: Partial<Record<BuildingTypeId, Benchmark>>;
  fees: {
    transferFeePct: number;
    specificBusinessTaxPct: number;
    stampDutyPct: number;
    note: string;
    sourceIds: string[];
  };
  sources: ValueSource[];
}

export interface NearbyRoad {
  name: string;
  distanceM: number;
}

export interface LandValueInput {
  plotAreaSqm: number;
  /** Names of the roads the plot fronts, as the app knows them (Thai or English). */
  frontageRoads: string[];
  /** Other roads close to the plot, used when no frontage road has a rate. */
  nearbyRoads?: NearbyRoad[];
}

export interface LandValue {
  plotAreaSqWah: number;
  appraisalPerSqWah: number | null;
  appraisedValueTHB: number | null;
  /** The road whose rate was used. */
  roadUsed: RoadRate | null;
  /** How the rate was found. */
  match: "frontage" | "nearest" | "none";
  marketRange: MarketRange;
  marketValueTHB: Range;
  notes: string[];
  sources: ValueSource[];
}

export type LandBasis = "market" | "appraised";

export interface ProFormaAssumptions {
  landBasis: LandBasis;
  /** Multiplier on the appraised value when landBasis is "appraised". */
  appraisedFactor: number;
  /** THB per sq wah when landBasis is "market". */
  marketPerSqWah: number;
  constructionPerSqm: number;
  /** Design, permits, contingency and finance as a share of construction. */
  softCostPct: number;
  /** Selling price per sqm of sellable area. */
  pricePerSqm: number;
  /** Sales, marketing and handover as a share of revenue. */
  salesCostPct: number;
  /** Margin on revenue the developer needs, used for the residual land value. */
  targetMarginPct: number;
}

export interface ProFormaDesign {
  totalFloorAreaSqm: number;
  sellableSqm?: number;
}

export interface ProFormaLand {
  plotAreaSqm: number;
  /** From landValue(); null when no appraisal exists. */
  appraisedValueTHB: number | null;
}

export interface ProForma {
  buildingType: BuildingTypeId;
  landBasis: LandBasis;
  landCostTHB: number;
  /** Transfer fee on the appraised value. */
  acquisitionFeesTHB: number;
  constructionCostTHB: number;
  softCostTHB: number;
  /** null for types we do not sell by area (office, hotel, serviced apartment). */
  revenueTHB: number | null;
  salesCostTHB: number | null;
  totalCostTHB: number;
  grossMarginTHB: number | null;
  grossMarginPct: number | null;
  residualLandValueTHB: number | null;
  residualPerSqWah: number | null;
  notes: string[];
  disclaimer: string;
}
