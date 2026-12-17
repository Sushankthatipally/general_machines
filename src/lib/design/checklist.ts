/**
 * Pass/fail checklist for one design: one row per rule in the rule list, with the margin.
 */
import { shapeArea, subtractShapes } from "../geometry/shape";
import { cornerRelief, isOn, openSpaceNeeds, widestRoadM, type Context } from "../rules/evaluate";
import { RULES, Y8, clearSpaceM, frontSetbackM, isLargeBuilding, officeCapSqm, sideSetbackM } from "../rules/y8";
import type { Check, CheckStatus, RuleId, UnitMixEntry } from "../types";
import type { DesignInputs, LocalDesign } from "./generate";
import { unitsFor } from "./units";

/** Rough gross floor area per parking space, aisles included (an estimate, not a layout). */
const PARKING_SQM_PER_SPACE = 30;
/** Floor area outside its envelope slice above this is a real breach, not numeric noise. */
const OUTSIDE_TOLERANCE_SQM = 0.5;

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
const n1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export interface DesignSummary {
  far: number;
  openSpaceSqm: number;
  units: number;
  parkingSpaces: number;
  sellableSqm: number;
  unitMix?: (UnitMixEntry & { count: number })[];
  checks: Check[];
  passes: boolean;
  failReason?: string;
}

