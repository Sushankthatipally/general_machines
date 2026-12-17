/**
 * The road a point faces, from the road data the map already has loaded: the demo-area road file
 * (real or estimated widths) and the basemap roads around the view. The closest road edge wins.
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

/** The point on segment a-b closest to p, in metres east and north of p (a local flat frame, exact enough under 1 km). */
function closestOnSegM(p: LngLat, a: LngLat, b: LngLat): { x: number; y: number } {
  const kx = M_PER_DEG_LAT * Math.cos((p[1] * Math.PI) / 180);
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * M_PER_DEG_LAT;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * M_PER_DEG_LAT;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return { x: ax + t * dx, y: ay + t * dy };
}

/** Within this many metres of the closest road edge, the wider road wins (a main road over a lane beside it). */
export const TIE_M = 3;

interface Candidate {
  line: RoadLineData;
  widthM: number;
  known: boolean;
  /** Metres from the point to the road's edge (centre line distance less half the width). */
  edgeM: number;
  /** Metres from the point to the centre line. */
  centreM: number;
  /** The nearest point of the centre line, in metres east and north of the point. */
  near: { x: number; y: number };
  /** Order of trust of the line's group: lower is better. */
  group: number;
}

/** A less trusted line whose nearest point is this close to a trusted line's is the same road drawn twice. */
const SAME_ROAD_M = 5;

function widthOf(line: RoadLineData): { widthM: number; known: boolean } {
  const known = line.widthM !== null && line.widthM > 0;
  return { widthM: known ? line.widthM! : (HIGHWAY_WIDTH_M[line.highway ?? ""] ?? FALLBACK_WIDTH_M), known };
}

/** The closest stretch of each line within reach of the point, measured to the road's edge. */
function candidates(groups: RoadLineData[][], point: LngLat, maxM: number): Candidate[] {
  const out: Candidate[] = [];
  groups.forEach((lines, group) => {
    for (const line of lines) {
      let d = Infinity;
      let near = { x: 0, y: 0 };
      for (let i = 0; i + 1 < line.coords.length; i++) {
        const c = closestOnSegM(point, line.coords[i], line.coords[i + 1]);
        const di = Math.hypot(c.x, c.y);
        if (di < d) {
          d = di;
          near = c;
        }
      }
      if (d > maxM) continue;
      const { widthM, known } = widthOf(line);
      out.push({ line, widthM, known, edgeM: Math.max(0, d - widthM / 2), centreM: d, near, group });
    }
  });
  return out;
}

/**
 * The road a plot at this point would face, or null when none is within 60 m of it. That is the road
 * whose edge is closest (the soi the plot actually touches, not a wider road behind it); among roads
 * within 3 m of the closest, the widest wins, then the more trusted data (demo area before basemap).
 * Pass groups of lines in order of trust; leave them out to use the map's loaded roads.
 */
export function nearestRoad(point: LngLat, groups: RoadLineData[][] = source(), maxM = NEAREST_ROAD_M): NearbyRoad | null {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
  const found = candidates(groups, point, maxM);
  // The basemap repeats roads the demo data has (with real names and widths): keep the trusted copy.
  const all = found.filter(
    (c) => !found.some((o) => o.group < c.group && Math.hypot(o.near.x - c.near.x, o.near.y - c.near.y) <= SAME_ROAD_M),
  );
  if (!all.length) return null;
  const closest = Math.min(...all.map((c) => c.edgeM));
  const best = all
    .filter((c) => c.edgeM <= closest + TIE_M)
    .sort((a, b) => b.widthM - a.widthM || a.group - b.group || a.edgeM - b.edgeM)[0];
  return {
    line: best.line.coords,
    widthM: best.widthM,
    widthSource: best.known ? best.line.widthSource : "road-class",
    ...(best.line.name ? { roadName: best.line.name } : {}),
  };
}
