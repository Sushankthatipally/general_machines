/**
 * "Find open land" from the chat. The search itself runs in the browser over the baked open-land
 * file; the tool and the code answer only say what to look for and where.
 */
import { z } from "zod";
import { RAI_SQM } from "../geometry/plotAt";
import { parseLandQuery } from "../landsearch/query";
import type { OpenLandQuery } from "../landsearch/search";
import type { LngLat } from "../types";
import { n0 } from "./format";
import { PLOT_MAX_SQM, PLOT_MIN_SQM, parsePlotSize } from "./plot-request";

const FIND_VERB = /\b(search|find|look(?:ing)? for|show me|locate)\b|ค้นหา/;
const LAND = /\b(land|plots?|sites?|lots?)\b|ที่ดิน/;
const OPEN = /\b(open|empty|vacant|unused|undeveloped)\b|ที่ว่าง|ว่างเปล่า/;
const MAKE_VERB = /\b(make|draw|create|put|place|add|give me|start)\b/;

/**
 * Whether a request is about finding real open land or making a plot by hand, and the size asked
 * for. Finding wins when the words say search, find, open, empty, vacant or land.
 */
export function landIntent(text: string): { kind: "find"; minSqm?: number } | { kind: "make" } | null {
  const t = text.toLowerCase();
  const find =
    (FIND_VERB.test(t) && LAND.test(t)) || (/\bany\b/.test(t) && /\bland\b|ที่ดิน/.test(t));
  if (!find && MAKE_VERB.test(t) && /\bplot\b/.test(t)) return { kind: "make" };
  if (find || (OPEN.test(t) && LAND.test(t))) {
    const size = parsePlotSize(t);
    const sqm = size?.areaSqm ?? (size?.rai ? size.rai * RAI_SQM : size?.widthM && size.depthM ? size.widthM * size.depthM : undefined);
    return sqm ? { kind: "find", minSqm: sqm } : { kind: "find" };
  }
  if (parsePlotSize(t) && /\b(rai|plot)\b|ไร่/.test(t)) return { kind: "make" };
  return null;
}

export const DEFAULT_FIND_SQM = 1000;
/** "Like this plot" means within these shares of its area. */
const LIKE_LOW = 0.8;
const LIKE_HIGH = 1.25;

export const findLandSchema = z.object({
  minSqm: z.number().positive().describe("Smallest plot area wanted, in sqm (1 rai = 1,600 sqm)."),
  maxSqm: z.number().positive().optional().describe("Largest plot area wanted, in sqm. For 'about N' use 1.4 x N."),
  targetSqm: z.number().positive().optional().describe("The size asked for; closest results rank first."),
  near: z
    .enum(["pin", "map-center", "plot"])
    .describe('Search around: "pin" when the user dropped one, "plot" for land like the current plot, else "map-center".'),
});
export type LandQuery = z.infer<typeof findLandSchema>;

export type LandQueryResult = { ok: true; query: LandQuery } | { ok: false; message: string };

export function toLandQuery(q: LandQuery): LandQueryResult {
  // The size asked for must be a real plot size; "about 100 sqm" may still reach down to 80.
  const asked = q.targetSqm ?? q.minSqm;
  if (asked < PLOT_MIN_SQM || asked > PLOT_MAX_SQM) {
    return { ok: false, message: `Search for plots of ${n0(PLOT_MIN_SQM)} to ${n0(PLOT_MAX_SQM)} sqm.` };
  }
  if (q.maxSqm !== undefined && q.maxSqm < q.minSqm) {
    return { ok: false, message: "The largest size is smaller than the smallest." };
  }
  return { ok: true, query: q };
}

const WHERE: Record<LandQuery["near"], string> = { pin: "your pin", "map-center": "the middle of the map", plot: "your plot" };

/**
 * The code answer to a find request: a query the results card runs in the browser. Sizes are read
 * by the land search's own parser, so "1000 sqm" means about 1,000 sqm everywhere.
 */
export function landAnswer(question: string, o: { hasPin: boolean; plotAreaSqm?: number }): { text: string; land?: LandQuery } {
  const asked = parseLandQuery(question);
  let query: LandQuery;
  if (!asked && o.plotAreaSqm && /\blike (this|mine|my plot)\b/i.test(question)) {
    const a = Math.round(o.plotAreaSqm);
    query = { minSqm: Math.round(a * LIKE_LOW), maxSqm: Math.round(a * LIKE_HIGH), targetSqm: a, near: "plot" };
  } else {
    const q = asked ?? parseLandQuery(`about ${DEFAULT_FIND_SQM} sqm`)!;
    query = { ...q, near: o.hasPin ? "pin" : "map-center" };
  }
  const r = toLandQuery(query);
  if (!r.ok) return { text: r.message };
  const size = query.maxSqm ? `${n0(query.minSqm)} to ${n0(query.maxSqm)} sqm` : `about ${n0(query.minSqm)} sqm or more`;
  return { text: `Open land of ${size} near ${WHERE[query.near]}, from the open-land map:`, land: query };
}

/** The search the results card runs. "Like this plot" leaves the plot itself out. */
export function landSearchQuery(q: LandQuery, near: LngLat | null, ring: LngLat[]): OpenLandQuery {
  return {
    minSqm: q.minSqm,
    ...(q.maxSqm !== undefined ? { maxSqm: q.maxSqm } : {}),
    ...(q.targetSqm !== undefined ? { targetSqm: q.targetSqm } : {}),
    ...(near ? { near } : {}),
    ...(q.near === "plot" && ring.length >= 3 ? { excludeRing: ring } : {}),
    limit: 5,
  };
}
