/**
 * Planar shapes in local metres, backed by Clipper2 on millimetre integers.
 *
 * A Shape is Clipper paths with outers counter-clockwise and holes clockwise.
 * All setback buffers use round joins and caps, so a setback is a true distance.
 */
import {
  EndType,
  FillRule,
  JoinType,
  PointInPolygonResult,
  areaPaths,
  difference,
  inflatePaths,
  intersect,
  pointInPolygon,
  union,
  area as pathArea,
  type Path64,
  type Paths64,
} from "clipper2-ts";
import type { Frontage } from "./frontage";

export interface Pt {
  x: number;
  y: number;
}

/** Outer ring first, then holes. Rings are open. */
export type LocalPolygon = Pt[][];
export type LocalMulti = LocalPolygon[];

export type Shape = Paths64;

/** Clipper units per metre (millimetres). */
export const SCALE = 1000;
/** Largest gap between a buffer's round cap and the true circle, in Clipper units (10 mm). */
const ARC_TOLERANCE = 10;
/** Pieces smaller than this (sqm) are numeric dust and are dropped. */
const DUST_SQM = 0.01;

export interface PlotGeom {
  /** Cleaned ring, counter-clockwise, no duplicate or collinear vertices. */
  ring: Pt[];
  /** The ring as drawn (same order and indices as the input), in metres. */
  originalRing: Pt[];
  /** +1 if the drawn ring was counter-clockwise, -1 if clockwise. */
  orientation: 1 | -1;
  areaSqm: number;
  shape: Shape;
  /** A length larger than the plot in any direction, for road bands. */
  extentM: number;
}

export interface EdgeBuffer {
  a: Pt;
  b: Pt;
  depth: number;
}

export interface Band {
  frontage: Frontage;
  depth: number;
}

export interface Setbacks {
  buffers: EdgeBuffer[];
  bands: Band[];
}

const toPath = (ring: Pt[]): Path64 => ring.map((p) => ({ x: Math.round(p.x * SCALE), y: Math.round(p.y * SCALE) }));

function positive(path: Path64): Path64 {
  return pathArea(path) < 0 ? [...path].reverse() : path;
}

export function shapeFromRing(ring: Pt[]): Shape {
  return union([toPath(ring)], FillRule.NonZero);
}

export function shapeArea(s: Shape): number {
  return s.length ? areaPaths(s) / (SCALE * SCALE) : 0;
}

function dropDust(s: Shape): Shape {
  const min = DUST_SQM * SCALE * SCALE;
  return s.filter((p) => Math.abs(pathArea(p)) >= min);
}

export function intersectShapes(a: Shape, b: Shape): Shape {
  if (!a.length || !b.length) return [];
  return dropDust(intersect(a, b, FillRule.NonZero));
}

export function subtractShapes(a: Shape, b: Shape): Shape {
  if (!a.length) return [];
  if (!b.length) return a;
  return dropDust(difference(a, b, FillRule.NonZero));
}

export function unionShapes(shapes: Shape[]): Shape {
  const all = shapes.flat();
  return all.length ? dropDust(union(all, FillRule.NonZero)) : [];
}

/** Moves every edge inward by t metres (square corners stay square). */
export function insetShape(s: Shape, t: number): Shape {
  if (t <= 0 || !s.length) return s;
  return dropDust(inflatePaths(s, -t * SCALE, JoinType.Miter, EndType.Polygon, 4, ARC_TOLERANCE));
}

/** All points within `depth` of any of the segments (round ends). */
export function bufferSegments(segs: [Pt, Pt][], depth: number): Shape {
  if (depth <= 0) return [];
  const paths = segs
    .map(([a, b]) => toPath([a, b]))
    .filter(([a, b]) => a.x !== b.x || a.y !== b.y);
  if (!paths.length) return [];
  // Output keeps holes (a closed run of edges buffers to a ring), so do not reorient paths here.
  return inflatePaths(paths, depth * SCALE, JoinType.Round, EndType.Round, 2, ARC_TOLERANCE);
}

/**
 * Everything closer than `depth` to the road line, on the plot side, plus everything on the
 * road side of the line. The line runs past the edge's ends, so the band is not a segment buffer.
 */
