import type { Map as MlMap } from "maplibre-gl";
import type { LngLat, WidthSource } from "@/lib/types";
import type { RoadEdgeDraft } from "@/lib/store";
import { distPointSegM, edges, midpoint } from "./geo";

/** Roads further than this from an edge are not offered as its road. */
export const ROAD_SEARCH_M = 30;

/**
 * Right-of-way guesses (including footpaths) for basemap roads, which carry only a class.
 * Used only outside the demo area data; always labelled as an estimate and editable.
 */
const CLASS_WIDTH_M: Record<string, number> = {
  motorway: 40,
  trunk: 30,
  primary: 30,
  secondary: 20,
  tertiary: 16,
  minor: 10,
  service: 6,
};

export interface RoadHit {
  distanceM: number;
  widthM: number | null;
  widthSource: WidthSource;
  roadName?: string;
}

type Line = { coords: LngLat[]; widthM: number | null; widthSource: WidthSource; name?: string; highway?: string };

function num(v: unknown): number | null {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Site data width sources, mapped onto the shared contract's names. */
function asSource(v: unknown): WidthSource {
  switch (v) {
    case "osm_width":
      return "osm-width";
    case "osm_lanes":
    case "osm_lanes_divided":
      return "osm-lanes";
    default:
      return "road-class";
  }
}

function linesOf(geom: GeoJSON.Geometry): LngLat[][] {
  if (geom.type === "LineString") return [geom.coordinates as LngLat[]];
  if (geom.type === "MultiLineString") return geom.coordinates as LngLat[][];
  return [];
}

/** Lines from the demo area road file, which carries real or estimated widths. */
export function demoRoadLines(fc: GeoJSON.FeatureCollection | null): Line[] {
  if (!fc) return [];
  const out: Line[] = [];
  for (const f of fc.features) {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const widthM = num(p.width);
    const name = (p.name_en || p.name || p.name_th || undefined) as string | undefined;
    const highway = typeof p.highway === "string" ? p.highway : undefined;
    for (const coords of linesOf(f.geometry)) out.push({ coords, widthM, widthSource: asSource(p.width_source), name, highway });
  }
  return out;
}

/** Lines from the basemap tiles currently loaded around the view. */
function basemapRoadLines(map: MlMap): Line[] {
  const feats = map.querySourceFeatures("openmaptiles", { sourceLayer: "transportation" });
  const out: Line[] = [];
  for (const f of feats) {
    const cls = String(f.properties?.class ?? "");
    if (!(cls in CLASS_WIDTH_M)) continue;
    for (const coords of linesOf(f.geometry)) {
      out.push({ coords, widthM: CLASS_WIDTH_M[cls], widthSource: "road-class", name: undefined });
    }
  }
  return out;
}

function nearest(lines: Line[], p: LngLat): RoadHit | null {
  let best: RoadHit | null = null;
  for (const l of lines) {
    for (let i = 0; i + 1 < l.coords.length; i++) {
      const d = distPointSegM(p, l.coords[i], l.coords[i + 1]);
      if (d <= ROAD_SEARCH_M && (!best || d < best.distanceM)) {
        best = { distanceM: d, widthM: l.widthM, widthSource: l.widthSource, roadName: l.name };
      }
    }
  }
  return best;
}

/** The nearest mapped road to each edge midpoint, demo data first, then the basemap. */
export function roadsNearEdges(map: MlMap, ring: LngLat[], demo: Line[]): (RoadHit | null)[] {
  const base = basemapRoadLines(map);
  return edges(ring).map(([a, b]) => {
    const m = midpoint(a, b);
    return nearest(demo, m) ?? nearest(base, m);
  });
}

/** The edge to pre-pick after drawing: the one closest to any mapped road. */
export function prePickRoad(hits: (RoadHit | null)[]): RoadEdgeDraft | null {
  let bestIdx = -1;
  hits.forEach((h, i) => {
    if (h && (bestIdx < 0 || h.distanceM < (hits[bestIdx]?.distanceM ?? Infinity))) bestIdx = i;
  });
  if (bestIdx < 0) return null;
  const h = hits[bestIdx]!;
  return { edgeIndex: bestIdx, widthM: h.widthM, widthSource: h.widthSource, roadName: h.roadName };
}

export type { Line as RoadLine };
