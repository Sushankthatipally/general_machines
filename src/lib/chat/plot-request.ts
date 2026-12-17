/**
 * "Make a plot" from the chat: the create_plot tool's input, the size parser the code answers use,
 * and the proposal both return. Nothing here draws a plot; the user taps Make on the card.
 */
import { z } from "zod";
import { RAI_SQM } from "../geometry/plotAt";
import { BUILDING_TYPES } from "../rules/y8";
import type { BuildingTypeId } from "../types";
import { n0 } from "./format";

export const PLOT_MIN_SQM = 100;
export const PLOT_MAX_SQM = 100_000;

export const createPlotSchema = z.object({
  at: z.enum(["pin", "map-center"]).describe('Where to put the plot: "pin" when the user has dropped a pin, else "map-center".'),
  widthM: z.number().positive().optional().describe("Frontage along the road, in metres."),
  depthM: z.number().positive().optional().describe("Depth back from the road, in metres."),
  areaSqm: z.number().positive().optional().describe("Plot area in square metres, when no width and depth are given."),
  rai: z.number().positive().optional().describe("Plot area in rai (1 rai = 1,600 sqm), when the user says rai."),
  buildingType: z.enum(BUILDING_TYPES as [BuildingTypeId, ...BuildingTypeId[]]).optional(),
});
export type CreatePlotArgs = z.infer<typeof createPlotSchema>;

export interface PlotProposal {
  at: "pin" | "map-center";
  widthM?: number;
  depthM?: number;
  areaSqm: number;
  /** How the size reads in the card: "1 rai (1,600 sqm)", "40 x 30 m" or "2,000 sqm". */
  size: string;
  buildingType?: BuildingTypeId;
}

export type PlotProposalResult = { ok: true; proposal: PlotProposal } | { ok: false; message: string };

const num = (s: string) => Number(s.replace(/,/g, ""));
const fmt = (x: number) => (Number.isInteger(x) ? n0(x) : String(Math.round(x * 100) / 100));

/** Sizes from a typed request: "40 x 30", "25 m by 60 m", "1 rai", "2.5 rai", "1,600 sqm". Null when none. */
export function parsePlotSize(text: string): Pick<CreatePlotArgs, "widthM" | "depthM" | "areaSqm" | "rai"> | null {
  const t = text.toLowerCase();
  const wd = t.match(/(\d+(?:\.\d+)?)\s*(?:m\s*)?(?:x|×|by)\s*(\d+(?:\.\d+)?)/);
  if (wd) return { widthM: num(wd[1]), depthM: num(wd[2]) };
  const rai = t.match(/(\d+(?:\.\d+)?)\s*(?:rai\b|ไร่)/);
  if (rai) return { rai: num(rai[1]) };
  const sqm = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sqm|sq\.?\s?m\b|m2\b|m²|square\s*met(?:er|re)s?)/);
  if (sqm) return { areaSqm: num(sqm[1]) };
  return null;
}

/** Checks the size and works out the area. With no size at all it proposes 1 rai. */
export function toPlotProposal(args: CreatePlotArgs): PlotProposalResult {
  const { at, widthM, depthM, buildingType } = args;
  let p: PlotProposal;
  if (widthM && depthM) {
    p = { at, widthM, depthM, areaSqm: widthM * depthM, size: `${fmt(widthM)} x ${fmt(depthM)} m` };
  } else if (args.rai || (!args.areaSqm && !widthM && !depthM)) {
    const rai = args.rai ?? 1;
    p = { at, areaSqm: rai * RAI_SQM, size: `${fmt(rai)} rai (${n0(rai * RAI_SQM)} sqm)` };
  } else {
    const area = args.areaSqm ?? (widthM ?? depthM ?? 0) ** 2;
    p = { at, areaSqm: area, size: `${n0(area)} sqm` };
  }
  if (p.areaSqm < PLOT_MIN_SQM || p.areaSqm > PLOT_MAX_SQM) {
    return { ok: false, message: `Plots can be ${n0(PLOT_MIN_SQM)} to ${n0(PLOT_MAX_SQM)} sqm. ${p.size} is outside that.` };
  }
  if (buildingType) p.buildingType = buildingType;
  return { ok: true, proposal: p };
}

/** The code answer to a plot request: a proposal card, or why it cannot be made. */
export function plotAnswer(question: string, hasPin: boolean): { text: string; plot?: PlotProposal } {
  const r = toPlotProposal({ at: hasPin ? "pin" : "map-center", ...parsePlotSize(question) });
  if (!r.ok) return { text: r.message };
  const where = hasPin ? "at your pin" : "in the middle of the map";
  return {
    text: `Here is a ${r.proposal.size} plot ${where}. Tap Make to draw it; you can drag its corners after.`,
    plot: r.proposal,
  };
}
