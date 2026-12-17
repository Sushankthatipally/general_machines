/** Browser only: grabs the 3D map as a small image to send with a render request. */

/** Longest side of the snapshot sent to the server. */
export const SNAPSHOT_MAX_PX = 1024;
/** Stays under the server's 1 MB image limit with room to spare. */
const MAX_DATA_URL_CHARS = 1_300_000;

/** The map's WebGL canvas. It must be created with preserveDrawingBuffer so it can be read back. */
export function findMapCanvas(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>("canvas.maplibregl-canvas");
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

export interface CapturedView {
  dataUrl: string;
  /** Pixel size of the encoded image, used to frame the render at the same proportions. */
  width: number;
  height: number;
}

/**
 * Scales the canvas down to SNAPSHOT_MAX_PX and encodes it: PNG when small enough, JPEG otherwise.
 * Throws when the canvas cannot be read or comes back empty.
 */
export function captureSnapshot(source: HTMLCanvasElement): CapturedView {
  const scale = Math.min(1, SNAPSHOT_MAX_PX / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no-2d-context");
  ctx.drawImage(source, 0, 0, w, h);
  if (looksBlank(ctx, w, h)) throw new Error("blank-snapshot");
  const png = out.toDataURL("image/png");
  if (png.length <= MAX_DATA_URL_CHARS) return { dataUrl: png, width: w, height: h };
  for (const q of [0.9, 0.8, 0.7]) {
    const jpeg = out.toDataURL("image/jpeg", q);
    if (jpeg.length <= MAX_DATA_URL_CHARS) return { dataUrl: jpeg, width: w, height: h };
  }
  throw new Error("snapshot-too-large");
}
