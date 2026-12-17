/** Small metric helpers for land search results, on a local flat frame (exact enough under a few km). */
import { makeFrame } from "../geometry/frame";
import type { LngLat } from "../types";

export function ringAreaSqm(ring: LngLat[]): number {
  const f = makeFrame(ring);
  const pts = ring.map((p) => f.toLocal(p));
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function ringCentre(ring: LngLat[]): LngLat {
  let x = 0;
  let y = 0;
  for (const [lng, lat] of ring) {
    x += lng;
    y += lat;
  }
  return [x / ring.length, y / ring.length];
}

export function distanceM(a: LngLat, b: LngLat): number {
  const f = makeFrame([a]);
  const p = f.toLocal(b);
  return Math.hypot(p.x, p.y);
}
