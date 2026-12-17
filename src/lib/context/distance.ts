import type { LngLat } from "../types";

/** Walking speed: 80 m a minute, about 4.8 km/h. */
export const WALK_M_PER_MIN = 80;
/** Straight line to street distance when no road route is known. A common planning rule of thumb. */
export const DETOUR = 1.3;

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function metres(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function walkMinutes(m: number): number {
  return Math.max(1, Math.round(m / WALK_M_PER_MIN));
}

/** Area centroid of a plot ring (open ring, any winding). Falls back to the vertex mean for a degenerate ring. */
export function ringCentroid(ring: LngLat[]): LngLat {
  const [x0, y0] = ring[0];
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const ax = x1 - x0;
    const ay = y1 - y0;
    const bx = x2 - x0;
    const by = y2 - y0;
    const cross = ax * by - bx * ay;
    a += cross;
    cx += (ax + bx) * cross;
    cy += (ay + by) * cross;
  }
  if (Math.abs(a) < 1e-15) {
    const n = ring.length;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [x0 + cx / (3 * a), y0 + cy / (3 * a)];
}
