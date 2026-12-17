/**
 * The plot's address in Thai, from OpenStreetMap's Nominatim reverse geocoder, for the report cover.
 * Server only. Returns null on any failure or after 2.5 s, so the report never waits on it.
 */
import type { LngLat } from "../types";

interface NominatimAddress {
  house_number?: string;
  road?: string;
  quarter?: string;
  suburb?: string;
  city_district?: string;
  city?: string;
  state?: string;
  postcode?: string;
}

/** "ถนนนครไชยศรี แขวงถนนนครไชยศรี เขตดุสิต กรุงเทพมหานคร 10300" from Nominatim's address parts. */
export function formatThaiAddress(a: NominatimAddress): string | null {
  const parts = [
    a.road,
    // Nominatim puts แขวง in suburb or quarter and เขต in city_district or suburb, varying by area.
    ...[a.quarter, a.suburb, a.city_district].filter((x, i, all) => x && all.indexOf(x) === i),
    a.city ?? a.state,
    a.postcode,
  ].filter((x): x is string => !!x);
  return parts.length >= 2 ? parts.join(" ") : null;
}

export async function thaiAddress([lng, lat]: LngLat): Promise<string | null> {
  const q = new URLSearchParams({ format: "jsonv2", lat: lat.toFixed(5), lon: lng.toFixed(5), zoom: "17", "accept-language": "th" });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`, {
      headers: { "User-Agent": "Plotline (https://plotline.sushank.dev)" },
      signal: AbortSignal.timeout(2500),
      next: { revalidate: 60 * 60 * 24 * 30 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { address?: NominatimAddress };
    return data.address ? formatThaiAddress(data.address) : null;
  } catch {
    return null;
  }
}
