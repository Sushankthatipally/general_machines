/**
 * Answers to the suggestion chips, written in plain code from the engine result. Used when
 * the AI is off, out of quota or fails, so the chat still explains the numbers.
 * Rule citations are written as [rule-id], the same way the model is told to cite.
 */
import { DEFAULT_ASSUMPTIONS } from "../rules/evaluate";
import { RULES, Y8 } from "../rules/y8";
import type { Design, EngineResult, PlotInput, RuleId } from "../types";
import { m, n0, n1 } from "./format";
import { whatIf, type InputChange } from "./what-if";

export type ChipId = "why-height" | "floor-area" | "road-what-if" | "more-units";

export interface Chip {
  id: ChipId;
  label: string;
}

export interface Answer {
  text: string;
  /** A change the user can apply with one click. */
  proposal?: InputChange;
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

export function suggestionChips(input: PlotInput | null): Chip[] {
  return [
    { id: "why-height", label: "Why can't I build higher?" },
    { id: "floor-area", label: "What limits the floor area?" },
    { id: "road-what-if", label: `What if the road were ${whatIfWidth(input)} m?` },
    { id: "more-units", label: "Which design gives more units?" },
  ];
}

/** Maps a typed question to the closest chip, for when the AI is unavailable. */
export function matchChip(text: string): ChipId | null {
  const t = text.toLowerCase();
  if (/what if|wider|narrower|road (were|was|is) \d/.test(t)) return "road-what-if";
  if (/floor area|gfa|\bfar\b|floor space/.test(t)) return "floor-area";
  if (/units?\b|apartments?|which design|compare/.test(t)) return "more-units";
  if (/higher|height|tall|storey|story|high-rise|floors/.test(t)) return "why-height";
  return null;
}

type Ok = Extract<EngineResult, { ok: true }>;

function whyHeight(input: PlotInput, r: Ok): Answer {
  if (!input.roads.length) {
    return {
      text: "Pick the road your plot faces first. Until then the road rules [front-setback] [road-height] are not applied, so the height shown is not final.",
    };
  }
  const high = r.envelopes["high-rise"];
  if (!r.metrics.regimeAvailable["high-rise"]) {
    return {
      text:
        `From ${Y8.highRiseM} m a building counts as a high-rise [high-rise-definition]. ` +
        `A high-rise needs at least ${Y8.frontage.minLengthM} m of frontage on a road of ${Y8.frontage.minRoadM} m or more [high-rise-frontage]. ` +
        `${high.unavailableReason ?? "This plot does not meet that."} ` +
        `So the envelope stops just under ${Y8.highRiseM} m, at ${n1(r.metrics.maxHeightM)} m.`,
      proposal: { roadWidthM: whatIfWidth(input) },
    };
  }
  const roadRule = r.rules.find((x) => x.ruleId === "road-height");
  const parts = [`The envelope can reach ${n1(r.metrics.maxHeightM)} m.`];
  if (roadRule?.status === "ignored") {
    parts.push("You switched off the road height rule [road-height], so only the other setbacks shape the top.");
  } else {
    parts.push(
      `The cap comes from the road: no point of the building may be higher than 2 times its distance to the far side of the road [road-height]` +
        (roadRule ? ` (${roadRule.valueText}).` : "."),
    );
  }
  const tallest = [...r.designs].sort((a, b) => b.heightM - a.heightM)[0];
  if (tallest && tallest.heightM < r.metrics.maxHeightM - 1) {
    const usesFar = tallest.totalFloorAreaSqm >= 0.97 * r.metrics.maxFloorAreaSqm;
    parts.push(
      usesFar
        ? `The designs stop lower: ${tallest.name} is ${n1(tallest.heightM)} m because it already uses the ${n0(r.metrics.maxFloorAreaSqm)} sqm floor area cap [far].`
        : `The designs stop lower: ${tallest.name} is ${n1(tallest.heightM)} m. Total floor area is capped at ${n0(r.metrics.maxFloorAreaSqm)} sqm [far], and open space takes part of the plot [${openSpaceRule(tallest)}].`,
    );
  }
  return { text: parts.join(" ") };
}

function openSpaceRule(d: Design): RuleId {
  return d.checks.find((c) => c.binding)?.ruleId ?? "open-space-land";
}

function floorArea(r: Ok): Answer {
  const cap = r.metrics.maxFloorAreaSqm;
  const lines = [
    `Total floor area may be at most FAR ${Y8.far} times the plot: ${Y8.far} x ${n0(r.metrics.plotAreaSqm)} sqm = ${n0(cap)} sqm [far].`,
  ];
  for (const d of r.designs) {
    const pct = cap ? Math.round((d.totalFloorAreaSqm / cap) * 100) : 0;
    let why: string;
    if (d.totalFloorAreaSqm >= 0.97 * cap) why = "it uses almost all of the cap";
    else if (d.regime === "low-rise" && !r.metrics.regimeAvailable["high-rise"])
      why = `it must stay under ${Y8.highRiseM} m because a high-rise is not allowed here [high-rise-frontage]`;
    else if (d.regime === "low-rise") why = `it is kept under ${Y8.highRiseM} m on purpose, to avoid the high-rise rules [high-rise-definition]`;
    else why = `open space of at least ${n0(r.metrics.requiredOpenSpaceSqm)} sqm [${openSpaceRule(d)}] and the setbacks limit each floor`;
    lines.push(`${d.name}: ${n0(d.totalFloorAreaSqm)} sqm, ${pct}% of the cap; ${why}.`);
  }
  return { text: lines.join("\n") };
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

function moreUnits(input: PlotInput, r: Ok): Answer {
  const a = { ...DEFAULT_ASSUMPTIONS, ...input.assumptions };
  const sorted = [...r.designs].sort((x, y) => y.units - x.units);
  if (!sorted.length) return { text: "No design fits on this plot yet." };
  const lines = sorted.map(
    (d) =>
      `${d.name}: ${n0(d.units)} units, ${n0(d.totalFloorAreaSqm)} sqm on ${d.floors.length} floors` +
      (d.passes ? "." : `, but it fails: ${d.failReason}.`),
  );
  lines.unshift(`${sorted[0].name} gives the most.`);
  lines.push(
    `Units assume ${n0(a.avgUnitSqm)} sqm on average and ${Math.round(a.netToGross * 100)}% of floor area sellable. You can change both under assumptions.`,
  );
  return { text: lines.join("\n") };
}

/** Reads a road width like "15 m" from a typed question. */
function widthFrom(question: string | undefined): number | null {
  const x = question?.match(/(\d+(?:\.\d+)?)\s*(?:m\b|metre|meter)/i);
  return x ? Number(x[1]) : null;
}

export function fallbackAnswer(id: ChipId, input: PlotInput, result: EngineResult, question?: string): Answer {
  if (!result.ok) return { text: `The plot does not compute yet: ${result.error.message}` };
  switch (id) {
    case "why-height":
      return whyHeight(input, result);
    case "floor-area":
      return floorArea(result);
    case "road-what-if":
      return roadWhatIf(input, widthFrom(question) ?? whatIfWidth(input));
    case "more-units":
      return moreUnits(input, result);
  }
}
