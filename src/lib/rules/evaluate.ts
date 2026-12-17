/**
 * Applies the ย.8 rules to one plot: per-edge setback depths at any height (for sliceAt),
 * the two envelopes, the frontage test that gates high-rise, and the plot-level rule list.
 */
import type { Frontage } from "../geometry/frontage";
import { shapeArea, type PlotGeom, type Shape } from "../geometry/shape";
import { createSlicer, type Depths, type Slicer } from "../geometry/slicer";
import type { Assumptions, BuildingTypeId, LngLat, Regime, RuleId, RuleResult, UnitMixEntry } from "../types";
import { STATIONS } from "./stations";
import {
  RULES,
  USES,
  Y8,
  clearSpaceM,
  commerceCapSqm,
  frontSetbackM,
  hotelSmallCapSqm,
  officeCapSqm,
  sideSetbackM,
} from "./y8";

export function defaultAssumptions(type: BuildingTypeId): Assumptions {
  const u = USES[type];
  return { floorToFloorM: u.floorToFloorM, avgUnitSqm: u.avgUnitSqm, netToGross: u.netToGross };
}

export const DEFAULT_ASSUMPTIONS: Assumptions = defaultAssumptions("condo");

/** Low-rise buildings must stay under 23 m. */
export const LOW_RISE_TOP_M = Y8.highRiseM - 0.01;
/** Envelopes are drawn no higher than this when no road rule limits them. */
export const ENVELOPE_CAP_M = 200;
/** A plate smaller than this is too small to build on; the envelope stops there. */
export const MIN_PLATE_SQM = 50;

export interface Context {
  plot: PlotGeom;
  frontages: Frontage[];
  /** Drawn edge indices that face a road. */
  roadEdges: Set<number>;
  buildingType: BuildingTypeId;
  disabled: Set<RuleId>;
  assumptions: Assumptions;
  /** Residential unit mix in use; absent when one average unit size is used instead. */
  unitMix?: UnitMixEntry[];
  /** Nearest mass-transit station to the plot's centre. */
  station?: NearestStation;
}

export interface NearestStation {
  network: string;
  name: string;
  distanceM: number;
}

/** Nearest station to a point, by straight-line distance in metres (flat-earth, fine at city scale). */
export function nearestStation([lng, lat]: LngLat): NearestStation {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_574;
  let best: NearestStation = { network: "", name: "", distanceM: Infinity };
  for (const [network, name, slng, slat] of STATIONS) {
    const d = Math.hypot((slng - lng) * kx, (slat - lat) * ky);
    if (d < best.distanceM) best = { network, name, distanceM: d };
  }
  return best;
}

/** True when the plot's centre is within 500 m of a station (clause 15 (8), (11), (12)). */
export function nearStation(ctx: Context): boolean {
  return !!ctx.station && ctx.station.distanceM <= Y8.stationM;
}

