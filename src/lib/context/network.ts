/**
 * Walking distance along the OSM road lines in public/data/roads.geojson.
 * Roads that share a vertex are joined. Motorways are left out because people cannot walk on them.
 * The file has no footpaths or shortcuts through private land, so a route can be a little long;
 * a point more than SNAP_M from any road gets no route and the caller falls back to an estimate.
 */
import type { LngLat } from "../types";

export const SNAP_M = 200;
const NO_WALK = new Set(["motorway", "motorway_link"]);
/** Metres per degree of latitude on the sphere that metres() uses. */
const KY = (6371008.8 * Math.PI) / 180;

interface LineFeature {
  properties?: { highway?: string } | null;
  geometry: { type: string; coordinates: unknown };
}

export interface WalkGraph {
  kx: number;
  xs: number[];
  ys: number[];
  /** adj[i] = [neighbour, metres, neighbour, metres, ...] */
  adj: number[][];
  segs: [number, number][];
}

export function buildWalkGraph(fc: { features: LineFeature[] }): WalkGraph {
  const lines: LngLat[][] = [];
  for (const f of fc.features) {
    if (NO_WALK.has(f.properties?.highway ?? "")) continue;
    if (f.geometry.type === "LineString") lines.push(f.geometry.coordinates as LngLat[]);
    else if (f.geometry.type === "MultiLineString") lines.push(...(f.geometry.coordinates as LngLat[][]));
  }
  const lat0 = lines[0]?.[0]?.[1] ?? 13.75;
  const kx = KY * Math.cos((lat0 * Math.PI) / 180);
  const g: WalkGraph = { kx, xs: [], ys: [], adj: [], segs: [] };
  const index = new Map<string, number>();
  const node = (p: LngLat) => {
    const key = `${p[0]},${p[1]}`;
    let i = index.get(key);
    if (i === undefined) {
      i = g.xs.length;
      index.set(key, i);
      g.xs.push(p[0] * kx);
      g.ys.push(p[1] * KY);
      g.adj.push([]);
    }
    return i;
  };
  for (const line of lines) {
    for (let k = 1; k < line.length; k++) {
      const a = node(line[k - 1]);
      const b = node(line[k]);
      if (a === b) continue;
      const w = Math.hypot(g.xs[a] - g.xs[b], g.ys[a] - g.ys[b]);
      g.adj[a].push(b, w);
      g.adj[b].push(a, w);
      g.segs.push([a, b]);
    }
  }
  return g;
}

interface Snap {
  seg: number;
  x: number;
  y: number;
  /** Metres from the point to the road. */
  off: number;
}

function snap(g: WalkGraph, p: LngLat): Snap | null {
  const px = p[0] * g.kx;
  const py = p[1] * KY;
  let best: Snap | null = null;
  for (let s = 0; s < g.segs.length; s++) {
    const [a, b] = g.segs[s];
    const ax = g.xs[a];
    const ay = g.ys[a];
    const dx = g.xs[b] - ax;
    const dy = g.ys[b] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const off = Math.hypot(px - x, py - y);
    if (!best || off < best.off) best = { seg: s, x, y, off };
  }
  return best && best.off <= SNAP_M ? best : null;
}

/** Dijkstra from the snapped origin over the whole graph (a few thousand nodes). */
function shortest(g: WalkGraph, from: Snap): Float64Array {
  const dist = new Float64Array(g.xs.length).fill(Infinity);
  const heap: [number, number][] = [];
  const push = (d: number, i: number) => {
    if (d >= dist[i]) return;
    dist[i] = d;
    heap.push([d, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1;
        const r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  const [a, b] = g.segs[from.seg];
  push(Math.hypot(from.x - g.xs[a], from.y - g.ys[a]), a);
  push(Math.hypot(from.x - g.xs[b], from.y - g.ys[b]), b);
  while (heap.length > 0) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const nb = g.adj[i];
    for (let k = 0; k < nb.length; k += 2) push(d + nb[k + 1], nb[k]);
  }
  return dist;
}

/**
 * Walking metres from origin to each target along the roads, or null when either end is more than
 * SNAP_M from a road or the two are not connected. Includes the walk to and from the road.
 */
export function walkDistances(g: WalkGraph, origin: LngLat, targets: LngLat[]): (number | null)[] {
  const from = g.segs.length > 0 ? snap(g, origin) : null;
  if (!from) return targets.map(() => null);
  const dist = shortest(g, from);
  return targets.map((t) => {
    const to = snap(g, t);
    if (!to) return null;
    const [c, d] = g.segs[to.seg];
    let along = Math.min(dist[c] + Math.hypot(to.x - g.xs[c], to.y - g.ys[c]), dist[d] + Math.hypot(to.x - g.xs[d], to.y - g.ys[d]));
    if (to.seg === from.seg) along = Math.min(along, Math.hypot(to.x - from.x, to.y - from.y));
    return Number.isFinite(along) ? from.off + along + to.off : null;
  });
}