export function checkDesign(ctx: Context, inp: DesignInputs, d: LocalDesign): DesignSummary {
  const plot = inp.plotAreaSqm;
  const gfa = d.totalFloorAreaSqm;
  const open = plot - d.footprintSqm;
  const largest = Math.max(0, ...d.floors.map((f) => f.areaSqm));
  const isOffice = ctx.buildingType === "office";
  const needs = openSpaceNeeds(plot, gfa, largest, ctx.buildingType);
  // Units and parking counts are residential logic; offices have neither here.
  const u = unitsFor(gfa, ctx.assumptions.netToGross, ctx.assumptions.avgUnitSqm, ctx.unitMix);
  const units = isOffice ? 0 : u.units;
  const bigUnits = isOffice ? 0 : u.parkingUnits;
  const unitParking = bigUnits * Y8.parking.perUnit;
  const large = isLargeBuilding(gfa, largest, d.heightM);
  const largeParking = !isOffice && large ? Math.ceil(gfa / Y8.largeBuilding.sqmPerSpace) : 0;
  const parking = Math.max(unitParking, largeParking);
  const road = widestRoadM(ctx);
  const officeCap = officeCapSqm(road);
  const highRise = d.heightM >= Y8.highRiseM;
  const veryLarge = gfa >= Y8.veryLargeSqm;
  const needsMr33 = highRise || veryLarge;
  const noRoad = ctx.frontages.length === 0;
  const status = inp.status;

  // Every floor must sit inside its regime's plate at the floor's top.
  const slice = inp.slicers[d.regime];
  const outside = d.floors.reduce((s, f) => {
    const plate = slice(f.topM, { buildingTopM: d.heightM });
    return f.shape === plate ? s : s + shapeArea(subtractShapes(f.shape, plate));
  }, 0);
  const inside = outside <= OUTSIDE_TOLERANCE_SQM;
  const envStatus = (id: RuleId, applies = true): CheckStatus =>
    !isOn(ctx, id) ? "ignored" : !applies ? "pass" : inside ? "pass" : "fail";
  const envActual = inside ? "Inside the envelope" : `${n1(outside)} sqm outside the envelope`;

  const rows: Record<string, Omit<Check, "ruleId" | "label">> = {
    "land-use": { status: "pass", actual: "Condo", limit: "Allowed in ย.8" },
    "office-floor-area": {
      status: gfa <= officeCap ? "pass" : "fail",
      actual: `${n0(gfa)} sqm`,
      limit: `max ${n0(officeCap)} sqm on a ${n1(road)} m road`,
      note: "Capped by road width only. Within 500 m of a station allows up to 10,000 sqm on any road; not checked.",
    },
    "office-station": { status: "not-checked", actual: "Not checked", limit: "Within 500 m of a station", note: "We have no station data." },
    "parking-office": { status: "not-checked", actual: "Not counted", limit: "Office parking rules", note: "Check office parking by hand." },
    far: {
      status: gfa <= Y8.far * plot ? "pass" : "fail",
      actual: `${n0(gfa)} sqm (FAR ${(plot ? gfa / plot : 0).toFixed(2)})`,
      limit: `max ${n0(Y8.far * plot)} sqm`,
    },
    permeable: highRise
      ? {
          status: "not-checked",
          actual: `${n0(open)} sqm open`,
          limit: `at least ${n0(needs.permeableSqm)} sqm permeable`,
          note: "Not checked against the fire-truck road in the 6 m ring, which may take planting space.",
        }
      : {
          status: open >= needs.permeableSqm ? "pass" : "fail",
          actual: `${n0(open)} sqm open`,
          limit: `at least ${n0(needs.permeableSqm)} sqm permeable`,
          note: "Passes if at least this much of the open space stays unpaved and planted.",
        },
    "front-setback": noRoad
      ? { status: "not-checked", actual: "No road edge picked", limit: "Pick the road your plot faces" }
      : {
          status: envStatus("front-setback"),
          actual: envActual,
          limit: ctx.frontages.map((f) => `${n1(frontSetbackM(f.widthM))} m from the ${n1(f.widthM)} m road`).join("; "),
        },
    "road-height": noRoad
      ? { status: "not-checked", actual: `${n1(d.heightM)} m tall`, limit: "Pick the road your plot faces" }
      : {
          status: envStatus("road-height"),
          actual: `${n1(d.heightM)} m tall, ${inside ? "inside the slope" : "outside the slope"}`,
          limit: "2 x the distance to the far side of the road",
        },
    "side-setback":
      d.regime === "high-rise"
        ? { status: envStatus("side-setback", false), actual: "6 m ring kept", limit: "3 m", note: "The high-rise 6 m ring is wider." }
        : {
            status: envStatus("side-setback"),
            actual: envActual,
            limit: `${n0(sideSetbackM(d.heightM, ctx.assumptions.floorToFloorM))} m from side and rear boundaries`,
          },
    "corner-plot": (() => {
      if (!isOn(ctx, "corner-plot")) return { status: "ignored" as const, actual: "Ignored by you", limit: "Wider road's height plane within 60 m" };
      const relief = cornerRelief(ctx);
      return relief.applies
        ? {
            status: envStatus("corner-plot"),
            actual: `Height follows the ${n1(ctx.frontages[relief.wide!].widthM)} m road`,
            limit: "Within 60 m of the wider road",
          }
        : { status: "pass" as const, actual: "Not applicable", limit: relief.reason ?? "Two roads of different widths" };
    })(),
    "clear-space": { status: envStatus("clear-space"), actual: envActual, limit: `${n0(clearSpaceM(d.heightM))} m all round` },
    "high-rise-definition": {
      status: "pass",
      actual: `${needsMr33 ? "High-rise or very large" : "Low-rise"}: ${n1(d.heightM)} m, ${n0(gfa)} sqm`,
      limit: "23 m / 10,000 sqm",
    },
    "high-rise-clearance": needsMr33
      ? {
          status: !isOn(ctx, "high-rise-clearance") ? "ignored" : d.regime === "high-rise" && inside ? "pass" : "fail",
          actual: d.regime === "high-rise" ? "6 m ring kept" : "No 6 m ring",
          limit: "6 m from every boundary and road",
        }
      : { status: "pass", actual: "Not needed", limit: "Applies from 23 m or 10,000 sqm" },
    "high-rise-frontage": !needsMr33
      ? { status: "pass", actual: "Not needed", limit: "Applies from 23 m or 10,000 sqm" }
      : {
          status: status.ok && (gfa <= Y8.frontage.bigAreaSqm || status.okLarge) ? "pass" : "fail",
          actual: status.best ? `${n1(status.best.lengthM)} m on a ${n1(status.best.widthM)} m road` : "No qualifying frontage",
          limit:
            gfa > Y8.frontage.bigAreaSqm ? "12 m on a road of 18 m or more" : "12 m on a road of 10 m or more",
          note: status.ok ? undefined : status.reason,
        },
    "road-link": needsMr33
      ? { status: "not-checked", actual: "Check by hand", limit: "Links to another public road of 10 m or more" }
      : { status: "pass", actual: "Not needed", limit: "Applies from 23 m or 10,000 sqm" },
    parking:
      unitParking > 0
        ? {
            status: "not-checked",
            actual: `${n0(unitParking)} spaces for ${n0(bigUnits)} units of ${Y8.parking.minUnitSqm} sqm or more`,
            limit: "1 per unit",
            note: `Counted, not laid out. Counted per unit of ${Y8.parking.minUnitSqm} sqm or more; how a mixed building is counted is not confirmed. About ${n0(parking * PARKING_SQM_PER_SPACE)} sqm of the floor area goes to parking (estimate, 30 sqm per space).`,
          }
        : {
            status: "pass",
            actual: `0 spaces for ${n0(units)} units`,
            limit: `Not required: units under ${Y8.parking.minUnitSqm} sqm`,
          },
    "parking-large": large
      ? {
          status: "not-checked",
          actual: `${n0(largeParking)} spaces`,
          limit: "1 per 120 sqm",
          note: `Unconfirmed rule. Counted, not laid out. About ${n0(parking * PARKING_SQM_PER_SPACE)} sqm of the floor area goes to parking (estimate, 30 sqm per space).`,
        }
      : { status: "pass", actual: "Not a large building", limit: "Applies from 2,000 sqm, or 15 m with over 1,000 sqm" },
    eia:
      units >= Y8.eia.units || gfa >= Y8.eia.floorAreaSqm
        ? {
            status: "not-checked",
            actual: `${n0(units)} units, ${n0(gfa)} sqm`,
            limit: "80 units or 4,000 sqm",
            note: "Likely needed, check. The threshold is not yet confirmed against the notice.",
          }
        : { status: "pass", actual: `${n0(units)} units, ${n0(gfa)} sqm`, limit: "Under 80 units and 4,000 sqm" },
  };
  for (const r of needs.rows) {
    rows[r.id] = {
      status: open >= r.needSqm - 0.5 ? "pass" : "fail",
      actual: `${n0(open)} sqm open`,
      limit: `at least ${n0(r.needSqm)} sqm`,
      binding: r.binding,
    };
  }

  const checks: Check[] = RULES.filter((r) => r.appliesTo.includes(ctx.buildingType)).map((r) => ({
    ruleId: r.id,
    label: r.nameEn,
    ...rows[r.id],
  }));
  const failing = checks.find((c) => c.status === "fail");
  const failReason = !d.floors.length
    ? "No floor fits: the setbacks leave too little room on this plot."
    : failing
      ? `${failing.label}: ${failing.actual} against ${failing.limit}`
      : undefined;

  return {
    far: plot ? gfa / plot : 0,
    openSpaceSqm: open,
    units,
    parkingSpaces: parking,
    sellableSqm: u.sellableSqm,
    ...(!isOffice && u.mix ? { unitMix: u.mix } : {}),
    checks,
    passes: !failReason,
    ...(failReason ? { failReason } : {}),
  };
}
