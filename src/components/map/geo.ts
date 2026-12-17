import type { LngLat } from "@/lib/types";
import type { RoadEdgeDraft } from "@/lib/store";

const M_PER_DEG = 111_320;

/** Planar metres around a reference latitude, good enough at plot scale for picking and labels. */
export function toMetres(p: LngLat, ref: LngLat): [number, number] {
  const k = Math.cos((ref[1] * Math.PI) / 180);
  return [(p[0] - ref[0]) * M_PER_DEG * k, (p[1] - ref[1]) * M_PER_DEG];
}

export function distPointSegM(p: LngLat, a: LngLat, b: LngLat): number {
  const [px, py] = toMetres(p, a);
  const [bx, by] = toMetres(b, a);
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

export function edgeLengthM(a: LngLat, b: LngLat): number {
  const [x, y] = toMetres(b, a);
  return Math.hypot(x, y);
}

export function midpoint(a: LngLat, b: LngLat): LngLat {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

export function edges(ring: LngLat[]): [LngLat, LngLat][] {
  return ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);
}

export function centroid(ring: LngLat[]): LngLat {
  const n = ring.length || 1;
  return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
}

export function ringAreaSqm(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const ref = ring[0];
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = toMetres(ring[i], ref);
    const [x2, y2] = toMetres(ring[(i + 1) % ring.length], ref);
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a / 2);
}

export function pointInRing(p: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const same = (a: LngLat, b: LngLat) => a[0] === b[0] && a[1] === b[1];

/**
 * Keeps road edges attached to the right sides when vertices are added or removed.
 * An edge keeps its road status if it starts at the same corner as before. A new corner
 * placed on an old road edge (a midpoint insert) passes that edge's status to both halves.
 */
export function remapRoads(oldRing: LngLat[], newRing: LngLat[], roads: RoadEdgeDraft[]): RoadEdgeDraft[] {
  if (roads.length === 0) return roads;
  if (oldRing.length === 0) return roads.filter((r) => r.edgeIndex >= 0 && r.edgeIndex < newRing.length);
  if (oldRing.length === newRing.length) return roads;
  const byStart = new Map<number, RoadEdgeDraft>();
  for (const r of roads) byStart.set(r.edgeIndex, r);
  const out: RoadEdgeDraft[] = [];
  newRing.forEach((p, k) => {
    const oldIdx = oldRing.findIndex((q) => same(q, p));
    if (oldIdx >= 0) {
      const r = byStart.get(oldIdx);
      if (r) out.push({ ...r, edgeIndex: k });
      return;
    }
    // New corner: inherit from the old edge it sits on.
    for (const r of roads) {
      if (r.edgeIndex < 0 || r.edgeIndex >= oldRing.length) continue;
      const a = oldRing[r.edgeIndex];
      const b = oldRing[(r.edgeIndex + 1) % oldRing.length];
      if (a && b && distPointSegM(p, a, b) < 0.5) {
        out.push({ ...r, edgeIndex: k });
        return;
      }
    }
  });
  return out;
}

export type ZoneStatus = "inside" | "partly" | "outside" | "unknown";

function inZone(p: LngLat, fc: GeoJSON.FeatureCollection): boolean {
  for (const f of fc.features) {
    const g = f.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const poly of polys) {
      const [outer, ...holes] = poly as LngLat[][];
      if (pointInRing(p, outer) && !holes.some((h) => pointInRing(p, h))) return true;
    }
  }
  return false;
}

/** Where the plot sits against the ย.8 outline: by its centre, and whether any corner is outside. */
export function zoneStatus(ring: LngLat[], zone: GeoJSON.FeatureCollection | null): ZoneStatus {
  if (!zone || ring.length < 3) return "unknown";
  if (!inZone(centroid(ring), zone)) return "outside";
  return ring.every((p) => inZone(p, zone)) ? "inside" : "partly";
}
