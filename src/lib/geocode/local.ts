/**
 * Search over our own baked data (road names, rail stations, places from OpenStreetMap), so local
 * names work even when the public geocoders do not. Pure.
 */
import type { GeoResult } from "./types";

export interface LocalEntry {
  name: string;
  label: string;
  lng: number;
  lat: number;
  kind: "road" | "station" | "place";
  /** Normalised names to match against: English, Thai, and the network for stations. */
  keys: string[];
}

interface FeatureLike {
  properties?: Record<string, unknown> | null;
  geometry?: { type: string; coordinates: unknown } | null;
}
interface CollectionLike {
  features?: FeatureLike[];
}
interface PoiLike {
  pois?: { lng: number; lat: number; name?: string; nameTh?: string; kind?: string }[];
}

/** Lowercase, drop road and soi words, spaces and punctuation, so "Samsen Rd" and "ถนนสามเสน" compare. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ถนน|ซอย/g, "")
    .replace(/\b(road|rd\.?|soi|station|bts|mrt|arl|srt)\b/g, "")
    .replace(/[\s.,'’\-()/]+/g, "");
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** The middle vertex of a line, a good enough spot to fly to for a road. */
function middle(g: FeatureLike["geometry"]): [number, number] | null {
  if (!g) return null;
  const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? (g.coordinates as unknown[]) : [];
  const line = (lines[0] as [number, number][] | undefined) ?? [];
  return line.length ? line[Math.floor(line.length / 2)] : null;
}

export function buildLocalIndex(roads: unknown, stations: unknown, poi: unknown): LocalEntry[] {
  const out: LocalEntry[] = [];
  const seen = new Set<string>();
  for (const f of (roads as CollectionLike)?.features ?? []) {
    const p = f.properties ?? {};
    const en = str(p.name_en);
    const th = str(p.name_th) ?? str(p.name);
    const name = en ?? th;
    const at = middle(f.geometry);
    if (!name || !at || seen.has(`road:${name}`)) continue;
    seen.add(`road:${name}`);
    out.push({ name, label: th && en ? `${en} (${th})` : name, lng: at[0], lat: at[1], kind: "road", keys: [en, th].filter(Boolean).map((k) => norm(k!)) });
  }
  for (const f of (stations as CollectionLike)?.features ?? []) {
    const p = f.properties ?? {};
    const en = str(p.name_en) ?? str(p.name);
    const th = str(p.name_th);
    const g = f.geometry;
    if (!en || !g || g.type !== "Point") continue;
    const [lng, lat] = g.coordinates as [number, number];
    const network = str(p.network);
    const line = str(p.line);
    out.push({
      name: en,
      label: [`${network ? `${network} ` : ""}${en}`, line, th].filter(Boolean).join(", "),
      lng,
      lat,
      kind: "station",
      keys: [en, th].filter(Boolean).map((k) => norm(k!)),
    });
  }
  for (const p of (poi as PoiLike)?.pois ?? []) {
    const name = str(p.name) ?? str(p.nameTh);
    if (!name) continue;
    out.push({
      name,
      label: p.nameTh && p.nameTh !== name ? `${name} (${p.nameTh})` : name,
      lng: p.lng,
      lat: p.lat,
      kind: "place",
      keys: [p.name, p.nameTh].filter((k): k is string => !!k).map(norm),
    });
  }
  return out;
}

/** Exact names first, then names that start with the query, then names that contain it. */
export function searchLocal(q: string, index: LocalEntry[], limit = 6): GeoResult[] {
  const n = norm(q);
  if (n.length < 2) return [];
  const scored: { e: LocalEntry; s: number }[] = [];
  for (const e of index) {
    let s = 0;
    for (const k of e.keys) {
      if (!k) continue;
      if (k === n) s = Math.max(s, 3);
      else if (k.startsWith(n)) s = Math.max(s, 2);
      // Inside a longer name only for 4 letters or more: "ari" must not match "bearing". A query
      // that only contains a name ("siam square" holds "siam") is left to the geocoder.
      else if (n.length >= 4 && k.includes(n)) s = Math.max(s, 1);
    }
    if (s) scored.push({ e, s });
  }
  return scored
    .sort((a, b) => b.s - a.s || a.e.name.length - b.e.name.length)
    .slice(0, limit)
    .map(({ e }) => ({ name: e.name, label: e.label, lng: e.lng, lat: e.lat, kind: e.kind, source: "local" as const }));
}
