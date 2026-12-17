/**
 * "Why this limit": plain-English reasons for what binds on a plot.
 *
 * Stable contract (the rules panel and the chat's no-key fallback import it):
 *   explainLimits(result, input) -> Explanation[]
 * Pure and cheap: it reads the engine result and rebuilds only the road frontages, no slicing.
 * Order: error (alone, when the plot is invalid), regime, height, then per design
 * floor-area, footprint and one failing-check entry per failing check.
 * Every entry names its rule id and source clause. Edges are numbered from 1, as in the UI.
 */
import { makeFrame } from "./geometry/frame";
import { buildFrontages, type Frontage } from "./geometry/frontage";
import { shapeCentroid } from "./geometry/shape";
import { preparePlot } from "./geometry/plot";
import {
  ENVELOPE_CAP_M,
  LOW_RISE_TOP_M,
  commerceCapFor,
  cornerRelief,
  defaultAssumptions,
  hotelCapSqm,
  nearStation,
  nearestStation,
  officeCapFor,
  stationText,
  type Context,
} from "./rules/evaluate";
import { RULES, Y8 } from "./rules/y8";
import type { Design, DesignId, EngineResult, PlotInput, RuleId, RuleRecord } from "./types";

export type ExplanationTopic = "error" | "regime" | "height" | "floor-area" | "footprint" | "failing-check";

export interface Explanation {
  topic: ExplanationTopic;
  /** Set for per-design entries. */
  designId?: DesignId;
  /** The rule that binds or fails (empty for an invalid plot). */
  ruleId: RuleId;
  /** Short source, e.g. "MR55 clause 44; Bangkok clause 49". */
  source: string;
  /** One to three short sentences. */
  text: string;
}

const records = new Map(RULES.map((r) => [r.id, r]));

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
const n1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function shortDoc(doc: string): string {
  if (doc.startsWith("Bangkok City Plan")) return "City Plan 2556";
  if (doc.startsWith("Ministerial Regulation 55")) return "MR55";
  if (doc.startsWith("Ministerial Regulation 33")) return "MR33";
  if (doc.startsWith("Bangkok Building Control")) return "Bangkok ordinance";
  return doc;
}

