/**
 * A rectangular plot made from a size and a point, for "make a 1 rai plot here".
 * With a road, the plot's front edge runs parallel to the nearest stretch of that road,
 * just clear of it, and is marked as the road edge. Pure: no map or store access.
 */
import type { LngLat, RoadEdge, WidthSource } from "../types";
import { makeFrame } from "./frame";
import type { Pt } from "./shape";

/** One rai in square metres. */
export const RAI_SQM = 1600;
/** Frontage to depth when only an area is given: the long side faces the road. */
const FRONT_TO_DEPTH = 1.4;
/** Gap between the road's edge and the plot's front edge. */
const ROAD_GAP_M = 0.5;
const MIN_SQM = 100;
const MAX_SQM = 100_000;

export interface PlotAtOptions {
  center: LngLat;
  /** Along the road (the front). */
  widthM?: number;
  /** Away from the road. */
  depthM?: number;
  areaSqm?: number;
  /** A road centre line near the point. */
  road?: { line: LngLat[]; widthM: number; roadName?: string; widthSource: WidthSource };
}

const ok = (x: number | undefined): x is number => x !== undefined && Number.isFinite(x) && x > 0;

/** Width and depth from whatever sizes were given. */
function sides(o: PlotAtOptions): { w: number; d: number } {
  for (const x of [o.widthM, o.depthM, o.areaSqm]) {
    if (x !== undefined && !ok(x)) throw new Error("The plot size must be a positive number.");
  }
  const { widthM: w, depthM: d, areaSqm: a } = o;
  if (ok(w) && ok(d)) return { w, d };
  if (ok(w) && ok(a)) return { w, d: a / w };
  if (ok(d) && ok(a)) return { w: a / d, d };
  if (ok(a)) return { w: Math.sqrt(a * FRONT_TO_DEPTH), d: Math.sqrt(a / FRONT_TO_DEPTH) };
  if (ok(w)) return { w, d: w };
  if (ok(d)) return { w: d, d };
  throw new Error("Give the plot a size: an area, or a width and depth.");
}

/** Nearest segment of a polyline to the origin: its direction and the foot of the perpendicular on its line. */
function nearestSegment(line: Pt[]): { u: Pt; foot: Pt } | null {
  let best: { dist: number; u: Pt; foot: Pt } | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l === 0) continue;
    const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    const t = -(a.x * u.x + a.y * u.y);
    const tc = Math.max(0, Math.min(l, t));
    const dist = Math.hypot(a.x + u.x * tc, a.y + u.y * tc);
    if (!best || dist < best.dist) best = { dist, u, foot: { x: a.x + u.x * t, y: a.y + u.y * t } };
  }
  return best && { u: best.u, foot: best.foot };
}

export function plotAt(o: PlotAtOptions): { ring: LngLat[]; roads: RoadEdge[] } {
  const [lng, lat] = o.center;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) throw new Error("The plot location is not a valid point.");
  const { w, d } = sides(o);
  if (w * d < MIN_SQM - 1e-6 || w * d > MAX_SQM + 1e-6) {
    throw new Error(`The plot must be between ${MIN_SQM} and ${MAX_SQM.toLocaleString("en-US")} sqm.`);
  }
  const frame = makeFrame([o.center]);

  // Without a road: width runs east-west, centred on the point, front edge to the south.
  let u: Pt = { x: 1, y: 0 };
  let n: Pt = { x: 0, y: 1 };
  let frontMid: Pt = { x: 0, y: -d / 2 };

  const seg = o.road ? nearestSegment(o.road.line.map((p) => frame.toLocal(p))) : null;
  if (o.road && seg) {
    u = seg.u;
    // Normal pointing from the road towards the point; a point on the line takes the left side.
    const left = { x: -u.y, y: u.x };
    const toPoint = { x: -seg.foot.x, y: -seg.foot.y };
    n = toPoint.x * left.x + toPoint.y * left.y >= 0 ? left : { x: -left.x, y: -left.y };
    const off = Math.max(0, o.road.widthM) / 2 + ROAD_GAP_M;
    frontMid = { x: seg.foot.x + n.x * off, y: seg.foot.y + n.y * off };
  }

  const at = (s: number, t: number): LngLat => frame.toLngLat({ x: frontMid.x + u.x * s + n.x * t, y: frontMid.y + u.y * s + n.y * t });
  const ring = [at(-w / 2, 0), at(w / 2, 0), at(w / 2, d), at(-w / 2, d)];
  const roads: RoadEdge[] =
    o.road && seg
      ? [{ edgeIndex: 0, widthM: o.road.widthM, widthSource: o.road.widthSource, ...(o.road.roadName ? { roadName: o.road.roadName } : {}) }]
      : [];
  return { ring, roads };
}
