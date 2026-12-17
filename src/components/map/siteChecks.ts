/**
 * Quick checks that the drawn plot is a plausible development site, from data already on the map:
 * does a public road run through it, does it include water, and which existing buildings stand on it.
 */
import type { Map as MlMap, MapGeoJSONFeature } from "maplibre-gl";
import { area as turfArea, booleanIntersects, featureCollection, intersect, polygon as turfPolygon } from "@turf/turf";
import type { LngLat } from "@/lib/types";
import type { RoadEdgeDraft, SiteIssues } from "@/lib/store";
import { centroid, distPointSegM, edges, midpoint, pointInRing, toMetres } from "./geo";
import type { RoadLine } from "./roads";

/** A road counts as running through the plot only where it is this far inside the edges. */
const INSIDE_MARGIN_M = 1.5;
/** Sampling step along road lines when testing for the plot interior. */
const STEP_M = 2;
/** A road this close to an edge midpoint can be offered as that edge's frontage. */
const FRONTAGE_M = 20;

/** Basemap road classes that are public roads (service lanes, tracks and paths are left out). */
const PUBLIC_BASEMAP = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor"]);
/** Site-data highway values that are not public roads for this purpose. */
const NOT_PUBLIC = new Set(["service", "footway", "path", "track", "pedestrian", "steps", "cycleway", "bridleway", "construction"]);

type RoadCrossing = SiteIssues["roadsCrossing"][number];

export const NO_ISSUES: SiteIssues = { roadsCrossing: [], water: false, buildingsOnPlot: 0 };

type Bbox = [number, number, number, number];

function bboxOf(ring: LngLat[]): Bbox {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function lineBboxHits(coords: LngLat[], b: Bbox): boolean {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of coords) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return x1 >= b[0] && x0 <= b[2] && y1 >= b[1] && y0 <= b[3];
}

/** True when the line passes through the plot interior, not just along or across an edge's skin. */
function runsThrough(coords: LngLat[], ring: LngLat[]): boolean {
  const ref = ring[0];
  const k = Math.cos((ref[1] * Math.PI) / 180) * 111_320;
  for (let i = 0; i + 1 < coords.length; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const [dx, dy] = toMetres(b, a);
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STEP_M));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p: LngLat = [a[0] + (dx * t) / k, a[1] + (dy * t) / 111_320];
      if (!pointInRing(p, ring)) continue;
      const nearEdge = edges(ring).some(([e0, e1]) => distPointSegM(p, e0, e1) < INSIDE_MARGIN_M);
      if (!nearEdge) return true;
    }
  }
  return false;
}

function lineCoords(geom: GeoJSON.Geometry): LngLat[][] {
  if (geom.type === "LineString") return [geom.coordinates as LngLat[]];
  if (geom.type === "MultiLineString") return geom.coordinates as LngLat[][];
  return [];
}

/** Of the plot's edges, the one a road runs along (closest to its midpoint), if any. */
function frontageFor(line: LngLat[][], ring: LngLat[], widthM: number | null, widthSource: RoadEdgeDraft["widthSource"], name?: string) {
  let best: { i: number; d: number } | null = null;
  edges(ring).forEach(([a, b], i) => {
    const m = midpoint(a, b);
    for (const c of line) {
      for (let j = 0; j + 1 < c.length; j++) {
        const d = distPointSegM(m, c[j], c[j + 1]);
        if (d <= FRONTAGE_M && (!best || d < best.d)) best = { i, d };
      }
    }
  });
  const hit = best as { i: number; d: number } | null;
  return hit ? { edgeIndex: hit.i, widthM, widthSource, roadName: name } : undefined;
}

export interface SiteInputs {
  map: MlMap;
  ring: LngLat[];
  demoRoads: RoadLine[];
  /** Demo-area buildings that intersect the plot. */
  demoOnPlot: GeoJSON.Feature[];
  /** Basemap buildings that intersect the plot. */
  baseOnPlot: MapGeoJSONFeature[];
}

export function checkSite({ map, ring, demoRoads, demoOnPlot, baseOnPlot }: SiteInputs): SiteIssues {
  if (ring.length < 3) return NO_ISSUES;
  const box = bboxOf(ring);
  const plot = turfPolygon([[...ring, ring[0]]]);

  // Roads through the plot: site data first, then basemap lines (which cover the rest of the city).
  const crossings = new Map<string, RoadCrossing>();
  for (const r of demoRoads) {
    if (r.highway && NOT_PUBLIC.has(r.highway)) continue;
    if (!lineBboxHits(r.coords, box) || !runsThrough(r.coords, ring)) continue;
    const name = r.name ?? "a public road";
    if (!crossings.has(name)) crossings.set(name, { name, frontage: frontageFor([r.coords], ring, r.widthM, r.widthSource, r.name) });
  }
  if (crossings.size === 0) {
    for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "transportation" })) {
      if (!PUBLIC_BASEMAP.has(String(f.properties?.class))) continue;
      const lines = lineCoords(f.geometry).filter((c) => lineBboxHits(c, box));
      if (lines.some((c) => runsThrough(c, ring))) {
        crossings.set("a public road", { name: "a public road", frontage: frontageFor(lines, ring, null, "road-class") });
        break;
      }
    }
  }

  // An unnamed road is only worth its own notice when no named road already explains the problem.
  if (crossings.size > 1) crossings.delete("a public road");

  // Water: river and canal polygons, and waterway lines through the interior.
  let water = false;
  for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "water" })) {
    const g = f.geometry;
    if ((g.type === "Polygon" || g.type === "MultiPolygon") && booleanIntersects(f as GeoJSON.Feature, plot)) {
      water = true;
      break;
    }
  }
  if (!water) {
    for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "waterway" })) {
      if (lineCoords(f.geometry).some((c) => lineBboxHits(c, box) && runsThrough(c, ring))) {
        water = true;
        break;
      }
    }
  }

  // Buildings standing mostly on the plot (more than half the footprint inside).
  let buildingsOnPlot = 0;
  for (const f of demoOnPlot) {
    try {
      const inside = intersect(featureCollection([f as GeoJSON.Feature<GeoJSON.Polygon>, plot]));
      if (inside && turfArea(inside) > 0.5 * turfArea(f)) buildingsOnPlot++;
    } catch {
      // A malformed footprint is skipped rather than breaking the check.
    }
  }
  for (const f of baseOnPlot) {
    const g = f.geometry;
    if (g.type !== "Polygon") continue;
    if (pointInRing(centroid((g.coordinates[0] as LngLat[]).slice(0, -1)), ring)) buildingsOnPlot++;
  }

  return { roadsCrossing: [...crossings.values()], water, buildingsOnPlot };
}
