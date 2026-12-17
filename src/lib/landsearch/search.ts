/**
 * Ranks baked open-land parcels against a size request. Pure: no map, store or network.
 *
 * A parcel inside the size range is offered as it is. A parcel bigger than the top of the range
 * is offered as a plot of the asked size carved out of it, on the same road front and centred
 * along it, and says it is part of a bigger open area.
 * Order: whole parcels before carved plots; then closest to the asked size (in 10% steps), then the
 * wider road, then nearer to `near`.
 */
import type { LngLat, RoadEdge } from "../types";
import type { OpenLandData, OpenLandParcel } from "./data";
import { distanceM, overlapSqm, ringAreaSqm, ringCentre } from "./geo";

export interface OpenLandQuery {
  minSqm: number;
  maxSqm?: number;
  targetSqm?: number;
  /** Rank nearer parcels first among equals. */
  near?: LngLat;
  /** Only parcels on roads at least this wide (metres). */
  roadMinWidth?: number;
  /** Leave out results overlapping this ring (the current plot) by more than 30% of the smaller area. */
  excludeRing?: LngLat[];
  limit?: number;
}

export interface OpenLandMatch {
  parcel: OpenLandParcel;
  /** The plot offered: the whole parcel, or a carved part of it. Edge 0 faces the road. */
  ring: LngLat[];
  areaSqm: number;
  /** True when the plot is part of a bigger open area (parcel.areaSqm). */
  carved: boolean;
  /** Metres from `near` to the plot's centre, when `near` was given. */
  nearM?: number;
}

export const DEFAULT_LIMIT = 20;
/** Long side along the road, as in plotAt. */
const FRONT_TO_DEPTH = 1.4;

const lerp = (a: LngLat, b: LngLat, t: number): LngLat => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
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
  const at = (s: number, t: number): LngLat => {
    const a = lerp(p0, p1, s);
    return [round7(a[0] + (p3[0] - p0[0]) * t), round7(a[1] + (p3[1] - p0[1]) * t)];
  };
  const s0 = (1 - w / p.frontM) / 2;
  const s1 = 1 - s0;
  const t1 = d / p.depthM;
  return [at(s0, 0), at(s1, 0), at(s1, t1), at(s0, t1)];
}

/** Share of the smaller area that may overlap the excluded ring. */
const EXCLUDE_OVERLAP = 0.3;

function excluded(ring: LngLat[] | undefined, m: OpenLandMatch): boolean {
  if (!ring || ring.length < 3) return false;
  const smaller = Math.min(ringAreaSqm(ring), m.areaSqm);
  return overlapSqm(ring, m.ring) > EXCLUDE_OVERLAP * smaller;
}

export function searchOpenLand(q: OpenLandQuery, data: OpenLandData): OpenLandMatch[] {
  const max = q.maxSqm ?? Infinity;
  const target = q.targetSqm ?? (Number.isFinite(max) ? (q.minSqm + max) / 2 : q.minSqm);
  const matches: OpenLandMatch[] = [];
  for (const parcel of data.results) {
    if (q.roadMinWidth !== undefined && parcel.road.widthM < q.roadMinWidth) continue;
    if (parcel.areaSqm < q.minSqm) continue;
    let m: OpenLandMatch;
    if (parcel.areaSqm <= max) {
      m = { parcel, ring: parcel.ring, areaSqm: parcel.areaSqm, carved: false };
    } else {
      const area = Math.round(Math.min(Math.max(target, q.minSqm), max));
      if (!(area > 0)) continue;
      m = { parcel, ring: carve(parcel, area), areaSqm: area, carved: true };
    }
    if (excluded(q.excludeRing, m)) continue;
    if (q.near) m.nearM = Math.round(distanceM(q.near, ringCentre(m.ring)));
    matches.push(m);
  }
  const sizeStep = (m: OpenLandMatch) => Math.round((Math.abs(m.areaSqm - target) / Math.max(target, 1)) * 10);
  matches.sort(
    (a, b) =>
      Number(a.carved) - Number(b.carved) ||
      sizeStep(a) - sizeStep(b) ||
      b.parcel.road.widthM - a.parcel.road.widthM ||
      (a.nearM ?? 0) - (b.nearM ?? 0) ||
      Math.abs(a.areaSqm - target) - Math.abs(b.areaSqm - target) ||
      a.parcel.id.localeCompare(b.parcel.id),
  );
  return matches.slice(0, q.limit ?? DEFAULT_LIMIT);
}

/** Plot and road edge for the store, the same shape a drawn or made plot has. */
export function plotInputsFor(m: OpenLandMatch): { ring: LngLat[]; roads: RoadEdge[] } {
  const r = m.parcel.road;
  return {
    ring: m.ring,
    roads: [{ edgeIndex: 0, widthM: r.widthM, widthSource: r.widthSource, roadName: r.name ?? `Unnamed soi (${r.widthM} m)` }],
  };
}

/** Results as polygons for a map layer: id, rank (1 = best), area, and whether it is the focused one. */
export function openLandGeoJSON(matches: OpenLandMatch[], focusId: string | null = null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: matches.map((m, i) => ({
      type: "Feature",
      properties: { id: m.parcel.id, rank: i + 1, areaSqm: m.areaSqm, focused: m.parcel.id === focusId },
      geometry: { type: "Polygon", coordinates: [[...m.ring, m.ring[0]]] },
    })),
  };
}
