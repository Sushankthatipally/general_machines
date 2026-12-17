"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Download, Sparkles, X } from "lucide-react";
import {
  captureNextFrame,
  captureSnapshot,
  findCityCanvas,
  findMapCanvas,
  type CapturedView,
  type StreetCapture,
} from "@/lib/render/capture";
import { renderFacts } from "@/lib/render/facts";
import type { RenderSource } from "@/lib/render/request";
import { encodeInput } from "@/lib/share";
import { useStore } from "@/lib/store";
import { useFeasibility } from "../use-feasibility";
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

/** What a source gives: the image to send (and for Street View its mask), or why there is none. */
type Capture =
  /** credit: who the source image belongs to, kept on screen with it and with the AI preview. */
  | { status: "ok"; photo: CapturedView; mask?: CapturedView; credit: string }
  | { status: "busy" }
  | { status: "none"; message: string };

/** Credits for the views read from canvases; Street View brings its own with the photo. */
const CREDITS = { city: "Google Maps 3D", map: "Map data © OpenStreetMap contributors" } as const;

type Tab = "street" | "ai";

const TABS: [Tab, string][] = [
  ["street", "Street"],
  ["ai", "AI render"],
];

const SOURCES: [RenderSource, string][] = [
  ["street", "Street View"],
  ["city", "Real city 3D"],
  ["map", "Map 3D"],
];

function errorMessage(code: string, retryAfterS?: number): string {
  switch (code) {
    case "rate-limited": {
      const min = Math.max(1, Math.ceil((retryAfterS ?? 600) / 60));
      return `You have used the 3 renders allowed per 10 minutes. Try again in about ${min} min.`;
    }
    case "no-image":
      return "The model did not return an image this time. Try again.";
    case "bad-image":
      return "The view could not be read. Wait for it to load and try again.";
    default:
      return "The render did not work. Try again in a moment.";
  }
}

function streetCaptureMessage(error: unknown): string {
  return error instanceof Error && error.message === "design-off-screen"
    ? "The design is not in the Street View frame. Turn the view so the building is on screen, then try again."
    : "There is no Street View photo to use yet. Open the Street tab and wait for the photo to load, or pick another view.";
}

/**
 * "Real-life view": the design drawn into Google Street View from the road in front of the plot,
 * plus an AI render that makes the design real inside the view the user picks.
 */
