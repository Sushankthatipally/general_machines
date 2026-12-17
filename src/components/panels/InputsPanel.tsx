"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import { Building, Moon, Sun } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Assumptions } from "@/lib/types";
import { ChevronIcon, LogoMark, PenIcon, SparkIcon } from "../icons";
import { centroid, ringAreaSqm, zoneStatus } from "../map/geo";
import { loadSample } from "../map/MapOverlay";
import { FindLand } from "./FindLand";
import { useFeasibility } from "../use-feasibility";
import { RoadEdges } from "./RoadEdges";
import { TypePicker } from "./TypePicker";
import { AreaUnitSwitch, LanguageSwitch } from "@/lib/i18n/LanguageSwitch";
import { Notice, fmt } from "./ui";
import { AnimatedValue } from "../motion";

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Switch between light and dark"
      className="ml-auto grid size-9 place-items-center rounded-full border bg-card text-muted-foreground transition-colors hover:text-foreground"
    >
      <Sun size={16} className="hidden dark:block" aria-hidden="true" />
      <Moon size={16} className="dark:hidden" aria-hidden="true" />
    </button>
  );
}

/** A numbered step: the left panel reads top to bottom as plot, building type, assumptions. */
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  const id = `step-${n}-h`;
  return (
    <section aria-labelledby={id} className="space-y-2.5">
      <h2 id={id} className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-primary/12 text-[11px] font-bold text-primary tabular-nums">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The plot's area. While a corner is dragged the rest of the panel holds the last result, but this
 * line follows the live ring (cheap: one small component re-renders per move).
 */
function PlotArea({ area }: { area: number }) {
  const liveArea = useStore((s) => (s.draggingCorner && s.ring.length >= 3 ? ringAreaSqm(s.ring) : null));
  const a = liveArea ?? area;
  return (
    <p className="font-heading text-lg font-bold tabular-nums">
      <AnimatedValue value={fmt(a)} /> sqm <span className="font-sans text-sm font-normal text-muted-foreground">({(a / 1600).toFixed(2)} rai)</span>
    </p>
  );
}

function PlotSummary() {
  const zone = useStore((s) => s.zone);
  const site = useStore((s) => s.site);
  const showExisting = useStore((s) => s.layers.existing);
  const setLayer = useStore((s) => s.setLayer);
  const setMode = useStore((s) => s.setMode);
  const mapCenter = useStore((s) => s.mapCenter);
  const { ring, result } = useFeasibility();
  if (ring.length < 3) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Draw your plot on the map, try a sample plot, or find open land of the size you want.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("drawing")}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <PenIcon /> Draw your plot
          </button>
          <button type="button" onClick={loadSample} className="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors hover:bg-muted">
            <SparkIcon /> Try a sample plot
          </button>
        </div>
        <FindLand near={mapCenter ?? undefined} />
      </div>
    );
  }
  const area = result?.ok ? result.metrics.plotAreaSqm : ringAreaSqm(ring);
  const z = zoneStatus(ring, zone);
  const n = site.buildingsOnPlot;
  return (
    <div className="space-y-2.5">
      <div>
        <PlotArea area={area} />
        <p className="text-xs text-muted-foreground">
          {ring.length} corners, {z === "outside" ? "outside the ย.8 zone we know; checked with ย.8 rules" : "zone ย.8, high-density residential"}
          {z === "partly" ? ", partly outside its outline" : ""}
        </p>
      </div>
      {result && !result.ok && (
        <Notice tone="red" title={result.error.message}>
          Move or redraw the corners to make a usable plot.
        </Notice>
      )}
      <RoadEdges />
      {n > 0 && (
        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
          <Building size={14} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">
            {n} existing {n === 1 ? "building" : "buildings"} on the plot, assumed cleared
          </span>
          <span className="shrink-0 text-foreground">Show</span>
          <input
            type="checkbox"
            checked={showExisting}
            onChange={(e) => setLayer("existing", e.target.checked)}
            aria-label="Show existing buildings as outlines"
            className="size-4 shrink-0 accent-[color:var(--primary)]"
          />
        </label>
      )}
      <FindLand plotAreaSqm={area} near={centroid(ring)} />
    </div>
  );
}

