/**
 * Place search: coordinates first, then our own baked names, then Photon (komoot), then Nominatim.
 * Answers are cached for a day, each address may search 10 times a minute, and Nominatim gets at
 * most one request a second, as its usage policy asks.
 */
import { createRateLimiter } from "../chat/rate-limit";
import { searchLocal, type LocalEntry } from "./local";
import { parseLocation } from "./parse";
import type { GeocodeBody, GeoResult } from "./types";

export const USER_AGENT = "Plotline/1.0";
export const BIAS = { lat: 13.75, lon: 100.5 };
export const LIMIT = 6;
const THAILAND_BBOX = "97.3,5.6,105.7,20.5";
const CACHE_MS = 24 * 3600_000;
const CACHE_MAX = 500;
const NOMINATIM_GAP_MS = 1000;
const TIMEOUT_MS = 6000;

export interface GeocoderDeps {
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  loadIndex: () => Promise<LocalEntry[]>;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | undefined>;
}

const headers = { "User-Agent": USER_AGENT, Accept: "application/json" };

async function photon(q: string, f: typeof fetch): Promise<GeoResult[]> {
  const u = new URL("https://photon.komoot.io/api/");
  u.search = new URLSearchParams({ q, lat: String(BIAS.lat), lon: String(BIAS.lon), limit: String(LIMIT), bbox: THAILAND_BBOX }).toString();
  const res = await f(u.toString(), { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  return (data.features ?? []).flatMap((ft) => {
    const c = ft.geometry?.coordinates;
    const p = ft.properties ?? {};
    const name = p.name ?? p.street;
    if (!c || !name) return [];
    const where = [p.district ?? p.locality, p.city ?? p.county, p.state].filter(Boolean);
    return [{ name, label: [name, ...new Set(where)].join(", "), lng: c[0], lat: c[1], kind: p.osm_value ?? p.type ?? "place", source: "photon" as const }];
  });
}

async function nominatim(q: string, f: typeof fetch): Promise<GeoResult[]> {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.search = new URLSearchParams({
    q,
    format: "jsonv2",
    limit: String(LIMIT),
    "accept-language": "th,en",
    countrycodes: "th",
    viewbox: "100.3,14.0,100.9,13.5",
  }).toString();
  const res = await f(u.toString(), { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const data = (await res.json()) as { name?: string; display_name?: string; lat: string; lon: string; type?: string }[];
  return data.map((d) => ({
    name: d.name || (d.display_name ?? "").split(",")[0],
    label: d.display_name ?? d.name ?? "",
    lng: Number(d.lon),
    lat: Number(d.lat),
    kind: d.type ?? "place",
    source: "nominatim" as const,
  }));
}

/** Local names first; a result that repeats an earlier one (same name within about 100 m) is dropped. */
function merge(local: GeoResult[], remote: GeoResult[]): GeoResult[] {
  const same = (a: GeoResult, b: GeoResult) =>
    a.name.toLowerCase() === b.name.toLowerCase() && Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lng - b.lng) < 0.001;
  const out: GeoResult[] = [];
  for (const r of [...local, ...remote]) if (!out.some((o) => same(o, r))) out.push(r);
  return out.slice(0, LIMIT + 2);
}

export function createGeocoder(deps: GeocoderDeps) {
  const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
  const cache = new Map<string, { at: number; body: GeocodeBody }>();
  let index: Promise<LocalEntry[]> | null = null;
  let nominatimQueue: Promise<unknown> = Promise.resolve();
  let lastNominatim = -Infinity;

  /** One Nominatim request at a time, at least a second apart. */
  function nominatimPaced(q: string): Promise<GeoResult[]> {
    const run = nominatimQueue.then(async () => {
      const wait = lastNominatim + NOMINATIM_GAP_MS - deps.now();
      if (wait > 0) await deps.sleep(wait);
      lastNominatim = deps.now();
      return nominatim(q, deps.fetch);
    });
    nominatimQueue = run.catch(() => undefined);
    return run;
  }

  async function localResults(q: string): Promise<GeoResult[]> {
    index ??= deps.loadIndex().catch(() => ((index = null), []));
    return searchLocal(q, await index);
  }

  async function search(raw: string, ip: string): Promise<{ status: number; body: GeocodeBody }> {
    const q = raw.trim();
    const at = parseLocation(q);
    if (at) {
      const name = `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`;
      return { status: 200, body: { results: [{ name, label: "Coordinates", ...at, kind: "coordinates", source: "coordinates" }] } };
    }
    const key = q.toLowerCase().replace(/\s+/g, " ");
    const hit = cache.get(key);
    if (hit && deps.now() - hit.at < CACHE_MS) return { status: 200, body: hit.body };

    if (!limiter.check(ip, deps.now()).ok) return { status: 429, body: { results: [], error: "Too many searches. Try again in a minute." } };

    const local = await localResults(q);
    let remote: GeoResult[] | null = null;
    try {
      remote = await photon(q, deps.fetch);
    } catch {
      remote = null;
    }
    if (!remote?.length) {
      try {
        remote = await nominatimPaced(q);
      } catch {
        // Keep whatever Photon gave, or nothing.
      }
    }
    const body: GeocodeBody = { results: merge(local, remote ?? []), ...(remote === null ? { offline: true } : {}) };
    if (remote !== null) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(key, { at: deps.now(), body });
    }
    return { status: 200, body };
  }

  return { search };
}
