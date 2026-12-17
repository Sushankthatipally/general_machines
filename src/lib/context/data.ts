/** Parsers for the baked files in public/data. They throw on a file of the wrong shape. */
import { z } from "zod";
import type { LngLat } from "../types";
import type { Bbox, FloodData, Poi, Station } from "./types";

const bbox = z.tuple([z.number(), z.number(), z.number(), z.number()]);

const bakedPoi = z.object({
  source: z.string(),
  licence: z.string(),
  osmBase: z.string(),
  bbox,
  pois: z.array(
    z.object({
      id: z.string(),
      cat: z.enum(["school", "hospital", "shopping", "park", "university"]),
      kind: z.string(),
      lng: z.number(),
      lat: z.number(),
      name: z.string().optional(),
      nameTh: z.string().optional(),
    }),
  ),
});

export type BakedPoi = z.infer<typeof bakedPoi> & { bbox: Bbox; pois: Poi[] };

export function parseBakedPoi(json: unknown): BakedPoi {
  return bakedPoi.parse(json) as BakedPoi;
}

const flood = z.object({
  source: z.string(),
  publisher: z.string(),
  url: z.string(),
  licence: z.string(),
  attribution: z.string(),
  observed: z.string(),
  caveat: z.string(),
  bbox,
  cellM: z.number(),
  points: z.array(z.tuple([z.number(), z.number(), z.number()])),
});

export function parseFlood(json: unknown): FloodData {
  return flood.parse(json) as FloodData;
}

const stations = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        name: z.string(),
        name_th: z.string().optional(),
        network: z.string(),
        line: z.string(),
        colour: z.string(),
      }),
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
    }),
  ),
});

export function parseStations(json: unknown): Station[] {
  return stations.parse(json).features.map((f) => ({
    name: f.properties.name,
    ...(f.properties.name_th && f.properties.name_th !== f.properties.name ? { nameTh: f.properties.name_th } : {}),
    network: f.properties.network,
    line: f.properties.line,
    colour: f.properties.colour,
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

export function inBox(p: LngLat, b: Bbox): boolean {
  return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
}
