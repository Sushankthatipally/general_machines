/**
 * Answers to the suggestion chips, written in plain code from the engine result and the
 * "why this limit" explainer. Used when the AI is off, out of quota or fails.
 * Rule citations are written as [rule-id], the same way the model is told to cite.
 */
import { explainLimits, type Explanation } from "../explain";
import { defaultAssumptions } from "../rules/evaluate";
import { PERMITS_NOTE, permitsFor } from "../permits";
import { RULES, USES, Y8 } from "../rules/y8";
import type { Design, EngineResult, PlotInput, RuleId } from "../types";
import { m, n0 } from "./format";
import { translate, type MessageKey, type Vars } from "../i18n";
import { nearbyAnswer, valueAnswer, type SiteFacts, type ValueFacts } from "./extras";
import { landAnswer, landIntent, type LandQuery } from "./land-request";
import { plotAnswer, type PlotProposal } from "./plot-request";

export { landIntent };
import { whatIf, type InputChange } from "./what-if";

export type ChipId =
  | "why-height"
  | "floor-area"
  | "road-what-if"
  | "more-units"
  | "permits"
  | "nearby"
  | "value"
  | "make-plot"
  | "find-land";

export interface Chip {
  id: ChipId;
  /** The question in English. The code answers read sizes from it, so it stays English on a Thai screen. */
  label: string;
  /** What the chip shows, in the screen language. */
  msg: { key: MessageKey; vars?: Vars };
}

const chip = (id: ChipId, key: MessageKey, vars?: Vars): Chip => ({ id, label: translate("en", key, vars), msg: { key, ...(vars ? { vars } : {}) } });

export interface Answer {
  text: string;
  /** A change the user can apply with one click. */
  proposal?: InputChange;
  /** A new plot the user can make with one click. */
  plot?: PlotProposal;
  /** Open land to search for, shown as a results card. */
  land?: LandQuery;
}

const RULE_IDS = new Set(RULES.map((r) => r.id));
const WHAT_IF_WIDTHS = [12, 18, 30];

/** Rule ids cited as [rule-id] in a text, known rules only, in order of first mention. */
export function citedRuleIds(text: string): RuleId[] {
  const ids = [...text.matchAll(/\[([a-z0-9-]+)\]/g)].map((x) => x[1]).filter((id) => RULE_IDS.has(id));
  return [...new Set(ids)];
}

function whatIfWidth(input: PlotInput | null): number {
  const widest = Math.max(0, ...(input?.roads ?? []).map((r) => r.widthM));
  return WHAT_IF_WIDTHS.find((w) => w > widest) ?? 10;
}

const COMPARE_KEY = {
  units: "chat.chip.moreUnits",
  rooms: "chat.chip.moreRooms",
  none: "chat.chip.moreFloorArea",
} as const;

/**
 * With no plot, the chips make one (answered by code, never the model). With a plot, they ask about it.
 * "here" means the middle of the map; with a pin dropped they say "at your pin".
 */
export function suggestionChips(input: PlotInput | null, opts: { hasPin?: boolean } = {}): Chip[] {
  if (!input) {
    const at = opts.hasPin ? "pin" : "here";
    return [
      chip("make-plot", `chat.chip.make1rai.${at}`),
      chip("make-plot", `chat.chip.make40x30.${at}`),
      chip("make-plot", `chat.chip.build2rai.${at}`),
      chip("find-land", "chat.chip.find1000"),
    ];
  }
  return [
    chip("why-height", "chat.chip.whyHeight"),
    chip("floor-area", "chat.chip.floorArea"),
    chip("road-what-if", "chat.chip.roadWhatIf", { width: whatIfWidth(input) }),
    chip("more-units", COMPARE_KEY[USES[input.buildingType].counts]),
    chip("permits", "chat.chip.permits"),
    chip("nearby", "chat.chip.nearby"),
    chip("value", "chat.chip.value"),
    chip("find-land", "chat.chip.findLike"),
  ];
}

