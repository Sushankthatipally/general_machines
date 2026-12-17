import type { LngLat } from "../types";

/** Place categories in the order the panel lists them. */
export const CATEGORIES = ["station", "school", "hospital", "shopping", "park", "university"] as const;
export type CategoryId = (typeof CATEGORIES)[number];
export type PoiCategory = Exclude<CategoryId, "station">;

export const CATEGORY_LABEL: Record<CategoryId, string> = {
  station: "Rail stations",
  school: "Schools",
  hospital: "Hospitals",
  shopping: "Malls and markets",
  park: "Parks",
  university: "Universities and colleges",
};

/** Singular, for unnamed places. */
export const CATEGORY_NOUN: Record<CategoryId, string> = {
  station: "Station",
  school: "School",
  hospital: "Hospital",
  shopping: "Shop",
  park: "Park",
  university: "College",
};

/** An amenity from OpenStreetMap. kind is the OSM value: mall, department_store, market, college, ... */
export interface Poi {
  id: string;
  cat: PoiCategory;
  kind: string;
  lng: number;
  lat: number;
  name?: string;
  nameTh?: string;
}

/** A rail station from public/data/stations.geojson. */
export interface Station {
  name: string;
  nameTh?: string;
  network: string;
  line: string;
  colour: string;
  lng: number;
  lat: number;
}

export type Bbox = [west: number, south: number, east: number, north: number];

/** Flagged flood cells: [lng, lat, flooded pixels in the cell]. */
export interface FloodData {
  source: string;
  publisher: string;
  url: string;
  licence: string;
  attribution: string;
  observed: string;
  caveat: string;
  bbox: Bbox;
  cellM: number;
  points: [number, number, number][];
}

/** "network": shortest path on the OSM road lines. "estimate": straight line x 1.3. */
export type WalkMethod = "network" | "estimate";

export interface Place {
  id: string;
  category: CategoryId;
  name: string;
  nameTh?: string;
  /** Line for a station, "Market" or "Mall" for shopping, and so on. */
  detail?: string;
  /** Line colour for a station. */
  colour?: string;
  lng: number;
  lat: number;
  straightM: number;
  walkM: number;
  walkMin: number;
  method: WalkMethod;
}

export interface CategorySummary {
  id: CategoryId;
  label: string;
  /** Places within RADIUS_M in a straight line. */
  count: number;
  /** Every place within RADIUS_M, nearest walk first. */
  within: Place[];
  /** The nearest three. For stations these may lie beyond RADIUS_M. */
  nearest: Place[];
}

export type PoiSource = "baked" | "live";

export interface FloodSummary {
  /** False when the plot is outside the baked flood map extract. */
  covered: boolean;
  /** Distance to the nearest flagged cell, or null when none is within searchedM. */
  nearestM: number | null;
  nearest?: LngLat;
  /** How far the search can see from this plot before the extract ends. */
  searchedM: number;
  /** Flagged cells within RADIUS_M. */
  cellsWithin: number;
  observed: string;
  source: string;
  url: string;
  licence: string;
  attribution: string;
  caveat: string;
}

export interface SiteContext {
  origin: LngLat;
  radiusM: number;
  poiSource: PoiSource;
  categories: CategorySummary[];
  flood: FloodSummary | null;
}
