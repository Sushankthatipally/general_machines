"use client";

import { toast } from "sonner";
import { useStore, type RoadEdgeDraft } from "@/lib/store";
import type { LngLat } from "@/lib/types";
import { COLORS } from "./layers";
import type { HoverInfo } from "./PlotMap";
import { Link2 } from "lucide-react";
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
            Click to add corners. Click the first corner or double-click to finish.
          </p>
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
            <button type="button" className={`${btn} hover:bg-muted`} onClick={copyLink}>
              <Link2 size={16} aria-hidden="true" /> Copy link
            </button>
          )}
          {hasPlot && (
            <button type="button" className={`${btn} hover:bg-muted`} onClick={clearPlot}>
              <TrashIcon /> Clear plot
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
  return (
    <p className="pointer-events-none glass max-w-full rounded-2xl border px-3.5 py-1.5 text-center text-xs text-muted-foreground shadow-sm" role="status">
      {text}
    </p>
  );
}

export function CameraControls() {
  const requestCamera = useStore((s) => s.requestCamera);
  const item = "inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm transition-colors hover:bg-muted";
  return (
    <div className="pointer-events-auto glass flex items-center gap-1 rounded-full border p-1 shadow-sm">
      <button type="button" className={item} onClick={() => requestCamera("top")}>
        <TopViewIcon /> Top view
      </button>
      <button type="button" className={item} onClick={() => requestCamera("reset")}>
        <CubeIcon /> Reset camera
      </button>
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

export function Legend() {
  const layers = useStore((s) => s.layers);
  const setLayer = useStore((s) => s.setLayer);
  const disabled = useStore((s) => s.disabledRules.length > 0);
  return (
    <div className="pointer-events-auto glass w-56 rounded-2xl border p-3 text-xs shadow-sm">
      <p className="mb-2 flex items-center gap-1.5 font-medium text-foreground">
        <LayersIcon /> On the map
      </p>
      <ul className="space-y-1.5 text-muted-foreground">
        <li className="flex items-center gap-2">
          <Swatch color={COLORS.design} /> Selected design
        </li>
        <li className="flex items-center gap-2">
          <Swatch color={COLORS.envelope} opacity={0.45} /> Legal envelope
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
      </ul>
      <div className="mt-3 space-y-1.5 border-t pt-2.5">
        <Toggle label="Show envelope" on={layers.envelope} onChange={(v) => setLayer("envelope", v)} />
        <Toggle label="Show neighbours" on={layers.neighbours} onChange={(v) => setLayer("neighbours", v)} />
      </div>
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
      <p className="font-heading text-sm font-bold">{hover.heightM ? `${Math.round(hover.heightM)} m tall` : "Height unknown"}</p>
      <p className="text-muted-foreground">{hover.source}</p>
    </div>
  );
}