/** Maps a typed question to the closest chip, for when the AI is unavailable. */
export function matchChip(text: string): ChipId | null {
  const t = text.toLowerCase();
  const land = landIntent(t);
  if (land) return land.kind === "find" ? "find-land" : "make-plot";
  if (/worth|\bvalue\b|price|apprais|land cost/.test(t)) return "value";
  if (/nearby|\bnear\b|station|\bbts\b|\bmrt\b|school|hospital|\bmalls?\b|\bparks?\b|\bwalk|flood/.test(t)) return "nearby";
  if (/permit|approv|licen[cs]e|\beia\b|register|registration|agenc/.test(t)) return "permits";
  if (/what if|wider|narrower|road (were|was|is) \d/.test(t)) return "road-what-if";
  if (/floor area|gfa|\bfar\b|floor space/.test(t)) return "floor-area";
  if (/units?\b|apartments?|rooms?\b|retail|shops?\b|which design|compare/.test(t)) return "more-units";
  if (/higher|height|tall|storey|story|high-rise|floors/.test(t)) return "why-height";
  return null;
}

type Ok = Extract<EngineResult, { ok: true }>;

/** Explainer entries as text, each followed by its rule citation. */
function cite(entries: Explanation[]): string[] {
  return entries.map((e) => (e.ruleId ? `${e.text} [${e.ruleId}]` : e.text));
}

function whyHeight(input: PlotInput, r: Ok, ex: Explanation[]): Answer {
  if (!input.roads.length) {
    return {
      text: "Pick the road your plot faces first. Until then the road rules [front-setback] [road-height] are not applied, so the height shown is not final.",
    };
  }
  const tallest = [...r.designs].sort((a, b) => b.heightM - a.heightM)[0];
  const lines = cite([
    ...ex.filter((e) => e.topic === "regime" || e.topic === "height"),
    ...ex.filter((e) => e.topic === "floor-area" && e.designId === tallest?.id),
  ]);
  return {
    text: lines.join("\n"),
    ...(r.metrics.regimeAvailable["high-rise"] ? {} : { proposal: { roadWidthM: whatIfWidth(input) } }),
  };
}

/** The FAR cap first, then a lower cap (office road tiers, high-rise frontage) with its reason when one binds. */
function floorArea(r: Ok, ex: Explanation[]): Answer {
  const m = r.metrics;
  const far = m.farCapSqm ?? m.maxFloorAreaSqm;
  const head = [`FAR ${Y8.far} allows ${Y8.far} x ${n0(m.plotAreaSqm)} sqm = ${n0(far)} sqm [far].`];
  if (m.maxFloorAreaRuleId && m.maxFloorAreaRuleId !== "far" && m.maxFloorAreaSqm < far) {
    const why = m.maxFloorAreaReason ? ` ${m.maxFloorAreaReason}` : "";
    head.push(`A lower cap binds: ${n0(m.maxFloorAreaSqm)} sqm.${why} [${m.maxFloorAreaRuleId}]`);
  }
  const designs = new Set(r.designs.map((d) => d.id));
  const lines = cite(ex.filter((e) => e.topic === "floor-area" && e.designId && designs.has(e.designId)));
  return { text: [...head, ...lines].join("\n") };
}

function roadWhatIf(input: PlotInput, width: number): Answer {
  const w = whatIf(input, { roadWidthM: width });
  if (!w.ok) return { text: w.message };
  const now = [...new Set(input.roads.map((x) => m(x.widthM)))].join(", ");
  const head = `If the road were ${m(width)} (now ${now}), the engine gives [front-setback] [road-height] [high-rise-frontage]:`;
  if (!w.rows.length) return { text: `${head}\nNothing in the results changes.` };
  const rows = w.rows.slice(0, 10).map((x) => `${x.label}: ${x.before} to ${x.after}`);
  return { text: [head, ...rows, ...w.notes].join("\n"), proposal: { roadWidthM: width } };
}

