import type { LngLat } from "../types";
import { DETOUR, metres, walkMinutes } from "./distance";
import { walkDistances, type WalkGraph } from "./network";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  CATEGORY_NOUN,
  type CategoryId,
  type CategorySummary,
  type FloodData,
  type FloodSummary,
  type Place,
  type Poi,
  type PoiSource,
  type SiteContext,
  type Station,
} from "./types";

/** Places are counted within this straight-line radius of the plot centre. */
export const RADIUS_M = 1000;
const SHOW = 3;

const KIND_LABEL: Record<string, string> = {
  mall: "Mall",
  department_store: "Department store",
  market: "Market",
  university: "University",
  college: "College",
};

export interface ContextInput {
  /** Plot centre. */
  origin: LngLat;
  pois: Poi[];
  stations: Station[];
  /** Road graph for walking routes; without it every distance is an estimate. */
  graph?: WalkGraph | null;
  flood?: FloodData | null;
  poiSource: PoiSource;
}

type Candidate = Omit<Place, "walkM" | "walkMin" | "method">;

function withWalks(origin: LngLat, list: Candidate[], graph?: WalkGraph | null): Place[] {
  const routes = graph ? walkDistances(graph, origin, list.map((c) => [c.lng, c.lat])) : list.map(() => null);
  return list
    .map((c, i) => {
      const route = routes[i];
      const walkM = route ?? c.straightM * DETOUR;
      return { ...c, walkM, walkMin: walkMinutes(walkM), method: route === null ? "estimate" : "network" } as Place;
    })
    .sort((a, b) => a.walkM - b.walkM || a.name.localeCompare(b.name));
}

function summary(id: CategoryId, within: Place[], nearest: Place[]): CategorySummary {
  return { id, label: CATEGORY_LABEL[id], count: within.length, within, nearest: nearest.slice(0, SHOW) };
}

function floodSummary(origin: LngLat, f: FloodData): FloodSummary {
  const [w, s, e, n] = f.bbox;
  const inside = origin[0] >= w && origin[0] <= e && origin[1] >= s && origin[1] <= n;
  // Distance to the nearest edge of the extract: beyond it a closer cell could exist that we did not bake.
  const searchedM = inside
    ? Math.min(metres(origin, [w, origin[1]]), metres(origin, [e, origin[1]]), metres(origin, [origin[0], s]), metres(origin, [origin[0], n]))
    : 0;
  let nearestM = Infinity;
  let nearest: LngLat | undefined;
  let cellsWithin = 0;
  if (inside) {
    for (const [lng, lat] of f.points) {
      const d = metres(origin, [lng, lat]);
      if (d <= RADIUS_M) cellsWithin++;
      if (d < nearestM) {
        nearestM = d;
        nearest = [lng, lat];
      }
    }
  }
  const found = inside && nearestM <= searchedM;
  return {
    covered: inside,
    nearestM: found ? nearestM : null,
    ...(found && nearest ? { nearest } : {}),
    searchedM,
    cellsWithin,
    observed: f.observed,
    source: f.source,
    url: f.url,
    licence: f.licence,
    attribution: f.attribution,
    caveat: f.caveat,
  };
}

/** Everything the Site context panel shows, from plain data. Pure. */
export function computeContext(input: ContextInput): SiteContext {
  const { origin, graph } = input;

  const stations: Candidate[] = input.stations
    .map((s, i) => ({
      id: `station/${i}`,
      category: "station" as const,
      name: s.name,
      ...(s.nameTh ? { nameTh: s.nameTh } : {}),
      detail: `${s.network} ${s.line}`,
      colour: s.colour,
      lng: s.lng,
      lat: s.lat,
      straightM: metres(origin, [s.lng, s.lat]),
    }))
    .sort((a, b) => a.straightM - b.straightM);
  // Route the stations in range plus a few more, so the nearest three by walk are right even when none is close.
  const stationPlaces = withWalks(origin, stations.filter((s, i) => s.straightM <= RADIUS_M || i < SHOW * 2), graph);

  const categories = CATEGORIES.map((id) => {
    if (id === "station") return summary(id, stationPlaces.filter((p) => p.straightM <= RADIUS_M), stationPlaces);
    const near: Candidate[] = [];
    for (const p of input.pois) {
      if (p.cat !== id) continue;
      const straightM = metres(origin, [p.lng, p.lat]);
      if (straightM > RADIUS_M) continue;
      near.push({
        id: p.id,
        category: id,
        name: p.name ?? `${CATEGORY_NOUN[id]} (no name in OSM)`,
        ...(p.nameTh ? { nameTh: p.nameTh } : {}),
        ...(KIND_LABEL[p.kind] ? { detail: KIND_LABEL[p.kind] } : {}),
        lng: p.lng,
        lat: p.lat,
        straightM,
      });
    }
    const places = withWalks(origin, near, graph);
    return summary(id, places, places);
  });

  return {
    origin,
    radiusM: RADIUS_M,
    poiSource: input.poiSource,
    categories,
    flood: input.flood ? floodSummary(origin, input.flood) : null,
  };
}
