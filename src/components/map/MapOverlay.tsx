"use client";

import { toast } from "sonner";
import { EDIT_TIPS_KEY, useStore, type Layers, type MapView, type RoadEdgeDraft } from "@/lib/store";
import { useTheme } from "next-themes";
import type { LngLat } from "@/lib/types";
import { COLORS } from "./layers";
import { useFeasibility } from "../use-feasibility";
import { SunControls } from "./SunControls";
import type { HoverInfo } from "./PlotMap";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Eye, EyeOff, Focus, Globe, Keyboard, Layers as LayersLucide, Link2, MapPin, MapPinOff, MoreHorizontal, Orbit, X } from "lucide-react";
import { EASE, rise } from "../motion";
import { CubeIcon, LayersIcon, PenIcon, SparkIcon, TopViewIcon, TrashIcon } from "../icons";

/**
 * A ready-made plot so a reviewer can see results in one click: 45 x 40 m on Nakhon Chai Si Road
 * (12.5 m right-of-way from its lane count), inside an official ย.8 area, among real buildings.
 */
export const SAMPLE_PLOT: LngLat[] = [
  [100.513674, 13.784391],
  [100.514036, 13.784191],
  [100.514219, 13.784503],
  [100.513858, 13.784703],
];
const SAMPLE_ROAD: RoadEdgeDraft = { edgeIndex: 0, widthM: 12.5, widthSource: "osm-lanes", roadName: "Nakhon Chai Si Road" };

export function loadSample() {
  const s = useStore.getState();
  s.setRing(SAMPLE_PLOT);
  s.setRoads([SAMPLE_ROAD]);
  s.markNewPlot();
  s.setMode("editing");
  s.requestCamera("reset");
  toast.success("Sample plot loaded", { description: "45 x 40 m on Nakhon Chai Si Road, zone ย.8." });
}

/** Copies the share link (the URL holds the plot, road, type and design). */
export async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast.success("Link copied", { description: "It opens this plot, road and design." });
  } catch {
    toast.error("Could not copy the link", { description: "Copy it from the address bar instead." });
  }
}

const btn =
  "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 disabled:opacity-50";

