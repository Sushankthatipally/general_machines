"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Download, Sparkles, X } from "lucide-react";
import { captureSnapshot, findMapCanvas, type CapturedView } from "@/lib/render/capture";
import type { RenderView } from "@/lib/render/request";
import { encodeInput } from "@/lib/share";
import { useStore } from "@/lib/store";
import type { Design, PlotInput } from "@/lib/types";

const StreetView = dynamic(() => import("../street/StreetView").then((m) => m.StreetView), {
  ssr: false,
  loading: () => <div className="h-[min(68dvh,560px)] w-full animate-pulse bg-neutral-900" aria-label="Loading Street View" />,
});

interface Props {
  design: Design;
  /** The engine input behind this design; the server reruns the engine from it. */
  input?: PlotInput;
  className?: string;
}

type Shot =
  | { status: "loading" }
  | { status: "done"; image: string }
  /** No key, or the image service refused for billing or quota: nothing to retry. */
  | { status: "unavailable" }
  | { status: "error"; message: string };

type Tab = "street" | "ai";

const TABS: [Tab, string][] = [
  ["street", "Street"],
  ["ai", "AI render"],
];

/** The AI tab renders the aerial view; the Street tab shows the real street instead. */
const AI_VIEW: RenderView = "aerial";

function errorMessage(code: string, retryAfterS?: number): string {
  switch (code) {
    case "rate-limited": {
      const min = Math.max(1, Math.ceil((retryAfterS ?? 600) / 60));
      return `You have used the 3 renders allowed per 10 minutes. Try again in about ${min} min.`;
    }
    case "no-image":
      return "The model did not return an image this time. Try again.";
    case "bad-image":
      return "The 3D view could not be read. Turn the map to 3D, wait for it to load and try again.";
    default:
      return "The render did not work. Try again in a moment.";
  }
}

/**
 * "Real-life view": the design drawn into Google Street View from the road in front of the plot,
 * plus an AI concept image of the design on its site, made from the current 3D view.
 */
export function RenderButton({ design, input, className }: Props) {
  const [snapshot, setSnapshot] = useState<CapturedView | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const start = () => {
    setCaptureError(null);
    const canvas = findMapCanvas();
    try {
      if (!canvas) throw new Error("no-canvas");
      setSnapshot(captureSnapshot(canvas));
    } catch {
      setSnapshot(null);
      setCaptureError("The 3D view could not be captured. Turn the map to 3D, wait for it to load and try again.");
    }
    setOpen(true);
  };

  const disabled = !input || design.floors.length === 0;
  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={disabled}
        className={
          className ??
          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
        }
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Real-life view
      </button>
      <AnimatePresence>
        {open && input && (
          <RenderModal design={design} input={input} snapshot={snapshot} captureError={captureError} onClose={() => setOpen(false)} />
        )}
      </AnimatePresence>
    </>
  );
}

