"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Box, MapPin, Smartphone, X } from "lucide-react";
import type { ModelViewerElement } from "@google/model-viewer";
import { encodeInput } from "@/lib/share";
import type { Design, Envelope, LngLat, PlotInput } from "@/lib/types";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        alt?: string;
        ar?: boolean;
        "ar-modes"?: string;
        "ar-scale"?: string;
        "camera-controls"?: boolean;
        "auto-rotate"?: boolean;
        "shadow-intensity"?: string;
        "camera-orbit"?: string;
      };
    }
  }
}

type Size = "tabletop" | "real";

// Camera, sensors and three.js load only when someone opens the on-site view.
const OnSiteAr = lazy(() => import("./OnSiteAr"));

interface Props {
  design: Design;
  /** The plot outline as drawn, lng/lat. */
  plotRing: LngLat[];
  /** The design's legal envelope, drawn see-through when given. */
  envelope?: Envelope;
  /**
   * The engine input behind this design. When given, the model is served from /api/ar
   * (a real URL, which Android Scene Viewer needs) and desktop shows a QR code for phones.
   */
  input?: PlotInput;
  className?: string;
}

/** Query param that opens the AR view of a design on load, used by the QR code. */
const AR_PARAM = "ar";
const noSubscribe = () => () => {};

/** "View in AR": a 3D viewer on desktop, and a launch into AR on phones. */
export function ArButton({ design, plotRing, envelope, input, className }: Props) {
  // A phone that scanned the QR code lands with ?ar=<design id>: open straight into the viewer.
  // The server snapshot is empty, so hydration matches and the viewer opens right after.
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const fromLink = new URLSearchParams(search).get(AR_PARAM) === design.id;
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? fromLink;

  const close = useCallback(() => {
    setChoice(false);
    // Drop the param so a reload does not reopen the viewer.
    const url = new URL(window.location.href);
    if (url.searchParams.has(AR_PARAM)) {
      url.searchParams.delete(AR_PARAM);
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  const disabled = design.floors.length === 0 || plotRing.length < 3;
  return (
    <>
      <button
        type="button"
        onClick={() => setChoice(true)}
        disabled={disabled}
        className={
          className ??
          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
        }
      >
        <Box className="size-4" aria-hidden="true" />
        View in AR
      </button>
      <AnimatePresence>
        {open && (
          <ArModal design={design} plotRing={plotRing} envelope={envelope} input={input} onClose={close} />
        )}
      </AnimatePresence>
    </>
  );
}

function ArModal({ design, plotRing, envelope, input, onClose }: Omit<Props, "className"> & { onClose: () => void }) {
  const reduce = useReducedMotion();
  const [size, setSize] = useState<Size>("tabletop");
  const [showEnvelope, setShowEnvelope] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canAr, setCanAr] = useState<boolean | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  // Set when the served model fails to load; the model is then built in the browser instead.
  const [remoteFailed, setRemoteFailed] = useState(false);
  const [onSite, setOnSite] = useState(false);

  const code = useMemo(() => (input ? encodeInput(input) : null), [input]);
  const remoteSrc = useMemo(() => {
    if (!code || remoteFailed) return null;
    const q = new URLSearchParams({ p: code, design: design.id, scale: size, env: showEnvelope ? "1" : "0" });
    return `${window.location.origin}/api/ar?${q}`;
  }, [code, remoteFailed, design.id, size, showEnvelope]);
  const src = remoteSrc ?? blobSrc;
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // model-viewer touches window and customElements, so load it only in the browser.
  useEffect(() => {
    let live = true;
    import("@google/model-viewer")
      .then(() => live && setViewerReady(true))
      .catch(() => live && setError("The 3D viewer did not load."));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (remoteSrc) return;
    let live = true;
    let url: string | null = null;
    import("@/lib/ar/model")
      .then(async ({ designGlbUrl, REAL_SCALE, roadEdgeOf, TABLETOP_SCALE }) => {
        url = await designGlbUrl(design, plotRing, {
          scale: size === "real" ? REAL_SCALE : TABLETOP_SCALE,
          envelope: showEnvelope ? envelope : undefined,
          buildingType: input?.buildingType,
          roadEdge: input ? roadEdgeOf(input.ring, input.roads) : undefined,
        });
        if (live) {
          setBlobSrc(url);
          setError(null);
        }
        else URL.revokeObjectURL(url);
      })
      .catch(() => live && setError("Could not build the 3D model."));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [remoteSrc, design, plotRing, envelope, size, showEnvelope, input]);

  // On a device without AR, offer a QR code that opens this design's AR view on a phone.
  useEffect(() => {
    if (canAr !== false || !code) return;
    let live = true;
    const url = new URL(window.location.href);
    url.searchParams.set("p", code);
    url.searchParams.set(AR_PARAM, design.id);
    import("qrcode")
      .then((QR) => QR.toDataURL(url.toString(), { margin: 1, width: 192 }))
      .then((data) => live && setQr(data))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [canAr, code, design.id]);

  // model-viewer decides whether this device can do AR once a model has loaded.
  const onViewer = useCallback((el: ModelViewerElement | null) => {
    if (!el) return;
    const check = () => setCanAr(el.canActivateAR);
    const failed = () => setRemoteFailed(true);
    el.addEventListener("load", check);
    el.addEventListener("error", failed);
    return () => {
      el.removeEventListener("load", check);
      el.removeEventListener("error", failed);
    };
  }, []);

  useEffect(() => {
    if (onSite) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onSite]);

  useEffect(() => {
    if (!onSite) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOnSite(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSite]);

  const heightLabel = size === "real" ? `${Math.round(design.heightM)} m tall` : `${Math.round(design.heightM * 5)} mm tall`;
  const sizeHelp =
    size === "real"
      ? "Real size places the building at full scale wherever you point. Best in an open space."
      : "Tabletop puts a 1:200 model on a table or the floor. Tap View in your space on a phone.";

  return (
    <>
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
        aria-label={`${design.name} in 3D and AR`}
        className="flex h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-xl sm:h-[min(80dvh,640px)] sm:rounded-2xl"
        initial={reduce ? false : { y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: 24, opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-base font-semibold">{design.name}</h2>
            <p className="text-xs text-muted-foreground">
              {design.floors.length} floors, {heightLabel}
            </p>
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
        </header>

        <div className="relative min-h-0 flex-1 bg-muted">
          {error ? (
            <p className="p-6 text-sm text-destructive">{error}</p>
          ) : viewerReady && src ? (
            <model-viewer
              ref={onViewer as unknown as React.Ref<HTMLElement>}
              src={src}
              alt={`3D model of ${design.name}`}
              ar
              ar-modes="webxr scene-viewer quick-look"
              ar-scale="fixed"
              camera-controls
              auto-rotate
              shadow-intensity="1"
              camera-orbit="35deg 65deg auto"
              style={{ width: "100%", height: "100%", backgroundColor: "transparent" }}
            >
              <button
                slot="ar-button"
                type="button"
                className="absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg"
              >
                <Box className="size-4" aria-hidden="true" />
                View in your space
              </button>
            </model-viewer>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Building the model…</p>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setOnSite(true)}
            className="flex w-full items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-left transition-colors hover:bg-primary/10"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <MapPin className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">See it on site</span>
              <span className="block text-xs text-muted-foreground">
                At the plot, point your phone camera at it to see the building where it would stand.
              </span>
            </span>
          </button>
          <div role="radiogroup" aria-label="Model size" className="inline-flex rounded-full bg-muted p-0.5 text-sm">
            {(
              [
                ["tabletop", "Tabletop 1:200"],
                ["real", "Real size"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={size === value}
                onClick={() => setSize(value)}
                className={`rounded-full px-3 py-1 transition-colors ${
                  size === value ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="w-full text-xs text-muted-foreground">{sizeHelp}</p>
          {envelope?.available && (
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={showEnvelope}
                onChange={(e) => setShowEnvelope(e.target.checked)}
                className="accent-primary"
              />
              Show envelope
            </label>
          )}
          {canAr === false &&
            (qr ? (
              <div className="flex w-full items-center gap-3 text-xs text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, not an asset */}
                <img src={qr} alt="QR code that opens this design in AR on a phone" width={128} height={128} className="rounded-md" />
                <p>Scan with your phone to place this building on a table or on the site in AR.</p>
              </div>
            ) : (
              <p className="flex w-full items-center gap-2 text-xs text-muted-foreground">
                <Smartphone className="size-4 shrink-0" aria-hidden="true" />
                AR works on phones. Open this page on your phone to place the building on a table or on the site.
              </p>
            ))}
        </footer>
      </motion.div>
    </motion.div>
    <AnimatePresence>
      {onSite && (
        <Suspense fallback={null}>
          <OnSiteAr
            design={design}
            plotRing={plotRing}
            envelope={showEnvelope ? envelope : undefined}
            input={input}
            onClose={() => setOnSite(false)}
          />
        </Suspense>
      )}
    </AnimatePresence>
    </>
  );
}
