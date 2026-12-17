import type { Map as MlMap, ExpressionSpecification, GeoJSONSource } from "maplibre-gl";
import type { Design, Envelope, LngLat, MultiPolygon } from "@/lib/types";
import type { RoadEdgeDraft } from "@/lib/store";
import { edges } from "./geo";

export const COLORS = {
  envelope: "#5b6cf0",
  envelopeFull: "#9aa3b5",
  design: "#2f45d8",
  designTop: "#4a5ff0",
  reference: "#7f8cf5",
  road: "#e08a1e",
  edge: "#3b3f52",
  invalid: "#d9342b",
  mapped: "#cfc8bd",
  estimated: "#e6e1d8",
  plot: "#2f45d8",
} as const;

export const SRC = {
  plot: "gm-plot",
  edges: "gm-edges",
  envelope: "gm-envelope",
  envelopeFull: "gm-envelope-full",
  design: "gm-design",
  demoBuildings: "gm-demo-buildings",
  zone: "gm-zone",
} as const;

export const LYR = {
  baseBuildings: "gm-base-buildings",
  demoBuildings: "gm-demo-buildings-3d",
  zone: "gm-zone-line",
  plotFill: "gm-plot-fill",
  edges: "gm-edges-line",
  edgesHit: "gm-edges-hit",
  edgeLabels: "gm-edge-labels",
  envelope: "gm-envelope-3d",
  envelopeFull: "gm-envelope-full-3d",
  design: "gm-design-3d",
} as const;

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const closeRing = (r: LngLat[]) => (r.length ? [...r, r[0]] : r);

function polys(mp: MultiPolygon): GeoJSON.Polygon[] {
  return mp
    .filter((p) => p.length && p[0].length >= 3)
    .map((p) => ({ type: "Polygon", coordinates: p.map(closeRing) }));
}

/**
 * Envelope slices as extrusion blocks. Consecutive slices with the same plate are merged,
 * so a straight wall is one block and the translucent volume reads cleanly.
 */
export function envelopeFeatures(env: Envelope | null | undefined): GeoJSON.FeatureCollection {
  if (!env || !env.available || env.slices.length === 0) return EMPTY;
  const features: GeoJSON.Feature[] = [];
  const s = env.slices;
  let start = 0;
  for (let i = 1; i <= s.length; i++) {
    const top = i < s.length ? s[i].heightM : env.maxHeightM;
    const changes = i === s.length || JSON.stringify(s[i].polygons) !== JSON.stringify(s[start].polygons);
    if (!changes) continue;
    const base = s[start].heightM;
    if (top > base) {
      for (const g of polys(s[start].polygons)) {
        features.push({ type: "Feature", geometry: g, properties: { base, top } });
      }
    }
    start = i;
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
        properties: { base: f.baseM, top: f.topM - gap, floor: f.index + 1, ref: design.isReference ? 1 : 0 },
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
export function addAppLayers(map: MlMap) {
  const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const add = (layer: Parameters<MlMap["addLayer"]>[0]) => map.addLayer(layer, firstSymbol);

  for (const id of Object.values(SRC)) {
    if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
  }

  // Flat basemap footprints stay as context; the extrusion layer carries the heights.
  if (map.getLayer("building")) map.setPaintProperty("building", "fill-opacity", 0.35);

  add({
    id: LYR.baseBuildings,
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 13,
    filter: ["!=", ["get", "hide_3d"], true],
    paint: {
      "fill-extrusion-color": COLORS.estimated,
      "fill-extrusion-height": heightExpr,
      "fill-extrusion-base": baseExpr,
      "fill-extrusion-opacity": 0.9,
    },
  });

  add({
    id: LYR.demoBuildings,
    type: "fill-extrusion",
    source: SRC.demoBuildings,
    paint: {
      "fill-extrusion-color": [
        "case",
        ["in", ["get", "height_source"], ["literal", ["osm-height", "height", "osm_height"]]],
        COLORS.mapped,
        COLORS.estimated,
      ],
      "fill-extrusion-height": ["coalesce", ["get", "height_m"], ["get", "height"], 6],
      "fill-extrusion-base": 0,
      "fill-extrusion-opacity": 0.92,
    },
  });

  add({
    id: LYR.zone,
    type: "line",
    source: SRC.zone,
    paint: { "line-color": "#8a6fd1", "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0.8 },
  });

  add({
    id: LYR.plotFill,
    type: "fill",
    source: SRC.plot,
    paint: { "fill-color": COLORS.plot, "fill-opacity": 0.08 },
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
    id: LYR.design,
    type: "fill-extrusion",
    source: SRC.design,
    paint: {
      "fill-extrusion-color": ["case", ["==", ["get", "ref"], 1], COLORS.reference, COLORS.design],
      "fill-extrusion-height": ["get", "top"],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-opacity": 0.95,
      "fill-extrusion-vertical-gradient": true,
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
}

export function setData(map: MlMap, id: string, data: GeoJSON.FeatureCollection) {
  map.getSource<GeoJSONSource>(id)?.setData(data);
}
