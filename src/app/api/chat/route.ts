import {
  APICallError,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  smoothStream,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type UIMessage,
} from "ai";
import { chatModel } from "@/lib/ai/model";
import { CHAT_QUOTA, createQuota } from "@/lib/ai/quota";
import { buildContext, noPlotContext } from "@/lib/chat/context";
import { systemPrompt } from "@/lib/chat/prompt";
import {
  MAX_BODY_BYTES,
  MAX_HISTORY_MESSAGES,
  MAX_OUTPUT_TOKENS,
  REASONING,
  abortAsError,
  chatRequestSchema,
  clientIp,
  streamErrorCode,
  tooLong,
} from "@/lib/chat/request";
import { chatTools } from "@/lib/chat/tools";
import { computeFeasibility } from "@/lib/engine";
import type { PlotInput } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Per instance, reset on every deploy: see src/lib/ai/quota.ts. */
const quota = createQuota(CHAT_QUOTA);

function fail(status: number, error: string, headers?: Record<string, string>) {
  return Response.json({ error }, { status, headers });
}

export async function POST(req: Request) {
  const model = chatModel();
  if (!model) return fail(503, "ai-unavailable");


  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail(413, "too-large");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail(400, "bad-request");
  }
  const parsed = chatRequestSchema.safeParse(json);
  if (!parsed.success) return fail(400, "bad-request");
  const long = tooLong(parsed.data.messages);
  if (long) return fail(400, long);

  const input: PlotInput | null = parsed.data.input;
  const toolSet = chatTools(input);
  let messages: UIMessage[];
  try {
    messages = await validateUIMessages({
      messages: parsed.data.messages.slice(-MAX_HISTORY_MESSAGES),
      tools: toolSet,
    });
  } catch {
    return fail(400, "bad-request");
  }

  // The server reruns the engine itself, so the model only ever sees engine output.
  let context: object;
  try {
    context = {
      ...(input ? buildContext(input, computeFeasibility(input), parsed.data.designId) : noPlotContext()),
      hasPin: parsed.data.hasPin ?? false,
      ...(input && parsed.data.site ? { nearby: parsed.data.site } : {}),
      ...(input && parsed.data.value ? { landValue: parsed.data.value } : {}),
    };
  } catch {
    return fail(422, "engine-failed");
  }

  // Counted only for requests that reach the model. Over a cap the client answers from the rules.
  const gate = quota.check(clientIp(req.headers));
  if (!gate.ok) return fail(429, gate.daily ? "daily-limit" : "rate-limited", { "Retry-After": String(gate.retryAfterS) });

  const result = streamText({
    model,
    instructions: systemPrompt(context, parsed.data.locale),
    messages: await convertToModelMessages(messages),
    tools: toolSet,
    stopWhen: isStepCount(3),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    reasoning: REASONING,
    timeout: { totalMs: 25_000 },
    abortSignal: req.signal,
    // The default handler prints the whole error, request body included. The stream's own
    // onError below logs a one-line summary instead.
    onError: () => {},
    // Word by word, segmented so Thai replies stream cleanly too.
    experimental_transform: smoothStream({ delayInMs: 12, chunking: new Intl.Segmenter(undefined, { granularity: "word" }) }),
    // Token counts only, never content, so a cut-off answer can be traced.
    onEnd: ({ finishReason, totalUsage: u }) => {
      if (finishReason === "stop" || finishReason === "tool-calls") return;
      console.warn("chat: ended", finishReason, "out", u.outputTokens, "reasoning", u.outputTokenDetails?.reasoningTokens);
    },
  });

  return createUIMessageStreamResponse({
    stream: abortAsError(
      toUIMessageStream({
        stream: result.stream,
        onError: (error) => {
          // Log the kind of failure only. Never the request, headers or key.
          const status = APICallError.isInstance(error) ? error.statusCode : undefined;
          console.error("chat: model error", error instanceof Error ? error.name : typeof error, status ?? "");
          return streamErrorCode(error);
        },
      }),
    ),
  });
}