export function roadBand(f: Frontage, depth: number, extentM: number): Shape {
  if (depth <= 0) return [];
  const { origin: o, dir: u, normal: n } = f;
  const E = extentM;
  const at = (s: number, t: number): Pt => ({ x: o.x + u.x * s + n.x * t, y: o.y + u.y * s + n.y * t });
  return [positive(toPath([at(-E, -E), at(E, -E), at(E, depth), at(-E, depth)]))];
}

/**
 * A road band of `f` that only counts more than `beyondM` from the road line of `g`.
 * Both are straight strips, so the band rectangle is clipped by one half-plane (exact, no Clipper call).
 */
export function roadBandBeyond(f: Frontage, depth: number, g: Frontage, beyondM: number, extentM: number): Shape {
  if (depth <= 0) return [];
  const { origin: o, dir: u, normal: n } = f;
  const E = extentM;
  const at = (s: number, t: number): Pt => ({ x: o.x + u.x * s + n.x * t, y: o.y + u.y * s + n.y * t });
  const rect = [at(-E, -E), at(E, -E), at(E, depth), at(-E, depth)];
  const side = (p: Pt) => (p.x - g.origin.x) * g.normal.x + (p.y - g.origin.y) * g.normal.y - beyondM;
  const out: Pt[] = [];
  for (let i = 0; i < rect.length; i++) {
    const a = rect[i];
    const b = rect[(i + 1) % rect.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out.length >= 3 ? [positive(toPath(out))] : [];
}

/** A rectangle centred on `c`, `len` long along unit `u`, `wid` wide across it. */
export function rectShape(c: Pt, u: Pt, len: number, wid: number): Shape {
  const n = { x: -u.y, y: u.x };
  const at = (s: number, t: number): Pt => ({ x: c.x + u.x * s + n.x * t, y: c.y + u.y * s + n.y * t });
  return [positive(toPath([at(-len / 2, -wid / 2), at(len / 2, -wid / 2), at(len / 2, wid / 2), at(-len / 2, wid / 2)]))];
}

/** The plot minus every setback strip. */
export function buildPlate(plot: PlotGeom, setbacks: Setbacks): Shape {
  const byDepth = new Map<number, [Pt, Pt][]>();
  for (const { a, b, depth } of setbacks.buffers) {
    if (!(depth > 0)) continue;
    const key = Math.round(depth * SCALE);
    const list = byDepth.get(key) ?? [];
    list.push([a, b]);
    byDepth.set(key, list);
  }
  const cut: Paths64 = [];
  for (const [key, segs] of byDepth) cut.push(...bufferSegments(segs, key / SCALE));
  for (const { frontage, depth } of setbacks.bands) cut.push(...roadBand(frontage, depth, plot.extentM));
  return subtractShapes(plot.shape, cut);
}

/** Area-weighted centroid of a shape (holes subtract). */
export function shapeCentroid(s: Shape): Pt {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (const path of s) {
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const q = path[(i + 1) % path.length];
      const cross = p.x * q.y - q.x * p.y;
      a += cross;
      cx += (p.x + q.x) * cross;
      cy += (p.y + q.y) * cross;
    }
  }
  if (a === 0) return { x: 0, y: 0 };
  return { x: cx / (3 * a) / SCALE, y: cy / (3 * a) / SCALE };
}

export function shapePoints(s: Shape): Pt[] {
  return s.flatMap((path) => path.map((p) => ({ x: p.x / SCALE, y: p.y / SCALE })));
}

/** Splits a shape into polygons with their holes, in metres. Holes go to the smallest outer around them. */
export function toMulti(s: Shape): LocalMulti {
  const ring = (p: Path64): Pt[] => p.map((q) => ({ x: q.x / SCALE, y: q.y / SCALE }));
  const outers = s.filter((p) => pathArea(p) > 0).sort((a, b) => pathArea(a) - pathArea(b));
  const polys: LocalMulti = outers.map((p) => [ring(p)]);
  for (const hole of s.filter((p) => pathArea(p) < 0)) {
    const k = outers.findIndex((o) => pointInPolygon(hole[0], o) !== PointInPolygonResult.IsOutside);
    if (k >= 0) polys[k].push(ring(hole));
  }
  return polys.reverse();
}
