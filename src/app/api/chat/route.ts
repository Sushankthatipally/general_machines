import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  APICallError,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type UIMessage,
} from "ai";
import { buildContext } from "@/lib/chat/context";
import { systemPrompt } from "@/lib/chat/prompt";
import { createRateLimiter } from "@/lib/chat/rate-limit";
import {
  MAX_BODY_BYTES,
  MAX_HISTORY_MESSAGES,
  MAX_OUTPUT_TOKENS,
  RATE_LIMIT,
  chatRequestSchema,
  clientIp,
  tooLong,
} from "@/lib/chat/request";
import { chatTools } from "@/lib/chat/tools";
import { computeFeasibility } from "@/lib/engine";
import type { PlotInput } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Newest stable Flash listed in the installed @ai-sdk/google docs. */
const DEFAULT_MODEL = "gemini-3.8-flash";
const limiter = createRateLimiter(RATE_LIMIT);

function fail(status: number, error: string, headers?: Record<string, string>) {
  return Response.json({ error }, { status, headers });
}

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fail(503, "ai-unavailable");

  const gate = limiter.check(clientIp(req.headers));
  if (!gate.ok) return fail(429, "rate-limited", { "Retry-After": String(gate.retryAfterS) });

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

  const input = parsed.data.input as PlotInput;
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
  let context: ReturnType<typeof buildContext>;
  try {
    context = buildContext(input, computeFeasibility(input));
  } catch {
    return fail(422, "engine-failed");
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const result = streamText({
    model: google(process.env.GEMINI_MODEL || DEFAULT_MODEL),
    instructions: systemPrompt(context),
    messages: await convertToModelMessages(messages),
    tools: toolSet,
    stopWhen: isStepCount(3),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    reasoning: "low",
    timeout: { totalMs: 25_000 },
    abortSignal: req.signal,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => {
        // Log the kind of failure only. Never the request, headers or key.
        const status = APICallError.isInstance(error) ? error.statusCode : undefined;
        console.error("chat: model error", error instanceof Error ? error.name : typeof error, status ?? "");
        return status === 429 ? "quota" : "ai-unavailable";
      },
    }),
  });
}
