import type { Map as MlMap, ExpressionSpecification, GeoJSONSource } from "maplibre-gl";
import type { Design, Envelope, LngLat, MultiPolygon } from "@/lib/types";
import type { RoadEdgeDraft } from "@/lib/store";
import { edges } from "./geo";
import type { Sun } from "./buildings3d";

export const COLORS = {
  envelope: "#5b6cf0",
  envelopeFull: "#9aa3b5",
  design: "#2f45d8",
  designTop: "#4a5ff0",
  reference: "#7f8cf5",
  /** Shop floors in a mixed-use podium. */
  retail: "#0e9f8a",
  road: "#e08a1e",
  edge: "#3b3f52",
  invalid: "#d9342b",
  mapped: "#a99f91",
  estimated: "#d3ccc1",
  plot: "#2f45d8",
} as const;

export const SRC = {
  plot: "gm-plot",
  edges: "gm-edges",
  envelope: "gm-envelope",
  envelopeFull: "gm-envelope-full",
  design: "gm-design",
  demoBuildings: "gm-demo-buildings",
  /**
   * Basemap buildings, one polygon each. The basemap tiles merge same-height buildings into one shape
   * across a whole tile, so they are split here to leave out just the ones the demo data replaces or
   * that stand on the plot.
   */
  baseBuildings: "gm-base-buildings-src",
  zone: "gm-zone",
  rail: "gm-rail",
  stations: "gm-stations",
  stationRings: "gm-station-rings",
  existing: "gm-existing",
  /** Nearby places from the Nearby tab, when the user asks to see them on the map. */
  context: "gm-context",
  /** Open-land search results (from the land teammate's search). */
  openLand: "open-land",
} as const;

/** Esri World Imagery. Shown only in the satellite view, with Esri's attribution. */
export const SATELLITE_SOURCE = "gm-satellite";
const SATELLITE_ATTRIBUTION = "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community";

export const LYR = {
  baseBuildings: "gm-base-buildings",
  /** Invisible footprints of the demo-area buildings, for hover tooltips. The buildings themselves are three.js. */
  demoBuildings: "gm-demo-buildings-pick",
  buildings3d: "gm-buildings-3d",
  zone: "gm-zone-line",
  plotFill: "gm-plot-fill",
  edges: "gm-edges-line",
  edgesHit: "gm-edges-hit",
  edgeLabels: "gm-edge-labels",
  envelope: "gm-envelope-3d",
  envelopeFull: "gm-envelope-full-3d",
  design: "gm-design-3d",
  satellite: "gm-satellite-raster",
  existingGhost: "gm-existing-ghost",
  existingOutline: "gm-existing-outline",
  rail: "gm-rail-line",
  railCasing: "gm-rail-casing",
  stations: "gm-stations-circle",
  ringsFill: "gm-station-rings-fill",
  ringsLine: "gm-station-rings-line",
  openLandFill: "open-land-fill",
  openLandLine: "open-land-line",
  context: "gm-context-points",
  contextLabels: "gm-context-labels",
} as const;

/** Layers that make up the transit overlay. */
export const TRANSIT_LAYERS = [LYR.ringsFill, LYR.ringsLine, LYR.railCasing, LYR.rail, LYR.stations] as const;

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const closeRing = (r: LngLat[]) => (r.length ? [...r, r[0]] : r);

function polys(mp: MultiPolygon): GeoJSON.Polygon[] {
  return mp
    .filter((p) => p.length && p[0].length >= 3)
    .map((p) => ({ type: "Polygon", coordinates: p.map(closeRing) }));
}

/** Sloped parts of the envelope are drawn in bands this tall, so the translucent volume does not stripe. */
const ENVELOPE_BAND_M = 2;

/**
 * Envelope slices as extrusion blocks. Runs of identical plates become one block. Where the plate
 * changes a little every metre (a sloped height limit), slices are grouped into bands and each band uses
 * the plate at its top, which is the smallest, so the drawing never shows more room than the rules allow.
 */