export function DrawToolbar() {
  const mode = useStore((s) => s.mode);
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const setMode = useStore((s) => s.setMode);
  const clearPlot = useStore((s) => s.clearPlot);

  return (
    <div className="pointer-events-auto glass flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-[1.4rem] border p-1.5 shadow-lg shadow-black/5">
      {mode === "drawing" ? (
        <>
          <p className="px-3 text-center text-sm text-muted-foreground" role="status">
            Tap or click to add corners. Click the first corner, double-click, or press Done.
          </p>
          <button
            type="button"
            className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90`}
            onClick={() => useStore.getState().requestFinish()}
          >
            <Check size={16} aria-hidden="true" /> Done
          </button>
          <button
            type="button"
            className={`${btn} bg-muted hover:bg-secondary`}
            onClick={() => {
              setMode(hasPlot ? "editing" : "idle");
              useStore.getState().requestCamera("reset");
            }}
          >
            Cancel <kbd className="text-xs text-muted-foreground">Esc</kbd>
          </button>
        </>
      ) : (
        <>
          <button type="button" className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90`} onClick={() => setMode("drawing")}>
            <PenIcon /> {hasPlot ? "Redraw plot" : "Draw your plot"}
          </button>
          {!hasPlot && (
            <button type="button" className={`${btn} hover:bg-muted`} onClick={loadSample}>
              <SparkIcon /> Try a sample plot
            </button>
          )}
          {hasPlot && (
            <button type="button" className={`${btn} hover:bg-muted max-sm:px-3`} onClick={copyLink} aria-label="Copy link">
              <Link2 size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Copy link</span>
            </button>
          )}
          {hasPlot && (
            <button type="button" className={`${btn} hover:bg-muted max-sm:px-3`} onClick={clearPlot} aria-label="Clear plot">
              <TrashIcon /> <span className="max-sm:sr-only">Clear plot</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function EditHint() {
  const mode = useStore((s) => s.mode);
  const hasRoad = useStore((s) => s.roads.length > 0);
  const selectedVertex = useStore((s) => s.selectedVertex);
  const pinMode = useStore((s) => s.pinMode);
  const editTips = useStore((s) => s.editTips);
  const mounted = useMounted();
  if (pinMode) {
    return (
      <p className="pointer-events-none glass max-w-full rounded-2xl border px-3.5 py-1.5 text-center text-xs text-muted-foreground shadow-sm" role="status">
        <span className="max-sm:hidden">Click the map to drop a pin. Esc cancels.</span>
        <span className="sm:hidden">Tap the map to drop a pin.</span>
      </p>
    );
  }
  if (mode !== "editing") return null;
  // The editing tips show until the first edit; "Editing tips" in the More menu brings them back.
  const tipsOff = editTips === "hide" || (editTips === "auto" && (!mounted || readFlag(EDIT_TIPS_KEY)));
  if (tipsOff && selectedVertex === null) return null;
  const text =
    selectedVertex !== null
      ? "Corner selected. Press Delete to remove it, or drag it to move."
      : hasRoad
        ? "Drag a corner to reshape. Click a midpoint to add a corner. Click an edge to mark or unmark a road."
        : "Click the edge that faces the road.";
  const short = selectedVertex !== null ? "Drag the corner to move it." : hasRoad ? "Drag corners. Tap an edge to mark a road." : "Tap the edge that faces the road.";
  return (
    <p className="pointer-events-none glass max-w-full rounded-2xl border px-3.5 py-1.5 text-center text-xs text-muted-foreground shadow-sm" role="status">
      <span className="max-sm:hidden">{text}</span>
      <span className="sm:hidden">{short}</span>
    </p>
  );
}

/**
 * Marks a spot on the map ("make a plot here"). Press, then click the map; right-click or a long
 * press on the map drops one directly. With a pin down, the same button removes it.
 */
export function PinButton() {
  const pin = useStore((s) => s.pin);
  const pinMode = useStore((s) => s.pinMode);
  const drawing = useStore((s) => s.mode === "drawing");
  const setPin = useStore((s) => s.setPin);
  const setPinMode = useStore((s) => s.setPinMode);
  const label = pin ? "Remove the pin" : pinMode ? "Cancel dropping a pin" : "Mark a location";
  return (
    <button
      type="button"
      disabled={drawing}
      onClick={() => (pin ? setPin(null) : setPinMode(!pinMode))}
      aria-pressed={pinMode || !!pin}
      aria-label={label}
      title={pin ? "Remove the pin" : "Mark a location: click here, then the map. Right-click or long-press the map works too."}
      className={`pointer-events-auto grid size-10 shrink-0 place-items-center rounded-full border shadow-sm transition-colors disabled:opacity-40 ${
        pinMode || pin ? "border-primary bg-primary text-primary-foreground" : "glass hover:bg-muted"
      }`}
    >
      {pin ? <MapPinOff size={18} aria-hidden="true" /> : <MapPin size={18} aria-hidden="true" />}
    </button>
  );
}

const CONTROL_HINTS: [string, string][] = [
  ["Orbit", "Turn Orbit on, then drag to circle and tilt around your plot. Scroll zooms toward it."],
  ["Mouse", "Right-drag or Ctrl + drag to turn and tilt. Shift + scroll turns, Option/Alt + scroll tilts."],
  ["Trackpad", "Pinch to zoom. In Safari, twist two fingers to turn."],
  ["Touch screen", "Pinch to zoom, twist to turn, drag two fingers up or down to tilt."],
  ["Keyboard (click the map first)", "Arrows pan, + and - zoom, Shift + arrows turn and tilt."],
  ["Face north", "Click the compass."],
];

export function CameraControls() {
  const requestCamera = useStore((s) => s.requestCamera);
  const is3D = useStore((s) => s.is3D);
  const orbit = useStore((s) => s.orbit);
  const setOrbit = useStore((s) => s.setOrbit);
  const setPhotoreal = useStore((s) => s.setPhotoreal);
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const setSunTime = useStore((s) => s.setSunTime);
  // The sun is worked out at the plot (its first corner is close enough), or central Bangkok without one.
  const sunAt = useStore((s) => (s.ring.length >= 3 ? s.ring[0] : undefined));
  const [help, setHelp] = useState(false);
  const mounted = useMounted();
  const [hintSeen, setHintSeen] = useState(false);
  // A one-time nudge toward the real-city view, the first time a plot is on the map.
  const showHint = mounted && hasPlot && !help && !hintSeen && !readFlag(CITY_HINT_KEY);
  const dismissHint = () => {
    setHintSeen(true);
    writeFlag(CITY_HINT_KEY);
  };
  const openCity = () => {
    dismissHint();
    setPhotoreal(true);
  };
  const seg = "relative inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors";
  return (
    <div className="pointer-events-auto relative flex flex-col items-end gap-2">
      <AnimatePresence>
        {showHint && (
          // On phones it sits higher and shorter, clear of the chat button and the zoom control.
          <motion.div
            {...rise}
            className="glass flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-xs shadow-lg max-sm:mr-11 max-sm:mb-12"
          >
            <button type="button" onClick={openCity} className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Globe size={14} aria-hidden="true" className="text-primary" />
              <span className="max-sm:hidden">See your building among the real city</span>
              <span className="sm:hidden">See it in the real city</span>
            </button>
            <button
              type="button"
              onClick={dismissHint}
              aria-label="Dismiss"
              className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {help && (
          <motion.div
            {...rise}
            role="dialog"
            aria-label="Camera controls"
            className="glass w-72 rounded-2xl border p-3 text-xs shadow-lg"
          >
            <ul className="space-y-1.5">
              {CONTROL_HINTS.map(([k, v]) => (
                <li key={k}>
                  <p className="font-medium text-foreground">{k}</p>
                  <p className="text-muted-foreground">{v}</p>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="glass flex items-center gap-1 rounded-full border p-1 shadow-sm">
        <div role="radiogroup" aria-label="Camera view" className="flex rounded-full bg-muted p-0.5">
          {(
            [
              ["3d", "3D", CubeIcon],
              ["top", "Top", TopViewIcon],
            ] as const
          ).map(([k, label, Icon]) => {
            const on = k === "3d" ? is3D : !is3D;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => requestCamera(k === "3d" ? "reset" : "top")}
                className={`${seg} ${on ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {on && (
                  <motion.span
                    layoutId="camera-view"
                    className="absolute inset-0 rounded-full bg-card shadow-sm"
                    transition={{ duration: 0.22, ease: EASE }}
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative" />
                <span className="relative max-sm:sr-only">{label}</span>
              </button>
            );
          })}
        </div>
        {orbit && (
          // While Orbit is on it shows in the bar, so it is easy to turn off.
          <button
            type="button"
            onClick={() => setOrbit(false)}
            aria-pressed
            title="Orbit is on: drag to circle around your plot. Click to turn it off."
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-sm text-primary-foreground"
          >
            <Orbit size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Orbit</span>
          </button>
        )}
        <button
          type="button"
          onClick={openCity}
          title="Your plot and design in Google's photoreal 3D city"
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-sm font-medium whitespace-nowrap text-primary transition-colors hover:bg-primary/15"
        >
          <Globe size={16} aria-hidden="true" /> Real city 3D
        </button>
        <SunControls onChange={setSunTime} at={sunAt} />
        <MoreMenu onHelp={() => setHelp(!help)} />
      </div>
    </div>
  );
}

/** Orbit, Fit plot and the help panels, behind one "More" button so the bar stays short. */
function MoreMenu({ onHelp }: { onHelp: () => void }) {
  const [open, setOpen] = useState(false);
  const orbit = useStore((s) => s.orbit);
  const setOrbit = useStore((s) => s.setOrbit);
  const requestCamera = useStore((s) => s.requestCamera);
  const showEditTips = useStore((s) => s.showEditTips);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const item = "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted";
  const run = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };
  return (
    <div ref={ref} className="relative">
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="More map controls"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.15, ease: EASE }}
            className="glass absolute right-0 bottom-full mb-2 w-56 rounded-2xl border p-1.5 shadow-lg"
          >
            <button type="button" role="menuitemcheckbox" aria-checked={orbit} onClick={run(() => setOrbit(!orbit))} className={item}>
              <Orbit size={16} aria-hidden="true" className="text-muted-foreground" />
              <span className="flex-1">Orbit around the plot</span>
              {orbit && <Check size={15} aria-hidden="true" className="text-primary" />}
            </button>
            <button type="button" role="menuitem" onClick={run(() => requestCamera("reset"))} className={item}>
              <Focus size={16} aria-hidden="true" className="text-muted-foreground" /> Fit the plot in view
            </button>
            <button type="button" role="menuitem" onClick={run(showEditTips)} className={item}>
              <PenIcon width={16} height={16} aria-hidden="true" className="text-muted-foreground" /> Editing tips
            </button>
            <button type="button" role="menuitem" onClick={run(onHelp)} className={item}>
              <Keyboard size={16} aria-hidden="true" className="text-muted-foreground" /> Camera controls
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More map controls"
        className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** A tiny facade: wall with two rows of windows, for the neighbouring buildings row. */
function FacadeSwatch() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="rounded-[3px]">
      <rect width="12" height="12" fill="#c9bfae" />
      <rect x="2" y="2.5" width="3" height="2.5" fill="#6b7280" />
      <rect x="7" y="2.5" width="3" height="2.5" fill="#6b7280" />
      <rect x="2" y="7" width="3" height="2.5" fill="#6b7280" />
      <rect x="7" y="7" width="3" height="2.5" fill="#6b7280" />
    </svg>
  );
}

function Swatch({ color, opacity = 1, line = false }: { color: string; opacity?: number; line?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={line ? "inline-block h-1 w-4 rounded-full" : "inline-block size-3 rounded-[4px] border border-black/10"}
      style={{ background: color, opacity }}
    />
  );
}

const VIEWS: { id: MapView; label: string }[] = [
  { id: "map", label: "Map" },
  { id: "dark", label: "Dark" },
  { id: "satellite", label: "Satellite" },
];

function ViewSwitcher({ compact = false }: { compact?: boolean }) {
  const mapView = useStore((s) => s.mapView);
  const setMapView = useStore((s) => s.setMapView);
  const { resolvedTheme } = useTheme();
  // The theme is only known in the browser, so the server renders no selection and the client fills it in.
  const mounted = useMounted();
  // "auto" shows as whichever of Map or Dark the theme picked.
  const current = !mounted ? null : mapView === "auto" ? (resolvedTheme === "dark" ? "dark" : "map") : mapView;
  return (
    <div
      role="radiogroup"
      aria-label="Map view"
      className={
        compact
          ? "pointer-events-auto glass grid h-10 grid-cols-3 items-center rounded-full border p-1 shadow-sm"
          : "mb-3 grid grid-cols-3 rounded-full bg-muted p-0.5"
      }
    >
      {VIEWS.map((v) => {
        const on = current === v.id;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setMapView(v.id)}
            className={`relative h-full rounded-full px-2.5 py-1 text-xs transition-colors ${on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {on && (
              <motion.span
                layoutId={compact ? "map-view-compact" : "map-view"}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-card shadow-sm"
                transition={{ duration: 0.22, ease: EASE }}
              />
            )}
            <span className="relative">{v.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** One legend row that also shows or hides its layer. */
function LayerRow({ layer, label, swatch }: { layer: keyof Layers | (keyof Layers)[]; label: string; swatch: React.ReactNode }) {
  // A row can switch several layers together (neighbouring buildings: mapped and estimated heights).
  const keys = Array.isArray(layer) ? layer : [layer];
  const on = useStore((s) => keys.every((k) => s.layers[k]));
  const setLayers = useStore((s) => s.setLayer);
  const setLayer = (_: unknown, v: boolean) => keys.forEach((k) => setLayers(k, v));
  const Icon = on ? Eye : EyeOff;
  return (
    <li>
      <button
        type="button"
        aria-pressed={on}
        onClick={() => setLayer(layer, !on)}
        title={on ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-left transition-colors hover:bg-muted"
      >
        <span className={`flex w-4 justify-center transition-opacity ${on ? "" : "opacity-35"}`}>{swatch}</span>
        <span className={`flex-1 transition-colors ${on ? "text-foreground" : "text-muted-foreground/70 line-through decoration-muted-foreground/40"}`}>
          {label}
        </span>
        <Icon
          size={14}
          aria-hidden="true"
          className={`shrink-0 transition-colors ${on ? "text-muted-foreground group-hover:text-foreground" : "text-muted-foreground/60"}`}
        />
      </button>
    </li>
  );
}

/** What is on the map; each row switches its layer. On phones it also holds the view switcher. */
export function Legend({ withViews = true }: { withViews?: boolean }) {
  const envelopeOn = useStore((s) => s.layers.envelope);
  const buildingsOn = useStore((s) => s.layers.mapped || s.layers.estimated);
  const heightTint = useStore((s) => s.layers.heightTint);
  const setLayer = useStore((s) => s.setLayer);
  const designOn = useStore((s) => s.layers.design);
  const { selectedDesign } = useFeasibility();
  const hasShops = !!selectedDesign?.floors.some((f) => f.use === "retail");
  const disabled = useStore((s) => s.disabledRules.length > 0);
  const setPhotoreal = useStore((s) => s.setPhotoreal);
  return (
    <div className="pointer-events-auto glass max-h-[min(60vh,420px)] w-56 overflow-y-auto rounded-2xl border p-2.5 text-xs shadow-sm">
      {withViews && <ViewSwitcher />}
      <button
        type="button"
        onClick={() => setPhotoreal(true)}
        className={`mb-2 inline-flex w-full items-center justify-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium transition-colors hover:bg-muted ${withViews ? "-mt-1" : ""}`}
      >
        <Globe size={14} aria-hidden="true" /> Photoreal 3D
      </button>
      <p className="mb-1 flex items-center gap-1.5 px-1.5 font-medium text-foreground">
        <LayersIcon /> On the map
      </p>
      <ul className="-mx-1.5 space-y-0.5">
        <LayerRow layer="design" label="Selected design" swatch={<Swatch color="var(--map-design)" />} />
        {hasShops && designOn && (
          <li className="flex items-center gap-2 py-0.5 pr-1.5 pl-3 text-muted-foreground">
            <span className="flex w-4 justify-center">
              <Swatch color="var(--map-retail)" />
            </span>
            Shop floors
          </li>
        )}
        <LayerRow layer="envelope" label="Legal envelope" swatch={<Swatch color="var(--map-envelope)" opacity={0.45} />} />
        {disabled && envelopeOn && (
          <li className="flex items-center gap-2 py-0.5 pr-1.5 pl-3 text-muted-foreground">
            <span className="flex w-4 justify-center">
              <Swatch color={COLORS.envelopeFull} opacity={0.5} />
            </span>
            Envelope with every rule on
          </li>
        )}
        <LayerRow layer="roads" label="Road edge" swatch={<Swatch color={COLORS.road} line />} />
        <LayerRow layer={["mapped", "estimated"]} label="Neighbouring buildings" swatch={<FacadeSwatch />} />
        {buildingsOn && (
          <li>
            <label className="flex cursor-pointer items-center gap-2 py-0.5 pr-1.5 pl-3 text-muted-foreground">
              <input
                type="checkbox"
                checked={heightTint}
                onChange={(e) => setLayer("heightTint", e.target.checked)}
                className="size-3.5 accent-[color:var(--primary)]"
              />
              Tint estimated heights
            </label>
          </li>
        )}
        <LayerRow layer="transit" label="Rail, 500 m from a station" swatch={<Swatch color="#7c5cff" line />} />
      </ul>
    </div>
  );
}

const LAYERS_OPEN_KEY = "plotline.layers-open";

/**
 * The legend behind a Layers button. On desktop the view switcher sits next to the button.
 * It starts open until a plot exists, then closed, and remembers what the user chose.
 */
export function LayersButton({ withViews = false }: { withViews?: boolean }) {
  const drawing = useStore((s) => s.mode === "drawing");
  const mounted = useMounted();
  const [chosen, setChosen] = useState<boolean | null>(null);
  // Closed for now by drawing or a click on the map; not saved, so the next visit opens as the user left it.
  const [dismissed, setDismissed] = useState(false);
  const stored = mounted && chosen === null ? readOpen() : chosen;
  const open = !dismissed && !drawing && (stored ?? false);
  // Starting to draw closes it until the user opens it again.
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.mode === "drawing" && prev.mode !== "drawing") setDismissed(true);
      }),
    [],
  );
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".maplibregl-canvas")) setDismissed(true);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  const toggle = () => {
    setDismissed(false);
    setChosen(!open);
    try {
      localStorage.setItem(LAYERS_OPEN_KEY, open ? "0" : "1");
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  };
  return (
    <div className="pointer-events-auto relative flex items-center gap-2">
      <AnimatePresence>
        {open && (
          <motion.div {...rise} className="absolute bottom-full left-0 mb-2" id="map-layers">
            <Legend />
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="map-layers"
        aria-label={withViews ? undefined : "Map layers and view"}
        className={`glass inline-flex h-10 items-center gap-1.5 rounded-full border shadow-sm transition-colors hover:bg-muted ${withViews ? "px-3.5 text-xs font-medium" : "w-10 justify-center"} ${open ? "text-primary" : ""}`}
      >
        <LayersLucide size={withViews ? 15 : 18} aria-hidden="true" />
        {withViews && "Layers"}
      </button>
    </div>
  );
}

const CITY_HINT_KEY = "plotline.city3d-hint-seen";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Private mode: the hint shows again next visit.
  }
}

function readOpen(): boolean | null {
  try {
    const v = localStorage.getItem(LAYERS_OPEN_KEY);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

export function BuildingTooltip({ hover }: { hover: HoverInfo | null }) {
  if (!hover) return null;
  return (
    <div
      className="pointer-events-none absolute z-20 rounded-xl border bg-card px-3 py-2 text-xs shadow-lg"
      style={{ left: hover.x + 14, top: hover.y + 14 }}
      role="tooltip"
    >
      <p className="font-heading text-sm font-bold">{hover.title}</p>
      <p className="text-muted-foreground">{hover.detail}</p>
    </div>
  );
}
