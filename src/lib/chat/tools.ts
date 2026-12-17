/** The two tools the model may call. Both rerun the engine; neither changes anything for the user. */
import { tool, type InferUITools, type UIMessage } from "ai";
import { z } from "zod";
import type { PlotInput } from "../types";
import { inputChangeSchema, whatIf, type InputChange } from "./what-if";

export function chatTools(input: PlotInput) {
  return {
    what_if: tool({
      description:
        "Rerun the feasibility engine with a changed road width, building type or set of switched-off envelope rules. Changes nothing for the user. Returns only the numbers that change.",
      inputSchema: inputChangeSchema,
      execute: async (change) => whatIf(input, change),
    }),
    propose_inputs: tool({
      description:
        "Suggest an input change for the user to apply with a click. Use when the user asks to change an input. Does not apply anything.",
      inputSchema: inputChangeSchema.extend({ reason: z.string().max(200).describe("One short line on why.") }),
      execute: async ({ reason, ...change }) => ({
        change,
        reason,
        preview: whatIf(input, change),
      }),
    }),
  };
}

export type ChatTools = InferUITools<ReturnType<typeof chatTools>>;
/**
 * Chat message type: the model's tool parts, plus parts written by the code answers:
 * a proposal to apply, and a marker that the answer came from the rules, not the AI.
 */
export type ChatMessage = UIMessage<never, { proposal: InputChange; fallback: { reason: "busy" } }, ChatTools>;
