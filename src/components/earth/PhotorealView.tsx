"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Box, Focus, Globe, LandPlot, Loader2, Map as MapIcon, Sparkles, X } from "lucide-react";
import { useFeasibility } from "../use-feasibility";
import { roadEdgeOf } from "@/lib/ar/model";
import { googleMapsKey } from "@/lib/earth/key";
import { earthOrigin } from "@/lib/earth/placement";
import { contextLabels, tagLabels, type RoadLine, type StationPoint, type XY } from "@/lib/earth/labels";
import type { Tint } from "@/lib/earth/overlay";
import type { EarthScene } from "@/lib/earth/scene";
import { makeFrame, type Frame } from "@/lib/geometry/frame";
import { keyWorksOn } from "@/lib/street/pano";
import type { BuildingTypeId, Design, Envelope, LngLat } from "@/lib/types";
import { useStore } from "@/lib/store";
import { loadSample } from "../map/MapOverlay";

const btn =
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors hover:bg-muted focus-visible:outline-2 disabled:opacity-50";
const NUDGE_STEP_M = 0.5;
/** The tiles stay centred where the view opened until the plot moves this far; small edits never reload them. */
const REANCHOR_M = 300;
const CORNER_HINT_KEY = "plotline.corner-hint-seen";
/** Central Bangkok, used when the map has not reported its centre yet. */
const FALLBACK_CENTER: LngLat = [100.5125, 13.7875];

