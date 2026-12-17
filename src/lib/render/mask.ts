/** Pure pixel maths for the Street View mask: where the building is, and the line drawn around it. */

/** Inside = 1 where the mask is bright (the red channel of RGBA pixels is over half). */
export function maskFromRgba(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = rgba[i * 4] > 127 ? 1 : 0;
  return inside;
}

/** Share of pixels inside the mask, 0 to 1. */
export function coverage(inside: Uint8Array): number {
  let n = 0;
  for (const v of inside) n += v;
  return inside.length ? n / inside.length : 0;
}

/**
 * A band `radius` pixels wide just outside the mask: 1 on the band, 0 elsewhere.
 * Drawn outside so the line never covers the building itself.
 */
export function outlineBand(inside: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  // Dilate by a square of side 2r+1, in two passes: rows, then columns.
  const rows = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside[y * w + x]) continue;
      for (let dx = Math.max(0, x - radius); dx <= Math.min(w - 1, x + radius); dx++) rows[y * w + dx] = 1;
    }
  }
  const band = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!rows[y * w + x]) continue;
      for (let dy = Math.max(0, y - radius); dy <= Math.min(h - 1, y + radius); dy++) {
        const i = dy * w + x;
        if (!inside[i]) band[i] = 1;
      }
    }
  }
  return band;
}
