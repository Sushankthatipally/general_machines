/**
 * The tools the model may call. None changes anything for the user: what_if reruns the engine,
 * propose_inputs and create_plot return a card the user applies with a click.
 */
import { tool, type InferUITools, type UIMessage } from "ai";
import { z } from "zod";
import type { PlotInput } from "../types";
import { findLandSchema, toLandQuery, type LandQuery } from "./land-request";
import { createPlotSchema, toPlotProposal, type PlotProposal } from "./plot-request";
import { inputChangeSchema, whatIf, type InputChange } from "./what-if";

const NO_PLOT = { ok: false as const, message: "There is no plot yet. Make or draw one first." };

export function chatTools(input: PlotInput | null) {
  return {
    what_if: tool({
      description:
        "Rerun the feasibility engine with a changed road width, building type or set of switched-off envelope rules. Changes nothing for the user. Returns only the numbers that change.",
      inputSchema: inputChangeSchema,
      execute: async (change) => (input ? whatIf(input, change) : NO_PLOT),
    }),
    propose_inputs: tool({
      description:
        "Suggest an input change for the user to apply with a click. Use when the user asks to change an input. Does not apply anything.",
      inputSchema: inputChangeSchema.extend({ reason: z.string().max(200).describe("One short line on why.") }),
      execute: async ({ reason, ...change }) => ({
        change,
        reason,
        preview: input ? whatIf(input, change) : NO_PLOT,
      }),
    }),
    find_open_land: tool({
      description:
        'Find real open land (empty or vacant plots in OpenStreetMap) of a size, near the pin, the middle of the map or the current plot. Use for "search", "find", "any open land" requests. Returns the query; the user sees the results on a card.',
      inputSchema: findLandSchema,
      execute: async (q) => toLandQuery(q),
    }),
    create_plot: tool({
      description:
        'Propose a new rectangular plot at the user\'s pin or the middle of the map, facing the nearest road. Use for "make a 1 rai plot here" or "draw a 40 x 30 m plot". Give width and depth, or the area in sqm or rai. Does not draw anything: the user taps Make.',
      inputSchema: createPlotSchema,
      execute: async (args) => toPlotProposal(args),
    }),
  };
}

export type ChatTools = InferUITools<ReturnType<typeof chatTools>>;
/**
 * Chat message type: the model's tool parts, plus parts written by the code answers:
 * a proposal to apply, and a marker that the answer came from the rules, not the AI.
 */
export type ChatMessage = UIMessage<
  never,
  {
    proposal: InputChange;
    plot: PlotProposal;
    land: LandQuery;
    goto: { name: string; label: string; lng: number; lat: number };
    fallback: { reason: "busy" };
  },
  ChatTools
>;
