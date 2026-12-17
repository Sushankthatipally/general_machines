/**
 * The baked open-land file (public/data/open-land.json, made by scripts/data/open-land/build_open_land.py).
 * Each parcel is a rectangle of land that looks open in OpenStreetMap and Google Open Buildings,
 * with its front edge (ring[0] to ring[1]) on a public road. Open in map data is not vacant or for sale.
 */
import { z } from "zod";
import type { LngLat } from "../types";

const lngLat = z.tuple([z.number(), z.number()]);

const parcelSchema = z.object({
  id: z.string().min(1),
  /** Front-left, front-right, back-right, back-left. Edge 0 faces the road. */
  ring: z.array(lngLat).length(4),
  areaSqm: z.number().positive(),
  frontM: z.number().positive(),
  depthM: z.number().positive(),
  road: z.object({
    name: z.string().optional(),
    nameTh: z.string().optional(),
    widthM: z.number().positive(),
    widthSource: z.enum(["osm-width", "osm-lanes", "road-class", "manual"]),
    highway: z.string().optional(),
  }),
  /**
   * Nearest station on the same side of the Chao Phraya. walkMin: straight line x 1.3 at 80 m a
   * minute, absent past 2 km.
   */
  station: z.object({
    name: z.string(),
    network: z.string(),
    distanceM: z.number().nonnegative(),
    walkMin: z.number().positive().optional(),
  }),
  /** What OSM maps there without ruling it out: "car park", "garden", "grass", "construction site"... */
  osm: z.array(z.string()).optional(),
});

const dataSchema = z.object({
  about: z.string(),
  sources: z.array(z.string()),
  osmBase: z.string().nullish(),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  results: z.array(parcelSchema),
});

export type OpenLandParcel = Omit<z.infer<typeof parcelSchema>, "ring"> & { ring: LngLat[] };
export type OpenLandData = Omit<z.infer<typeof dataSchema>, "results"> & { results: OpenLandParcel[] };

/** Checks the file's shape; throws on anything else. */
export function parseOpenLand(json: unknown): OpenLandData {
  return dataSchema.parse(json) as OpenLandData;
}

export const OPEN_LAND_URL = "/data/open-land.json";

let cached: Promise<OpenLandData> | null = null;

/** Loads the baked file once per page. A failed load is not cached, so the next call tries again. */
export function loadOpenLand(fetchFn: typeof fetch = fetch): Promise<OpenLandData> {
  cached ??= fetchFn(OPEN_LAND_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Open land data did not load (${r.status}).`);
      return r.json();
    })
    .then(parseOpenLand)
    .catch((err) => {
      cached = null;
      throw err;
    });
  return cached;
}
