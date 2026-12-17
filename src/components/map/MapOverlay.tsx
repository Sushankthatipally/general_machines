"use client";

import { toast } from "sonner";
import { useStore, type MapView, type RoadEdgeDraft } from "@/lib/store";
import { useTheme } from "next-themes";
import type { LngLat } from "@/lib/types";
import { COLORS } from "./layers";
import type { HoverInfo } from "./PlotMap";
import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Focus, Globe, Keyboard, Layers as LayersLucide, Link2, Orbit } from "lucide-react";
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
  s.setMode("editing");
  s.requestCamera("reset");
  toast.success("Sample plot loaded", { description: "45 x 40 m on Nakhon Chai Si Road, zone ย.8." });
}

async function copyLink() {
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
  if (mode !== "editing") return null;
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
  const [help, setHelp] = useState(false);
  const seg = "relative inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors";
  return (
    <div className="pointer-events-auto relative flex flex-col items-end gap-2">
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
                <span className="relative">{label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setOrbit(!orbit)}
          aria-pressed={orbit}
          title="Drag to circle and tilt around your plot"
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors ${
            orbit ? "bg-primary text-primary-foreground" : "hover:bg-muted"
          }`}
        >
          <Orbit size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Orbit</span>
        </button>
        <button
          type="button"
          onClick={() => requestCamera("reset")}
          aria-label="Fit plot"
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors hover:bg-muted"
        >
          <Focus size={16} aria-hidden="true" /> <span className="max-sm:sr-only">Fit plot</span>
        </button>
        <button
          type="button"
          onClick={() => setHelp(!help)}
          aria-expanded={help}
          aria-label="How to move the camera"
          className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Keyboard size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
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

function ViewSwitcher() {
  const mapView = useStore((s) => s.mapView);
  const setMapView = useStore((s) => s.setMapView);
  const { resolvedTheme } = useTheme();
  // The theme is only known in the browser, so the server renders no selection and the client fills it in.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  // "auto" shows as whichever of Map or Dark the theme picked.
  const current = !mounted ? null : mapView === "auto" ? (resolvedTheme === "dark" ? "dark" : "map") : mapView;
  return (
    <div role="radiogroup" aria-label="Map view" className="mb-3 grid grid-cols-3 rounded-full bg-muted p-0.5">
      {VIEWS.map((v) => {
        const on = current === v.id;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setMapView(v.id)}
            className={`relative rounded-full px-2 py-1 text-xs transition-colors ${on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {on && (
              <motion.span
                layoutId="map-view"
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

export function Legend() {
  const layers = useStore((s) => s.layers);
  const setLayer = useStore((s) => s.setLayer);
  const disabled = useStore((s) => s.disabledRules.length > 0);
  const setPhotoreal = useStore((s) => s.setPhotoreal);
  return (
    <div className="pointer-events-auto glass w-60 rounded-2xl border p-3 text-xs shadow-sm">
      <ViewSwitcher />
      <button
        type="button"
        onClick={() => setPhotoreal(true)}
        className="mb-3 -mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
      >
        <Globe size={14} aria-hidden="true" /> Photoreal 3D
      </button>
      <p className="mb-2 flex items-center gap-1.5 font-medium text-foreground">
        <LayersIcon /> On the map
      </p>
      <ul className="space-y-1.5 text-muted-foreground">
        <li className="flex items-center gap-2">
          <Swatch color="var(--map-design)" /> Selected design
        </li>
        <li className="flex items-center gap-2">
          <Swatch color="var(--map-envelope)" opacity={0.45} /> Legal envelope
        </li>
        {disabled && (
          <li className="flex items-center gap-2">
            <Swatch color={COLORS.envelopeFull} opacity={0.5} /> Envelope with every rule on
          </li>
        )}
        <li className="flex items-center gap-2">
          <Swatch color={COLORS.road} line /> Road edge
        </li>
        <li className="flex items-center gap-2">
          <Swatch color="var(--bld-mapped)" /> Building, mapped height
        </li>
        <li className="flex items-center gap-2">
          <Swatch color="var(--bld-estimated)" /> Building, estimated height
        </li>
        {layers.transit && (
          <li className="flex items-center gap-2">
            <Swatch color="#7c5cff" line /> Rail line, 500 m from a station
          </li>
        )}
      </ul>
      <div className="mt-3 space-y-1.5 border-t pt-2.5">
        <Toggle label="Show envelope" on={layers.envelope} onChange={(v) => setLayer("envelope", v)} />
        <Toggle label="Show neighbours" on={layers.neighbours} onChange={(v) => setLayer("neighbours", v)} />
        <Toggle label="Show transit" on={layers.transit} onChange={(v) => setLayer("transit", v)} />
      </div>
    </div>
  );
}

/** On phones the legend lives behind a button so it does not cover the map. */
export function LayersButton() {
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto relative">
      <AnimatePresence>
        {open && (
          <motion.div {...rise} className="absolute bottom-full left-0 mb-2">
            <Legend />
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Map layers and view"
        className="glass grid size-10 place-items-center rounded-full border shadow-sm"
      >
        <LayersLucide size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 text-foreground">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-primary" : "bg-input"}`}
      >
        <span className={`absolute top-0.5 left-0 size-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`} />
      </button>
    </label>
  );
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
