"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Droplets, GraduationCap, Hospital, MapPin, School, ShoppingBag, TrainFront, Trees, type LucideIcon } from "lucide-react";
import { contextGeoJSON, DETOUR, ringCentroid, WALK_M_PER_MIN, type CategoryId, type CategorySummary, type ContextFeatureCollection, type FloodSummary, type Place } from "@/lib/context";
import { loadSiteContext, type LoadedContext } from "@/lib/context/client";
import type { LngLat } from "@/lib/types";
import { useFeasibility } from "../use-feasibility";
import { ChevronIcon, ExternalIcon } from "../icons";
import { EASE, rise } from "../motion";
import { Notice } from "../panels/ui";

const ICON: Record<CategoryId, LucideIcon> = {
  station: TrainFront,
  school: School,
  hospital: Hospital,
  shopping: ShoppingBag,
  park: Trees,
  university: GraduationCap,
};

const THAI = /[\u0e00-\u0e7f]/;
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

type State = { status: "idle" } | { status: "loading"; key: string } | { status: "ready"; key: string; data: LoadedContext } | { status: "error"; key: string };

/** Loads the context for the plot centre (rounded to about 10 m), waiting for a dragged corner to settle. */
function useSiteContext(key: string | null) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    const at = key.split(",").map(Number) as LngLat;
    let live = true;
    const t = setTimeout(() => {
      setState((s) => (s.status === "ready" ? s : { status: "loading", key }));
      loadSiteContext(at).then(
        (data) => live && setState({ status: "ready", key, data }),
        () => live && setState({ status: "error", key }),
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, attempt]);

  return { state: key ? state : ({ status: "idle" } as State), retry: () => setAttempt((n) => n + 1) };
}

function Name({ place }: { place: Place }) {
  return (
    <span lang={THAI.test(place.name) ? "th" : undefined} className="block truncate text-sm" title={place.nameTh ? `${place.name} (${place.nameTh})` : place.name}>
      {place.name}
    </span>
  );
}

function Walk({ place }: { place: Place }) {
  const est = place.method === "estimate";
  return (
    <span
      className="shrink-0 text-right tabular-nums"
      title={est ? `Estimate: straight line x ${DETOUR}, ${km(place.walkM)}` : `Along roads, ${km(place.walkM)}`}
    >
      <span className="block text-sm font-medium">
        {est && <span className="text-muted-foreground">~</span>}
        {place.walkMin} min
      </span>
      <span className="block text-[11px] text-muted-foreground">{km(place.walkM)}</span>
    </span>
  );
}