function readHintSeen(): boolean {
  try {
    return localStorage.getItem(CORNER_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export interface PhotorealViewProps {
  /** Back to the normal map: the close button and Escape call it. */
  onClose: () => void;
}

/**
 * Photoreal 3D inside the map area: Google Photorealistic 3D Tiles around the plot, with our plot,
 * selected design, envelope and labels on top. It renders into the map's box (the page's <main>)
 * wherever it is mounted, fills that box above the map and its controls, and covers the MapLibre
 * map, since Google tiles may not share a view with a non-Google map. Panels, the results and the
 * chat outside the box stay usable.
 */
export function PhotorealView({ onClose }: PhotorealViewProps) {
  const apiKey = googleMapsKey();
  // The key only works on our own sites; anywhere else Google refuses it, so do not ask.
  const allowedHost = keyWorksOn(window.location.host);
  const { input, lastGood, selectedDesign } = useFeasibility();
  const ring = input?.ring ?? [];
  const roadEdges = useMemo(() => (input?.roads ?? []).map((r) => r.edgeIndex), [input]);
  const roadEdge = useMemo(() => (input ? roadEdgeOf(input.ring, input.roads) : undefined), [input]);
  // With no plot the city opens where the map was looking; read once so the view does not drift.
  const [center] = useState<LngLat>(() => useStore.getState().mapCenter ?? FALLBACK_CENTER);

  // Keyboard users land in the view (its first control) and go back to the button that opened it on close.
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // The view loads lazily, so by now focus may already have fallen to the page body: that is no opener.
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    const t = setTimeout(() => sectionRef.current?.querySelector<HTMLElement>("button, [href], input")?.focus(), 0);
    return () => {
      clearTimeout(t);
      // The opening button may have been unmounted while the view was open: find it again once it is back.
      setTimeout(() => (opener?.isConnected ? opener : document.querySelector<HTMLElement>("[data-city-button]"))?.focus(), 0);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A key event's target can be the document itself, which has no closest().
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (e.key !== "Escape" || t?.closest("input, textarea, select, [contenteditable='true']")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Client only (the app loads this view without server rendering), so the document is there.
  const mapBox = document.querySelector("main");
  const view = (
    <section ref={sectionRef} aria-label="Photoreal 3D" className="absolute inset-0 z-20 flex flex-col overflow-hidden bg-[#c9d6e3] text-foreground">
      {!apiKey ? (
        <Message title="Photoreal 3D needs a Google Maps key" onClose={onClose}>
          This view shows Google&apos;s photoreal 3D city around your plot. It turns on once the site has a Google Maps
          key. The map view and everything else work without it.
        </Message>
      ) : !allowedHost ? (
        <Message title="Photoreal 3D runs on plotline.sushank.dev" onClose={onClose}>
          Google&apos;s 3D city only loads on the Plotline site, where its key is allowed. The map, the rules and the
          designs all work here.
        </Message>
      ) : (
        <EarthCanvas
          apiKey={apiKey}
          center={center}
          ring={ring.length >= 3 ? ring : []}
          design={selectedDesign}
          buildingType={input?.buildingType ?? "condo"}
          roadEdge={roadEdge}
          envelope={selectedDesign && lastGood ? lastGood.envelopes[selectedDesign.regime] : undefined}
          roadEdges={roadEdges}
          onClose={onClose}
        />
      )}
    </section>
  );
  return mapBox ? createPortal(view, mapBox) : view;
}

function Message({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="max-w-md rounded-3xl border bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{children}</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2"
        >
          Back to the map
        </button>
      </div>
    </div>
  );
}

interface SiteData {
  roads: GeoJSON.FeatureCollection | null;
  stations: GeoJSON.FeatureCollection | null;
}

let siteData: Promise<SiteData> | null = null;

/** The same road and station files the map loads; the browser cache serves the second fetch. */
function loadSiteData(): Promise<SiteData> {
  const get = (url: string) =>
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<GeoJSON.FeatureCollection>) : null))
      .catch(() => null);
  siteData ??= Promise.all([get("/data/roads.geojson"), get("/data/stations.geojson")]).then(([roads, stations]) => ({ roads, stations }));
  return siteData;
}

function nameOf(p: GeoJSON.GeoJsonProperties): string {
  const v = p?.name_en || p?.name || p?.name_th;
  return typeof v === "string" ? v : "";
}

function roadLines(fc: GeoJSON.FeatureCollection | null, frame: Frame): RoadLine[] {
  const out: RoadLine[] = [];
  for (const f of fc?.features ?? []) {
    const name = nameOf(f.properties);
    const g = f.geometry;
    const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    for (const coords of lines) out.push({ name, points: coords.map((c) => frame.toLocal(c as LngLat)) });
  }
  return out;
}

function stationPoints(fc: GeoJSON.FeatureCollection | null, frame: Frame): StationPoint[] {
  const out: StationPoint[] = [];
  for (const f of fc?.features ?? []) {
    if (f.geometry.type !== "Point") continue;
    const colour = typeof f.properties?.colour === "string" ? f.properties.colour : "#7c5cff";
    out.push({ name: nameOf(f.properties), colour, at: frame.toLocal(f.geometry.coordinates as LngLat) });
  }
  return out;
}

/** Shown over the city while there is no plot: what to do next, without leaving the view a dead end. */
function NoPlotCard({ onClose }: { onClose: () => void }) {
  const findLand = () => {
    onClose();
    useStore.getState().requestFindLand();
  };
  const pill = "inline-flex h-9 items-center gap-1.5 rounded-full border bg-card px-3.5 text-sm transition-colors hover:bg-muted focus-visible:outline-2";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-20 z-10 flex justify-center px-3">
      <div className="pointer-events-auto glass w-full max-w-md rounded-3xl border p-4 shadow-lg">
        <p className="text-sm font-medium">Draw or make a plot to see your building here.</p>
        <p className="mt-0.5 text-xs text-muted-foreground">You are looking at the real city around the map&apos;s centre.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2">
            <MapIcon size={15} aria-hidden="true" /> Back to the map
          </button>
          <button type="button" onClick={loadSample} className={pill}>
            <Sparkles size={15} aria-hidden="true" /> Try the sample plot
          </button>
          <button type="button" onClick={findLand} className={pill}>
            <LandPlot size={15} aria-hidden="true" /> Find open land
          </button>
        </div>
      </div>
    </div>
  );
}

interface CanvasProps {
  apiKey: string;
  /** Where the tiles centre when there is no plot. */
  center: LngLat;
  ring: LngLat[];
  design: Design | null;
  buildingType: BuildingTypeId;
  roadEdge?: [LngLat, LngLat];
  envelope?: Envelope;
  roadEdges: number[];
  onClose: () => void;
}

function EarthCanvas({ apiKey, center, ring, design, buildingType, roadEdge, envelope, roadEdges, onClose }: CanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<EarthScene | null>(null);
  const needleRef = useRef<SVGSVGElement>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tiles, setTiles] = useState(0);
  // Shown until the first corner move, then never again on this device.
  const [hintSeen, setHintSeen] = useState(readHintSeen);
  const [credits, setCredits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showEnvelope, setShowEnvelope] = useState(false);
  const [tint, setTint] = useState<Tint>("natural");
  const [nudge, setNudge] = useState(0);
  const [data, setData] = useState<SiteData | null>(null);

  // The tiles are centred on the plot when the view opens. A corner drag shifts the plot centre a little and
  // the overlay follows it; only a move of a few hundred metres (a new plot) opens a new tiles session.
  const hasPlot = ring.length >= 3;
  const origin = earthOrigin(hasPlot ? ring : [center]);
  const [anchor, setAnchor] = useState(origin);
  const drift = makeFrame([[anchor.lng, anchor.lat]]).toLocal([origin.lng, origin.lat]);
  if (Math.hypot(drift.x, drift.y) > REANCHOR_M) setAnchor(origin);
  const originKey = `${anchor.lng.toFixed(7)},${anchor.lat.toFixed(7)}`;

  useEffect(() => {
    let live = true;
    loadSiteData().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: EarthScene | null = null;
    // Loaded on open, so the tiles library never ships with the map page.
    import("@/lib/earth/scene").then(({ EarthScene }) => {
      if (cancelled) return;
      scene = new EarthScene(host, apiKey, anchor, {
        onAttributions: setCredits,
        onError: setError,
        onLoading: setLoading,
        onTiles: setTiles,
        // Same corners in the same order, so the road edges keep their indices.
        onRingEdit: (next) => useStore.getState().setRing(next),
        onEditStart: () => {
          setHintSeen(true);
          try {
            localStorage.setItem(CORNER_HINT_KEY, "1");
          } catch {
            // Private mode: the hint may show again next visit.
          }
        },
        // Turned straight on the DOM: a React render per camera frame would be wasted work.
        onHeading: (deg) => needleRef.current?.style.setProperty("transform", `rotate(${-deg}deg)`),
      });
      sceneRef.current = scene;
      setReady(true);
    });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
      setReady(false);
    };
    // The anchor is read through originKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, originKey]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setOverlay({ ring, design, buildingType, envelope: showEnvelope ? envelope : undefined, roadEdges, roadEdge, tint });
  }, [ready, ring, design, buildingType, envelope, showEnvelope, roadEdges, roadEdge, tint]);

  // Labels are placed in the scene's frame (centred on the anchor); roads and stations change only with it.
  const frame = useMemo(() => makeFrame([[anchor.lng, anchor.lat]]), [anchor]);
  const local: XY[] = useMemo(() => ring.map((p) => frame.toLocal(p)), [ring, frame]);
  const around = useMemo(
    () => (data ? contextLabels(roadLines(data.roads, frame), stationPoints(data.stations, frame)) : []),
    [data, frame],
  );
  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setLabels([...tagLabels(local, design, roadEdges[0]), ...around]);
  }, [ready, local, design, roadEdges, around]);

  useEffect(() => {
    if (ready) sceneRef.current?.setNudge(nudge);
  }, [ready, nudge]);

  // A plot that arrives while the view is open (the sample, the chat) gets framed, even after the user looked around.
  useEffect(() => {
    if (ready && hasPlot) sceneRef.current?.resetView();
  }, [ready, hasPlot]);

  return (
    <div className="relative flex-1 overflow-hidden">
      <div ref={hostRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3">
        <div className="pointer-events-auto glass flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[1.4rem] border p-1.5 shadow-lg shadow-black/5">
          <span className="inline-flex items-center gap-1.5 pr-1 pl-2.5 text-sm font-semibold">
            <Globe size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Photoreal 3D</span>
          </span>
          {hasPlot && (<>
          <button
            type="button"
            className={`${btn} ${showEnvelope ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""}`}
            aria-pressed={showEnvelope}
            onClick={() => setShowEnvelope((v) => !v)}
            disabled={!envelope?.available}
          >
            <Box size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Show envelope</span>
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => setTint((t) => (t === "cobalt" ? "natural" : "cobalt"))}
            aria-label={`Building colour: ${tint}. Switch to ${tint === "cobalt" ? "natural" : "cobalt"}`}
            title="Natural shows the building as designed; cobalt matches the map"
          >
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border border-black/15"
              style={{ background: tint === "cobalt" ? "#2f45d8" : "#efe9de" }}
            />
            <span className="max-sm:sr-only">{tint === "cobalt" ? "Cobalt" : "Natural"}</span>
          </button>
          <span className="flex items-center" role="group" aria-label="Model height">
            <button type="button" className={`${btn} px-2`} aria-label="Lower the model" onClick={() => setNudge((n) => n - NUDGE_STEP_M)}>
              <ArrowDown size={16} />
            </button>
            <span className="min-w-12 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {nudge === 0 ? "ground" : `${nudge > 0 ? "+" : ""}${nudge.toFixed(1)} m`}
            </span>
            <button type="button" className={`${btn} px-2`} aria-label="Raise the model" onClick={() => setNudge((n) => n + NUDGE_STEP_M)}>
              <ArrowUp size={16} />
            </button>
          </span>
          </>)}
          <button type="button" onClick={onClose} className={`${btn} bg-muted hover:bg-secondary`}>
            <X size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Back to map</span>
            <kbd className="text-xs text-muted-foreground max-sm:hidden">Esc</kbd>
          </button>
        </div>
      </div>

      <div
        className="pointer-events-none absolute right-3 z-10 bottom-[calc(var(--map-bottom-inset,0px)+3.5rem)]"
      >
        <div className="pointer-events-auto glass flex items-center gap-1 rounded-full border p-1 shadow-sm">
          <button
            type="button"
            onClick={() => sceneRef.current?.faceNorth()}
            aria-label="Compass. Turn to face north"
            title="Face north"
            className="grid size-8 place-items-center rounded-full transition-colors hover:bg-muted"
          >
            <svg ref={needleRef} viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <path d="M12 2.5 15.5 12h-7z" fill="#e5484d" />
              <path d="M12 21.5 8.5 12h7z" className="fill-muted-foreground" />
              <text x="12" y="9.4" textAnchor="middle" fontSize="5" fontWeight="700" fill="#fff">
                N
              </text>
            </svg>
          </button>
          <button
            type="button"
            onClick={() => sceneRef.current?.resetView()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors hover:bg-muted"
          >
            <Focus size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Reset view</span>
          </button>
        </div>
      </div>

      {loading && !error && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-10 -translate-x-1/2">
          <span className="glass inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow">
            <Loader2 className="size-3.5 animate-spin" />
            Loading the real city...{tiles > 0 && <span className="tabular-nums text-muted-foreground">{tiles} tiles</span>}
          </span>
        </div>
      )}

      {!hasPlot && !error && <NoPlotCard onClose={onClose} />}

      {hasPlot && !loading && !error && !hintSeen && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center px-3">
          <span className="glass rounded-full border px-3 py-1.5 text-xs shadow">Drag the white dots to reshape the plot</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div role="alert" className="max-w-md rounded-3xl border bg-card p-6 shadow-lg">
            <h2 className="text-lg font-semibold">Photoreal 3D could not load</h2>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2"
            >
              Back to the map
            </button>
          </div>
        </div>
      )}

      {/* Google's credit: the "Google Maps" mark plus the live data line, most frequent first. Always on screen. */}
      <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-start px-3 bottom-[calc(var(--map-bottom-inset,0px)+0.5rem)]">
        <p className="pointer-events-auto max-w-full rounded-md bg-white/85 px-2 py-0.5 text-[10.5px] leading-snug text-black">
          <span aria-label="Google Maps" className="mr-1.5 font-semibold">
            Google Maps
          </span>
          <span>{credits}</span>
          <span className="text-black/60"> · Plot, design and labels by Plotline</span>
        </p>
      </div>
    </div>
  );
}
