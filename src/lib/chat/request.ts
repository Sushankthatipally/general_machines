/** Validation and limits for chat requests. The client is not trusted for any of this. */
import { APICallError } from "ai";
import { z } from "zod";
import { BUILDING_TYPES } from "../rules/y8";
import type { BuildingTypeId } from "../types";

export const MAX_INPUT_CHARS = 400;
/** Eight turns: a user message and a reply each. */
export const MAX_HISTORY_MESSAGES = 16;
/** Gemini counts thinking inside this budget, so keep thinking minimal and leave room for the answer. */
export const MAX_OUTPUT_TOKENS = 1000;
export const REASONING = "minimal";
/** Answers in about a second on the free tier. Override with GEMINI_MODEL. */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const MAX_BODY_BYTES = 64_000;
export const RATE_LIMIT = { limit: 10, windowMs: 10 * 60_000 };

const lngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const plotInputSchema = z.object({
  ring: z.array(lngLat).min(3).max(200),
  roads: z
    .array(
      z.object({
        edgeIndex: z.number().int().min(0).max(199),
        widthM: z.number().min(0).max(200),
        widthSource: z.enum(["osm-width", "osm-lanes", "road-class", "manual"]),
        roadName: z.string().max(120).optional(),
      }),
    )
    .max(50),
  buildingType: z.enum(BUILDING_TYPES as [BuildingTypeId, ...BuildingTypeId[]]),
  disabledRules: z.array(z.string().max(60)).max(30),
  assumptions: z
    .object({
      floorToFloorM: z.number().min(2).max(10),
      avgUnitSqm: z.number().min(10).max(1000),
      netToGross: z.number().min(0.1).max(1),
    })
    .partial()
    .optional(),
});

const part = z.looseObject({ type: z.string(), text: z.string().optional() });
const message = z.looseObject({
  id: z.string().max(100),
  role: z.enum(["user", "assistant"]),
  parts: z.array(part).max(30),
});

export const chatRequestSchema = z.object({
  messages: z.array(message).min(1).max(200),
  /** Null until the user has a plot; the chat can still make one. */
  input: plotInputSchema.nullable(),
  /** Whether the user has dropped a pin on the map, so a new plot goes there. */
  hasPin: z.boolean().optional(),
  /** What is nearby and what the land is worth, as the browser loaded them. Quoted, never computed on. */
  site: z.looseObject({}).nullable().optional(),
  value: z.looseObject({}).nullable().optional(),
  /** The screen language; the model answers in Thai when it is "th". */
  locale: z.enum(["en", "th"]).optional(),
  /** The design the user has selected, so answers are about the one on screen. */
  designId: z.string().max(60).optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** Returns a reason when a user message is too long, so the route can refuse it. */
export function tooLong(messages: ChatRequest["messages"]): string | null {
  for (const msg of messages) {
    if (msg.role !== "user") continue;
    const chars = msg.parts.reduce((s, p) => s + (p.type === "text" ? (p.text?.length ?? 0) : 0), 0);
    if (chars > MAX_INPUT_CHARS) return `Keep questions under ${MAX_INPUT_CHARS} characters.`;
  }
  return null;
}

/** Client IP for the rate limit. nginx sets x-real-ip; the forwarded list is a fallback. */
export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** What the client is told when the model fails. Never the error itself. */
export function streamErrorCode(error: unknown): "quota" | "ai-unavailable" {
  return APICallError.isInstance(error) && error.statusCode === 429 ? "quota" : "ai-unavailable";
}

/**
 * A timed-out answer ends with an "abort" chunk, which the chat client does not treat as a
 * failure, so it would keep a half answer. Send an error instead so it falls back.
 */
export function abortAsError<T extends { type: string }>(stream: ReadableStream<T>): ReadableStream<T> {
  return stream.pipeThrough(
    new TransformStream<T, T>({
      transform(chunk, out) {
        out.enqueue(chunk.type === "abort" ? ({ type: "error", errorText: "ai-unavailable" } as unknown as T) : chunk);
      },
    }),
  );
}
