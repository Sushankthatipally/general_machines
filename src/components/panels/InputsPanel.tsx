"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Assumptions, BuildingTypeId } from "@/lib/types";
import { ChevronIcon, LogoMark } from "../icons";
import { ringAreaSqm, zoneStatus } from "../map/geo";
import { useFeasibility } from "../use-feasibility";
import { RoadEdges } from "./RoadEdges";
import { Notice, StatusPill, fmt } from "./ui";
import { AnimatedValue, EASE } from "../motion";
import { suggestUses } from "@/lib/suggest";

/** Short labels for the picker; the Thai name is read out to screen readers. */
const TYPES: { id: BuildingTypeId; label: string; th: string }[] = [
  { id: "condo", label: "Condo", th: "อาคารชุด" },
  { id: "office", label: "Office", th: "อาคารสำนักงาน" },
  { id: "hotel", label: "Hotel", th: "โรงแรม" },
  { id: "mixed-use", label: "Mixed-use", th: "ร้านค้าและอาคารชุด" },
  { id: "serviced-apartment", label: "Serviced apt", th: "อาคารอยู่อาศัยรวม" },
];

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

function PlotSummary() {
  const zone = useStore((s) => s.zone);
  const site = useStore((s) => s.site);
  const showExisting = useStore((s) => s.layers.existing);
  const setLayer = useStore((s) => s.setLayer);
  const { ring, result } = useFeasibility();
  if (ring.length < 3) {
    return (
      <p className="rounded-2xl border border-dashed p-3 text-sm text-muted-foreground">
        Draw your plot on the map, or try the sample plot.
      </p>
    );
  }
  const area = result?.ok ? result.metrics.plotAreaSqm : ringAreaSqm(ring);
  const z = zoneStatus(ring, zone);
  return (
    <div className="space-y-2">
      <div className="rounded-2xl border bg-card p-3">
        <p className="font-heading text-2xl font-extrabold tabular-nums">
          <AnimatedValue value={fmt(area)} /> <span className="text-sm font-semibold text-muted-foreground">sqm</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {(area / 1600).toFixed(2)} rai, {ring.length} corners,{" "}
          {z === "outside" ? "checked with ย.8 rules" : "zone ย.8 high-density residential"}
        </p>
      </div>
      {result && !result.ok && (
        <Notice tone="red" title={result.error.message}>
          Move or redraw the corners to make a usable plot.
        </Notice>
      )}
      {site.buildingsOnPlot > 0 && (
        <Notice
          tone="amber"
          title={`${site.buildingsOnPlot} existing ${site.buildingsOnPlot === 1 ? "building stands" : "buildings stand"} on this plot; the designs assume ${site.buildingsOnPlot === 1 ? "it is" : "they are"} cleared.`}
        >
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-foreground">
            <input
              type="checkbox"
              checked={showExisting}
              onChange={(e) => setLayer("existing", e.target.checked)}
              className="size-4 accent-[color:var(--primary)]"
            />
            Show existing as outlines
          </label>
        </Notice>
      )}
      {z === "outside" && (
        <Notice tone="amber" title="This plot is outside the ย.8 zone we know">
          Results still use ย.8 rules. Check the plot&apos;s real zone before relying on them.
        </Notice>
      )}
      {z === "partly" && (
        <Notice tone="grey" title="Part of this plot is outside the ย.8 outline">
          The tool uses ย.8 rules for the whole plot.
        </Notice>
      )}
    </div>
  );
}

