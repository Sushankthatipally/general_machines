"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { Map as MlMap, Marker, NavigationControl, setWorkerUrl, type ExpressionSpecification, type MapLayerMouseEvent, type MapMouseEvent } from "maplibre-gl";
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from "terra-draw";
import { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
import { bbox as turfBbox, booleanIntersects, circle as turfCircle, distance as turfDistance, polygon as turfPolygon } from "@turf/turf";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";
import { useLiveFeasibility } from "../use-feasibility";
import { COARSE_QUERY, MOBILE_QUERY } from "../use-media";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { COLORS, ENVELOPE_OPACITY, LYR, SRC, STYLE_URLS, TRANSIT_LAYERS, addAppLayers, applySatellite, applyTheme, swapStyle, designFeatures, edgeFeatures, envelopeFeatures, plotFeature, setData } from "./layers";
import { centroid, remapRoads } from "./geo";
import { NO_ISSUES, checkSite } from "./siteChecks";
import { DRAWS_DESIGN, MAPPED_SOURCES, createBuildingsLayer, shadingSun, type BuildingLook, type BuildingsLayer } from "./buildings3d";
import { basemapRoadLines, demoRoadLines, prePickRoad, roadsNearEdges, type RoadLine } from "./roads";
import { setRoadLineSource } from "@/lib/roadsNearby";
import { roadEdgeOf } from "@/lib/ar/model";
import { useLandSearch } from "@/lib/landsearch/state";
import { openLandGeoJSON } from "@/lib/landsearch/search";
import { useMapGoto } from "@/lib/geocode/state";
import { formatMetres, getLocale, translate, type MessageKey, type Vars } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/useI18n";

// The bundler breaks MapLibre's own worker lookup, so point it at the worker file directly.
setWorkerUrl(new URL("../../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

/** Fallback demo area; the real one is read from public/data/demo-area.json. */
const DEMO_FALLBACK = { center: [100.5125, 13.7875] as LngLat, bbox: [100.5033, 13.7785, 100.5217, 13.7965] as [number, number, number, number] };
/** Basemap buildings stay hidden this far around the demo box, where the site data replaces them. */
/** The basemap's building shapes around the view, split into one polygon per building. */
function basemapBuildingParts(map: MlMap): GeoJSON.Feature<GeoJSON.Polygon>[] {
  if (!map.getSource("openmaptiles")) return [];
  const seen = new Set<string>();
  const out: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "building" })) {
    if (f.properties?.hide_3d === true) continue;
    const g = f.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const rings of polys) {
      const outer = rings[0];
      if (!outer || outer.length < 4) continue;
      let cx = 0;
      let cy = 0;
      for (const p of outer) {
        cx += p[0];
        cy += p[1];
      }
      cx /= outer.length;
      cy /= outer.length;
      // Neighbouring tiles repeat the buildings near their edges; keep one copy (about a metre apart counts as the same).
      const key = `${cx.toFixed(5)},${cy.toFixed(5)},${f.properties?.render_height ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ type: "Feature", properties: { ...f.properties, cx, cy }, geometry: { type: "Polygon", coordinates: rings } });
    }
  }
  return out;
}
const ATTRIBUTION = "Map data © OpenStreetMap contributors (ODbL). Zoning: สำนักผังเมืองกรุงเทพมหานคร, Bangkok City Plan 2556.";
const PITCH_3D = 55;
const BEARING_3D = -25;
/** Grab radius for corners and midpoints, shared with the drawing tool so edge clicks do not insert corners. */
const VERTEX_PX = 14;
/** Hold this long on a touch screen to drop a pin. */
const LONG_PRESS_MS = 550;
/** On touch screens fingers need bigger handles and grab areas. */
const TOUCH = { vertexPx: 26, closing: 11, selection: 10, midpoint: 7, edgeHit: 34 };

/** Ease-out for every camera move: quick start, soft landing. */
const EASE_OUT = (t: number) => 1 - Math.pow(1 - t, 3);

const lookFor = (dark: boolean, satellite: boolean): BuildingLook => (satellite ? "satellite" : dark ? "dark" : "light");

export interface HoverInfo {
  x: number;
  y: number;
  title: string;
  detail: string;
}

async function loadJson(url: string): Promise<GeoJSON.FeatureCollection | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as GeoJSON.FeatureCollection;
  } catch {
    return null;
  }
}

function ringFromFeature(geom: GeoJSON.Geometry | undefined): LngLat[] | null {
  if (!geom || geom.type !== "Polygon") return null;
  const outer = geom.coordinates[0] as LngLat[];
  return outer.slice(0, -1).map((p) => [p[0], p[1]] as LngLat);
}

/** Map event handlers are set up once, so they read the language when they run. */
const tr = (key: MessageKey, vars?: Vars) => translate(getLocale(), key, vars);

function heightSourceLabel(src: unknown): string {
  switch (src) {
    case "osm_height":
      return tr("plotmap.src.osm_height");
    case "osm_levels":
      return tr("plotmap.src.osm_levels");
    case "default_class":
      return tr("plotmap.src.default_class");
    case "open-buildings-2.5d":
    case "open_buildings":
      return tr("plotmap.src.open_buildings");
    default:
      return tr(typeof src === "string" && src ? "plotmap.src.estimated" : "plotmap.src.basemap");
  }
}

async function loadDemoArea(): Promise<typeof DEMO_FALLBACK> {
  try {
    const res = await fetch("/data/demo-area.json");
    if (!res.ok) return DEMO_FALLBACK;
    const j = (await res.json()) as { center?: LngLat; bbox?: [number, number, number, number] };
    return j.center && j.bbox ? { center: j.center, bbox: j.bbox } : DEMO_FALLBACK;
  } catch {
    return DEMO_FALLBACK;
  }
}

/** Frames the current plot: top-down for "top", the usual 3D angle otherwise. */
function fitPlot(map: MlMap, kind: "top" | "reset") {
  const r = useStore.getState().ring;
  if (r.length < 3) return;
  const lngs = r.map((p) => p[0]);
  const lats = r.map((p) => p[1]);
  const { width, height } = map.getCanvas().getBoundingClientRect();
  const pad = Math.round(Math.min(width, height) * 0.3);
  map.fitBounds(
    [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ],
    {
      padding: pad,
      pitch: kind === "top" ? 0 : PITCH_3D,
      bearing: kind === "top" ? 0 : BEARING_3D,
      maxZoom: 18.6,
      duration: 900,
      easing: EASE_OUT,
    },
  );
}

/**
 * A fit the user asked for (sample plot, restored link, Fit buttons) that has not yet been seen to land.
 * Cleared once the plot is confirmed on screen, so a later pan by the user is never undone.
 */
let pendingFit: "top" | "reset" | null = null;

/** Fits the plot again if a requested fit was cut short and the plot centre is off screen. */
function ensurePlotInView(map: MlMap) {
  const r = useStore.getState().ring;
  if (!pendingFit || r.length < 3 || map.isMoving()) return;
  const p = map.project(centroid(r));
  const { width, height } = map.getCanvas().getBoundingClientRect();
  if (p.x > 0 && p.y > 0 && p.x < width && p.y < height) pendingFit = null;
  else fitPlot(map, pendingFit);
}

export default function PlotMap({ onHover }: { onHover: (h: HoverInfo | null) => void }) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const featureIdRef = useRef<string | number | null>(null);
  const ringFromDrawRef = useRef<LngLat[] | null>(null);
  const demoRoadsRef = useRef<RoadLine[]>([]);
  const demoBuildingsRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const stationsRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const buildingsLayerRef = useRef<BuildingsLayer | null>(null);
  /** Bounding boxes of the demo buildings, for a cheap first test against the plot. */
  const demoBoxesRef = useRef<[number, number, number, number][]>([]);
  /**
   * True only while the map's style is loaded. A style swap clears it at once, before React sees ready go
   * false, so effects later in the same commit do not touch a style that is still loading (that throws and
   * would take the whole app to the error screen). Effects skipped that way run again when ready returns.
   */
  const styleOkRef = useRef(false);
  /** Redraws the basemap buildings and returns the ones standing on the plot. */
  const rebuildBaseRef = useRef<(() => GeoJSON.Feature[]) | null>(null);
  const sunRef = useRef(shadingSun());
  const gestureCleanupRef = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);
  const [transitLoaded, setTransitLoaded] = useState(false);
  // The demo-area buildings arrive after the map; the site checks run again once they do.
  const [demoLoaded, setDemoLoaded] = useState(false);

  const ring = useStore((s) => s.ring);
  const roads = useStore((s) => s.roads);
  const mode = useStore((s) => s.mode);
  const layers = useStore((s) => s.layers);
  const cameraRequest = useStore((s) => s.cameraRequest);
  const selectedVertex = useStore((s) => s.selectedVertex);
  const { result, lastGood, fullRules, selectedDesign, input } = useLiveFeasibility();
  const { resolvedTheme } = useTheme();
  const mapView = useStore((s) => s.mapView);
  const styleDarkRef = useRef<boolean | null>(null);

  // Map and drawing setup, once.
  useEffect(() => {
    if (!containerRef.current) return;
    const coarse = window.matchMedia(COARSE_QUERY).matches;
    const vertexPx = coarse ? TOUCH.vertexPx : VERTEX_PX;
    // next-themes sets the class before the app runs, so the first style already matches.
    const view = useStore.getState().mapView;
    const startDark = view === "dark" || view === "satellite" || (view === "auto" && document.documentElement.classList.contains("dark"));
    styleDarkRef.current = startDark;
    const map = new MlMap({
      container: containerRef.current,
      style: startDark ? STYLE_URLS.dark : STYLE_URLS.light,
      center: DEMO_FALLBACK.center,
      zoom: 16.4,
      pitch: PITCH_3D,
      bearing: BEARING_3D,
      minZoom: 14,
      maxZoom: 19.5,
      maxPitch: 75,
      attributionControl: { compact: true, customAttribution: ATTRIBUTION },
      // preserveDrawingBuffer lets the concept render read the map canvas outside a frame.
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
    });
    mapRef.current = map;
    // Inside the demo area the site data replaces basemap buildings, so those basemap ones are left out,
    // building by building: just past the edge of the demo area the basemap still fills in the city.
    // Buildings on the plot are left out too (drawn as ghosts instead) and handed back for the site checks.
    let demoBox: [number, number, number, number] | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | undefined;
    // The split buildings, worked out again only when new tiles load; plot edits reuse them.
    let parts: GeoJSON.Feature<GeoJSON.Polygon>[] | null = null;
    // What was last drawn: the same plot and the same buildings on it need no new data (a corner drag).
    let drawnKey: string | null = null;
    let drawnSrc: unknown = null;
    const rebuildBase = (): GeoJSON.Feature[] => {
      if (!map.getSource(SRC.baseBuildings)) return [];
      parts ??= basemapBuildingParts(map);
      const ring = useStore.getState().ring;
      const plot = ring.length >= 3 ? turfPolygon([[...ring, ring[0]]]) : null;
      const [pw, ps, pe, pn] = plot ? turfBbox(plot) : [0, 0, 0, 0];
      const shown: GeoJSON.Feature[] = [];
      const onPlot: GeoJSON.Feature[] = [];
      for (const f of parts) {
        const { cx, cy } = f.properties as { cx: number; cy: number };
        if (demoBox && cx > demoBox[0] && cx < demoBox[2] && cy > demoBox[1] && cy < demoBox[3]) continue;
        if (plot) {
          const [bw, bs, be, bn] = turfBbox(f);
          if (!(be < pw || bw > pe || bn < ps || bs > pn) && booleanIntersects(f, plot)) {
            onPlot.push(f);
            continue;
          }
        }
        shown.push(f);
      }
      const key = `${demoBox?.join(",") ?? ""}|${parts.length}|${onPlot.map((f) => `${f.properties?.cx},${f.properties?.cy}`).join(";")}`;
      // A style swap makes a fresh, empty source, which always gets the data.
      const src = map.getSource(SRC.baseBuildings);
      if (key !== drawnKey || src !== drawnSrc) {
        drawnKey = key;
        drawnSrc = src;
        setData(map, SRC.baseBuildings, { type: "FeatureCollection", features: shown });
      }
      return onPlot;
    };
    rebuildBaseRef.current = rebuildBase;
    map.on("sourcedata", (e) => {
      if (e.sourceId !== "openmaptiles" || !e.isSourceLoaded) return;
      clearTimeout(scanTimer);
      scanTimer = setTimeout(() => {
        parts = null;
        rebuildBase();
      }, 250);
    });
    map.on("moveend", () => useStore.getState().setMapCenter(map.getCenter().toArray() as LngLat));
    // Code outside the map (make a plot here, the chat) finds roads in what the map has loaded:
    // the demo-area road file first, then basemap roads around the view.
    setRoadLineSource(() => {
      let base: ReturnType<typeof basemapRoadLines> = [];
      try {
        if (map.getSource("openmaptiles")) base = basemapRoadLines(map);
      } catch {
        // A style swap in progress: demo roads only.
      }
      return [demoRoadsRef.current, base];
    });
    // Zoom, tilt and a compass; clicking the compass turns the map back to north and flat.
    map.addControl(new NavigationControl({ visualizePitch: true, showCompass: true, showZoom: true }), "top-right");
    map.on("pitchend", () => useStore.getState().setIs3D(map.getPitch() > 5));
    // A move the user starts (drag, scroll, pinch) cancels any pending automatic fit.
    map.on("movestart", (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) pendingFit = null;
    });

    // Touch: pinch zooms, twist turns, two fingers dragged up or down tilt.
    map.touchZoomRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();

    const container = map.getCanvasContainer();
    // Mouse and trackpad: Shift + scroll turns, Alt/Option + scroll tilts (plain scroll still zooms).
    const onWheel = (e: WheelEvent) => {
      if (!e.shiftKey && !e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY || e.deltaX; // Shift turns vertical scroll into horizontal in some browsers
      if (e.shiftKey) map.setBearing(map.getBearing() + delta * 0.25);
      else map.setPitch(Math.max(0, Math.min(75, map.getPitch() - delta * 0.15)));
    };
    container.addEventListener("wheel", onWheel, { capture: true, passive: false });

    // Safari trackpad: two-finger twist turns the map (pinch zoom is handled by MapLibre).
    let gestureBearing = 0;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureBearing = map.getBearing();
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const rotation = (e as Event & { rotation?: number }).rotation ?? 0;
      map.setBearing(gestureBearing - rotation);
    };
    container.addEventListener("gesturestart", onGestureStart);
    container.addEventListener("gesturechange", onGestureChange);

    // A press on a corner or midpoint handle belongs to the drawing tool: while that drag lasts the
    // camera holds still (no pan, turn, tilt, pinch or orbit), then every control goes back as it was.
    const onHandle = (e: PointerEvent): boolean => {
      const s = useStore.getState();
      if (s.mode !== "editing" || s.ring.length < 3) return false;
      const box = container.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      const r = s.ring;
      return r.some((p, i) => {
        const a = map.project(p);
        const b = map.project(r[(i + 1) % r.length]);
        return Math.hypot(a.x - x, a.y - y) <= vertexPx || Math.hypot((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - y) <= vertexPx;
      });
    };
    let held: { dragPan: boolean; dragRotate: boolean; touchZoomRotate: boolean; touchPitch: boolean } | null = null;
    const holdCamera = () => {
      if (held) return;
      held = {
        dragPan: map.dragPan.isEnabled(),
        dragRotate: map.dragRotate.isEnabled(),
        touchZoomRotate: map.touchZoomRotate.isEnabled(),
        touchPitch: map.touchPitch.isEnabled(),
      };
      map.dragPan.disable();
      map.dragRotate.disable();
      map.touchZoomRotate.disable();
      map.touchPitch.disable();
    };
    const releaseCamera = () => {
      if (!held) return;
      // The drawing tool turns panning back on when its drag ends; this runs after it and restores Orbit's state too.
      if (held.dragPan) map.dragPan.enable();
      else map.dragPan.disable();
      if (held.dragRotate) map.dragRotate.enable();
      if (held.touchZoomRotate) map.touchZoomRotate.enable();
      if (held.touchPitch) map.touchPitch.enable();
      held = null;
    };

    // Orbit mode: a single-pointer drag turns (left/right) and tilts (up/down) around the map centre,
    // which the Orbit button moves onto the plot. A second finger hands over to MapLibre's pinch and twist.
    const pointers = new Set<number>();
    let orbitDrag: { x: number; y: number; bearing: number; pitch: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      pointers.add(e.pointerId);
      if (pointers.size === 1 && e.button === 0 && onHandle(e)) {
        orbitDrag = null;
        holdCamera();
        useStore.getState().setDraggingCorner(true);
        // A press on a corner or midpoint is a real edit (the drawing tool also reports changes the app makes).
        useStore.getState().noteUserEdit();
        return;
      }
      if (held || !useStore.getState().orbit || pointers.size > 1 || e.button !== 0) {
        orbitDrag = null;
        return;
      }
      orbitDrag = { x: e.clientX, y: e.clientY, bearing: map.getBearing(), pitch: map.getPitch() };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!orbitDrag || pointers.size > 1) return;
      const dx = e.clientX - orbitDrag.x;
      const dy = e.clientY - orbitDrag.y;
      map.jumpTo({ bearing: orbitDrag.bearing - dx * 0.35, pitch: Math.max(0, Math.min(75, orbitDrag.pitch - dy * 0.25)) });
    };
    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        if (orbitDrag) useStore.getState().setIs3D(map.getPitch() > 5);
        orbitDrag = null;
        releaseCamera();
        if (useStore.getState().draggingCorner) useStore.getState().setDraggingCorner(false);
        // The drawing tool turns panning back on at the end of any drag; in Orbit a drag must only orbit.
        if (useStore.getState().orbit) map.dragPan.disable();
      }
    };
    container.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    gestureCleanupRef.current = () => {
      container.removeEventListener("wheel", onWheel, { capture: true });
      container.removeEventListener("gesturestart", onGestureStart);
      container.removeEventListener("gesturechange", onGestureChange);
      container.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
    // Some basemap styles reference sprite images they do not ship; stand in a blank one.
    map.setMissingStyleImageResolver((id) => {
      if (!map.hasImage(id)) map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
    });

    const credits = () => containerRef.current?.querySelector(".maplibregl-ctrl-attrib");
    const foldCredits = () => credits()?.classList.remove("maplibregl-compact-show");
    const onDocDown = (e: PointerEvent) => {
      const el = credits();
      if (el?.classList.contains("maplibregl-compact-show") && !el.contains(e.target as Node)) foldCredits();
    };
    document.addEventListener("pointerdown", onDocDown);
    // A style swap rebuilds the credits; keep them folded.
    map.on("style.load", foldCredits);

    map.on("load", async () => {
      // The credits start folded behind a small "i" button; a click opens them, a click elsewhere folds them.
      foldCredits();
      addAppLayers(map);
      if (coarse) map.setPaintProperty(LYR.edgesHit, "line-width", TOUCH.edgeHit);
      applyTheme(map, startDark, sunRef.current, view === "satellite");
      applySatellite(map, view === "satellite");
      map.addSource("gm-vertex", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "gm-vertex-selected",
        type: "circle",
        source: "gm-vertex",
        paint: { "circle-radius": 8, "circle-color": "#fff", "circle-stroke-color": COLORS.invalid, "circle-stroke-width": 3 },
      });

      const draw = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map }),
        modes: [
          new TerraDrawPolygonMode({
            pointerDistance: coarse ? 40 : 30,
            keyEvents: { cancel: "Escape", finish: "Enter" },
            styles: {
              fillColor: "#2f45d8",
              fillOpacity: 0.12,
              outlineColor: "#2f45d8",
              outlineWidth: 2,
              closingPointColor: "#ffffff",
              closingPointOutlineColor: "#2f45d8",
              closingPointWidth: coarse ? TOUCH.closing : 6,
              closingPointOutlineWidth: 2,
            },
          }),
          new TerraDrawSelectMode({
            pointerDistance: vertexPx,
            allowManualDeselection: false,
            keyEvents: { deselect: null, delete: null, rotate: null, scale: null },
            flags: {
              polygon: {
                feature: {
                  draggable: false,
                  selfIntersectable: true,
                  coordinates: { draggable: true, midpoints: true, deletable: true },
                },
              },
            },
            styles: {
              selectedPolygonColor: "#2f45d8",
              selectedPolygonFillOpacity: 0.06,
              selectedPolygonOutlineColor: "#2f45d8",
              selectedPolygonOutlineWidth: 1,
              selectionPointColor: "#ffffff",
              selectionPointOutlineColor: "#2f45d8",
              selectionPointWidth: coarse ? TOUCH.selection : 6,
              selectionPointOutlineWidth: 2,
              midPointColor: "#2f45d8",
              midPointOutlineColor: "#ffffff",
              midPointWidth: coarse ? TOUCH.midpoint : 4,
              midPointOutlineWidth: 1,
            },
          }),
        ],
      });
      draw.start();
      drawRef.current = draw;

      draw.on("finish", (id, ctx) => {
        if (ctx.mode !== "polygon") return;
        const feat = draw.getSnapshotFeature(id);
        const newRing = ringFromFeature(feat?.geometry);
        if (!newRing) return;
        featureIdRef.current = id;
        ringFromDrawRef.current = newRing;
        const s = useStore.getState();
        s.setRing(newRing);
        s.markNewPlot();
        const pick = prePickRoad(roadsNearEdges(map, newRing, demoRoadsRef.current));
        s.setRoads(pick ? [pick] : []);
        s.setMode("editing");
        s.requestCamera("reset");
        toast.success(tr("plotmap.drawn"), {
          description: pick ? tr("plotmap.facing", { road: pick.roadName ?? tr("plotmap.nearestRoad") }) : tr("plotmap.nowPickRoad"),
        });
      });

      let frame = 0;
      draw.on("change", (ids, type) => {
        if (type !== "update" || featureIdRef.current === null || !ids.includes(featureIdRef.current)) return;
        if (draw.getMode() !== "select") return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const feat = draw.getSnapshotFeature(featureIdRef.current!);
          const newRing = ringFromFeature(feat?.geometry);
          if (!newRing) return;
          const s = useStore.getState();
          ringFromDrawRef.current = newRing;
          const nextRoads = remapRoads(s.ring, newRing, s.roads);
          if (nextRoads !== s.roads) s.setRoads(nextRoads);
          s.setRing(newRing);
        });
      });

      styleOkRef.current = true;
      setReady(true);

      // Demo area data is optional: the map works on basemap buildings without it.
      const [area, buildings, roadsFc, zone, rail, stations] = await Promise.all([
        loadDemoArea(),
        loadJson("/data/buildings.geojson"),
        loadJson("/data/roads.geojson"),
        loadJson("/data/zone-y8.geojson"),
        loadJson("/data/rail-lines.geojson"),
        loadJson("/data/stations.geojson"),
      ]);
      // A basemap swap may have started while the files loaded; adding layers mid-swap throws.
      while (!styleOkRef.current) {
        if (!mapRef.current) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (rail) setData(map, SRC.rail, rail);
      if (stations) {
        setData(map, SRC.stations, stations);
        stationsRef.current = stations;
        setTransitLoaded(true);
      }
      // Only with the demo buildings loaded does anything replace the basemap ones.
      if (buildings) demoBox = area.bbox;
      if (useStore.getState().ring.length < 3) map.jumpTo({ center: area.center });
      else ensurePlotInView(map);
      rebuildBase();
      demoBuildingsRef.current = buildings;
      demoBoxesRef.current = (buildings?.features ?? []).map((f) => turfBbox(f) as [number, number, number, number]);
      demoRoadsRef.current = demoRoadLines(roadsFc);
      setDemoLoaded(true);
      useStore.getState().setMapCenter(map.getCenter().toArray() as LngLat);
      if (buildings) {
        setData(map, SRC.demoBuildings, buildings);
        // The demo-area neighbours as lit 3D buildings (three.js); the basemap covers the rest of the city.
        const layer = createBuildingsLayer(
          LYR.buildings3d,
          buildings,
          area.center,
          sunRef.current,
          lookFor(styleDarkRef.current === true, useStore.getState().mapView === "satellite"),
        );
        buildingsLayerRef.current = layer;
        const { mapped, estimated } = useStore.getState().layers;
        layer.setKinds({ mapped, estimated });
        layer.setHeightTint(useStore.getState().layers.heightTint);
        layer.setSunTime(useStore.getState().sunTime);
        map.addLayer(layer, map.getLayer(LYR.zone) ? LYR.zone : undefined);
      }
      if (zone) {
        setData(map, SRC.zone, zone);
        useStore.getState().setZone(zone);
      }
    });

    // Picking: a click near a corner selects it; a click on an edge toggles it as a road edge.
    const nearVertex = (e: MapMouseEvent): number | null => {
      const r = useStore.getState().ring;
      let best: number | null = null;
      let bestD = vertexPx;
      r.forEach((p, i) => {
        const pt = map.project(p);
        const d = Math.hypot(pt.x - e.point.x, pt.y - e.point.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      return best;
    };
    const nearMidpoint = (e: MapMouseEvent): boolean => {
      const r = useStore.getState().ring;
      return r.some((p, i) => {
        const q = r[(i + 1) % r.length];
        const a = map.project(p);
        const b = map.project(q);
        return Math.hypot((a.x + b.x) / 2 - e.point.x, (a.y + b.y) / 2 - e.point.y) < vertexPx;
      });
    };

    // Pins: a click in pin mode, a right-click without dragging, or a long press on touch.
    let pinnedAt = -1;
    const dropPin = (p: LngLat) => {
      pinnedAt = performance.now();
      useStore.getState().setPin(p);
    };
    const justPinned = () => performance.now() - pinnedAt < 400;
    let rightDown: { x: number; y: number } | null = null;
    map.on("mousedown", (e) => {
      if (e.originalEvent.button === 2) rightDown = { x: e.point.x, y: e.point.y };
    });
    map.on("mouseup", (e) => {
      if (e.originalEvent.button !== 2 || !rightDown) return;
      const moved = Math.hypot(e.point.x - rightDown.x, e.point.y - rightDown.y);
      rightDown = null;
      // A right-drag turns the map; only a still right-click drops the pin.
      if (moved < 4 && useStore.getState().mode !== "drawing") dropPin(e.lngLat.toArray() as LngLat);
    });
    let press: { t: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
    const cancelPress = () => {
      if (press) clearTimeout(press.t);
      press = null;
    };
    map.on("touchstart", (e) => {
      cancelPress();
      if (e.points.length !== 1 || useStore.getState().mode === "drawing") return;
      const at = e.lngLat.toArray() as LngLat;
      press = { t: setTimeout(() => dropPin(at), LONG_PRESS_MS), x: e.point.x, y: e.point.y };
    });
    map.on("touchmove", (e) => {
      if (press && (e.points.length !== 1 || Math.hypot(e.point.x - press.x, e.point.y - press.y) > 8)) cancelPress();
    });
    map.on("touchend", cancelPress);
    map.on("touchcancel", cancelPress);

    map.on("click", (e) => {
      const s = useStore.getState();
      if (s.pinMode) {
        dropPin(e.lngLat.toArray() as LngLat);
        return;
      }
      if (s.mode !== "editing" || justPinned()) return;
      s.selectVertex(nearVertex(e));
    });
    map.on("click", LYR.edgesHit, (e: MapLayerMouseEvent) => {
      const s = useStore.getState();
      if (s.pinMode || justPinned() || s.mode !== "editing" || nearVertex(e) !== null || nearMidpoint(e)) return;
      const idx = e.features?.[0]?.properties?.edgeIndex;
      if (typeof idx !== "number") return;
      const hit = roadsNearEdges(map, s.ring, demoRoadsRef.current)[idx];
      s.toggleRoadEdge(idx, hit ? { widthM: hit.widthM, widthSource: hit.widthSource, roadName: hit.roadName } : undefined);
      s.noteUserEdit();
      // Marking a road while road edges are hidden would be invisible, so show them again.
      if (!s.layers.roads) s.setLayer("roads", true);
    });
    map.on("mouseenter", LYR.edgesHit, () => {
      if (useStore.getState().mode === "editing") map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", LYR.edgesHit, () => {
      map.getCanvas().style.cursor = "";
    });

    // Building tooltip.
    const hover = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || useStore.getState().mode === "drawing") return onHover(null);
      const p = f.properties ?? {};
      const fromDemo = f.layer.id === LYR.demoBuildings;
      const heightM = Number(fromDemo ? p.height : p.render_height) || 0;
      onHover({
        x: e.point.x,
        y: e.point.y,
        title: heightM ? tr("plotmap.tall", { height: formatMetres(heightM, getLocale()) }) : tr("plotmap.heightUnknown"),
        detail: heightSourceLabel(fromDemo ? p.height_source : null),
      });
    };
    for (const id of [LYR.baseBuildings, LYR.demoBuildings]) {
      map.on("mousemove", id, hover);
      map.on("mouseleave", id, () => onHover(null));
    }
    // Station names on hover.
    map.on("mousemove", LYR.stations, (e: MapLayerMouseEvent) => {
      const p = e.features?.[0]?.properties ?? {};
      const th = getLocale() === "th";
      const name = String((th && p.name_th) || p.name_en || p.name || p.name_th || tr("plotmap.station"));
      const line = String(p.line || p.network || "");
      onHover({ x: e.point.x, y: e.point.y, title: name, detail: line ? tr("plotmap.ring", { line }) : tr("plotmap.railStation") });
    });
    map.on("mouseleave", LYR.stations, () => onHover(null));

    return () => {
      // A new map starts unloaded, so every effect waits for it again (matters on hot reload).
      styleOkRef.current = false;
      setReady(false);
      document.removeEventListener("pointerdown", onDocDown);
      clearTimeout(scanTimer);
      setRoadLineSource(() => []);
      cancelPress();
      gestureCleanupRef.current?.();
      buildingsLayerRef.current?.dispose();
      buildingsLayerRef.current = null;
      drawRef.current?.stop();
      drawRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [onHover]);

  // Open land from the land search: draw the matches, and fly to the one the user asks to see.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    let lastAt = useLandSearch.getState().focus?.at ?? 0;
    const draw = (st: ReturnType<typeof useLandSearch.getState>) => {
      setData(map, SRC.openLand, openLandGeoJSON(st.matches, st.focus?.id ?? null));
      if (st.focus && st.focus.at !== lastAt) {
        lastAt = st.focus.at;
        const [w, s, e, n] = turfBbox(turfPolygon([[...st.focus.ring, st.focus.ring[0]]]));
        map.fitBounds([[w, s], [e, n]], { padding: 120, maxZoom: 18.5, duration: 900 });
      }
    };
    draw(useLandSearch.getState());
    return useLandSearch.subscribe(draw);
  }, [ready]);

  // Phones: keep the plot in the strip of map above the results sheet. The padding also applies to
  // later camera moves (fit plot, fly to), so they centre in the visible part too.
  const sheetInset = useStore((s) => s.sheetInsetPx);
  const appliedInsetRef = useRef(0);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map || sheetInset === appliedInsetRef.current) return;
    appliedInsetRef.current = sheetInset;
    const r = useStore.getState().ring;
    map.easeTo({
      padding: { top: 0, right: 0, left: 0, bottom: sheetInset },
      ...(r.length >= 3 ? { center: centroid(r) } : {}),
      duration: 400,
    });
  }, [sheetInset, ready]);

  // Place search and the chat ask the map to fly somewhere: go there and drop a pin. A target set before
  // the map was ready (a quick search on load) is taken as soon as it is.
  const lastGotoRef = useRef(0);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    const fly = (target: ReturnType<typeof useMapGoto.getState>["target"]) => {
      if (!target || target.at === lastGotoRef.current) return;
      lastGotoRef.current = target.at;
      map.flyTo({ center: [target.lng, target.lat], zoom: target.zoom ?? 17, essential: true });
      useStore.getState().setPin([target.lng, target.lat]);
    };
    fly(useMapGoto.getState().target);
    return useMapGoto.subscribe((st) => fly(st.target));
  }, [ready]);

  // Nearby places, when the Nearby tab shows them on the map.
  const contextPoints = useStore((s) => s.contextPoints);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    setData(map, SRC.context, contextPoints ?? { type: "FeatureCollection", features: [] });
  }, [contextPoints, ready]);

  // Sun and shadows, from the Sun control in the bottom bar (null: the fixed shading sun, no shadows).
  const sunTime = useStore((s) => s.sunTime);
  useEffect(() => {
    if (ready && styleOkRef.current) buildingsLayerRef.current?.setSunTime(sunTime);
  }, [sunTime, ready]);

  // The pin the user marked, as a marker, and a crosshair while placing one.
  const pin = useStore((s) => s.pin);
  const pinMode = useStore((s) => s.pinMode);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map || !pin) return;
    const el = document.createElement("div");
    el.className = "plot-pin";
    el.setAttribute("aria-label", tr("plotmap.pin"));
    el.innerHTML =
      '<svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37c6-9 13-16 13-23A13 13 0 0 0 2 14c0 7 7 14 13 23z" fill="var(--primary)" stroke="white" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="white"/></svg>';
    const marker = new Marker({ element: el, anchor: "bottom" }).setLngLat(pin).addTo(map);
    return () => {
      marker.remove();
    };
  }, [pin, ready]);
  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (!ready || !canvas) return;
    canvas.style.cursor = pinMode ? "crosshair" : "";
  }, [pinMode, ready]);

  // Basemap view: light, dark or satellite (imagery under the dark style's labels). A style swap
  // pauses the drawing tool and the effects; satellite on or off is only a visibility change.
  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!ready || !styleOkRef.current || !map || !draw || resolvedTheme === undefined) return;
    const satellite = mapView === "satellite";
    const dark = mapView === "dark" || satellite || (mapView === "auto" && resolvedTheme === "dark");
    if (dark === styleDarkRef.current) {
      applySatellite(map, satellite);
      applyTheme(map, dark, sunRef.current, satellite);
      buildingsLayerRef.current?.setLook(lookFor(dark, satellite));
      return;
    }
    styleDarkRef.current = dark;
    styleOkRef.current = false;
    setReady(false);
    draw.stop();
    featureIdRef.current = null;
    swapStyle(map, dark, () => {
      applyTheme(map, dark, sunRef.current, satellite);
      applySatellite(map, satellite);
      // Custom layers do not survive a style swap; add the 3D buildings back.
      const buildingsLayer = buildingsLayerRef.current;
      if (buildingsLayer && !map.getLayer(buildingsLayer.id)) {
        map.addLayer(buildingsLayer, map.getLayer(LYR.zone) ? LYR.zone : undefined);
        buildingsLayer.setLook(lookFor(dark, satellite));
      }
      draw.start();
      styleOkRef.current = true;
      setReady(true);
      map.fire("moveend");
      ensurePlotInView(map);
    });
  }, [resolvedTheme, mapView, ready]);

  // Transit overlay, with 500 m rings around stations near the plot.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    for (const id of TRANSIT_LAYERS) map.setLayoutProperty(id, "visibility", layers.transit ? "visible" : "none");
    const stations = stationsRef.current;
    if (!layers.transit || !stations) return setData(map, SRC.stationRings, { type: "FeatureCollection", features: [] });
    const here = ring.length >= 3 ? centroid(ring) : ([map.getCenter().lng, map.getCenter().lat] as LngLat);
    const near = stations.features.filter(
      (f) => f.geometry.type === "Point" && turfDistance(here, f.geometry.coordinates, { units: "kilometers" }) <= 2,
    );
    setData(map, SRC.stationRings, {
      type: "FeatureCollection",
      features: near.map((f) => turfCircle((f.geometry as GeoJSON.Point).coordinates, 0.5, { units: "kilometers", steps: 64 })),
    });
  }, [layers.transit, ring, ready, transitLoaded]);

  // The Done button finishes the polygon the same way the Enter key does in the drawing tool.
  const finishRequest = useStore((s) => s.finishRequest);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map || finishRequest === 0 || useStore.getState().mode !== "drawing") return;
    map.getCanvas().dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    const t = setTimeout(() => {
      if (useStore.getState().mode === "drawing") toast.error(tr("plotmap.min3"));
    }, 150);
    return () => clearTimeout(t);
  }, [finishRequest, ready]);

  // Keyboard: Delete removes the selected corner; Escape leaves drawing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const s = useStore.getState();
      if ((e.key === "Delete" || e.key === "Backspace") && s.mode === "editing" && s.selectedVertex !== null) {
        if (s.ring.length <= 3) {
          toast.error(tr("plotmap.need3"));
          return;
        }
        const next = s.ring.filter((_, i) => i !== s.selectedVertex);
        s.setRoads(remapRoads(s.ring, next, s.roads));
        s.setRing(next);
        s.selectVertex(null);
        e.preventDefault();
      }
      if (e.key === "Escape" && s.pinMode) {
        s.setPinMode(false);
        return;
      }
      if (e.key === "Escape" && s.mode === "drawing") {
        s.setMode(s.ring.length >= 3 ? "editing" : "idle");
        s.requestCamera("reset");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Orbit mode: pan is off (a drag orbits instead), scroll zooms toward the centre and the plot sits at the
  // centre. Corners stay editable: a drag that starts on a handle moves the corner, any other drag orbits.
  const orbit = useStore((s) => s.orbit);
  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!ready || !styleOkRef.current || !map || !draw) return;
    if (orbit) {
      map.dragPan.disable();
      map.scrollZoom.enable({ around: "center" });
      const r = useStore.getState().ring;
      if (r.length >= 3) map.easeTo({ center: centroid(r), duration: 500, easing: EASE_OUT });
    } else {
      map.dragPan.enable();
      map.scrollZoom.enable();
      if (useStore.getState().mode === "editing" && draw.getMode() === "static") {
        draw.setMode("select");
        if (featureIdRef.current !== null && draw.hasFeature(featureIdRef.current)) draw.selectFeature(featureIdRef.current);
      }
    }
  }, [orbit, ready]);

  // Drawing mode follows the store.
  useEffect(() => {
    const draw = drawRef.current;
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !draw || !map) return;
    if (mode === "drawing") {
      useStore.getState().setOrbit(false);
      draw.clear();
      featureIdRef.current = null;
      draw.setMode("polygon");
      map.easeTo({ pitch: 0, bearing: 0, duration: 600, easing: EASE_OUT });
    } else if (mode === "editing") {
      const r = useStore.getState().ring;
      if (featureIdRef.current === null || !draw.hasFeature(featureIdRef.current)) {
        draw.clear();
        // The drawing tool rejects shapes it cannot edit (for example every corner on one spot);
        // then the plot still shows from the map layers, just without drag handles.
        const [added] = draw.addFeatures([
          { type: "Feature", geometry: { type: "Polygon", coordinates: [[...r, r[0]]] }, properties: { mode: "polygon" } },
        ]);
        featureIdRef.current = added?.valid && added.id !== undefined && draw.hasFeature(added.id) ? added.id : null;
        ringFromDrawRef.current = r;
        // A plot loaded from outside (the sample) gets the same road pre-pick as a drawn one.
        if (useStore.getState().roads.length === 0) {
          const pick = prePickRoad(roadsNearEdges(map, r, demoRoadsRef.current));
          if (pick) useStore.getState().setRoads([pick]);
        }
      }
      draw.setMode("select");
      if (featureIdRef.current !== null && draw.hasFeature(featureIdRef.current)) draw.selectFeature(featureIdRef.current);
    } else {
      draw.clear();
      featureIdRef.current = null;
      draw.setMode("static");
    }
  }, [mode, ready]);

  // Ring changed outside the drawing tool (corner deleted, sample loaded): push it in.
  useEffect(() => {
    const draw = drawRef.current;
    const id = featureIdRef.current;
    if (!ready || !styleOkRef.current || !draw || id === null || ring.length < 3 || ring === ringFromDrawRef.current) return;
    if (!draw.hasFeature(id)) return;
    ringFromDrawRef.current = ring;
    try {
      draw.deselectFeature(id);
      draw.updateFeatureGeometry(id, { type: "Polygon", coordinates: [[...ring, ring[0]]] });
      if (draw.hasFeature(id)) draw.selectFeature(id);
    } catch (err) {
      // A shape the drawing tool cannot hold (degenerate or invalid): keep the map layers, drop the handles.
      console.warn("Drawing tool could not take this shape", err);
      if (draw.hasFeature(id)) draw.removeFeatures([id]);
      featureIdRef.current = null;
    }
  }, [ring, ready]);

  // Plot, edges and the selected corner.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    const bad = result && !result.ok ? (result.error.edges ?? []) : [];
    setData(map, SRC.plot, plotFeature(ring));
    setData(map, SRC.edges, edgeFeatures(ring, layers.roads ? roads : [], bad));
    const v = selectedVertex !== null ? ring[selectedVertex] : null;
    setData(map, "gm-vertex", {
      type: "FeatureCollection",
      features: v ? [{ type: "Feature", geometry: { type: "Point", coordinates: v }, properties: {} }] : [],
    });
  }, [ring, roads, result, selectedVertex, ready, layers.roads]);

  // Envelope and design.
  const draggingCorner = useStore((s) => s.draggingCorner);
  const designOn = useStore((s) => s.layers.design);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    const shown = result?.ok ? result : lastGood;
    const invalid = !!result && !result.ok;
    const regime = selectedDesign?.regime ?? (shown?.metrics.regimeAvailable["high-rise"] ? "high-rise" : "low-rise");
    setData(map, SRC.envelope, envelopeFeatures(shown?.envelopes[regime]));
    setData(map, SRC.envelopeFull, envelopeFeatures(fullRules?.envelopes[regime]));
    const design = result?.ok ? selectedDesign : null;
    // The three.js layer draws the design with its realistic facade (and its shadows); the flat
    // extrusion is the fallback when that layer is not there (no demo-area data yet).
    // While a corner is dragged the flat extrusion stands in (cheap to redraw many times a second); the
    // facade is rebuilt once when the drag ends.
    const layer3d = buildingsLayerRef.current;
    if (DRAWS_DESIGN && layer3d && !draggingCorner) {
      setData(map, SRC.design, designFeatures(null));
      layer3d.setDesign(design, input?.buildingType, input?.ring, input ? { roadEdge: roadEdgeOf(input.ring, input.roads) } : undefined);
      layer3d.setDesignVisible(designOn);
    } else {
      layer3d?.setDesignVisible(false);
      setData(map, SRC.design, designFeatures(design));
    }
    const hideEnvelope = design?.isReference;
    const base = styleDarkRef.current ? ENVELOPE_OPACITY.dark : ENVELOPE_OPACITY.light;
    map.setPaintProperty(LYR.envelope, "fill-extrusion-opacity", hideEnvelope ? 0 : invalid ? base * 0.4 : base);
  }, [result, lastGood, fullRules, selectedDesign, input, ready, demoLoaded, draggingCorner, designOn]);

  // Buildings on the plot: hidden (or drawn as ghosts), and the site checks (roads, water, buildings).
  // Debounced so dragging a corner stays smooth.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    const t = setTimeout(() => {
      if (ring.length < 3) {
        rebuildBaseRef.current?.();
        if (demoBuildingsRef.current) setData(map, SRC.demoBuildings, demoBuildingsRef.current);
        buildingsLayerRef.current?.setHidden(new Set());
        setData(map, SRC.existing, { type: "FeatureCollection", features: [] });
        useStore.getState().setSite(NO_ISSUES);
        return;
      }
      const plot = turfPolygon([[...ring, ring[0]]]);
      const baseOnPlot = rebuildBaseRef.current?.() ?? [];
      const demo = demoBuildingsRef.current;
      const demoOnPlot: GeoJSON.Feature[] = [];
      if (demo) {
        const lngs = ring.map((p) => p[0]);
        const lats = ring.map((p) => p[1]);
        const [w, so, e, n] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
        const onPlot = new Set<number>();
        demo.features.forEach((f, i) => {
          const b = demoBoxesRef.current[i];
          if (b && (b[2] < w || b[0] > e || b[3] < so || b[1] > n)) return;
          if (booleanIntersects(f, plot)) {
            onPlot.add(i);
            demoOnPlot.push(f);
          }
        });
        setData(map, SRC.demoBuildings, { type: "FeatureCollection", features: demo.features.filter((_, i) => !onPlot.has(i)) });
        buildingsLayerRef.current?.setHidden(onPlot);
      }
      setData(map, SRC.existing, {
        type: "FeatureCollection",
        features: [
          ...demoOnPlot,
          ...baseOnPlot,
        ],
      });
      useStore.getState().setSite(checkSite({ map, ring, demoRoads: demoRoadsRef.current, demoOnPlot, baseOnPlot }));
    }, 200);
    return () => clearTimeout(t);
  }, [ring, ready, demoLoaded]);

  // Layer toggles.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map) return;
    const vis = (on: boolean) => (on ? "visible" : "none");
    map.setLayoutProperty(LYR.envelope, "visibility", vis(layers.envelope));
    map.setLayoutProperty(LYR.envelopeFull, "visibility", vis(layers.envelope));
    map.setLayoutProperty(LYR.design, "visibility", vis(layers.design));
    // Neighbours: the 3D layer hides each kind itself; the invisible pick layer drops it so no tooltip shows.
    const anyBuildings = layers.mapped || layers.estimated;
    map.setLayoutProperty(LYR.demoBuildings, "visibility", vis(anyBuildings));
    const mappedExpr: ExpressionSpecification = ["in", ["get", "height_source"], ["literal", MAPPED_SOURCES]];
    map.setFilter(LYR.demoBuildings, layers.mapped && layers.estimated ? null : layers.mapped ? mappedExpr : ["!", mappedExpr]);
    if (map.getLayer(LYR.buildings3d)) map.setLayoutProperty(LYR.buildings3d, "visibility", vis(anyBuildings));
    buildingsLayerRef.current?.setKinds({ mapped: layers.mapped, estimated: layers.estimated });
    buildingsLayerRef.current?.setHeightTint(layers.heightTint);
    buildingsLayerRef.current?.setDesignVisible(layers.design);
    map.setLayoutProperty(LYR.existingGhost, "visibility", vis(layers.existing));
    map.setLayoutProperty(LYR.existingOutline, "visibility", vis(layers.existing));
    // Basemap buildings carry no height source, so they count as estimated.
    map.setLayoutProperty(LYR.baseBuildings, "visibility", vis(layers.estimated));
    map.fire("moveend");
  }, [layers, ready]);

  // Camera requests from the controls: frame the plot, top-down or in 3D.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !styleOkRef.current || !map || !cameraRequest) return;
    const r = useStore.getState().ring;
    if (r.length < 3) {
      const top = cameraRequest.kind === "top";
      map.easeTo({ pitch: top ? 0 : PITCH_3D, bearing: top ? 0 : BEARING_3D, duration: 700, easing: EASE_OUT });
      return;
    }
    pendingFit = cameraRequest.kind;
    fitPlot(map, cameraRequest.kind);
    // If anything interrupts the fly (style swap, data loading, a late layer), check again once the map settles.
    const check = () => {
      ensurePlotInView(map);
      if (!pendingFit) map.off("idle", check);
    };
    map.on("idle", check);
    return () => {
      map.off("idle", check);
    };
  }, [cameraRequest, ready]);

  return (
    <div className="absolute inset-0" aria-label={t("ui.mapRegion")} role="region">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
