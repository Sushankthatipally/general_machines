/**
 * Shared contract between the engine (src/lib/engine.ts and below) and the UI.
 * Owned by the controller. Change it only through the controller.
 *
 * Coordinates: everything crossing this boundary is WGS84 [lng, lat].
 * The engine works in metres internally and converts back.
 */

export type LngLat = [number, number];

/** One polygon: outer ring first, then holes. Rings are open (first point not repeated). */
export type PolygonRings = LngLat[][];

/** One or more polygons (a setback can split a plate into pieces). */
export type MultiPolygon = PolygonRings[];

export type BuildingTypeId = "condo" | "office" | "hotel" | "mixed-use" | "serviced-apartment";

export type WidthSource = "osm-width" | "osm-lanes" | "road-class" | "manual";

/** A plot edge that faces a public road. edgeIndex i is the edge from ring[i] to ring[(i + 1) % n]. */
export interface RoadEdge {
  edgeIndex: number;
  /** Legal right-of-way width in metres, including footpaths. */
  widthM: number;
  widthSource: WidthSource;
  roadName?: string;
}

export type UnitType = "studio" | "1-bed" | "2-bed";

export interface UnitMixEntry {
  type: UnitType;
  sizeSqm: number;
  /** Share of units by count, 0..1. Shares should sum to 1. */
  share: number;
}

export interface Assumptions {
  /** Floor-to-floor height in metres. */
  floorToFloorM: number;
  /** Average unit size in square metres (residential). */
  avgUnitSqm: number;
  /** Net sellable area divided by gross floor area. */
  netToGross: number;
}

export type RuleId = string;

export interface PlotInput {
  /** Plot outline as drawn, any winding, open ring. */
  ring: LngLat[];
  roads: RoadEdge[];
  buildingType: BuildingTypeId;
  /** Envelope rules the user switched off (only toggleable rules have effect). */
  disabledRules: RuleId[];
  assumptions?: Partial<Assumptions>;
  /** Optional unit mix (residential); when set it drives unit count, sellable area, parking and EIA. */
  unitMix?: UnitMixEntry[];
}

export type Confidence = "verified" | "secondary" | "assumption";

export interface RuleSource {
  /** e.g. "Bangkok City Plan 2556", "Ministerial Regulation 55" */
  document: string;
  /** e.g. "clause 15 (1)" */
  clause: string;
  url?: string;
}

/** Static description of a rule. The UI lists these; the engine evaluates them. */
export interface RuleRecord {
  id: RuleId;
  nameEn: string;
  nameTh: string;
  /** Human value, e.g. "FAR 6 : 1", "6 m from road centreline" */
  valueText: string;
  /** One line on what the rule does to the envelope or the checklist. */
  whatItDoes: string;
  kind: "envelope" | "check";
  /** Only envelope-shaping rules may be switched off. */
  toggleable: boolean;
  appliesTo: BuildingTypeId[];
  source: RuleSource;
  confidence: Confidence;
}

export type RuleStatus = "pass" | "fail" | "ignored" | "needs-input" | "info";

/** A rule as applied to this plot (not to a specific design). */
export interface RuleResult {
  ruleId: RuleId;
  status: RuleStatus;
  /** Computed value for this plot, e.g. "max 9,600 sqm", "3.0 m from plot edge". */
  valueText: string;
  detail?: string;
}

export type Regime = "low-rise" | "high-rise";

export interface Slice {
  /** Height above ground in metres at which this plate applies. */
  heightM: number;
  polygons: MultiPolygon;
  areaSqm: number;
}

export interface Envelope {
  regime: Regime;
  available: boolean;
  unavailableReason?: string;
  /** Ascending by height. Each slice holds from its height up to the next slice's height. */
  slices: Slice[];
  maxHeightM: number;
}

export interface Floor {
  index: number;
  baseM: number;
  topM: number;
  polygons: MultiPolygon;
  /** Whole square metres, as displayed. */
  areaSqm: number;
  /** Set on mixed-use podium floors. */
  use?: "retail";
}

export type CheckStatus = "pass" | "fail" | "ignored" | "not-checked";

export interface Check {
  ruleId: RuleId;
  label: string;
  status: CheckStatus;
  /** e.g. "8,950 sqm" */
  actual: string;
  /** e.g. "max 9,600 sqm" */
  limit: string;
  /** True when this is the limit that actually binds among several. */
  binding?: boolean;
  note?: string;
}

export type DesignId = "tower-podium" | "slab" | "envelope-reference";

export interface Design {
  id: DesignId;
  name: string;
  regime: Regime;
  /** The envelope reference is shown for comparison and never counted as a design. */
  isReference: boolean;
  floors: Floor[];
  /** Sum of displayed floor areas. */
  totalFloorAreaSqm: number;
  heightM: number;
  footprintSqm: number;
  far: number;
  openSpaceSqm: number;
  units: number;
  parkingSpaces: number;
  /** Net sellable area in square metres (residential). */
  sellableSqm?: number;
  /** Unit mix with counts for this design (residential). */
  unitMix?: (UnitMixEntry & { count: number })[];
  /** Hotel rooms (hotel only). */
  rooms?: number;
  /** Retail floor area in square metres (mixed-use only). */
  retailSqm?: number;
  checks: Check[];
  passes: boolean;
  failReason?: string;
}

export interface Metrics {
  plotAreaSqm: number;
  maxFloorAreaSqm: number;
  requiredOpenSpaceSqm: number;
  requiredPermeableSqm: number;
  maxHeightM: number;
  regimeAvailable: Record<Regime, boolean>;
  /** Total floor area the zone allows by FAR alone (reference; maxFloorAreaSqm is the binding cap). */
  farCapSqm?: number;
  /** Short reason for the binding cap. */
  maxFloorAreaReason?: string;
  /** Rule that sets maxFloorAreaSqm: "far", "office-floor-area" or "high-rise-frontage". */
  maxFloorAreaRuleId?: RuleId;
}

export type EngineErrorCode = "too-few-vertices" | "self-intersecting" | "zero-area" | "invalid-road-edge";

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  /** Edge indices to highlight, when known. */
  edges?: number[];
}

export type EngineResult =
  | {
      ok: true;
      metrics: Metrics;
      ruleRecords: RuleRecord[];
      rules: RuleResult[];
      envelopes: Record<Regime, Envelope>;
      designs: Design[];
      reference: Design;
      warnings: string[];
    }
  | { ok: false; error: EngineError };
