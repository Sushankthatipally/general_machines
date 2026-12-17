/** Browser only: grabs a 3D view as a small image to send with a render request. */
import { coverage, maskFromRgba, outlineBand } from "./mask";

/** Longest side of the snapshot sent to the server. */
export const SNAPSHOT_MAX_PX = 1024;
/** The JPEG is kept under this many bytes, well inside the 2 MB request limit. */
export const MAX_JPEG_BYTES = 900_000;
/** The building must fill at least this share of a Street View capture, or it is off screen. */
export const MIN_MASK_COVERAGE = 0.002;
/** Width of the magenta line around the building, in snapshot pixels. */
const OUTLINE_PX = 3;
const MAGENTA = [255, 0, 255] as const;

export interface CapturedView {
  dataUrl: string;
  /** Pixel size of the encoded image, used to frame the render at the same proportions. */
  width: number;
  height: number;
}

export interface StreetCapture {
  /** The photo with the building drawn in and a magenta line around it. */
  photo: CapturedView;
  /** Same size: white where the building is, black elsewhere. */
  mask: CapturedView;
}

/** The map's WebGL canvas. It is created with preserveDrawingBuffer so it can be read back at any time. */
export function findMapCanvas(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>("canvas.maplibregl-canvas");
}

/** The Real city 3D canvas: the other WebGL canvas in the map area, when that view is open. */
export function findCityCanvas(): HTMLCanvasElement | null {
  const all = document.querySelectorAll<HTMLCanvasElement>("main canvas:not(.maplibregl-canvas)");
  return [...all].find((c) => !c.closest("[role='dialog']")) ?? null;
}

/** Approximate decoded size of a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  return Math.floor(((dataUrl.length - comma - 1) * 3) / 4);
}

/** True when every sampled pixel is the same, which is what an unreadable WebGL buffer gives back. */
function looksBlank(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = Math.max(4, Math.floor(data.length / 4 / 2000)) * 4;
  for (let i = step; i < data.length; i += step) {
    if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2] || data[i + 3] !== data[3]) return false;
  }
  return true;
}

/** Size at most SNAPSHOT_MAX_PX on the longest side, never upscaled. */
export function snapshotSize(width: number, height: number): { w: number; h: number } {
  const scale = Math.min(1, SNAPSHOT_MAX_PX / Math.max(width, height));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

/** Draws a canvas scaled down onto a new 2D canvas. */
function scaled(source: HTMLCanvasElement, w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no-2d-context");
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas, ctx };
}

/** JPEG under MAX_JPEG_BYTES, stepping the quality down until it fits. */
function encodeJpeg(canvas: HTMLCanvasElement): CapturedView {
  for (const q of [0.9, 0.82, 0.72, 0.6]) {
    const dataUrl = canvas.toDataURL("image/jpeg", q);
    if (dataUrlBytes(dataUrl) <= MAX_JPEG_BYTES) return { dataUrl, width: canvas.width, height: canvas.height };
  }
  throw new Error("snapshot-too-large");
}

/** Scales a canvas down to SNAPSHOT_MAX_PX and encodes it as JPEG. Throws when it cannot be read or comes back empty. */
export function captureSnapshot(source: HTMLCanvasElement): CapturedView {
  const { w, h } = snapshotSize(source.width, source.height);
  const { canvas, ctx } = scaled(source, w, h);
  if (looksBlank(ctx, w, h)) throw new Error("blank-snapshot");
  return encodeJpeg(canvas);
}

/**
 * For a WebGL canvas drawn every frame without preserveDrawingBuffer (Real city 3D): read it in the
 * next animation frame, right after its own render, while the frame is still in the buffer.
 */
export function captureNextFrame(source: HTMLCanvasElement): Promise<CapturedView> {
  return new Promise((resolve, reject) => {
    requestAnimationFrame(() => {
      try {
        resolve(captureSnapshot(source));
      } catch (e) {
        reject(e);
      }
    });
  });
}

/**
 * The Street View photo with a magenta line around the building, and the building mask. Both
 * canvases must hold the same frame (the mask white on black). Throws "design-off-screen" when
 * the building is not in view.
 */
export function composeStreetCapture(photoSource: HTMLCanvasElement, maskSource: HTMLCanvasElement): StreetCapture {
  const { w, h } = snapshotSize(photoSource.width, photoSource.height);
  const photo = scaled(photoSource, w, h);
  if (looksBlank(photo.ctx, w, h)) throw new Error("blank-snapshot");
  const mask = scaled(maskSource, w, h);
  const maskData = mask.ctx.getImageData(0, 0, w, h);
  const inside = maskFromRgba(maskData.data, w, h);
  if (coverage(inside) < MIN_MASK_COVERAGE) throw new Error("design-off-screen");

  // A clean binary mask: anti-aliased edges snap to black or white.
  for (let i = 0; i < w * h; i++) {
    const v = inside[i] ? 255 : 0;
    maskData.data.set([v, v, v, 255], i * 4);
  }
  mask.ctx.putImageData(maskData, 0, 0);

  const band = outlineBand(inside, w, h, OUTLINE_PX);
  const img = photo.ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) if (band[i]) img.data.set(MAGENTA, i * 4);
  photo.ctx.putImageData(img, 0, 0);

  return {
    photo: encodeJpeg(photo.canvas),
    mask: { dataUrl: mask.canvas.toDataURL("image/png"), width: w, height: h },
  };
}
