/**
 * Browser loader for the Site context panel. Inside the demo area it uses the baked files and the
 * road graph; outside it asks a public Overpass server once per spot (cached for the session) and
 * estimates walks, because the road file only covers the demo area.
 */
import type { LngLat } from "../types";
import { computeContext, RADIUS_M } from "./compute";
import { inBox, parseBakedPoi, parseFlood, parseStations } from "./data";
import { buildWalkGraph } from "./network";
import { OVERPASS_URLS, overpassQuery, parseOverpass } from "./overpass";
import type { Poi, SiteContext } from "./types";

async function json(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

/** Run a loader once; forget a failure so the next call can try again. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= load().catch((e) => ((p = null), Promise.reject(e))));
}

export const loadBakedPoi = once(async () => parseBakedPoi(await json("/data/context-poi.json")));
const loadStations = once(async () => parseStations(await json("/data/stations.geojson")));
const loadFlood = once(async () => parseFlood(await json("/data/context-flood.json")));
const loadGraph = once(async () => buildWalkGraph((await json("/data/roads.geojson")) as Parameters<typeof buildWalkGraph>[0]));

const live = new Map<string, Promise<Poi[]>>();

/** Amenities around a point from Overpass, one request per ~100 m spot per session. */
export function livePois(origin: LngLat): Promise<Poi[]> {
  const key = `${origin[0].toFixed(3)},${origin[1].toFixed(3)}`;
  let p = live.get(key);
  if (!p) {
    const body = new URLSearchParams({ data: overpassQuery(origin, RADIUS_M) });
    p = (async () => {
      let last: unknown;
      for (const url of OVERPASS_URLS) {
        try {
          return parseOverpass((await json(url, { method: "POST", body, signal: AbortSignal.timeout(30000) })) as Parameters<typeof parseOverpass>[0]);
        } catch (e) {
          last = e;
        }
      }
      throw last;
    })();
    p.catch(() => live.delete(key));
    live.set(key, p);
  }
  return p;
}

export interface LoadedContext {
  context: SiteContext;
  /** Overpass could not be reached: only stations and flood are real, amenity counts are not. */
  amenitiesFailed: boolean;
  /** OSM data date for baked amenities. */
  osmDate?: string;
}

export async function loadSiteContext(origin: LngLat): Promise<LoadedContext> {
  const baked = await loadBakedPoi();
  const inDemo = inBox(origin, baked.bbox);
  let amenitiesFailed = false;
  const pois = inDemo
    ? baked.pois
    : await livePois(origin).catch(() => {
        amenitiesFailed = true;
        return [] as Poi[];
      });
  const [stations, flood, graph] = await Promise.all([loadStations(), loadFlood().catch(() => null), inDemo ? loadGraph() : null]);
  return {
    context: computeContext({ origin, pois, stations, graph, flood, poiSource: inDemo ? "baked" : "live" }),
    amenitiesFailed,
    ...(inDemo ? { osmDate: baked.osmBase.slice(0, 10) } : {}),
  };
}