/** "350 m" or "1.2 km". */
export function distanceText(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

/** "within 500 m of Asok (350 m)" or "the nearest station, Asok, is 1.2 km away". */
export function stationText(ctx: Context): string {
  const s = ctx.station;
  if (!s) return "no station data";
  return nearStation(ctx) ? `within 500 m of ${s.name} (${distanceText(s.distanceM)})` : `the nearest station, ${s.name}, is ${distanceText(s.distanceM)} away`;
}

/** Office floor area allowed here: up to 10,000 sqm near a station, else by road width (clause 15 (12)). */
export function officeCapFor(ctx: Context): number {
  return nearStation(ctx) ? Y8.officeTiers[0].maxSqm : officeCapSqm(widestRoadM(ctx));
}

/** Shop floor area allowed here: no limit near a station, else by road width (clause 15 (11)). */
export function commerceCapFor(ctx: Context): number {
  return nearStation(ctx) ? Infinity : commerceCapSqm(widestRoadM(ctx));
}

export interface LocalSlice {
  heightM: number;
  shape: Shape;
  areaSqm: number;
}

export interface LocalEnvelope {
  regime: Regime;
  available: boolean;
  unavailableReason?: string;
  slices: LocalSlice[];
  maxHeightM: number;
}

const toggleable = new Set(RULES.filter((r) => r.toggleable).map((r) => r.id));

/** True unless the user switched this (toggleable) rule off. */
export function isOn(ctx: Context, id: RuleId): boolean {
  return !(toggleable.has(id) && ctx.disabled.has(id));
}

export interface CornerRelief {
  applies: boolean;
  reason?: string;
  /** Index of the wider road's frontage. */
  wide?: number;
  /** Frontages whose height plane is replaced near the wider road. */
  relaxed: Set<number>;
}

/** Two roads of different widths (MR55 clauses 45 and 46). */
export function cornerRelief(ctx: Context): CornerRelief {
  const none = (reason: string): CornerRelief => ({ applies: false, reason, relaxed: new Set() });
  const fs = ctx.frontages;
  if (fs.length < 2) return none(fs.length ? "Only one road edge." : "No road edge.");
  const c = Y8.corner;
  let wide = 0;
  fs.forEach((f, i) => {
    if (f.widthM > fs[wide].widthM) wide = i;
  });
  const narrower = fs.map((f, i) => i).filter((i) => fs[i].widthM < fs[wide].widthM);
  if (!narrower.length) return none("The roads are the same width.");
  if (fs[wide].lengthM > c.maxWideFrontageM + 1e-6) return none(`The frontage on the wider road is over ${c.maxWideFrontageM} m.`);
  const relaxed = narrower.filter((i) => fs[i].lengthM <= c.maxNarrowSideM + 1e-6);
  if (!relaxed.length) return none(`The side along the narrower road is over ${c.maxNarrowSideM} m.`);
  return { applies: true, wide, relaxed: new Set(relaxed) };
}

/** Setback depths at height h, for one regime. Whole-building rules use the building's top. */
export function depthsFor(ctx: Context, regime: Regime) {
  const n = ctx.plot.originalRing.length;
  const f = ctx.assumptions.floorToFloorM;
  const relief = isOn(ctx, "corner-plot") ? cornerRelief(ctx) : null;
  return (h: number, opts: { buildingTopM?: number }): Depths => {
    const top = Math.max(h, opts.buildingTopM ?? h);
    const clear = isOn(ctx, "clear-space") ? clearSpaceM(top) : 0;
    const ring = regime === "high-rise" && isOn(ctx, "high-rise-clearance") ? Y8.highRiseClearanceM : 0;
    const side = regime === "low-rise" && isOn(ctx, "side-setback") ? sideSetbackM(top, f) : 0;
    const sideDepth = Math.max(clear, ring, side);
    const edges = Array.from({ length: n }, (_, i) => (ctx.roadEdges.has(i) ? 0 : sideDepth));
    const partial: NonNullable<Depths["partial"]> = [];
    const frontages = ctx.frontages.map((fr, i) => {
      const front = isOn(ctx, "front-setback") ? frontSetbackM(fr.widthM) : 0;
      const height = isOn(ctx, "road-height") ? h / 2 - fr.widthM : 0;
      if (relief?.relaxed.has(i)) {
        // Near the wider road its plane governs; this road's own plane only applies beyond 60 m.
        if (height > 0) partial.push({ frontage: i, depth: height, beyond: relief.wide!, beyondM: Y8.corner.reachM });
        return Math.max(clear, ring, front);
      }
      return Math.max(clear, ring, front, height);
    });
    return { edges, frontages, partial };
  };
}

export function makeSlicers(ctx: Context): Record<Regime, Slicer> {
  return {
    "low-rise": createSlicer(ctx.plot, ctx.frontages, depthsFor(ctx, "low-rise")),
    "high-rise": createSlicer(ctx.plot, ctx.frontages, depthsFor(ctx, "high-rise")),
  };
}

export interface FrontageStatus {
  /** A frontage of 12 m or more on a road of 10 m or more exists. */
  ok: boolean;
  /** The same on a road of 18 m or more (allows over 30,000 sqm). */
  okLarge: boolean;
  best?: Frontage;
  reason?: string;
}

export function frontageStatus(ctx: Context): FrontageStatus {
  const { minLengthM, minRoadM, bigRoadM } = Y8.frontage;
  if (!ctx.frontages.length) return { ok: false, okLarge: false, reason: "No road edge picked yet." };
  const long = ctx.frontages.filter((f) => f.lengthM >= minLengthM - 1e-6);
  const ok = long.filter((f) => f.widthM >= minRoadM);
  const best = [...ok].sort((a, b) => b.widthM - a.widthM)[0];
  if (best) return { ok: true, okLarge: best.widthM >= bigRoadM, best };
  const widest = [...ctx.frontages].sort((a, b) => b.widthM - a.widthM)[0];
  const longest = [...ctx.frontages].sort((a, b) => b.lengthM - a.lengthM)[0];
  const reason =
    widest.widthM < minRoadM
      ? `The road is ${fmt1(widest.widthM)} m wide; a high-rise needs a road of at least ${minRoadM} m.`
      : `The frontage on a road of ${minRoadM} m or more is ${fmt1(longest.lengthM)} m long; a high-rise needs ${minLengthM} m.`;
  return { ok: false, okLarge: false, reason };
}

/**
 * Largest total floor area for a regime on this plot (before FAR). Low-rise stays under
 * 10,000 sqm so it never becomes a very large building, which would need the 6 m ring.
 */
export function sizeCapSqm(status: FrontageStatus, regime: Regime): number {
  if (regime === "low-rise") return Y8.veryLargeSqm - 1;
  if (!status.ok) return 0;
  return status.okLarge ? Infinity : Y8.frontage.bigAreaSqm;
}

export type OpenSpaceRowId = "osr" | "open-space-land" | "open-space-floor" | "open-space-land-office" | "open-space-floor-office";

export interface OpenSpaceNeeds {
  rows: { id: OpenSpaceRowId; needSqm: number; binding: boolean }[];
  requiredSqm: number;
  permeableSqm: number;
}

/** Open space a building needs: the stricter of zoning and the two building-law rules. */
export function openSpaceNeeds(
  plotAreaSqm: number,
  floorAreaSqm: number,
  largestFloorSqm: number,
  type: BuildingTypeId = "condo",
): OpenSpaceNeeds {
  const basis = USES[type].openSpace;
  const os = Y8.openSpace[basis];
  const suffix = basis === "other" ? "-office" : "";
  const raw = [
    { id: "osr" as OpenSpaceRowId, needSqm: Y8.osrOfFloorArea * floorAreaSqm },
    { id: `open-space-land${suffix}` as OpenSpaceRowId, needSqm: os.land * plotAreaSqm },
    { id: `open-space-floor${suffix}` as OpenSpaceRowId, needSqm: os.largestFloor * largestFloorSqm },
  ];
  const requiredSqm = Math.max(...raw.map((r) => r.needSqm));
  return {
    rows: raw.map((r) => ({ ...r, binding: r.needSqm >= requiredSqm - 0.5 })),
    requiredSqm,
    permeableSqm: Y8.permeableShare * requiredSqm,
  };
}

/** Largest footprint the open-space rules allow for a given total floor area. */
export function maxFootprintSqm(plotAreaSqm: number, floorAreaSqm: number, type: BuildingTypeId = "condo"): number {
  const os = Y8.openSpace[USES[type].openSpace];
  return Math.min(plotAreaSqm - Y8.osrOfFloorArea * floorAreaSqm, plotAreaSqm * (1 - os.land), plotAreaSqm / (1 + os.largestFloor));
}

/** Widest road the plot faces, or 0 with none. */
export function widestRoadM(ctx: Context): number {
  return Math.max(0, ...ctx.frontages.map((f) => f.widthM));
}

/** Largest hotel floor area on this plot's road: no limit from 16 m, else 50 rooms' worth. */
export function hotelCapSqm(ctx: Context): number {
  return widestRoadM(ctx) >= Y8.hotel.roadM || nearStation(ctx) ? Infinity : hotelSmallCapSqm(ctx.assumptions.avgUnitSqm, ctx.assumptions.netToGross);
}

/** Total floor area the zone allows for this building type: FAR, the office road tier, or the hotel room limit. */
export function zoneCapSqm(ctx: Context, plotAreaSqm: number): number {
  const far = Y8.far * plotAreaSqm;
  if (ctx.buildingType === "office") return Math.min(far, officeCapFor(ctx));
  if (ctx.buildingType === "hotel") return Math.min(far, hotelCapSqm(ctx));
  return far;
}

export interface FloorAreaCap {
  /** The binding total floor area: the lowest of FAR, the office road tier and the frontage size limit. */
  sqm: number;
  /** FAR alone, for reference. */
  farSqm: number;
  ruleId: RuleId;
  reason: string;
}

function officeReason(ctx: Context): string {
  const w = widestRoadM(ctx);
  const cap = officeCapFor(ctx);
  const next = [...Y8.officeTiers].reverse().find((t) => t.roadM > w);
  if (nearStation(ctx) || !next) return `Up to ${fmt0(cap)} sqm, the most an office may have in ย.8.`;
  return `Up to ${fmt0(cap)} sqm on a ${fmt1(w)} m road; more needs a ${next.roadM} m road or a station within 500 m, and ${stationText(ctx)}.`;
}

/** The total floor area any design can reach on this plot, and the rule that sets it. */
export function floorAreaCap(ctx: Context, plotAreaSqm: number, status: FrontageStatus): FloorAreaCap {
  const farSqm = Y8.far * plotAreaSqm;
  const { minLengthM, minRoadM, bigRoadM, bigAreaSqm } = Y8.frontage;
  const w = widestRoadM(ctx);
  const size: Omit<FloorAreaCap, "farSqm"> = !status.ok
    ? {
        sqm: sizeCapSqm(status, "low-rise"),
        ruleId: "high-rise-frontage",
        reason: !ctx.frontages.length
          ? "Kept under 10,000 sqm until you pick the road your plot faces."
          : w < minRoadM
            ? `Kept under 10,000 sqm: the road is ${fmt1(w)} m wide, and 10,000 sqm or more needs ${minLengthM} m of frontage on a road of ${minRoadM} m or more.`
            : `Kept under 10,000 sqm: no plot side of ${minLengthM} m faces a road of ${minRoadM} m or more.`,
      }
    : {
        sqm: sizeCapSqm(status, "high-rise"),
        ruleId: "high-rise-frontage",
        reason: `Up to ${fmt0(bigAreaSqm)} sqm: more needs ${minLengthM} m of frontage on a road of ${bigRoadM} m or more.`,
      };
  const options: Omit<FloorAreaCap, "farSqm">[] = [
    { sqm: farSqm, ruleId: "far", reason: `FAR ${Y8.far} on ${fmt0(plotAreaSqm)} sqm of land.` },
    ...(ctx.buildingType === "office"
      ? [{ sqm: officeCapFor(ctx), ruleId: "office-floor-area", reason: officeReason(ctx) }]
      : []),
    ...(ctx.buildingType === "hotel"
      ? [
          {
            sqm: hotelCapSqm(ctx),
            ruleId: "hotel-rooms",
            reason: ctx.frontages.length
              ? `Over ${Y8.hotel.maxRooms} rooms needs a ${Y8.hotel.roadM} m road or a station within 500 m; this road is ${fmt1(w)} m and ${stationText(ctx)}, so ${Y8.hotel.maxRooms} rooms at most.`
              : `Up to ${Y8.hotel.maxRooms} rooms until you pick the road your plot faces.`,
          },
        ]
      : []),
    size,
  ];
  const best = options.reduce((a, b) => (b.sqm < a.sqm ? b : a));
  return { ...best, farSqm };
}

/** Height where the road rule leaves nothing, or the display cap. */
function envelopeTop(ctx: Context, regime: Regime): number {
  let top = regime === "low-rise" ? LOW_RISE_TOP_M : ENVELOPE_CAP_M;
  if (isOn(ctx, "road-height")) {
    const relaxed = isOn(ctx, "corner-plot") ? cornerRelief(ctx).relaxed : new Set<number>();
    ctx.frontages.forEach((f, i) => {
      if (!relaxed.has(i)) top = Math.min(top, 2 * (f.widthM + f.depthM));
    });
  }
  return top;
}

/** Heights where some depth changes step, so slices break exactly there. */
function breakpoints(ctx: Context, top: number): number[] {
  const f = ctx.assumptions.floorToFloorM;
  const hs = [Math.min(Y8.side.stepHeightM, (Y8.side.stepStorey - 1) * f), Y8.clearSpace.stepHeightM];
  for (const fr of ctx.frontages) {
    for (const d of [frontSetbackM(fr.widthM), Y8.clearSpace.lowM, Y8.clearSpace.highM, Y8.highRiseClearanceM]) {
      hs.push(2 * (fr.widthM + d));
    }
  }
  // 1 m steps until a road height plane can start to bite (2 x road width), 2 m above.
  // Each slice holds the plate at the top of its interval, so wider steps only make the
  // stair more conservative; designs still clip to the exact plate at every floor.
  const slopeStart = isOn(ctx, "road-height") && ctx.frontages.length ? 2 * Math.min(...ctx.frontages.map((fr) => fr.widthM)) : top;
  for (let h = 1; h < top; h += h < slopeStart ? 1 : 2) hs.push(h);
  hs.push(top);
  return [...new Set(hs.filter((h) => h > 0 && h <= top).map((h) => Math.round(h * 1000) / 1000))].sort((a, b) => a - b);
}

/**
 * Slices from the ground up. Each slice holds from its height to the next one, and its plate
 * is the plate at the top of that interval, so the stack never pokes outside the rules.
 * Consecutive equal plates merge into one slice.
 */
export function buildEnvelope(ctx: Context, regime: Regime, slicer: Slicer, status: FrontageStatus): LocalEnvelope {
  const available = regime === "low-rise" || status.ok;
  const top = envelopeTop(ctx, regime);
  const slices: LocalSlice[] = [];
  let lower = 0;
  let maxHeightM = 0;
  for (const h of breakpoints(ctx, top)) {
    const shape = slicer(h, { buildingTopM: regime === "high-rise" ? Math.max(h, Y8.highRiseM) : h });
    const areaSqm = shapeArea(shape);
    if (areaSqm < MIN_PLATE_SQM) break;
    const last = slices[slices.length - 1];
    if (!last || last.shape !== shape) slices.push({ heightM: lower, shape, areaSqm });
    lower = h;
    maxHeightM = h;
  }
  return {
    regime,
    available,
    ...(available ? {} : { unavailableReason: status.reason }),
    slices,
    maxHeightM,
  };
}

const fmt0 = (x: number) => Math.round(x).toLocaleString("en-US");
const fmt1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function frontText(w: number): string {
  const d = frontSetbackM(w);
  return w < 10 ? `${fmt1(d)} m from the plot edge (6 m from the road centreline)` : `${fmt1(d)} m from the plot edge`;
}

/** The rule list for this plot, one result per record that applies to the building type. */
export function evaluateRules(ctx: Context, plotAreaSqm: number, status: FrontageStatus): RuleResult[] {
  const maxFloor = Y8.far * plotAreaSqm;
  const type = ctx.buildingType;
  const cap = floorAreaCap(ctx, plotAreaSqm, status).sqm;
  const needs = openSpaceNeeds(plotAreaSqm, cap, 0, type);
  const noRoad = ctx.frontages.length === 0;
  const roads = ctx.frontages.map((f) => `${fmt1(f.widthM)} m road`);
  const out: Record<string, RuleResult> = {
    "land-use": { ruleId: "land-use", status: "pass", valueText: "Allowed" },
    far: { ruleId: "far", status: "info", valueText: `max ${fmt0(maxFloor)} sqm` },
    osr: { ruleId: "osr", status: "info", valueText: `at least ${fmt0(Y8.osrOfFloorArea * cap)} sqm at full floor area` },
    permeable: { ruleId: "permeable", status: "info", valueText: `at least ${fmt0(needs.permeableSqm)} sqm` },
    "open-space-land": { ruleId: "open-space-land", status: "info", valueText: `at least ${fmt0(Y8.openSpace.residential.land * plotAreaSqm)} sqm` },
    "open-space-floor": { ruleId: "open-space-floor", status: "info", valueText: "30% of the largest floor" },
    "open-space-land-office": { ruleId: "open-space-land-office", status: "info", valueText: `at least ${fmt0(Y8.openSpace.other.land * plotAreaSqm)} sqm` },
    "open-space-floor-office": { ruleId: "open-space-floor-office", status: "info", valueText: "10% of the largest floor" },
    "office-floor-area": noRoad
      ? { ruleId: "office-floor-area", status: "needs-input", valueText: "max 1,000 sqm until a road is picked" }
      : {
          ruleId: "office-floor-area",
          status: "info",
          valueText: nearStation(ctx)
            ? `max ${fmt0(officeCapFor(ctx))} sqm: ${stationText(ctx)}`
            : `max ${fmt0(officeCapFor(ctx))} sqm on a ${fmt1(widestRoadM(ctx))} m road`,
        },
    "office-station": nearStation(ctx)
      ? { ruleId: "office-station", status: "pass", valueText: `Within 500 m of ${ctx.station!.name} (${distanceText(ctx.station!.distanceM)}): up to 10,000 sqm` }
      : { ruleId: "office-station", status: "info", valueText: `Not near a station: ${stationText(ctx)}` },
    "hotel-rooms": noRoad
      ? { ruleId: "hotel-rooms", status: "needs-input", valueText: "Up to 50 rooms until a road is picked" }
      : widestRoadM(ctx) >= Y8.hotel.roadM
        ? { ruleId: "hotel-rooms", status: "pass", valueText: `Over 50 rooms allowed on a ${fmt1(widestRoadM(ctx))} m road` }
        : nearStation(ctx)
          ? { ruleId: "hotel-rooms", status: "pass", valueText: `Over 50 rooms allowed: ${stationText(ctx)}` }
          : {
              ruleId: "hotel-rooms",
              status: "info",
              valueText: `Up to 50 rooms (${fmt0(hotelCapSqm(ctx))} sqm) on a ${fmt1(widestRoadM(ctx))} m road`,
              detail: `More needs a 16 m road or a station within 500 m; ${stationText(ctx)}.`,
            },
    "hotel-parking": { ruleId: "hotel-parking", status: "info", valueText: "Not counted: check by hand" },
    "hotel-eia": { ruleId: "hotel-eia", status: "info", valueText: "Likely needed from 80 rooms, check" },
    "commerce-floor-area": noRoad
      ? { ruleId: "commerce-floor-area", status: "needs-input", valueText: "Shops up to 5,000 sqm until a road is picked" }
      : {
          ruleId: "commerce-floor-area",
          status: "info",
          valueText: nearStation(ctx)
            ? `No shop size limit: ${stationText(ctx)}`
            : Number.isFinite(commerceCapFor(ctx))
              ? `Shops up to ${fmt0(commerceCapFor(ctx))} sqm on a ${fmt1(widestRoadM(ctx))} m road`
              : `No shop size limit on a ${fmt1(widestRoadM(ctx))} m road`,
        },
    "serviced-licence": {
      ruleId: "serviced-licence",
      status: "info",
      valueText: "Not checked: stays under a month need a hotel licence",
      detail: "With a hotel licence, over 50 rooms needs a 16 m road or a station within 500 m.",
    },
    "parking-office": { ruleId: "parking-office", status: "info", valueText: "Not counted: check by hand" },
    "front-setback": noRoad
      ? { ruleId: "front-setback", status: "needs-input", valueText: "Pick the road your plot faces" }
      : { ruleId: "front-setback", status: "info", valueText: ctx.frontages.map((f) => frontText(f.widthM)).join("; "), detail: roads.join("; ") },
    "road-height": noRoad
      ? { ruleId: "road-height", status: "needs-input", valueText: "Pick the road your plot faces" }
      : {
          ruleId: "road-height",
          status: "info",
          valueText: ctx.frontages
            .map((f) => `${fmt0(2 * (f.widthM + frontSetbackM(f.widthM)))} m at the front setback line`)
            .join("; "),
          detail: "Rises 2 m for every metre further back from the road.",
        },
    "corner-plot": (() => {
      const relief = cornerRelief(ctx);
      if (!relief.applies) return { ruleId: "corner-plot", status: "info" as const, valueText: `Does not apply: ${relief.reason}` };
      const wide = ctx.frontages[relief.wide!];
      return {
        ruleId: "corner-plot",
        status: "info" as const,
        valueText: `Applies: height follows the ${fmt1(wide.widthM)} m road within 60 m of it`,
        detail: "Both front setbacks still apply.",
      };
    })(),
    "side-setback": { ruleId: "side-setback", status: "info", valueText: "3 m (2 m for 2 storeys and up to 9 m)" },
    "clear-space": { ruleId: "clear-space", status: "info", valueText: "2 m (1 m up to 15 m)" },
    "high-rise-definition": { ruleId: "high-rise-definition", status: "info", valueText: "23 m or 10,000 sqm" },
    "high-rise-clearance": { ruleId: "high-rise-clearance", status: "info", valueText: "6 m ring for a high-rise" },
    "high-rise-frontage": noRoad
      ? { ruleId: "high-rise-frontage", status: "needs-input", valueText: "Pick the road your plot faces" }
      : status.ok
        ? {
            ruleId: "high-rise-frontage",
            status: "pass",
            valueText: `${fmt1(status.best!.lengthM)} m on a ${fmt1(status.best!.widthM)} m road`,
            detail: status.okLarge ? undefined : "Up to 30,000 sqm; more needs an 18 m road.",
          }
        : { ruleId: "high-rise-frontage", status: "fail", valueText: "High-rise not allowed", detail: status.reason },
    "road-link": { ruleId: "road-link", status: "info", valueText: "Not checked from map data: check by hand" },
    parking: (() => {
      const big = (ctx.unitMix ?? []).filter((m) => m.sizeSqm >= Y8.parking.minUnitSqm);
      if (ctx.unitMix) {
        return {
          ruleId: "parking",
          status: "info" as const,
          valueText: big.length
            ? `1 space per unit of ${Y8.parking.minUnitSqm} sqm or more (${big.map((m) => m.type).join(", ")})`
            : `Not required: every unit in the mix is under ${Y8.parking.minUnitSqm} sqm`,
          detail: "From the unit mix (an assumption you can change).",
        };
      }
      return {
        ruleId: "parking",
        status: "info" as const,
        valueText:
          ctx.assumptions.avgUnitSqm >= Y8.parking.minUnitSqm
            ? "1 space per unit"
            : `Not required for units under ${Y8.parking.minUnitSqm} sqm`,
        detail: `Average unit ${fmt0(ctx.assumptions.avgUnitSqm)} sqm (an assumption you can change).`,
      };
    })(),
    "parking-large": {
      ruleId: "parking-large",
      status: "info",
      valueText: "1 space per 120 sqm for a large building",
      detail: "Unconfirmed rule. The larger of this and the unit rule counts.",
    },
    eia: { ruleId: "eia", status: "info", valueText: "Likely needed, check: from 80 units or 4,000 sqm" },
  };
  return RULES.filter((r) => r.appliesTo.includes(type)).map((r) => {
    const res = out[r.id];
    if (r.toggleable && ctx.disabled.has(r.id)) return { ...res, status: "ignored" as const, detail: ignoredDetail(ctx, r.id, status) };
    return res;
  });
}

const sameEnvelope = (a: LocalEnvelope, b: LocalEnvelope) =>
  a.maxHeightM === b.maxHeightM &&
  a.slices.length === b.slices.length &&
  a.slices.every((s, i) => s.heightM === b.slices[i].heightM && Math.abs(s.areaSqm - b.slices[i].areaSqm) < 0.5);

/** Says whether a switched-off rule changes the envelope on this plot, by building it with the rule back on. */
function ignoredDetail(ctx: Context, id: RuleId, status: FrontageStatus): string {
  const withRule: Context = { ...ctx, disabled: new Set([...ctx.disabled].filter((d) => d !== id)) };
  const off = makeSlicers(ctx);
  const on = makeSlicers(withRule);
  const regimes: Regime[] = status.ok ? ["low-rise", "high-rise"] : ["low-rise"];
  const idle = regimes.filter((g) => sameEnvelope(buildEnvelope(ctx, g, off[g], status), buildEnvelope(withRule, g, on[g], status)));
  if (!idle.length) return "Ignored by you";
  if (idle.length === regimes.length) {
    return id === "corner-plot"
      ? "Switched off, but no effect here: the two-roads rule does not apply to this plot."
      : "Switched off, but no effect here: other rules are stricter on every edge.";
  }
  const [g] = idle;
  const other = g === "high-rise" ? "low-rise" : "high-rise";
  const ringWins = g === "high-rise" && (id === "front-setback" || id === "side-setback" || id === "clear-space");
  const why = ringWins ? "the 6 m high-rise clearance is stricter" : "other rules are stricter on every edge";
  return `Switched off, but no effect on the ${g} envelope: ${why}. The ${other} envelope still changes.`;
}
