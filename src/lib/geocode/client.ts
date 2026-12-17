"use client";

/** Browser side of place search, shared by the search box and the chat. */
import { parseLocation } from "./parse";
import type { GeocodeBody, GeoResult } from "./types";

/** Closer zoom for a point you typed or a single place, wider for a road or an area. */
export function zoomFor(r: GeoResult): number {
  return r.kind === "coordinates" || r.kind === "station" || r.kind === "place" ? 17 : 16;
}

/** Coordinates are read here with no request; anything else goes to /api/geocode. */
export async function geocode(q: string, signal?: AbortSignal): Promise<GeocodeBody> {
  const at = parseLocation(q);
  if (at) return { results: [{ name: `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`, label: "Coordinates", ...at, kind: "coordinates", source: "coordinates" }] };
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, { signal });
  const body = (await res.json()) as GeocodeBody;
  if (res.status === 429) return { results: [], error: "Too many searches. Try again in a minute." };
  return body;
}

