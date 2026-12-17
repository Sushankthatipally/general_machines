import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { APICallError, generateImage } from "ai";
import { createRateLimiter } from "@/lib/chat/rate-limit";
import { clientIp } from "@/lib/chat/request";
import { computeFeasibility } from "@/lib/engine";
import { buildRenderPrompt } from "@/lib/render/prompt";
import {
  DEFAULT_IMAGE_MODEL,
  MAX_BODY_BYTES,
  RATE_LIMIT,
  nearestAspectRatio,
  parseMask,
  parseSnapshot,
  renderErrorCode,
  renderRequestSchema,
} from "@/lib/render/request";
import { decodeInput } from "@/lib/share";

export const runtime = "nodejs";
export const maxDuration = 60;

const limiter = createRateLimiter(RATE_LIMIT);

function fail(status: number, error: string, headers?: Record<string, string>) {
  return Response.json({ error }, { status, headers });
}

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fail(503, "unavailable");

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return fail(413, "too-large");
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail(413, "too-large");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail(400, "bad-request");
  }
  const parsed = renderRequestSchema.safeParse(json);
  if (!parsed.success) return fail(400, "bad-request");
  const { code, designId, source, image, mask: maskUrl } = parsed.data;

  const snapshot = parseSnapshot(image);
  if (!snapshot) return fail(400, "bad-image");
  // Only the Street View photo comes with a mask; any other mask is refused rather than ignored.
  const mask = maskUrl === undefined ? null : source === "street" ? parseMask(maskUrl, snapshot) : null;
  if (maskUrl !== undefined && !mask) return fail(400, "bad-image");
  const input = decodeInput(code);
  if (!input) return fail(400, "bad-plot");

  // The server reruns the engine itself, so the prompt only ever carries engine output.
  let result: ReturnType<typeof computeFeasibility>;
  try {
    result = computeFeasibility(input);
  } catch {
    return fail(422, "engine-failed");
  }
  if (!result.ok) return fail(422, "engine-failed");
  const design = [...result.designs, result.reference].find((d) => d.id === designId);
  if (!design || design.floors.length === 0) return fail(404, "no-design");

  // Count only requests that reach the model, so a bad request does not use up a turn.
  const gate = limiter.check(clientIp(req.headers));
  if (!gate.ok) return fail(429, "rate-limited", { "Retry-After": String(gate.retryAfterS) });

  const google = createGoogleGenerativeAI({ apiKey });
  try {
    const { image: out } = await generateImage({
      model: google.image(process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL),
      prompt: {
        text: buildRenderPrompt({ design, input, source, hasMask: !!mask }),
        images: mask ? [snapshot.bytes, mask.bytes] : [snapshot.bytes],
      },
      aspectRatio: nearestAspectRatio(snapshot.width, snapshot.height),
      // Each image call is paid: never send it twice.
      maxRetries: 0,
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(55_000)]),
    });
    return Response.json({ image: `data:${out.mediaType};base64,${out.base64}` }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Log the kind of failure only. Never the request, the image, headers or key.
    const status = APICallError.isInstance(error) ? error.statusCode : undefined;
    console.error("render: model error", error instanceof Error ? error.name : typeof error, status ?? "");
    const code = renderErrorCode(error);
    return fail(code === "unavailable" ? 503 : 502, code);
  }
}
