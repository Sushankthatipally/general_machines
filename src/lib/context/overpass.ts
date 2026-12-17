/**
 * Live amenity query for plots outside the baked demo file.
 * Filters and categories match scripts/data/context/fetch_poi.py and build_poi.py; keep them in step.
 */
import type { LngLat } from "../types";
import type { Poi, PoiCategory } from "./types";

/** Public Overpass instances, tried in order (wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances). */
export const OVERPASS_URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

const FILTERS = [
  'nwr["amenity"="school"]',
  'nwr["amenity"="hospital"]',
  'nwr["amenity"~"^(university|college)$"]',
  'nwr["shop"~"^(mall|department_store)$"]',
  'nwr["amenity"="marketplace"]',
  'nwr["leisure"="park"]',
];

export function overpassQuery(origin: LngLat, radiusM: number): string {
  const around = `(around:${Math.round(radiusM)},${origin[1]},${origin[0]})`;
  return `[out:json][timeout:25];(${FILTERS.map((f) => `${f}${around};`).join("")});out center tags;`;
}

type Tags = Record<string, string | undefined>;

export function categorise(t: Tags): { cat: PoiCategory; kind: string } | null {
  const { amenity, shop, leisure } = t;
  if (amenity === "school") return { cat: "school", kind: "school" };
  if (amenity === "hospital") return { cat: "hospital", kind: "hospital" };
  if (amenity === "university" || amenity === "college") return { cat: "university", kind: amenity };
  if (shop === "mall" || shop === "department_store") return { cat: "shopping", kind: shop };
  if (amenity === "marketplace") return { cat: "shopping", kind: "market" };
  if (leisure === "park") return { cat: "park", kind: "park" };
  return null;
}

interface Element {
  type: string;
  id: number;
  lon?: number;
  lat?: number;
  center?: { lon: number; lat: number };
  tags?: Tags;
}

export function parseOverpass(json: { elements?: Element[] }): Poi[] {
  const out: Poi[] = [];
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    const c = categorise(t);
    const lng = el.center?.lon ?? el.lon;
    const lat = el.center?.lat ?? el.lat;
    if (!c || lng === undefined || lat === undefined) continue;
    const name = t["name:en"] ?? t.name;
    out.push({
      id: `${el.type}/${el.id}`,
      ...c,
      lng,
      lat,
      ...(name ? { name } : {}),
      ...(t.name && t.name !== name ? { nameTh: t.name } : {}),
    });
  }
  return out;
}
