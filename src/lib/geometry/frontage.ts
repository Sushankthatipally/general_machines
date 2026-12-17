/**
 * Road frontages: the plot edges that face a public road, as lines.
 * Consecutive road edges that are nearly in line and share a width merge into one frontage,
 * so a slightly kinked boundary along one road acts as one straight road line.
 */
import type { PlotGeom, Pt } from "./shape";

/** Road edges whose directions differ by less than this merge into one frontage. */
const MERGE_ANGLE_DEG = 10;
const MIN_EDGE_M = 0.001;

export interface Frontage {
  /** Indices of the drawn edges in this frontage, in ring order. */
  edgeIndices: number[];
  a: Pt;
  b: Pt;
  /** Start of the road line (same as a). */
  origin: Pt;
  /** Unit vector along the road line, from a to b. */
  dir: Pt;
  /** Unit vector from the road line into the plot. */
  normal: Pt;
  /** Right-of-way width in metres. */
  widthM: number;
  /** Straight length from a to b. */
  lengthM: number;
  /** Largest distance from the road line to any plot corner. */
  depthM: number;
}

export interface FrontageInput {
  edgeIndex: number;
  widthM: number;
}

const unit = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};

function makeFrontage(plot: PlotGeom, edges: number[], widthM: number): Frontage {
  const ring = plot.originalRing;
  const n = ring.length;
  const a = ring[edges[0]];
  const b = ring[(edges[edges.length - 1] + 1) % n];
  const dir = unit(a, b);
  // The plot lies to the left of a counter-clockwise ring's edges.
  const normal = plot.orientation === 1 ? { x: -dir.y, y: dir.x } : { x: dir.y, y: -dir.x };
  let depthM = 0;
  for (const p of plot.ring) depthM = Math.max(depthM, (p.x - a.x) * normal.x + (p.y - a.y) * normal.y);
  return { edgeIndices: edges, a, b, origin: a, dir, normal, widthM, lengthM: Math.hypot(b.x - a.x, b.y - a.y), depthM };
}

export function buildFrontages(plot: PlotGeom, roads: FrontageInput[]): Frontage[] {
  const ring = plot.originalRing;
  const n = ring.length;
  const width = new Map<number, number>();
  for (const r of roads) width.set(r.edgeIndex, r.widthM);

  // Edges with real length, in ring order.
  const edges: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (Math.hypot(b.x - a.x, b.y - a.y) >= MIN_EDGE_M) edges.push(i);
  }
  const m = edges.length;
  if (!m) return [];

  const cosMax = Math.cos((MERGE_ANGLE_DEG * Math.PI) / 180);
  const joins = (group: number[], e: number): boolean => {
    const w = width.get(e);
    if (w === undefined || Math.abs(w - (width.get(group[0]) ?? NaN)) > 0.01) return false;
    const first = ring[group[0]];
    const last = ring[(group[group.length - 1] + 1) % n];
    const g = unit(first, last);
    const d = unit(ring[e], ring[(e + 1) % n]);
    return g.x * d.x + g.y * d.y >= cosMax;
  };

  // Start the walk at an edge that does not continue the edge before it.
  let start = 0;
  for (let k = 0; k < m; k++) {
    const prev = edges[(k - 1 + m) % m];
    if (!width.has(edges[k]) || !width.has(prev) || !joins([prev], edges[k])) {
      start = k;
      break;
    }
  }

  const out: Frontage[] = [];
  let group: number[] = [];
  const close = () => {
    if (group.length) out.push(makeFrontage(plot, group, width.get(group[0]) ?? 0));
    group = [];
  };
  for (let k = 0; k < m; k++) {
    const e = edges[(start + k) % m];
    if (!width.has(e)) {
      close();
      continue;
    }
    if (group.length && !joins(group, e)) close();
    group.push(e);
  }
  close();
  return out;
}