function Category({ c, radiusM }: { c: CategorySummary; radiusM: number }) {
  const Icon = ICON[c.id];
  return (
    <li className="p-3">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon size={15} />
        </span>
        <span className="min-w-0 flex-1 text-sm font-semibold">{c.label}</span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
          {c.count} within {km(radiusM)}
        </span>
      </div>
      {c.nearest.length === 0 ? (
        <p className="mt-1.5 pl-9.5 text-xs text-muted-foreground">None within {km(radiusM)}.</p>
      ) : (
        <ol className="mt-1.5 space-y-1.5 pl-9.5" aria-label={`Nearest ${c.label.toLowerCase()}`}>
          {c.nearest.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <Name place={p} />
                {p.detail && (
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {p.colour && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: p.colour }} />}
                    <span className="truncate">{p.detail}</span>
                  </span>
                )}
              </span>
              <Walk place={p} />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

function Flood({ f, radiusM }: { f: FloodSummary; radiusM: number }) {
  let headline: string;
  if (!f.covered) headline = "The flood map extract does not cover this plot.";
  else if (f.nearestM === null) headline = `No flagged cell within ${km(f.searchedM)}.`;
  else headline = `Nearest flagged cell: ${km(f.nearestM)}${f.cellsWithin > 0 ? `, ${f.cellsWithin} within ${km(radiusM)}` : ""}.`;
  return (
    <li className="p-3">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Droplets size={15} />
        </span>
        <span className="min-w-0 flex-1 text-sm font-semibold">Flooding, {f.observed}</span>
      </div>
      <div className="mt-1.5 pl-9.5">
        <p className="text-sm">{headline}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Satellite radar map of likely standing water after one heavy rain. Not a flood risk rating, and less reliable over dense city.{" "}
          <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline decoration-border underline-offset-2 hover:text-foreground">
            Source
            <ExternalIcon width={11} height={11} />
          </a>
        </p>
      </div>
    </li>
  );
}

function ShowOnMap({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted"
    >
      <MapPin size={13} aria-hidden="true" className={on ? "text-primary" : "text-muted-foreground"} />
      Show on map
      <span aria-hidden="true" className={`relative h-4 w-7 rounded-full transition-colors ${on ? "bg-primary" : "bg-muted-foreground/30"}`}>
        <motion.span
          className="absolute top-0.5 size-3 rounded-full bg-white shadow-sm"
          animate={{ left: on ? 14 : 2 }}
          transition={{ duration: 0.18, ease: EASE }}
        />
      </span>
    </button>
  );
}

export interface SiteContextProps {
  /** Called with the map points when "Show on map" is on (and again when they change), and with null when off. */
  onShowOnMap?: (fc: ContextFeatureCollection | null) => void;
}

/** Nearby stations, amenities and flood record for the plot, with walk times and sources. */
export function SiteContextList({ onShowOnMap }: SiteContextProps) {
  const { ring } = useFeasibility();
  const key = useMemo(() => {
    if (ring.length < 3) return null;
    const c = ringCentroid(ring);
    return `${c[0].toFixed(4)},${c[1].toFixed(4)}`;
  }, [ring]);
  const { state, retry } = useSiteContext(key);
  const [onMap, setOnMap] = useState(false);
  const data = state.status === "ready" ? state.data : null;
  const fc = useMemo(() => (data ? contextGeoJSON(data.context) : null), [data]);

  const emit = useEffectEvent((v: ContextFeatureCollection | null) => onShowOnMap?.(v));
  useEffect(() => {
    if (!onMap || !fc) return;
    emit(fc);
    return () => emit(null);
  }, [onMap, fc]);

  if (state.status === "idle") return <p className="text-sm text-muted-foreground">Draw a plot to see what is nearby.</p>;
  if (state.status === "error")
    return (
      <Notice tone="amber" title="Could not load the site context.">
        <button type="button" onClick={retry} className="font-medium text-foreground underline underline-offset-2">
          Try again
        </button>
      </Notice>
    );

  const ctx = data?.context;
  const shown = ctx ? (data.amenitiesFailed ? ctx.categories.filter((c) => c.id === "station") : ctx.categories) : [];

  return (
    <div className="space-y-3" aria-busy={state.status === "loading"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Walk times from the plot centre.</p>
        {onShowOnMap && <ShowOnMap on={onMap} onChange={setOnMap} />}
      </div>
      {data?.amenitiesFailed && <Notice tone="amber" title="Could not reach OpenStreetMap for nearby places. Showing stations and flooding only." />}
      <AnimatePresence mode="wait" initial={false}>
        {!ctx ? (
          <motion.ul key="loading" {...rise} className="divide-y rounded-2xl border bg-card" aria-label="Loading site context">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-2.5 p-3">
                <span className="size-7 animate-pulse rounded-full bg-muted" />
                <span className="h-3.5 w-32 animate-pulse rounded bg-muted" />
              </li>
            ))}
          </motion.ul>
        ) : (
          <motion.ul key={state.key} {...rise} className="divide-y rounded-2xl border bg-card">
            {shown.map((c) => (
              <Category key={c.id} c={c} radiusM={ctx.radiusM} />
            ))}
            {ctx.flood && <Flood f={ctx.flood} radiusM={ctx.radiusM} />}
          </motion.ul>
        )}
      </AnimatePresence>
      {ctx && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Walking at {WALK_M_PER_MIN} m a minute along mapped roads; ~ marks a straight line x {DETOUR} where no road route was found.
          Places counted within {km(ctx.radiusM)} in a straight line. Places{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2 hover:text-foreground">
            © OpenStreetMap contributors
          </a>{" "}
          (ODbL){data.osmDate ? `, ${data.osmDate}` : ", live"}.
          {ctx.flood && ` Flood: ${ctx.flood.attribution} (${ctx.flood.licence}).`}
        </p>
      )}
    </div>
  );
}

/** Collapsible section for the desktop results panel. Loads nothing until first opened. */
export function SiteContextSection(props: SiteContextProps) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  return (
    <section className="rounded-2xl border bg-card">
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          setOpened(true);
        }}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3 text-left"
      >
        <span>
          <span className="block text-sm font-semibold">Site context</span>
          <span className="block text-xs text-muted-foreground">Stations, schools, shops and flooding nearby.</span>
        </span>
        <ChevronIcon className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {opened && (
        <div className="border-t p-3" hidden={!open}>
          <SiteContextList {...props} />
        </div>
      )}
    </section>
  );
}
