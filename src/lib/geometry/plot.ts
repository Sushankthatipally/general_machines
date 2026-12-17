/**
 * Validates and cleans a drawn plot ring (in local metres).
 * Cleaning drops duplicate and straight-through collinear vertices and makes the ring
 * counter-clockwise. The ring as drawn is kept too, because road edges refer to its indices.
 */
import type { EngineError } from "../types";
import { shapeFromRing, type PlotGeom, type Pt } from "./shape";

/** Points closer than this (m) are the same point. */
const SAME_M = 0.001;
/** A vertex closer than this (m) to the line through its neighbours is collinear. */
const COLLINEAR_M = 0.001;
const MIN_AREA_SQM = 1;

type Result = { ok: true; plot: PlotGeom } | { ok: false; error: EngineError };

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function signedArea(ring: Pt[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) s += cross(ring[i], ring[(i + 1) % ring.length]);
  return s / 2;
}

/** Orientation of c relative to segment a-b: >0 left, <0 right, 0 on the line (with tolerance). */
function orient(a: Pt, b: Pt, c: Pt): number {
  const ab = sub(b, a);
  const len = Math.hypot(ab.x, ab.y) || 1;
  const d = cross(ab, sub(c, a)) / len;
  return Math.abs(d) < 1e-9 ? 0 : Math.sign(d);
}

function onSegment(a: Pt, b: Pt, c: Pt): boolean {
  return (
    Math.min(a.x, b.x) - 1e-9 <= c.x &&
    c.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.y, b.y) - 1e-9 <= c.y &&
    c.y <= Math.max(a.y, b.y) + 1e-9
  );
}

function segmentsTouch(p1: Pt, p2: Pt, q1: Pt, q2: Pt): boolean {
  const d1 = orient(q1, q2, p1);
  const d2 = orient(q1, q2, p2);
  const d3 = orient(p1, p2, q1);
  const d4 = orient(p1, p2, q2);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  if (d1 === 0 && onSegment(q1, q2, p1)) return true;
  if (d2 === 0 && onSegment(q1, q2, p2)) return true;
  if (d3 === 0 && onSegment(p1, p2, q1)) return true;
  if (d4 === 0 && onSegment(p1, p2, q2)) return true;
  return false;
}

/** Returns the cleaned ring and, per cleaned vertex, its index in the drawn ring. */
function clean(ring: Pt[]): { pts: Pt[]; idx: number[] } {
  let pts: Pt[] = [];
  let idx: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    if (pts.length && dist(pts[pts.length - 1], ring[i]) < SAME_M) continue;
    pts.push(ring[i]);
    idx.push(i);
  }
  while (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < SAME_M) {
    pts.pop();
    idx.pop();
  }
  let changed = true;
  while (changed && pts.length >= 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const next = pts[(i + 1) % pts.length];
      const v1 = sub(pts[i], prev);
      const v2 = sub(next, pts[i]);
      const span = dist(prev, next);
      const off = span > 0 ? Math.abs(cross(sub(next, prev), sub(pts[i], prev))) / span : 0;
      if (off < COLLINEAR_M && dot(v1, v2) > 0) {
        pts = pts.filter((_, j) => j !== i);
        idx = idx.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return { pts, idx };
}

export function preparePlot(drawn: Pt[]): Result {
  if (drawn.length < 3) {
    return { ok: false, error: { code: "too-few-vertices", message: "A plot needs at least 3 corners." } };
  }
  if (drawn.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    return { ok: false, error: { code: "zero-area", message: "Some corners have invalid coordinates." } };
  }
  const { pts, idx } = clean(drawn);
  if (pts.length < 3) {
    return { ok: false, error: { code: "zero-area", message: "The corners lie on one line, so the plot has no area." } };
  }

  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      let bad: boolean;
      if (adjacent) {
        // Adjacent edges share a vertex; they are bad only if they fold back over each other.
        const [shared, p, q] = j === i + 1 ? [a2, a1, b2] : [a1, a2, b1];
        bad = orient(shared, p, q) === 0 && dot(sub(p, shared), sub(q, shared)) > 0;
      } else {
        bad = segmentsTouch(a1, a2, b1, b2);
      }
      if (bad) {
        return {
          ok: false,
          error: {
            code: "self-intersecting",
            message: "The plot outline crosses itself. Move a corner so the edges do not cross.",
            edges: [idx[i], idx[j]],
          },
        };
      }
    }
  }

  const a = signedArea(pts);
  if (Math.abs(a) < MIN_AREA_SQM) {
    return { ok: false, error: { code: "zero-area", message: "The plot is too small to measure." } };
  }
  const ring = a > 0 ? pts : [...pts].reverse();
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));

  return {
    ok: true,
    plot: {
      ring,
      originalRing: drawn,
      orientation: a > 0 ? 1 : -1,
      areaSqm: Math.abs(a),
      shape: shapeFromRing(ring),
      extentM: 2 * diag + 100,
    },
  };
}