/** Compares the designs by what this building type counts: units, hotel rooms, or floor area for an office. */
function moreUnits(input: PlotInput, r: Ok): Answer {
  const a = { ...defaultAssumptions(input.buildingType), ...input.assumptions };
  const counts = USES[input.buildingType].counts;
  const score = (d: Design) => (counts === "units" ? d.units : counts === "rooms" ? (d.rooms ?? 0) : d.totalFloorAreaSqm);
  const sorted = [...r.designs].sort((x, y) => score(y) - score(x));
  if (!sorted.length) return { text: "No design fits on this plot yet." };
  const lines = sorted.map((d) => {
    const what =
      counts === "units"
        ? `${n0(d.units)} units, ${n0(d.totalFloorAreaSqm)} sqm`
        : counts === "rooms"
          ? `${n0(d.rooms ?? 0)} rooms, ${n0(d.totalFloorAreaSqm)} sqm`
          : `${n0(d.totalFloorAreaSqm)} sqm`;
    const shops = d.retailSqm !== undefined ? `, with ${n0(d.retailSqm)} sqm of shops` : "";
    return `${d.name}: ${what} on ${d.floors.length} floors${shops}` + (d.passes ? "." : `, but it fails: ${d.failReason}.`);
  });
  lines.unshift(`${sorted[0].name} gives the most.`);
  const share = `${Math.round(a.netToGross * 100)}%`;
  if (counts === "units") {
    lines.push(`Units assume ${n0(a.avgUnitSqm)} sqm on average and ${share} of floor area sellable. You can change both under assumptions.`);
  } else if (counts === "rooms") {
    lines.push(`Rooms assume ${n0(a.avgUnitSqm)} sqm each and ${share} of floor area lettable. You can change both under assumptions.`);
  }
  return { text: lines.join("\n") };
}

function permits(input: PlotInput, r: Ok, designId?: string): Answer {
  const d = r.designs.find((x) => x.id === designId) ?? r.designs[0];
  const steps = permitsFor(r, input, d?.id);
  const needed = steps
    .filter((s) => s.applies !== "no")
    .map((s, i) => `${i + 1}. ${s.title}${s.applies === "check" ? " (check)" : ""}, ${s.agency}: ${s.reason}`);
  const skipped = steps.filter((s) => s.applies === "no").map((s) => s.title);
  return {
    text: [
      d ? `Typical approvals for ${d.name}, in order:` : "Typical approvals, in order:",
      ...needed,
      ...(skipped.length ? [`Not needed: ${skipped.join(", ")}.`] : []),
      PERMITS_NOTE,
    ].join("\n"),
  };
}

/** Reads a road width like "15 m" from a typed question. */
function widthFrom(question: string | undefined): number | null {
  const x = question?.match(/(\d+(?:\.\d+)?)\s*(?:m\b|metre|meter)/i);
  return x ? Number(x[1]) : null;
}

/** Facts the browser loads beside the engine result: what is nearby and what the land is worth. */
export interface Extras {
  site?: SiteFacts | null;
  value?: ValueFacts | null;
}

export function fallbackAnswer(
  id: ChipId,
  input: PlotInput,
  result: EngineResult,
  question?: string,
  designId?: string,
  extras: Extras = {},
): Answer {
  if (!result.ok) return { text: `The plot does not compute yet: ${result.error.message}` };
  switch (id) {
    case "why-height":
      return whyHeight(input, result, explainLimits(result, input));
    case "floor-area":
      return floorArea(result, explainLimits(result, input));
    case "road-what-if":
      return roadWhatIf(input, widthFrom(question) ?? whatIfWidth(input));
    case "more-units":
      return moreUnits(input, result);
    case "permits":
      return permits(input, result, designId);
    case "nearby":
      return { text: extras.site ? nearbyAnswer(extras.site) : "Nearby places are still loading. Try again in a moment." };
    case "value":
      return { text: extras.value ? valueAnswer(extras.value) : "Land value is still loading. Try again in a moment." };
    case "make-plot":
      return plotAnswer(question ?? "", false);
    case "find-land":
      return landAnswer(question ?? "", { hasPin: false, plotAreaSqm: result.metrics.plotAreaSqm });
  }
}