/** "City Plan 2556 clause 15, paragraph 2 (1)" or, when the clause already names its law, the clause. */
export function sourceOf(id: RuleId): string {
  const r: RuleRecord | undefined = records.get(id);
  if (!r) return "";
  const c = r.source.clause;
  return /^(clause|section|parking)/.test(c) ? `${shortDoc(r.source.document)} ${c}` : c;
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

const edgesText = (f: Frontage) =>
  f.edgeIndices.length === 1 ? `edge ${f.edgeIndices[0] + 1}` : `edges ${f.edgeIndices.map((i) => i + 1).join(" and ")}`;

/** The rule context for a plot (frontages, assumptions, nearest station), without slicing. */
export function contextFor(input: PlotInput): Context | null {
  const frame = makeFrame(input.ring);
  const p = preparePlot(input.ring.map((q) => frame.toLocal(q)));
  if (!p.ok) return null;
  return {
    plot: p.plot,
    frontages: buildFrontages(p.plot, input.roads),
    roadEdges: new Set(input.roads.map((r) => r.edgeIndex)),
    buildingType: input.buildingType,
    disabled: new Set(input.disabledRules),
    assumptions: { ...defaultAssumptions(input.buildingType), ...input.assumptions },
    station: nearestStation(frame.toLngLat(shapeCentroid(p.plot.shape))),
  };
}

function shopFloors(d: Design): string {
  const n = d.floors.filter((f) => f.use === "retail").length;
  return n === 1 ? "ground floor" : `bottom ${n} floors`;
}

function explainDesign(d: Design, result: Extract<EngineResult, { ok: true }>, ctx: Context): Explanation[] {
  const out: Explanation[] = [];
  const plot = result.metrics.plotAreaSqm;
  const farCap = Y8.far * plot;
  const f = ctx.assumptions.floorToFloorM;
  const gfa = d.totalFloorAreaSqm;
  const isOffice = ctx.buildingType === "office";
  const widest = Math.max(0, ...ctx.frontages.map((fr) => fr.widthM));
  const officeCap = isOffice ? officeCapFor(ctx) : Infinity;
  const hotelCap = ctx.buildingType === "hotel" ? hotelCapSqm(ctx) : Infinity;
  const sizeCap = d.regime === "low-rise" ? Y8.veryLargeSqm - 1 : Infinity;

  if (!d.isReference) {
    const near = (cap: number) => gfa >= cap - Math.max(30, 0.02 * cap);
    if (!d.floors.length) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "side-setback",
        source: sourceOf("side-setback"),
        text: `${d.name} has no floors: the setbacks leave too little room for a floor of 30 sqm.`,
      });
    } else if (hotelCap <= Math.min(farCap, sizeCap) && near(hotelCap)) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "hotel-rooms",
        source: sourceOf("hotel-rooms"),
        text: `${d.name} stops at ${n0(gfa)} sqm (${n0(d.rooms ?? 0)} rooms). A hotel on a ${n1(widest)} m road may have at most ${Y8.hotel.maxRooms} rooms in ย.8 unless it is within 500 m of a station; ${stationText(ctx)}.`,
      });
    } else if (isOffice && officeCap <= Math.min(farCap, sizeCap) && near(officeCap)) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "office-floor-area",
        source: sourceOf("office-floor-area"),
        text: nearStation(ctx)
          ? `${d.name} stops at ${n0(gfa)} sqm. An office in ย.8 may have at most ${n0(officeCap)} sqm, even ${stationText(ctx)}.`
          : `${d.name} stops at ${n0(gfa)} sqm. An office on a ${n1(widest)} m road may have at most ${n0(officeCap)} sqm in ย.8; ${stationText(ctx)}.`,
      });
    } else if (farCap <= sizeCap && near(farCap)) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "far",
        source: sourceOf("far"),
        text: `${d.name} stops at ${n0(gfa)} sqm because FAR 6 caps floor area at ${n0(farCap)} sqm on this ${n0(plot)} sqm plot.`,
      });
    } else if (near(sizeCap)) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "high-rise-definition",
        source: sourceOf("high-rise-definition"),
        text: `${d.name} stays under 10,000 sqm. At 10,000 sqm it would be a very large building and need the high-rise rules.`,
      });
    } else if (d.regime === "low-rise" && d.heightM + f > LOW_RISE_TOP_M) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "high-rise-definition",
        source: sourceOf("high-rise-definition"),
        text: `${d.name} stops at ${n1(d.heightM)} m (${d.floors.length} floors, ${n0(gfa)} sqm). Another floor would reach 23 m and make it a high-rise.`,
      });
    } else {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "road-height",
        source: sourceOf("road-height"),
        text: `${d.name} stops at ${n1(d.heightM)} m (${n0(gfa)} sqm): above that the road height rule and setbacks leave too small a floor.`,
      });
    }

    if (ctx.buildingType === "mixed-use" && d.retailSqm) {
      const cap = commerceCapFor(ctx);
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "commerce-floor-area",
        source: sourceOf("commerce-floor-area"),
        text:
          `${d.name} has ${n0(d.retailSqm)} sqm of shops on its ${shopFloors(d)}, ` +
          (Number.isFinite(cap)
            ? `${d.retailSqm <= cap ? "within" : "over"} the ${n0(cap)} sqm allowed on a ${n1(widest)} m road.`
            : nearStation(ctx)
              ? `with no shop size limit ${stationText(ctx)}.`
              : `with no shop size limit on a ${n1(widest)} m road.`) +
          " Homes take the floors above.",
      });
    }
    if (ctx.buildingType === "serviced-apartment" && d.units) {
      out.push({
        topic: "floor-area",
        designId: d.id,
        ruleId: "serviced-licence",
        source: sourceOf("serviced-licence"),
        text:
          `${d.name} has ${n0(d.units)} units. Let by the day or week it needs a hotel licence` +
          (widest >= Y8.hotel.roadM
            ? `; the ${n1(widest)} m road allows over ${Y8.hotel.maxRooms} rooms.`
            : nearStation(ctx)
              ? `; being ${stationText(ctx)} allows over ${Y8.hotel.maxRooms} rooms.`
              : d.units > Y8.hotel.maxRooms
                ? `, and then over ${Y8.hotel.maxRooms} rooms needs a ${Y8.hotel.roadM} m road or a station within 500 m; this road is ${n1(widest)} m and ${stationText(ctx)}.`
                : "."),
      });
    }

    const binding = d.checks.find((c) => c.binding);
    const rec = binding && records.get(binding.ruleId);
    if (binding && rec && d.floors.length) {
      const need = Number(binding.limit.replace(/[^0-9.]/g, ""));
      const atCap = d.openSpaceSqm <= need + Math.max(5, 0.01 * plot);
      out.push({
        topic: "footprint",
        designId: d.id,
        ruleId: binding.ruleId,
        source: sourceOf(binding.ruleId),
        text: atCap
          ? `The footprint is held to ${n0(d.footprintSqm)} sqm so that at least ${n0(need)} sqm stays open, as the rule ${rec.nameEn.toLowerCase()} requires.`
          : `The footprint of ${n0(d.footprintSqm)} sqm is set by the setbacks. It leaves ${n0(d.openSpaceSqm)} sqm open, more than the ${n0(need)} sqm the rule ${rec.nameEn.toLowerCase()} requires.`,
      });
    }
  }

  for (const c of d.checks.filter((x) => x.status === "fail")) {
    out.push({
      topic: "failing-check",
      designId: d.id,
      ruleId: c.ruleId,
      source: sourceOf(c.ruleId),
      text: `${d.name} fails ${c.label.toLowerCase()}: ${c.actual} against ${c.limit}.${c.note ? ` ${c.note}` : ""}`,
    });
  }
  return out;
}

