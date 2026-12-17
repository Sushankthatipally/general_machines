import type { LngLat } from "@/lib/types";
import type { NearbyRoad } from "./types";

const M_PER_DEG_LAT = 111_320;

function distToSegM(p: LngLat, a: LngLat, b: LngLat): number {
  const kx = M_PER_DEG_LAT * Math.cos((p[1] * Math.PI) / 180);
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * M_PER_DEG_LAT;
  const dx = (b[0] - a[0]) * kx;
  const dy = (b[1] - a[1]) * M_PER_DEG_LAT;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export interface NamedLine {
  name?: string;
  coords: LngLat[];
}

/** Named roads within maxM of the plot, nearest first, one entry per name. */
export function nearbyRoads(ring: LngLat[], lines: NamedLine[], maxM = 1500): NearbyRoad[] {
  if (ring.length < 3) return [];
  const c: LngLat = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  const best = new Map<string, number>();
  for (const line of lines) {
    if (!line.name) continue;
    for (let i = 0; i + 1 < line.coords.length; i++) {
      const d = distToSegM(c, line.coords[i], line.coords[i + 1]);
      if (d <= maxM && d < (best.get(line.name) ?? Infinity)) best.set(line.name, d);
    }
  }
  return [...best].map(([name, distanceM]) => ({ name, distanceM })).sort((a, b) => a.distanceM - b.distanceM);
}

/** Lines of the demo-area road file, as {name, coords}. */
export function linesFromGeoJson(fc: GeoJSON.FeatureCollection): NamedLine[] {
  const out: NamedLine[] = [];
  for (const f of fc.features) {
    const name = (f.properties as { name?: string } | null)?.name;
    const g = f.geometry;
    if (!name || !g) continue;
    if (g.type === "LineString") out.push({ name, coords: g.coordinates as LngLat[] });
    else if (g.type === "MultiLineString") for (const l of g.coordinates) out.push({ name, coords: l as LngLat[] });
  }
  return out;
}
