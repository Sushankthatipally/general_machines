/**
 * The mapped road nearest a point, from the road data the map already has loaded: the demo-area
 * road file first (real or estimated widths), then the basemap roads around the view.
 *
 * nearestRoad() is pure over the lines it is given. Without lines it reads the ones the map
 * registered with setRoadLineSource(); before the map has loaded there are none, and it returns null.
 */
import type { LngLat, WidthSource } from "./types";

/** A road centre line as the map loads it. widthM is null when the data has no width. */
export interface RoadLineData {
  coords: LngLat[];
  widthM: number | null;
  widthSource: WidthSource;
  name?: string;
  highway?: string;
}

export interface NearbyRoad {
  line: LngLat[];
  widthM: number;
  roadName?: string;
  widthSource: WidthSource;
}

/** Roads further than this from the point are not offered. */
export const NEAREST_ROAD_M = 60;

/**
 * Right-of-way guesses (including footpaths) when a demo-area road has no width, by its OSM
 * highway tag. Labelled "road-class" so the UI says it is an estimate the user can change.
 */
const HIGHWAY_WIDTH_M: Record<string, number> = {
  motorway: 40,
  trunk: 30,
  primary: 30,
  secondary: 20,
  tertiary: 16,
  unclassified: 10,
  residential: 8,
  living_street: 6,
  service: 6,
};
const FALLBACK_WIDTH_M = 8;

/** Lines in order of trust: the first group with a road in range wins. */
type LineSource = () => RoadLineData[][];
let source: LineSource = () => [];

/** Called by the map once its road data is loaded, so code outside the map can find roads. */
export function setRoadLineSource(get: LineSource): void {
  source = get;
}

const M_PER_DEG_LAT = 111_320;

/** Distance in metres from p to the segment a-b, on a local flat frame (exact enough under 1 km). */
function distToSegM(p: LngLat, a: LngLat, b: LngLat): number {
  const kx = M_PER_DEG_LAT * Math.cos((p[1] * Math.PI) / 180);
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * M_PER_DEG_LAT;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * M_PER_DEG_LAT;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function nearestIn(lines: RoadLineData[], point: LngLat, maxM: number): { line: RoadLineData; d: number } | null {
  let best: { line: RoadLineData; d: number } | null = null;
  for (const line of lines) {
    for (let i = 0; i + 1 < line.coords.length; i++) {
      const d = distToSegM(point, line.coords[i], line.coords[i + 1]);
      if (d <= maxM && (!best || d < best.d)) best = { line, d };
    }
  }
  return best;
}

/**
 * The nearest road within 60 m of the point, or null. Pass groups of lines to search those
 * (first group with a hit wins); leave it out to use the map's loaded roads.
 */
export function nearestRoad(point: LngLat, groups: RoadLineData[][] = source(), maxM = NEAREST_ROAD_M): NearbyRoad | null {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
  for (const lines of groups) {
    const hit = nearestIn(lines, point, maxM);
    if (!hit) continue;
    const { line } = hit;
    const known = line.widthM !== null && line.widthM > 0;
    return {
      line: line.coords,
      widthM: known ? line.widthM! : (HIGHWAY_WIDTH_M[line.highway ?? ""] ?? FALLBACK_WIDTH_M),
      widthSource: known ? line.widthSource : "road-class",
      ...(line.name ? { roadName: line.name } : {}),
    };
  }
  return null;
}
