/**
 * "What if" reruns of the engine. The model and the fallback chips both use this, so every
 * number in a what-if answer comes from computeFeasibility, never from the model.
 */
import { z } from "zod";
import { computeFeasibility } from "../engine";
import { BUILDING_TYPES, RULES, USES } from "../rules/y8";
import type { BuildingTypeId, EngineResult, PlotInput, RuleId } from "../types";
import { m, n0, n1 } from "./format";

export const ROAD_MIN_M = 1;
export const ROAD_MAX_M = 60;

/** Inputs the chat may change. Plot shape and road edges are never changed from chat. */
export const inputChangeSchema = z.object({
  roadWidthM: z.number().optional().describe("Right-of-way width in metres for every road edge the plot faces."),
  buildingType: z.enum(BUILDING_TYPES as [BuildingTypeId, ...BuildingTypeId[]]).optional(),
  disabledRules: z
    .array(z.string())
    .max(20)
    .optional()
    .describe("Full list of envelope rule ids to switch off. Replaces the current list. Use [] to switch all back on."),
});
export type InputChange = z.infer<typeof inputChangeSchema>;

export interface DiffRow {
  label: string;
  before: string;
  after: string;
}

export type WhatIfResult =
  | { ok: true; changes: string[]; rows: DiffRow[]; notes: string[] }
  | { ok: false; message: string };

const TOGGLEABLE = new Set(RULES.filter((r) => r.toggleable).map((r) => r.id));
const ruleName = (id: RuleId) => RULES.find((r) => r.id === id)?.nameEn ?? id;

interface Cleaned {
  roadWidthM?: number;
  buildingType?: PlotInput["buildingType"];
  disabledRules?: RuleId[];
  dropped: string[];
}

function clean(change: InputChange): Cleaned {
  const out: Cleaned = { dropped: [] };
  if (change.roadWidthM !== undefined && Number.isFinite(change.roadWidthM)) {
    out.roadWidthM = Math.min(ROAD_MAX_M, Math.max(ROAD_MIN_M, Math.round(change.roadWidthM * 10) / 10));
  }
  if (change.buildingType) out.buildingType = change.buildingType;
  if (change.disabledRules) {
    out.disabledRules = [...new Set(change.disabledRules.filter((id) => TOGGLEABLE.has(id)))];
    out.dropped = change.disabledRules.filter((id) => !TOGGLEABLE.has(id));
  }
  return out;
}

/** The store inputs a change maps to. Only the fields the change touches are returned. */
export function changeToPartial(input: PlotInput, change: InputChange): Partial<PlotInput> {
  const c = clean(change);
  const out: Partial<PlotInput> = {};
  if (c.roadWidthM !== undefined && input.roads.length) {
    out.roads = input.roads.map((r) => ({ ...r, widthM: c.roadWidthM!, widthSource: "manual" as const }));
  }
  if (c.buildingType) out.buildingType = c.buildingType;
  if (c.disabledRules) out.disabledRules = c.disabledRules;
  return out;
}

/** Headline numbers as label and value pairs, in display order. Counts follow the building type. */
function snapshot(r: Extract<EngineResult, { ok: true }>, type: BuildingTypeId): [string, string][] {
  const counts = USES[type].counts;
  const rows: [string, string][] = [
    ["Max height", `${n1(r.metrics.maxHeightM)} m`],
    ["High-rise allowed", r.metrics.regimeAvailable["high-rise"] ? "yes" : "no"],
    ["Max floor area", `${n0(r.metrics.maxFloorAreaSqm)} sqm`],
  ];
  for (const d of r.designs) {
    rows.push(
      [`${d.name}: floors`, n0(d.floors.length)],
      [`${d.name}: height`, `${n1(d.heightM)} m`],
      [`${d.name}: floor area`, `${n0(d.totalFloorAreaSqm)} sqm`],
      ...(counts === "units" ? [[`${d.name}: units`, n0(d.units)] as [string, string]] : []),
      ...(counts === "rooms" ? [[`${d.name}: rooms`, n0(d.rooms ?? 0)] as [string, string]] : []),
      ...(d.retailSqm !== undefined ? [[`${d.name}: shop area`, `${n0(d.retailSqm)} sqm`] as [string, string]] : []),
      [`${d.name}: passes`, d.passes ? "yes" : `no (${d.failReason ?? "fails a check"})`],
    );
  }
  return rows;
}

/** Reruns the engine with the change applied and returns only what moved. */
export function whatIf(input: PlotInput, change: InputChange): WhatIfResult {
  const c = clean(change);
  const notes: string[] = [];
  if (c.dropped.length) notes.push(`Only envelope rules can be switched off; ignored: ${c.dropped.join(", ")}.`);
  if (c.roadWidthM !== undefined && !input.roads.length) {
    return { ok: false, message: "No road is picked yet, so there is no road width to change. Pick the road the plot faces first." };
  }
  if (change.roadWidthM !== undefined && c.roadWidthM !== change.roadWidthM) {
    notes.push(`Road width kept between ${ROAD_MIN_M} and ${ROAD_MAX_M} m.`);
  }

  const next: PlotInput = { ...input, ...changeToPartial(input, change) };
  const changes: string[] = [];
  if (c.roadWidthM !== undefined) {
    const widths = [...new Set(input.roads.map((r) => r.widthM))];
    changes.push(`Road width: ${widths.map(m).join(", ")} to ${m(c.roadWidthM)}`);
  }
  if (c.buildingType && c.buildingType !== input.buildingType) changes.push(`Building type: ${USES[input.buildingType].label} to ${USES[c.buildingType].label}`);
  if (c.disabledRules) {
    changes.push(
      c.disabledRules.length ? `Rules switched off: ${c.disabledRules.map(ruleName).join(", ")}` : "All rules switched back on",
    );
  }

  const before = computeFeasibility(input);
  const after = computeFeasibility(next);
  if (!before.ok) return { ok: false, message: `The current plot does not compute: ${before.error.message}` };
  if (!after.ok) return { ok: false, message: `With that change the plot does not compute: ${after.error.message}` };

  // Rows from both sides: a type change can swap units for rooms.
  const beforeRows = new Map(snapshot(before, input.buildingType));
  const afterRows = new Map(snapshot(after, next.buildingType));
  const rows = [...new Set([...beforeRows.keys(), ...afterRows.keys()])]
    .map((label) => ({ label, before: beforeRows.get(label) ?? "n/a", after: afterRows.get(label) ?? "n/a" }))
    .filter((r) => r.before !== r.after);
  if (!rows.length) notes.push("Nothing in the results changes.");
  return { ok: true, changes, rows, notes };
}