export function RenderButton({ design: picked, input, className }: Props) {
  const [open, setOpen] = useState(false);
  // The legal-limit reference is a massing, not a building: the real-life view shows the last real
  // design the user picked (or the first design) instead.
  const { result, lastGood } = useFeasibility();
  const realDesignId = useStore((s) => s.realDesignId);
  const shown = result?.ok ? result : lastGood;
  const design = picked.isReference ? (shown?.designs.find((d) => d.id === realDesignId) ?? shown?.designs[0] ?? picked) : picked;
  const disabled = !input || design.floors.length === 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={
          className ??
          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
        }
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Real-life view
      </button>
      <AnimatePresence>{open && input && <RenderModal design={design} input={input} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

function RenderModal({ design, input, onClose }: { design: Design; input: PlotInput; onClose: () => void }) {
  const reduce = useReducedMotion();
  const photoreal = useStore((s) => s.photoreal);
  const [tab, setTab] = useState<Tab>("street");
  const [source, setSource] = useState<RenderSource>("street");
  const [captures, setCaptures] = useState<Partial<Record<RenderSource, Capture>>>({});
  const [shots, setShots] = useState<Partial<Record<RenderSource, Shot>>>({});
  const code = useMemo(() => encodeInput(input), [input]);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const streetCapture = useRef<(() => StreetCapture & { credit: string }) | null>(null);

  const setCapture = useCallback((s: RenderSource, c: Capture) => setCaptures((all) => ({ ...all, [s]: c })), []);

  /** Street View can only be read while its tab is on screen, so it is read when leaving that tab. */
  const takeStreet = useCallback((): Capture => {
    let c: Capture;
    try {
      if (!streetCapture.current) throw new Error("not-ready");
      const { photo, mask, credit } = streetCapture.current();
      c = { status: "ok", photo, mask, credit };
    } catch (e) {
      c = { status: "none", message: streetCaptureMessage(e) };
    }
    setCapture("street", c);
    return c;
  }, [setCapture]);

  /** The map and the city are read fresh whenever their source is picked. */
  const takeView = useCallback(
    async (s: "city" | "map") => {
      if (s === "city" && !useStore.getState().photoreal) {
        setCapture(s, { status: "none", message: "Real city 3D is not open. Open it, let the city load, then come back here." });
        return;
      }
      const canvas = s === "city" ? findCityCanvas() : findMapCanvas();
      setCapture(s, { status: "busy" });
      try {
        if (!canvas) throw new Error("no-canvas");
        const photo = s === "city" ? await captureNextFrame(canvas) : captureSnapshot(canvas);
        setCapture(s, { status: "ok", photo, credit: CREDITS[s] });
      } catch {
        setCapture(s, {
          status: "none",
          message:
            s === "city"
              ? "The city view could not be read. Wait for the city to load and try again."
              : "The map could not be read. Turn the map to 3D, wait for it to load and try again.",
        });
      }
    },
    [setCapture],
  );

  // A request is not cancelled when the modal closes: the call is already paid for, and the result is dropped.
  const render = useCallback(
    async (s: RenderSource, c: Capture | undefined) => {
      if (c?.status !== "ok") return;
      setShots((all) => ({ ...all, [s]: { status: "loading" } }));
      let next: Shot;
      try {
        const res = await fetch("/api/render", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, designId: design.id, source: s, image: c.photo.dataUrl, mask: c.mask?.dataUrl }),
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
      setShots((all) => ({ ...all, [s]: next }));
    },
    [code, design.id],
  );

  const pickSource = (s: RenderSource) => {
    setSource(s);
    if (s !== "street" && shots[s]?.status !== "loading") void takeView(s);
  };

  const goTo = (next: Tab) => {
    if (next === tab) return;
    if (next === "ai") {
      takeStreet();
      if (source !== "street" && shots[source]?.status !== "loading") void takeView(source);
    }
    setTab(next);
  };

  // The Street tab's button: read the view on screen, then render it straight away.
  const makeStreetReal = () => {
    const c = takeStreet();
    setSource("street");
    setTab("ai");
    void render("street", c);
  };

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

  const capture = captures[source];
  const shot = shots[source];
  const ext = shot?.status === "done" && shot.image.startsWith("data:image/jpeg") ? "jpg" : "png";
  // After "unavailable" another try would only be refused again.
  const canRender = capture?.status === "ok" && shot?.status !== "loading" && shot?.status !== "unavailable";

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
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col lg:max-w-5xl overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-xl sm:rounded-2xl"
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
            <Segmented label="View" options={TABS} value={tab} onChange={goTo} />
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

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {tab === "ai" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
            <Segmented label="Make real from" options={SOURCES} value={source} onChange={pickSource} />
            <button
              type="button"
              onClick={() => void render(source, capture)}
              disabled={!canRender}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-50"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Make it real (AI)
            </button>
          </div>
        )}

        <div className="relative min-h-0 flex-1 overflow-auto bg-muted">
          {/* Kept mounted while the AI tab shows, so coming back reuses the same Street View session. */}
          <div className={tab === "street" ? undefined : "hidden"}>
            <StreetView
              ring={input.ring}
              roads={input.roads}
              design={design}
              buildingType={input.buildingType}
              onOpenCity={openCity}
              captureRef={streetCapture}
              onMakeReal={makeStreetReal}
            />
          </div>
          {tab === "street" ? null : !capture || capture.status === "busy" ? (
            <p role="status" className="p-6 text-sm text-muted-foreground">
              Reading the view...
            </p>
          ) : capture.status === "none" ? (
            <div className="space-y-3 p-6">
              <p className="text-sm">{capture.message}</p>
              {source === "street" ? (
                <SmallButton onClick={() => goTo("street")}>Go to Street View</SmallButton>
              ) : source === "city" && !photoreal ? (
                <SmallButton onClick={openCity}>Open Real city 3D</SmallButton>
              ) : (
                <SmallButton onClick={() => void takeView(source as "city" | "map")}>Try again</SmallButton>
              )}
            </div>
          ) : shot?.status === "done" ? (
            <Compare
              key={source}
              before={capture.photo}
              after={shot.image}
              credit={capture.credit}
              label={design.name}
              onError={() => setShots((s) => ({ ...s, [source]: { status: "error", message: "The image did not load. Try again." } }))}
            />
          ) : (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a captured data URL, not an asset */}
              <img src={capture.photo.dataUrl} alt="The view that will be made real" className={`block max-h-[56dvh] w-full bg-black object-contain ${shot ? "opacity-70" : ""}`} />
              <Credit text={capture.credit} className="left-2 top-2" />
              {!shot ? (
                <p className="absolute inset-x-0 bottom-0 bg-card/95 px-4 py-3 text-xs text-muted-foreground">
                  {source === "street"
                    ? "The magenta line marks the building the AI will make real. The rest of the photo stays as it is."
                    : "The AI turns the plain model into a real building in this view."}
                </p>
              ) : shot.status === "unavailable" ? (
                <div role="status" className="absolute inset-x-0 bottom-0 bg-card/95 px-4 py-3">
                  <p className="text-sm font-medium">AI render unavailable right now: the image service needs credit.</p>
                  <p className="text-xs text-muted-foreground">Street View, the 3D views, the checks and AR still work.</p>
                </div>
              ) : shot.status === "error" ? (
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 bg-card/95 px-4 py-3">
                  <p role="alert" className="text-sm text-destructive">
                    {shot.message}
                  </p>
                  <SmallButton onClick={() => void render(source, capture)}>Try again</SmallButton>
                </div>
              ) : (
                <Rendering key={source} reduce={!!reduce} />
              )}
            </div>
          )}
        </div>
        </div>
        <Facts design={design} input={input} />
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {tab === "street"
              ? "Google Street View with your design drawn in. Position is approximate (about 1 to 3 m)."
              : `AI preview, concept only: an imagined look for ${design.name}, not an exact design.`}
          </p>
          {tab === "ai" && shot?.status === "done" && (
            <a
              href={shot.image}
              download={`plotline-${design.id}-${source}.${ext}`}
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

/** The source image's credit, always on screen with it. */
function Credit({ text, className }: { text: string; className: string }) {
  return <span className={`pointer-events-none absolute max-w-[70%] truncate rounded bg-black/55 px-2 py-0.5 text-[11px] text-white ${className}`}>{text}</span>;
}

/** The live plot figures beside the picture: below it on phones, to its right on wide screens. */
function Facts({ design, input }: { design: Design; input: PlotInput }) {
  return (
    <aside aria-label="This design" className="shrink-0 border-t border-border px-4 py-3 lg:w-60 lg:border-t-0 lg:border-l lg:py-4">
      <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase max-lg:sr-only">This design</h3>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm lg:grid-cols-1">
        {renderFacts(design, input).map((f) => (
          <div key={f.label} className={f.label.startsWith("Road") ? "col-span-3 lg:col-span-1" : undefined}>
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="font-medium tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full bg-muted p-0.5 text-sm">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`whitespace-nowrap rounded-full px-3 py-1 transition-colors ${
            value === v ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full border border-border bg-card px-3 py-1 text-sm font-medium hover:bg-accent">
      {children}
    </button>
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
 * Drag to compare: the captured view on the left of the handle, the render on the right.
 * The frame takes the snapshot's proportions, so it keeps its size even if the render fails to load.
 */
function Compare({
  before,
  after,
  label,
  credit,
  onError,
}: {
  before: CapturedView;
  after: string;
  label: string;
  credit: string;
  onError: () => void;
}) {
  const [pos, setPos] = useState(50);
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: `${before.width} / ${before.height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, not an asset */}
      <img src={after} alt={`AI preview, concept only, of ${label} on its site`} onError={onError} className="absolute inset-0 h-full w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element -- a captured data URL, not an asset */}
      <img
        src={before.dataUrl}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
      <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">Before</span>
      <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">AI preview, concept only</span>
      <Credit text={credit} className="left-2 top-9" />
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare the view with the AI render"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
