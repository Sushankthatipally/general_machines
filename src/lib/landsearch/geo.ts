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

type XY = { x: number; y: number };

function areaXY(pts: XY[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/**
 * Area shared by any ring and a convex ring (a result rectangle), in sqm. Clips the first by each
 * edge of the second (Sutherland-Hodgman), which gives the right area even when the first is concave.
 */
export function overlapSqm(ring: LngLat[], convex: LngLat[]): number {
  const f = makeFrame(convex);
  let clip = convex.map((p) => f.toLocal(p));
  if (areaXY(clip) < 0) clip = clip.reverse();
  let out = ring.map((p) => f.toLocal(p));
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const inside = (p: XY) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
    const cross = (p: XY, q: XY): XY => {
      const dpx = q.x - p.x;
      const dpy = q.y - p.y;
      const t = ((a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)) / (dpx * (b.y - a.y) - dpy * (b.x - a.x));
      return { x: p.x + dpx * t, y: p.y + dpy * t };
    };
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      if (inside(q)) {
        if (!inside(p)) out.push(cross(p, q));
        out.push(q);
      } else if (inside(p)) {
        out.push(cross(p, q));
      }
    }
  }
  return out.length < 3 ? 0 : Math.abs(areaXY(out));
}