export function envelopeFeatures(env: Envelope | null | undefined): GeoJSON.FeatureCollection {
  if (!env || !env.available || env.slices.length === 0) return EMPTY;
  const features: GeoJSON.Feature[] = [];
  const s = env.slices;
  const key = s.map((sl) => JSON.stringify(sl.polygons));
  let i = 0;
  while (i < s.length) {
    const base = s[i].heightM;
    let j = i;
    // Group small steps only; a real breakpoint (a big drop in area, like 9 m or 23 m) starts a new band.
    while (j + 1 < s.length && s[j + 1].heightM < base + ENVELOPE_BAND_M && s[j + 1].areaSqm >= 0.95 * s[j].areaSqm) j++;
    while (j + 1 < s.length && key[j + 1] === key[j]) j++;
    const top = j + 1 < s.length ? s[j + 1].heightM : env.maxHeightM;
    if (top > base) {
      for (const g of polys(s[j].polygons)) features.push({ type: "Feature", geometry: g, properties: { base, top } });
    }
    i = j + 1;
  }
  return { type: "FeatureCollection", features };
}

/** Floors of the selected design, with a thin gap so floor lines show. */
export function designFeatures(design: Design | null | undefined): GeoJSON.FeatureCollection {
  if (!design) return EMPTY;
  const features: GeoJSON.Feature[] = [];
  for (const f of design.floors) {
    const gap = Math.min(0.18, (f.topM - f.baseM) * 0.06);
    for (const g of polys(f.polygons)) {
      features.push({
        type: "Feature",
        geometry: g,
        properties: { base: f.baseM, top: f.topM - gap, floor: f.index + 1, ref: design.isReference ? 1 : 0, retail: f.use === "retail" ? 1 : 0 },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

export function plotFeature(ring: LngLat[]): GeoJSON.FeatureCollection {
  if (ring.length < 3) return EMPTY;
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [closeRing(ring)] }, properties: {} }],
  };
}

export function edgeFeatures(ring: LngLat[], roads: RoadEdgeDraft[], badEdges: number[]): GeoJSON.FeatureCollection {
  if (ring.length < 2) return EMPTY;
  return {
    type: "FeatureCollection",
    features: edges(ring).map(([a, b], i) => {
      const road = roads.find((r) => r.edgeIndex === i);
      return {
        type: "Feature",
        geometry: { type: "LineString", coordinates: [a, b] },
        properties: {
          edgeIndex: i,
          road: road ? 1 : 0,
          bad: badEdges.includes(i) ? 1 : 0,
          label: road ? (road.widthM ? `Road ${road.widthM} m` : "Road, width?") : "",
        },
      };
    }),
  };
}

const heightExpr: ExpressionSpecification = ["coalesce", ["get", "render_height"], 6];
const baseExpr: ExpressionSpecification = ["coalesce", ["get", "render_min_height"], 0];

/** Adds every app source and layer once, below the basemap labels. */
/**
 * Where app layers go: just above the basemap's last ground layer, so only labels draw over them.
 * Some styles (OpenFreeMap dark) put building and road layers after their first label layer;
 * inserting before the first label would let those flat layers paint over the 3D design.
 */
function insertIndex(layers: { type: string }[]): number {
  let lastGround = -1;
  layers.forEach((l, i) => {
    if (l.type !== "symbol") lastGround = i;
  });
  return lastGround + 1;
}

export function addAppLayers(map: MlMap) {
  const styleLayers = map.getStyle().layers;
  const beforeId = styleLayers[insertIndex(styleLayers)]?.id;
  const add = (layer: Parameters<MlMap["addLayer"]>[0]) => {
    if (map.getLayer(layer.id)) return;
    map.addLayer(layer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  };

  for (const id of Object.values(SRC)) {
    if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
  }
  if (!map.getSource(SATELLITE_SOURCE)) {
    map.addSource(SATELLITE_SOURCE, {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
      attribution: SATELLITE_ATTRIBUTION,
    });
  }

  // Imagery goes first so every other app layer draws over it.
  add({ id: LYR.satellite, type: "raster", source: SATELLITE_SOURCE, layout: { visibility: "none" } });

  add({
    id: LYR.baseBuildings,
    type: "fill-extrusion",
    source: SRC.baseBuildings,
    minzoom: 13,
    paint: {
      "fill-extrusion-color": COLORS.estimated,
      "fill-extrusion-height": heightExpr,
      "fill-extrusion-base": baseExpr,
      // Opaque, with walls shading darker toward the ground, so blocks read as buildings.
      "fill-extrusion-opacity": 1,
      "fill-extrusion-vertical-gradient": true,
    },
  });

  add({
    id: LYR.demoBuildings,
    type: "fill",
    source: SRC.demoBuildings,
    paint: { "fill-color": "#000000", "fill-opacity": 0 },
  });

  add({
    id: LYR.zone,
    type: "line",
    source: SRC.zone,
    paint: { "line-color": "#8a6fd1", "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0.8 },
  });

  add({
    id: LYR.ringsFill,
    type: "fill",
    source: SRC.stationRings,
    layout: { visibility: "none" },
    paint: { "fill-color": "#7c5cff", "fill-opacity": 0.06 },
  });
  add({
    id: LYR.ringsLine,
    type: "line",
    source: SRC.stationRings,
    layout: { visibility: "none" },
    paint: { "line-color": "#7c5cff", "line-width": 1.5, "line-dasharray": [2, 2], "line-opacity": 0.8 },
  });
  add({
    id: LYR.railCasing,
    type: "line",
    source: SRC.rail,
    layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#ffffff", "line-width": 6, "line-opacity": 0.85 },
  });
  add({
    id: LYR.rail,
    type: "line",
    source: SRC.rail,
    layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["coalesce", ["get", "colour"], ["get", "color"], "#7c5cff"],
      "line-width": 3.5,
    },
  });
  add({
    id: LYR.stations,
    type: "circle",
    source: SRC.stations,
    layout: { visibility: "none" },
    paint: {
      "circle-radius": 5,
      "circle-color": "#ffffff",
      "circle-stroke-color": ["coalesce", ["get", "colour"], ["get", "color"], "#7c5cff"],
      "circle-stroke-width": 3,
    },
  });

  // Existing buildings on the plot, drawn as ghosts when the user asks to see them.
  add({
    id: LYR.existingGhost,
    type: "fill-extrusion",
    source: SRC.existing,
    layout: { visibility: "none" },
    paint: {
      "fill-extrusion-color": "#9aa0ad",
      "fill-extrusion-height": ["coalesce", ["get", "height"], ["get", "render_height"], 6],
      "fill-extrusion-base": 0,
      "fill-extrusion-opacity": 0.28,
    },
  });
  add({
    id: LYR.existingOutline,
    type: "line",
    source: SRC.existing,
    layout: { visibility: "none" },
    paint: { "line-color": "#6b7080", "line-width": 1.5, "line-dasharray": [2, 1.5] },
  });

  add({
    id: LYR.plotFill,
    type: "fill",
    source: SRC.plot,
    paint: { "fill-color": COLORS.plot, "fill-opacity": 0.08 },
  });

  // The design goes first: the translucent envelope around it must not hide it from the depth test.
  add({
    id: LYR.design,
    type: "fill-extrusion",
    source: SRC.design,
    paint: {
      "fill-extrusion-color": ["case", ["==", ["get", "ref"], 1], COLORS.reference, ["==", ["get", "retail"], 1], COLORS.retail, COLORS.design],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 1,
      // No per-extrusion gradient: each floor is its own block, and a gradient on each one reads as stripes.
      "fill-extrusion-vertical-gradient": false,
    },
  });

  add({
    id: LYR.envelopeFull,
    type: "fill-extrusion",
    source: SRC.envelopeFull,
    paint: {
      "fill-extrusion-color": COLORS.envelopeFull,
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.12,
    },
  });

  add({
    id: LYR.envelope,
    type: "fill-extrusion",
    source: SRC.envelope,
    paint: {
      "fill-extrusion-color": COLORS.envelope,
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.22,
    },
  });

  add({
    id: LYR.edges,
    type: "line",
    source: SRC.edges,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["case", ["==", ["get", "bad"], 1], COLORS.invalid, ["==", ["get", "road"], 1], COLORS.road, COLORS.edge],
      "line-width": ["case", ["==", ["get", "road"], 1], 6, ["==", ["get", "bad"], 1], 4, 2],
    },
  });

  add({
    id: LYR.edgesHit,
    type: "line",
    source: SRC.edges,
    paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0 },
  });

  map.addLayer({
    id: LYR.edgeLabels,
    type: "symbol",
    source: SRC.edges,
    filter: ["==", ["get", "road"], 1],
    layout: {
      "symbol-placement": "line-center",
      "text-field": ["get", "label"],
      "text-size": 12,
      "text-font": ["Noto Sans Regular"],
      "text-offset": [0, -1.1],
      "text-allow-overlap": true,
    },
    paint: { "text-color": "#8a4f06", "text-halo-color": "#fff", "text-halo-width": 1.6 },
  });

  // Open land found by the search: every match outlined, the focused one stronger.
  add({
    id: LYR.openLandFill,
    type: "fill",
    source: SRC.openLand,
    paint: { "fill-color": "#2563eb", "fill-opacity": ["case", ["get", "focused"], 0.45, 0.18] },
  });
  add({
    id: LYR.openLandLine,
    type: "line",
    source: SRC.openLand,
    paint: { "line-color": "#2563eb", "line-width": ["case", ["get", "focused"], 3, 1.2] },
  });

  // Nearby places: a dot per place, coloured by kind (stations by their line), and the nearest ones named.
  if (!map.getLayer(LYR.context)) {
    map.addLayer({
      id: LYR.context,
      type: "circle",
      source: SRC.context,
      paint: {
        "circle-radius": ["case", ["get", "nearest"], 6, 4],
        "circle-color": [
          "coalesce",
          ["get", "colour"],
          ["match", ["get", "category"], "station", "#7c5cff", "school", "#d98a04", "hospital", "#d64545", "shopping", "#c2418f", "park", "#2f9e58", "university", "#2563eb", "flood", "#0ea5e9", "#6b7280"],
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
  }
  if (!map.getLayer(LYR.contextLabels)) {
    map.addLayer({
      id: LYR.contextLabels,
      type: "symbol",
      source: SRC.context,
      filter: ["==", ["get", "nearest"], true],
      layout: {
        "text-field": ["case", ["has", "walkMin"], ["concat", ["get", "name"], ", ", ["to-string", ["get", "walkMin"]], " min"], ["get", "name"]],
        "text-size": 11,
        "text-font": ["Noto Sans Regular"],
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-max-width": 12,
      },
      paint: { "text-color": "#1f2937", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
    });
  }
}

/** Collections up to this size are compared before sending; bigger ones always go (comparing costs more). */
const COMPARE_MAX_FEATURES = 400;
/** What each source was last given, keyed by the source object, so a style swap's fresh sources start empty. */
const lastSent = new WeakMap<GeoJSONSource, string>();

/**
 * Sets a GeoJSON source's data, skipping it when a small collection is unchanged: every setData
 * re-tiles the source and repaints the map with its transitions, which is most of the cost of switching
 * building type or design when the plot, edges or envelope stay the same.
 */
export function setData(map: MlMap, id: string, data: GeoJSON.FeatureCollection) {
  const src = map.getSource<GeoJSONSource>(id);
  if (!src) return;
  if (data.features.length <= COMPARE_MAX_FEATURES) {
    const key = JSON.stringify(data);
    if (lastSent.get(src) === key) return;
    lastSent.set(src, key);
  } else {
    lastSent.delete(src);
  }
  src.setData(data);
}

export const STYLE_URLS = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

/** Map colours per theme. The legend reads the building colours from --bld-* in globals.css. */
const THEME = {
  light: {
    background: null,
    mapped: COLORS.mapped,
    estimated: COLORS.estimated,
    edge: COLORS.edge,
    label: "#8a4f06",
    halo: "#ffffff",
    design: COLORS.design,
    reference: COLORS.reference,
    retail: COLORS.retail,
    envelope: COLORS.envelope,
  },
  // On the dark map the design is brighter and the envelope a deep blue haze in front of it, so the massing reads solid.
  dark: {
    background: "#141826",
    mapped: "#6e7389",
    estimated: "#3d4256",
    edge: "#c9cde0",
    label: "#f2b25c",
    halo: "#141826",
    design: "#7486ff",
    reference: "#a5afff",
    retail: "#2fd3b8",
    envelope: "#3a4bd0",
  },
} as const;

/** Envelope opacity per map theme. */
export const ENVELOPE_OPACITY = { light: 0.22, dark: 0.16 } as const;

/** Colours that differ between the light and dark map. Safe to call after every style load. */
export function applyTheme(map: MlMap, dark: boolean, sun: Sun, satellite = false) {
  const t = dark ? THEME.dark : THEME.light;
  if (t.background && map.getLayer("background")) map.setPaintProperty("background", "background-color", t.background);
  if (map.getLayer("building")) map.setPaintProperty("building", "fill-opacity", 0.35);
  // Over imagery, buildings take a light neutral tint so they read as solid without hiding the photo's colour.
  map.setPaintProperty(LYR.baseBuildings, "fill-extrusion-color", satellite ? "#e7e3dc" : t.estimated);
  // Sun-like light for every MapLibre extrusion (basemap buildings, envelope, design).
  map.setLight({
    anchor: "map",
    position: [1.4, sun.azimuth, 90 - sun.altitude],
    color: "#ffffff",
    intensity: dark ? 0.35 : 0.45,
  });
  map.setPaintProperty(LYR.edges, "line-color", [
    "case",
    ["==", ["get", "bad"], 1],
    COLORS.invalid,
    ["==", ["get", "road"], 1],
    COLORS.road,
    t.edge,
  ]);
  map.setPaintProperty(LYR.design, "fill-extrusion-color", ["case", ["==", ["get", "ref"], 1], t.reference, ["==", ["get", "retail"], 1], t.retail, t.design]);
  map.setPaintProperty(LYR.envelope, "fill-extrusion-color", t.envelope);
  map.setPaintProperty(LYR.edgeLabels, "text-color", t.label);
  map.setPaintProperty(LYR.edgeLabels, "text-halo-color", t.halo);
}

/** Shows or hides the imagery and the basemap's own fills, which would cover it. */
export function applySatellite(map: MlMap, on: boolean) {
  for (const l of map.getStyle().layers) {
    if (l.id === LYR.satellite) map.setLayoutProperty(l.id, "visibility", on ? "visible" : "none");
    else if (!l.id.startsWith("gm-") && l.type === "fill") map.setLayoutProperty(l.id, "visibility", on ? "none" : "visible");
  }
}

/**
 * Swaps the basemap style and carries the app's own sources and layers across. The caller
 * stops the drawing tool first and restarts it in onDone, since its layers are not carried.
 */
export function swapStyle(map: MlMap, dark: boolean, onDone: () => void) {
  map.once("style.load", onDone);
  map.setStyle(dark ? STYLE_URLS.dark : STYLE_URLS.light, {
    diff: false,
    transformStyle: (prev, next) => {
      if (!prev) return next;
      const ours = prev.layers.filter((l) => l.id.startsWith("gm-"));
      const below = ours.filter((l) => l.id !== LYR.edgeLabels && l.id !== "gm-vertex-selected");
      const above = ours.filter((l) => !below.includes(l));
      const at = insertIndex(next.layers);
      const sources = { ...next.sources };
      for (const [id, src] of Object.entries(prev.sources)) if (id.startsWith("gm-")) sources[id] = src;
      return { ...next, sources, layers: [...next.layers.slice(0, at), ...below, ...next.layers.slice(at), ...above] };
    },
  });
}