function RenderModal({
  design,
  input,
  snapshot,
  captureError,
  onClose,
}: {
  design: Design;
  input: PlotInput;
  snapshot: CapturedView | null;
  captureError: string | null;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<Tab>("street");
  const view = AI_VIEW;
  const [shots, setShots] = useState<Partial<Record<RenderView, Shot>>>({});
  const code = useMemo(() => encodeInput(input), [input]);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // Views already asked for. A ref, so a double effect run (React strict mode) never sends a second paid call.
  const requested = useRef(new Set<RenderView>());

  // A request is not cancelled when the modal closes: the call is already paid for, and the result is dropped.
  const render = useCallback(
    async (v: RenderView) => {
      if (!snapshot) return;
      requested.current.add(v);
      setShots((s) => ({ ...s, [v]: { status: "loading" } }));
      let next: Shot;
      try {
        const res = await fetch("/api/render", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, designId: design.id, view: v, image: snapshot.dataUrl }),
        });
        const body = (await res.json().catch(() => ({}))) as { image?: string; error?: string };
        next =
          res.ok && body.image
            ? { status: "done", image: body.image }
            : body.error === "unavailable"
              ? { status: "unavailable" }
              : { status: "error", message: errorMessage(body.error ?? "", Number(res.headers.get("Retry-After")) || undefined) };
      } catch {
        next = { status: "error", message: errorMessage("") };
      }
      setShots((s) => ({ ...s, [v]: next }));
    },
    [code, design.id, snapshot],
  );

  // One render the first time the AI tab opens; it is kept after that.
  useEffect(() => {
    if (tab === "ai" && !requested.current.has(view)) void render(view);
  }, [tab, view, render]);

  const openCity = useCallback(() => {
    onClose();
    useStore.getState().setPhotoreal(true);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shot = shots[view];
  const ext = shot?.status === "done" && shot.image.startsWith("data:image/jpeg") ? "jpg" : "png";

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.15 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`Real-life view of ${design.name}`}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-xl sm:rounded-2xl"
        initial={reduce ? false : { y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: 24, opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-base font-semibold">Real-life view</h2>
            <p className="truncate text-xs text-muted-foreground">
              {design.name}, {design.floors.length} floors, {Math.round(design.heightM)} m
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div role="radiogroup" aria-label="View" className="inline-flex rounded-full bg-muted p-0.5 text-sm">
              {TABS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={tab === value}
                  onClick={() => setTab(value)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 transition-colors ${
                    tab === value ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="relative min-h-0 flex-1 overflow-auto bg-muted">
          {/* Kept mounted while the AI tab shows, so coming back reuses the same Street View session. */}
          <div className={tab === "street" ? undefined : "hidden"}>
            <StreetView ring={input.ring} roads={input.roads} design={design} buildingType={input.buildingType} onOpenCity={openCity} />
          </div>
          {tab === "street" ? null : !snapshot ? (
            <p className="p-6 text-sm text-destructive">{captureError}</p>
          ) : shot?.status === "done" ? (
            <Compare
              key={view}
              before={snapshot}
              after={shot.image}
              label={design.name}
              onError={() => setShots((s) => ({ ...s, [view]: { status: "error", message: "The image did not load. Try again." } }))}
            />
          ) : (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a captured data URL, not an asset */}
              <img src={snapshot.dataUrl} alt="" className={`block w-full ${shot?.status === "loading" ? "opacity-80" : "opacity-60"}`} />
              {shot?.status === "unavailable" ? (
                <div role="status" className="absolute inset-x-0 bottom-0 bg-card/95 px-4 py-3">
                  <p className="text-sm font-medium">Concept render unavailable right now</p>
                  <p className="text-xs text-muted-foreground">The AI image service is paused. The 3D view, checks and AR still work.</p>
                </div>
              ) : shot?.status === "error" ? (
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 bg-card/95 px-4 py-3">
                  <p role="alert" className="text-sm text-destructive">
                    {shot.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => void render(view)}
                    className="rounded-full border border-border bg-card px-3 py-1 text-sm font-medium hover:bg-accent"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <Rendering key={view} reduce={!!reduce} />
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {tab === "street"
              ? "Google Street View with your design drawn in. Position is approximate (about 1 to 3 m)."
              : `AI concept image of ${design.name}, not an exact rendering.`}
          </p>
          {tab === "ai" && shot?.status === "done" && (
            <a
              href={shot.image}
              download={`plotline-${design.id}-${view}.${ext}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            >
              <Download className="size-4" aria-hidden="true" />
              Download
            </a>
          )}
        </footer>
      </motion.div>
    </motion.div>
  );
}

/** The shimmer and wait message over the snapshot while the image is made. */
function Rendering({ reduce }: { reduce: boolean }) {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.round((now - startedAt) / 1000));
  return (
    <div className="absolute inset-0 overflow-hidden" aria-live="polite">
      {!reduce && (
        <motion.div
          aria-hidden="true"
          className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
          initial={{ x: "-100%" }}
          animate={{ x: "250%" }}
          transition={{ duration: 1.6, ease: "easeInOut", repeat: Infinity }}
        />
      )}
      <div className="absolute inset-x-0 bottom-0 bg-card/95 px-4 py-3">
        <p className="text-sm font-medium">Rendering a concept image, about 10 to 20 s</p>
        <p className="text-xs text-muted-foreground">{secs} s</p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
            style={{ width: `${Math.min(95, (secs / 20) * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Drag to compare: the 3D view on the left of the handle, the render on the right.
 * The frame takes the snapshot's proportions, so it keeps its size even if the render fails to load.
 */
function Compare({ before, after, label, onError }: { before: CapturedView; after: string; label: string; onError: () => void }) {
  const [pos, setPos] = useState(50);
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: `${before.width} / ${before.height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, not an asset */}
      <img src={after} alt={`AI concept image of ${label} on its site`} onError={onError} className="absolute inset-0 h-full w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element -- a captured data URL, not an asset */}
      <img
        src={before.dataUrl}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
      <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">3D view</span>
      <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">AI render</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare the 3D view with the AI render"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
