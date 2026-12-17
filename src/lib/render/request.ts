/** Validation and limits for concept render requests. The client is not trusted for any of this. */
import { APICallError, NoImageGeneratedError } from "ai";
import { z } from "zod";
import type { MessageKey, Vars } from "@/lib/i18n";

/** The whole JSON body, both images included. nginx allows 2 MB. */
export const MAX_BODY_BYTES = 1_900_000;
/** The decoded snapshot. The browser keeps it under 900 KB. */
export const MAX_IMAGE_BYTES = 1_000_000;
/** The decoded mask: a black and white PNG, small. */
export const MAX_MASK_BYTES = 300_000;

export const renderRequestSchema = z.object({
  code: z.string().min(1).max(8000),
  designId: z.enum(["tower-podium", "slab", "envelope-reference"]),
  /** Which view the image was taken from: the Street View photo, the Real city 3D view or the map in 3D. */
  source: z.enum(["street", "city", "map"]),
  image: z.string().max(MAX_BODY_BYTES),
  /** Street View only: white where the building is drawn, black elsewhere, same size as the image. */
  mask: z.string().max(MAX_BODY_BYTES).optional(),
});

export type RenderRequest = z.infer<typeof renderRequestSchema>;
export type RenderSource = RenderRequest["source"];

export interface Snapshot {
  bytes: Uint8Array;
  mediaType: "image/png" | "image/jpeg";
  width: number;
  height: number;
}

const DATA_URL = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Reads a PNG or JPEG data URL. Null when it is not one, is too big, or its bytes do not match its type. */
export function parseSnapshot(dataUrl: string, maxBytes = MAX_IMAGE_BYTES): Snapshot | null {
  const m = DATA_URL.exec(dataUrl);
  if (!m) return null;
  // Base64 is 4 chars per 3 bytes: refuse before decoding anything large.
  if (Math.floor((m[2].length * 3) / 4) > maxBytes + 2) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  if (bytes.length === 0 || bytes.length > maxBytes) return null;
  const mediaType = m[1] as Snapshot["mediaType"];
  const size = mediaType === "image/png" ? pngSize(bytes) : jpegSize(bytes);
  if (!size || size.width < 64 || size.height < 64 || size.width > 4096 || size.height > 4096) return null;
  return { bytes, mediaType, ...size };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 24 || !PNG_SIGNATURE.every((x, i) => b[i] === x)) return null;
  // The first chunk is IHDR: width and height are big-endian at bytes 16 and 20.
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== "IHDR") return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    // Start-of-frame markers (C0 to CF, except DHT C4, JPG C8 and DAC CC) carry the size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

/** A mask must be a PNG of exactly the snapshot's size, or it would mark the wrong pixels. */
export function parseMask(dataUrl: string, snapshot: Snapshot): Snapshot | null {
  const mask = parseSnapshot(dataUrl, MAX_MASK_BYTES);
  if (!mask || mask.mediaType !== "image/png" || mask.width !== snapshot.width || mask.height !== snapshot.height) return null;
  return mask;
}

/** The aspect ratios Gemini image models accept, for landscape and portrait screens. */
const RATIOS = ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "21:9"] as const;
export type AspectRatio = (typeof RATIOS)[number];

/** The accepted ratio nearest the snapshot's, so the render keeps the same framing. */
export function nearestAspectRatio(width: number, height: number): AspectRatio {
  const target = Math.log(width / height);
  let best: AspectRatio = "1:1";
  let bestDiff = Infinity;
  for (const r of RATIOS) {
    const [w, h] = r.split(":").map(Number);
    const diff = Math.abs(Math.log(w / h) - target);
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * "unavailable": no key, or the model refused for billing or quota. Nothing the user can fix, so the UI shows a calm state.
 * "failed" and "no-image": worth a retry.
 */
export type RenderErrorCode = "unavailable" | "failed" | "no-image";

/** What the client is told when the model fails. Never the error itself. */
export function renderErrorCode(error: unknown): RenderErrorCode {
  // 402 no credit, 403 the project may not use the model (Vertex image models need a paid billing
  // account, not the free trial), 429 quota: trying again would only be refused again.
  if (APICallError.isInstance(error) && [402, 403, 429].includes(error.statusCode ?? 0)) return "unavailable";
  if (NoImageGeneratedError.isInstance(error)) return "no-image";
  return "failed";
}

/** What to tell the user for an error code from /api/render, as a message key for their language. */
export function renderErrorMessage(code: string, retryAfterS?: number): { key: MessageKey; vars?: Vars } {
  switch (code) {
    case "rate-limited":
      return { key: "render.error.rateLimited", vars: { min: Math.max(1, Math.ceil((retryAfterS ?? 600) / 60)) } };
    case "daily-limit":
      return { key: "render.error.daily" };
    case "no-image":
      return { key: "render.error.noImage" };
    case "bad-image":
      return { key: "render.error.badImage" };
    default:
      return { key: "render.error.failed" };
  }
}
