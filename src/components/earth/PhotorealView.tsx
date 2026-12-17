"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Focus, Loader2, X } from "lucide-react";
import { useFeasibility } from "../use-feasibility";
import { googleMapsKey } from "@/lib/earth/key";
import { earthOrigin } from "@/lib/earth/placement";
import type { EarthScene } from "@/lib/earth/scene";
import type { Design, Envelope, LngLat } from "@/lib/types";

const btn =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 disabled:opacity-50";
const NUDGE_STEP_M = 0.5;

/**
 * Full-screen Photoreal 3D view: Google Photorealistic 3D Tiles around the plot, with our
 * plot, selected design and (optionally) the legal envelope on top. It replaces the map
 * while open, since Google tiles may not share a view with a non-Google map.
 */
export function PhotorealView({ onClose }: { onClose: () => void }) {
  const apiKey = googleMapsKey();
  const { input, lastGood, selectedDesign } = useFeasibility();
  const ring = input?.ring ?? [];
  const roadEdges = useMemo(() => (input?.roads ?? []).map((r) => r.edgeIndex), [input]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photoreal 3D"
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
    >
      {!apiKey ? (
        <Message title="Photoreal 3D needs a Google Maps key" onClose={onClose}>
          This view shows Google&apos;s photoreal 3D city around your plot. It turns on once the site has a Google Maps
          key. The map view and everything else work without it.
        </Message>
      ) : ring.length < 3 ? (
        <Message title="Draw a plot first" onClose={onClose}>
          Photoreal 3D shows your plot and design in Google&apos;s 3D city. Draw a plot or load the sample, then open it
          again.
        </Message>
      ) : (
        <EarthCanvas
          apiKey={apiKey}
          ring={ring}
          design={selectedDesign}
          envelope={selectedDesign && lastGood ? lastGood.envelopes[selectedDesign.regime] : undefined}
          roadEdges={roadEdges}
          onClose={onClose}
        />
      )}
    </div>
  );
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

interface CanvasProps {
  apiKey: string;
  ring: LngLat[];
  design: Design | null;
  envelope?: Envelope;
  roadEdges: number[];
  onClose: () => void;
}

function EarthCanvas({ apiKey, ring, design, envelope, roadEdges, onClose }: CanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<EarthScene | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [credits, setCredits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showEnvelope, setShowEnvelope] = useState(false);
  const [nudge, setNudge] = useState(0);

  // The tiles are centred on the plot, so a new plot centre needs a new scene.
  const origin = earthOrigin(ring);
  const originKey = `${origin.lng.toFixed(7)},${origin.lat.toFixed(7)}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: EarthScene | null = null;
    // Loaded on open, so the tiles library never ships with the map page.
    import("@/lib/earth/scene").then(({ EarthScene }) => {
      if (cancelled) return;
      scene = new EarthScene(host, apiKey, earthOrigin(ring), {
        onAttributions: setCredits,
        onError: setError,
        onLoading: setLoading,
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
    // The ring is read through originKey; a vertex drag that keeps the centre reuses the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, originKey]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setOverlay({ ring, design, envelope: showEnvelope ? envelope : undefined, roadEdges });
  }, [ready, ring, design, envelope, showEnvelope, roadEdges]);

  useEffect(() => {
    if (ready) sceneRef.current?.setNudge(nudge);
  }, [ready, nudge]);

  return (
    <div className="relative flex-1 overflow-hidden">
      <div ref={hostRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto glass flex flex-wrap items-center gap-1 rounded-[1.4rem] border p-1.5 shadow-lg shadow-black/5">
          <span className="px-3 text-sm font-semibold">Photoreal 3D</span>
          {design && <span className="px-2 text-sm text-muted-foreground">{design.name}</span>}
          <button
            type="button"
            className={btn}
            aria-pressed={showEnvelope}
            onClick={() => setShowEnvelope((v) => !v)}
            disabled={!envelope?.available}
          >
            {showEnvelope ? "Hide envelope" : "Show envelope"}
          </button>
          <span className="flex items-center gap-0.5" role="group" aria-label="Model height">
            <button type="button" className={btn} aria-label="Lower the model" onClick={() => setNudge((n) => n - NUDGE_STEP_M)}>
              <ArrowDown className="size-4" />
            </button>
            <span className="min-w-14 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {nudge === 0 ? "on ground" : `${nudge > 0 ? "+" : ""}${nudge.toFixed(1)} m`}
            </span>
            <button type="button" className={btn} aria-label="Raise the model" onClick={() => setNudge((n) => n + NUDGE_STEP_M)}>
              <ArrowUp className="size-4" />
            </button>
          </span>
          <button type="button" className={btn} onClick={() => sceneRef.current?.resetView()}>
            <Focus className="size-4" />
            Reset view
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Photoreal 3D"
          className="pointer-events-auto glass inline-flex size-11 items-center justify-center rounded-full border shadow-lg shadow-black/5"
        >
          <X className="size-5" />
        </button>
      </div>

      {loading && !error && (
        <div className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2">
          <span className="glass inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow">
            <Loader2 className="size-3.5 animate-spin" />
            Loading 3D tiles
          </span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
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

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-1 p-3 text-[11px] leading-tight">
        <p className="glass rounded-full border px-2.5 py-1 text-muted-foreground">
          Drag to move. Right-drag or two fingers to turn. Scroll or pinch to zoom.
        </p>
        <p className="glass rounded-full border px-2.5 py-1 text-muted-foreground">
          Plot, design and envelope drawn by Plotline. 3D city by Google.
        </p>
        {/* Google's credit: logo text plus the live, most-frequent-first data line. Always on screen. */}
        <p className="pointer-events-auto rounded-md bg-white/85 px-2 py-1 text-black">
          <span aria-label="Google Maps" className="mr-2 font-semibold">
            Google Maps
          </span>
          <span>{credits}</span>
        </p>
      </div>
    </div>
  );
}