function BuildingType() {
  const buildingType = useStore((s) => s.buildingType);
  const setBuildingType = useStore((s) => s.setBuildingType);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Arrow keys move the choice, as in any radio group; Tab enters and leaves at the chosen one.
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = TYPES.findIndex((t) => t.id === buildingType);
    const next = (i + step + TYPES.length) % TYPES.length;
    setBuildingType(TYPES[next].id);
    refs.current[next]?.focus();
  };
  return (
    <section aria-labelledby="type-h">
      <h2 id="type-h" className="mb-2 text-sm font-semibold">
        Building type
      </h2>
      {/* Two rows: three types, then two, each row filling the width. */}
      <div role="radiogroup" aria-labelledby="type-h" onKeyDown={onKey} className="grid grid-cols-6 gap-1 rounded-2xl bg-muted p-1">
        {TYPES.map((t, i) => {
          const on = buildingType === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setBuildingType(t.id)}
              className={`relative rounded-xl px-2 py-1.5 text-sm transition-colors ${i < 3 ? "col-span-2" : "col-span-3"} ${
                on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {on && (
                <motion.span
                  layoutId="type-pick"
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl bg-card shadow-sm"
                  transition={{ duration: 0.22, ease: EASE }}
                />
              )}
              <span className="relative">{t.label}</span>
              <span className="sr-only"> ({t.th})</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Every building type on this plot, best first; a row switches the type. Five engine runs, so it
 * waits until the plot has settled for a moment and never runs while a corner is dragged.
 */
function Suggestions() {
  const { input } = useFeasibility();
  const buildingType = useStore((s) => s.buildingType);
  const setBuildingType = useStore((s) => s.setBuildingType);
  const [settled, setSettled] = useState(input);
  useEffect(() => {
    const t = setTimeout(() => setSettled(input), SETTLE_MS);
    return () => clearTimeout(t);
  }, [input]);
  // The type itself does not change the suggestions, so switching type reuses them.
  const ring = settled?.ring;
  const roads = settled?.roads;
  const disabledRules = settled?.disabledRules;
  const assumptions = settled?.assumptions;
  const list = useMemo(() => {
    if (!ring || !roads || !disabledRules || !assumptions) return null;
    try {
      return suggestUses({ ring, roads, disabledRules, assumptions, buildingType: "condo" });
    } catch (err) {
      console.error("Suggestions failed", err);
      return null;
    }
  }, [ring, roads, disabledRules, assumptions]);
  if (!input || !list) return null;
  return (
    <section aria-labelledby="suggest-h">
      <h2 id="suggest-h" className="mb-2 text-sm font-semibold">
        What you could build here
      </h2>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {list.map((s) => {
          const on = s.buildingType === buildingType;
          const reason = s.reason.startsWith(`${s.label}: `) ? s.reason.slice(s.label.length + 2) : s.reason;
          const facts = [
            s.floors ? `${s.floors} floors` : null,
            s.floorAreaSqm ? `${fmt(s.floorAreaSqm)} sqm` : null,
            s.count && s.countLabel ? `${fmt(s.count)} ${s.countLabel}` : null,
          ].filter(Boolean);
          return (
            <li key={s.buildingType}>
              <button
                type="button"
                onClick={() => setBuildingType(s.buildingType)}
                aria-pressed={on}
                className={`flex w-full items-start gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 ${on ? "bg-primary/6" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    {s.label}
                    {on && <span className="rounded-full bg-primary/12 px-1.5 py-px text-[10px] font-semibold text-primary">Showing</span>}
                  </span>
                  {facts.length > 0 && <span className="block text-xs text-muted-foreground tabular-nums">{facts.join(", ")}</span>}
                  {!s.passes && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{reason}</span>}
                </span>
                <StatusPill status={s.passes ? "pass" : "fail"} label={s.passes ? "Fits" : s.floorAreaSqm > 0 ? "Fails" : "Blocked"} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SETTLE_MS = 400;

function Stat({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-3">
      <p className="font-heading text-xl leading-tight font-extrabold tabular-nums">
        <AnimatedValue value={value} />
        {unit && <span className="ml-1 text-xs font-semibold text-muted-foreground">{unit}</span>}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      {note && <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{note}</div>}
    </div>
  );
}

function Headline() {
  const { result, lastGood } = useFeasibility();
  const shown = result?.ok ? result : lastGood;
  if (!shown) return null;
  const m = shown.metrics;
  const high = m.regimeAvailable["high-rise"];
  const reason = shown.envelopes["high-rise"].unavailableReason;
  const showRule = useStore.getState().showRule;
  // When something other than FAR sets the cap, say what, and what FAR alone would allow.
  const capRule = m.maxFloorAreaRuleId && m.maxFloorAreaRuleId !== "far" ? m.maxFloorAreaRuleId : null;
  const capNote = capRule && m.maxFloorAreaReason && (
    <button
      type="button"
      onClick={() => showRule(capRule)}
      className="col-span-2 rounded-xl bg-muted/60 px-3 py-2 text-left text-xs leading-snug text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <span className="font-medium text-foreground">Why {fmt(m.maxFloorAreaSqm)} sqm: </span>
      {m.maxFloorAreaReason}
      {m.farCapSqm && m.farCapSqm > m.maxFloorAreaSqm ? ` FAR alone would allow ${fmt(m.farCapSqm)} sqm.` : ""}
      <span className="ml-1 underline decoration-border underline-offset-2">See the rule</span>
    </button>
  );
  return (
    <section aria-labelledby="headline-h" className={result && !result.ok ? "opacity-45" : ""}>
      <h2 id="headline-h" className="mb-2 text-sm font-semibold">
        What the rules allow
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Max floor area" value={fmt(m.maxFloorAreaSqm)} unit="sqm" />
        <Stat label="Max height" value={fmt(m.maxHeightM, 1)} unit="m" />
        {capNote}
        <Stat
          label="Open space needed"
          value={fmt(m.requiredOpenSpaceSqm)}
          unit="sqm"
          note={`${fmt(m.requiredPermeableSqm)} sqm of it permeable`}
        />
        <Stat
          label="Building size"
          value={high ? "High-rise" : "Low-rise"}
          note={high ? "23 m and up is allowed" : (reason ?? "Must stay under 23 m")}
        />
      </div>
    </section>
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
    <section className="rounded-2xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3 text-left text-sm font-semibold"
      >
        Assumptions
        <ChevronIcon className={`text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t p-3">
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
    <header className="flex items-center gap-2.5">
      <LogoMark />
      <div>
        <p className="font-heading text-lg leading-none font-extrabold tracking-tight">
          Plotline<span className="text-primary">.</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">What you can build on a Bangkok plot</p>
      </div>
      <ThemeToggle />
    </header>
  );
}

/** Plot, building type, roads, headline numbers and assumptions. Shared by the desktop panel and the mobile sheet. */
export function PlotTab() {
  return (
    <>
      <section aria-labelledby="plot-h">
        <h2 id="plot-h" className="mb-2 text-sm font-semibold">
          Your plot
        </h2>
        <PlotSummary />
      </section>

      <BuildingType />
      <RoadEdges />
      <Headline />
      <Suggestions />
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
    <aside className="flex w-full shrink-0 flex-col gap-5 overflow-y-auto border-b bg-background/80 p-5 min-[1280px]:w-[340px] min-[1280px]:border-r min-[1280px]:border-b-0">
      <Brand />
      <PlotTab />
      <Disclaimer />
    </aside>
  );
}
