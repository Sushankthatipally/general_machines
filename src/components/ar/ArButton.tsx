"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Box, Smartphone, X } from "lucide-react";
import type { ModelViewerElement } from "@google/model-viewer";
import type { Design, Envelope, LngLat } from "@/lib/types";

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

interface Props {
  design: Design;
  /** The plot outline as drawn, lng/lat. */
  plotRing: LngLat[];
  /** The design's legal envelope, drawn see-through when given. */
  envelope?: Envelope;
  className?: string;
}

/** "View in AR": a 3D viewer on desktop, and a launch into AR on phones. */
export function ArButton({ design, plotRing, envelope, className }: Props) {
  const [open, setOpen] = useState(false);
  const disabled = design.floors.length === 0 || plotRing.length < 3;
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
        <Box className="size-4" aria-hidden="true" />
        View in AR
      </button>
      <AnimatePresence>
        {open && <ArModal design={design} plotRing={plotRing} envelope={envelope} onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  );
}

function ArModal({ design, plotRing, envelope, onClose }: Omit<Props, "className"> & { onClose: () => void }) {
  const reduce = useReducedMotion();
  const [size, setSize] = useState<Size>("tabletop");
  const [showEnvelope, setShowEnvelope] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canAr, setCanAr] = useState<boolean | null>(null);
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
    let live = true;
    let url: string | null = null;
    import("@/lib/ar/model")
      .then(async ({ designGlbUrl, REAL_SCALE, TABLETOP_SCALE }) => {
        url = await designGlbUrl(design, plotRing, {
          scale: size === "real" ? REAL_SCALE : TABLETOP_SCALE,
          envelope: showEnvelope ? envelope : undefined,
        });
        if (live) setSrc(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => live && setError("Could not build the 3D model."));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [design, plotRing, envelope, size, showEnvelope]);

  // model-viewer decides whether this device can do AR once a model has loaded.
  const onViewer = useCallback((el: ModelViewerElement | null) => {
    if (!el) return;
    const check = () => setCanAr(el.canActivateAR);
    el.addEventListener("load", check);
    return () => el.removeEventListener("load", check);
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const heightLabel = size === "real" ? `${Math.round(design.heightM)} m tall` : `${Math.round(design.heightM * 5)} mm tall`;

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

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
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
          {canAr === false && (
            <p className="flex w-full items-center gap-2 text-xs text-muted-foreground">
              <Smartphone className="size-4 shrink-0" aria-hidden="true" />
              AR works on phones. Open this page on your phone to place the building on a table or on the site.
            </p>
          )}
        </footer>
      </motion.div>
    </motion.div>
  );
}