const ASSUMPTIONS: { key: keyof Assumptions; label: string; unit: string; def: number; step: number; min: number; max: number; scale?: number }[] = [
  { key: "avgUnitSqm", label: "Average unit size", unit: "sqm", def: 35, step: 1, min: 20, max: 300 },
  { key: "netToGross", label: "Sellable share of floor area", unit: "%", def: 0.75, step: 1, min: 40, max: 95, scale: 100 },
  { key: "floorToFloorM", label: "Floor to floor height", unit: "m", def: 3.2, step: 0.1, min: 2.6, max: 6 },
];

function AssumptionsBox() {
  const [open, setOpen] = useState(false);
  const assumptions = useStore((s) => s.assumptions);
  const setAssumption = useStore((s) => s.setAssumption);
  return (
    <section aria-labelledby="step-3-h">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left text-sm font-semibold"
      >
        <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-primary/12 text-[11px] font-bold text-primary">
          3
        </span>
        <span id="step-3-h" className="flex-1">
          Assumptions
        </span>
        <span className="text-xs font-normal text-muted-foreground">Unit size, floor height</span>
        <ChevronIcon className={`text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-2xl border bg-card p-3">
          <p className="text-xs text-muted-foreground">Used for unit count, parking and the environmental review flag.</p>
          {ASSUMPTIONS.map((a) => {
            const scale = a.scale ?? 1;
            const v = assumptions[a.key];
            const id = `assume-${a.key}`;
            return (
              <div key={a.key} className="flex items-center justify-between gap-3">
                <label htmlFor={id} className="text-sm">
                  {a.label}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={id}
                    type="number"
                    min={a.min}
                    max={a.max}
                    step={a.step}
                    value={v !== undefined ? +(v * scale).toFixed(2) : ""}
                    placeholder={String(+(a.def * scale).toFixed(2))}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      const ok = e.target.value !== "" && Number.isFinite(n) && n >= a.min && n <= a.max;
                      setAssumption(a.key, ok ? n / scale : undefined);
                    }}
                    className="h-8 w-20 rounded-lg border bg-background px-2 text-right tabular-nums"
                  />
                  <span className="w-7 text-xs text-muted-foreground">{a.unit}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function Brand() {
  return (
    <header className="space-y-3">
      <div className="flex items-center gap-2.5">
        <LogoMark />
        <div>
          <p className="font-heading text-lg leading-none font-extrabold tracking-tight">
            Plotline<span className="text-primary">.</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">What you can build on a Bangkok plot</p>
        </div>
        <ThemeToggle />
      </div>
      {/* Language and area units, under the theme toggle (the header is too narrow for all three in a row). */}
      <div className="flex flex-wrap items-center gap-2">
        <LanguageSwitch />
        <AreaUnitSwitch />
      </div>
    </header>
  );
}

/** The inputs, as three steps: plot (with its road), building type, assumptions. Shared by the desktop panel and the mobile sheet. */
export function PlotTab() {
  return (
    <>
      <Step n={1} title="Your plot">
        <PlotSummary />
      </Step>
      <Step n={2} title="Building type">
        <TypePicker />
      </Step>
      <AssumptionsBox />
    </>
  );
}

export function Disclaimer() {
  return (
    <p className="mt-auto text-[11px] leading-relaxed text-muted-foreground">
      A first look, not legal advice. Rules come from the Bangkok City Plan 2556 and national building law, each with its source.
    </p>
  );
}

export function InputsPanel() {
  return (
    <aside className="flex w-full shrink-0 flex-col gap-6 overflow-y-auto border-b bg-background/80 p-5 min-[1280px]:w-[340px] min-[1280px]:border-r min-[1280px]:border-b-0">
      <Brand />
      <PlotTab />
      <Disclaimer />
    </aside>
  );
}