export function explainLimits(result: EngineResult, input: PlotInput): Explanation[] {
  if (!result.ok) return [{ topic: "error", ruleId: "", source: "", text: result.error.message }];
  const ctx = contextFor(input);
  if (!ctx) return [];
  const out: Explanation[] = [];
  const hr = result.envelopes["high-rise"];
  const fs = ctx.frontages;

  // Regime: why high-rise is or is not allowed.
  out.push(
    hr.available
      ? {
          topic: "regime",
          ruleId: "high-rise-frontage",
          source: sourceOf("high-rise-frontage"),
          text: "A high-rise is allowed: the plot has at least 12 m of frontage on a road of 10 m or more. Check by hand that this road links to another road of 10 m or more.",
        }
      : {
          topic: "regime",
          ruleId: "high-rise-frontage",
          source: sourceOf("high-rise-frontage"),
          text: `No high-rise here: ${lowerFirst(hr.unavailableReason ?? "The frontage test fails.")} So buildings stay under 23 m and under 10,000 sqm.`,
        },
  );

  // Height: which rule and edge set the tallest envelope.
  const maxH = result.metrics.maxHeightM;
  const roadOn = !ctx.disabled.has("road-height");
  const relief = !ctx.disabled.has("corner-plot") ? cornerRelief(ctx) : null;
  const limiting = fs
    .map((f, i) => ({ f, i, top: 2 * (f.widthM + f.depthM) }))
    .filter((x) => !relief?.relaxed.has(x.i))
    .sort((a, b) => a.top - b.top)[0];
  if (!hr.available) {
    out.push({
      topic: "height",
      ruleId: "high-rise-definition",
      source: sourceOf("high-rise-definition"),
      text: "The tallest building is just under 23 m: without a high-rise frontage it must stay under 23 m.",
    });
  } else if (roadOn && limiting && limiting.top < ENVELOPE_CAP_M) {
    const f = limiting.f;
    out.push({
      topic: "height",
      ruleId: "road-height",
      source: sourceOf("road-height"),
      text:
        `Height is limited by the ${n1(f.widthM)} m road on ${edgesText(f)}: at any point at most 2 x the distance to the far side of that road. ` +
        `The back of the plot is ${n1(f.depthM)} m from the road, so 2 x (${n1(f.depthM)} + ${n1(f.widthM)}) = ${n0(limiting.top)} m at most. ` +
        `The plate drops below 50 sqm at about ${n0(maxH)} m.` +
        (relief?.applies ? " On this corner plot the narrower road's height rule is replaced within 60 m of the wider road." : ""),
    });
  } else {
    out.push({
      topic: "height",
      ruleId: roadOn ? "high-rise-clearance" : "road-height",
      source: sourceOf(roadOn ? "high-rise-clearance" : "road-height"),
      text: `No road rule limits height here${roadOn ? "" : " because you switched it off"}. The envelope is drawn up to ${n0(maxH)} m; floor area (FAR) limits the building instead.`,
    });
  }

  for (const d of [...result.designs, result.reference]) out.push(...explainDesign(d, result, ctx));
  return out;
}
