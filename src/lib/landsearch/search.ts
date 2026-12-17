/**
 * Ranks baked open-land parcels against a size request. Pure: no map, store or network.
 *
 * A parcel inside the size range is offered as it is. A parcel bigger than the top of the range
 * is offered as a plot of the asked size carved out of it, on the same road front and centred
 * along it (carvedFromSqm says how big the open area is).
 * Order: whole parcels before carved plots; then closest to the asked size (in 10% steps), then the
 * wider road, then nearer to `near`.
 */
import type { LngLat, WidthSource } from "../types";
import type { OpenLandData, OpenLandParcel } from "./data";
import { distanceM, ringCentre } from "./geo";

export interface OpenLandQuery {
  minSqm: number;
  maxSqm?: number;
  /** The size asked for. Without it: the centre of an "about" range from parseLandQuery, else the middle of the range. */
  targetSqm?: number;
  /** Rank nearer parcels first among equals. */
  near?: LngLat;
  /** Only parcels on roads at least this wide (metres). */
  roadMinWidth?: number;
  limit?: number;
}

export interface OpenLandHit {
  id: string;
  /** The plot offered: front-left, front-right, back-right, back-left. Edge 0 faces the road. */
  ring: LngLat[];
  areaSqm: number;
  frontage: { edgeIndex: number; roadName?: string; widthM: number; widthSource: WidthSource };
  /** Walk to the nearest station on the same side of the river (straight line x 1.3 at 80 m a minute); absent past 2 km. */
  stationWalkMin?: number;
  centroid: LngLat;
  station: { name: string; network: string; distanceM: number };
  /** Set when the plot is part of a bigger open area of this many sqm. */
  carvedFromSqm?: number;
  /** What OSM maps there without ruling it out: "car park", "garden"... */
  osm?: string[];
  /** Metres from `near` to the plot's centre, when `near` was given. */
  nearM?: number;
}

export interface OpenLandSearchResult {
  hits: OpenLandHit[];
  /** When there are no hits: up to 3 available sizes closest to the request, closest first. */
  nearestSizes: number[];
}

export const DEFAULT_LIMIT = 20;
/** Long side along the road, as in plotAt. */
const FRONT_TO_DEPTH = 1.4;
/** parseLandQuery's "about" range: 0.8 to 1.4 times the size. */
const ABOUT_LOW = 0.8;
const ABOUT_RATIO = 1.4 / 0.8;

const round7 = (v: number) => Math.round(v * 1e7) / 1e7;

/** A rectangle of areaSqm inside the parcel, front on the parcel's front, centred along it. */
function carve(p: OpenLandParcel, areaSqm: number): LngLat[] {
  let d = Math.min(p.depthM, Math.sqrt(areaSqm / FRONT_TO_DEPTH));
  let w = areaSqm / d;
  if (w > p.frontM) {
    w = p.frontM;
    d = areaSqm / w;
  }
  const [p0, p1, , p3] = p.ring;
  const at = (s: number, t: number): LngLat => [
    round7(p0[0] + (p1[0] - p0[0]) * s + (p3[0] - p0[0]) * t),
    round7(p0[1] + (p1[1] - p0[1]) * s + (p3[1] - p0[1]) * t),
  ];
  const s0 = (1 - w / p.frontM) / 2;
  const s1 = 1 - s0;
  const t1 = d / p.depthM;
  return [at(s0, 0), at(s1, 0), at(s1, t1), at(s0, t1)];
}

export function targetOf(q: OpenLandQuery): number {
  if (q.targetSqm !== undefined) return q.targetSqm;
  if (q.maxSqm === undefined) return q.minSqm;
  if (q.minSqm <= 0) return q.maxSqm;
  if (Math.abs(q.maxSqm / q.minSqm - ABOUT_RATIO) < 0.02) return Math.round(q.minSqm / ABOUT_LOW);
  return (q.minSqm + q.maxSqm) / 2;
}

function hitOf(p: OpenLandParcel, ring: LngLat[], areaSqm: number, carved: boolean, near?: LngLat): OpenLandHit {
  const centroid = ringCentre(ring);
  return {
    id: p.id,
    ring,
    areaSqm,
    frontage: {
      edgeIndex: 0,
      ...(p.road.name ? { roadName: p.road.name } : {}),
      widthM: p.road.widthM,
      widthSource: p.road.widthSource,
    },
    ...(p.station.walkMin !== undefined ? { stationWalkMin: p.station.walkMin } : {}),
    centroid,
    station: { name: p.station.name, network: p.station.network, distanceM: p.station.distanceM },
    ...(carved ? { carvedFromSqm: p.areaSqm } : {}),
    ...(p.osm ? { osm: p.osm } : {}),
    ...(near ? { nearM: Math.round(distanceM(near, centroid)) } : {}),
  };
}

export function searchOpenLand(q: OpenLandQuery, data: OpenLandData): OpenLandSearchResult {
  const max = q.maxSqm ?? Infinity;
  const target = targetOf(q);
  const usable = data.results.filter((p) => q.roadMinWidth === undefined || p.road.widthM >= q.roadMinWidth);
  const hits: OpenLandHit[] = [];
  for (const p of usable) {
    if (p.areaSqm < q.minSqm) continue;
    if (p.areaSqm <= max) {
      hits.push(hitOf(p, p.ring, p.areaSqm, false, q.near));
    } else {
      const area = Math.round(Math.min(Math.max(target, q.minSqm), max));
      if (area > 0) hits.push(hitOf(p, carve(p, area), area, true, q.near));
    }
  }
  const sizeStep = (h: OpenLandHit) => Math.round((Math.abs(h.areaSqm - target) / Math.max(target, 1)) * 10);
  hits.sort(
    (a, b) =>
      Number(a.carvedFromSqm !== undefined) - Number(b.carvedFromSqm !== undefined) ||
      sizeStep(a) - sizeStep(b) ||
      b.frontage.widthM - a.frontage.widthM ||
      (a.nearM ?? 0) - (b.nearM ?? 0) ||
      Math.abs(a.areaSqm - target) - Math.abs(b.areaSqm - target) ||
      a.id.localeCompare(b.id),
  );
  if (hits.length > 0) return { hits: hits.slice(0, q.limit ?? DEFAULT_LIMIT), nearestSizes: [] };
  const sizes = [...new Set(usable.map((p) => p.areaSqm))].sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
  return { hits: [], nearestSizes: sizes.slice(0, 3) };
}

/** Plot and road edge for the store, the same shape a drawn or made plot has. */
export function plotInputsFor(hit: OpenLandHit): {
  ring: LngLat[];
  roads: { edgeIndex: number; widthM: number; widthSource: WidthSource; roadName: string }[];
} {
  const f = hit.frontage;
  return {
    ring: hit.ring,
    roads: [{ edgeIndex: f.edgeIndex, widthM: f.widthM, widthSource: f.widthSource, roadName: f.roadName ?? `Unnamed soi (${f.widthM} m)` }],
  };
}

/** Hits as polygons for a map layer: id, rank (1 = best), area, and whether it is the focused one. */
export function openLandGeoJSON(hits: OpenLandHit[], focusId: string | null = null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: hits.map((h, i) => ({
      type: "Feature",
      properties: { id: h.id, rank: i + 1, areaSqm: h.areaSqm, focused: h.id === focusId },
      geometry: { type: "Polygon", coordinates: [[...h.ring, h.ring[0]]] },
    })),
  };
}
