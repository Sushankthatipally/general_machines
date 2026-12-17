"use client";

import { Check, Eye, LandPlot, TrainFront } from "lucide-react";
import { useEffect, useState } from "react";
import { m, n0 } from "@/lib/chat/format";
import { loadOpenLand } from "@/lib/landsearch/client";
import { plotInputsFor, searchOpenLand, type OpenLandHit, type OpenLandSearchResult } from "@/lib/landsearch/search";
import { useLandSearch } from "@/lib/landsearch/state";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";

/** Said on the list and on every result: open in map data is not vacant, and not for sale. */
export const OPEN_LAND_CAVEAT = "Looks open in OpenStreetMap; check on site. Not a listing.";

const RAI_SQM = 1600;
const rai = (sqm: number) => `${(Math.round((sqm / RAI_SQM) * 100) / 100).toLocaleString("en-US")} rai`;
const km = (x: number) => (x < 1000 ? `${n0(x)} m` : `${(Math.round(x / 100) / 10).toLocaleString("en-US")} km`);

export interface OpenLandResultsProps {
  minSqm: number;
  maxSqm?: number;
  /** The size asked for, when known; otherwise worked out from the range. */
  targetSqm?: number;
  near?: LngLat;
  limit?: number;
  onUsed?: (hit: OpenLandHit) => void;
}

type Range = { minSqm: number; maxSqm?: number; targetSqm?: number };

function rangeText(r: Range): string {
  if (r.maxSqm === undefined) return `at least ${n0(r.minSqm)} sqm`;
  if (r.minSqm <= 0) return `up to ${n0(r.maxSqm)} sqm`;
  return `${n0(r.minSqm)} to ${n0(r.maxSqm)} sqm`;
}

/**
 * Land that looks open in the map data, matching a size request. Each result can be shown on the
 * map (fly to and highlight) or used as the plot, which loads it like a drawn plot with its road edge.
 * With no results it offers the nearest sizes there are, which search again.
 */
export function OpenLandResults({ minSqm, maxSqm, targetSqm, near, limit, onUsed }: OpenLandResultsProps) {
  // Set when the user taps one of the nearest sizes; the asked range otherwise.
  const [picked, setRange] = useState<Range | null>(null);
  const range: Range = picked ?? { minSqm, maxSqm, targetSqm };
  const [state, setState] = useState<OpenLandSearchResult | { error: string } | null>(null);
  const [used, setUsed] = useState<string | null>(null);
  const focusId = useLandSearch((s) => s.focus?.id ?? null);
  const key = JSON.stringify({ ...range, near, limit });

  useEffect(() => {
    let live = true;
    loadOpenLand()
      .then((data) => {
        if (!live) return;
        const result = searchOpenLand(JSON.parse(key), data);
        setState(result);
        useLandSearch.getState().setHits(result.hits);
      })
      .catch((err: unknown) => {
        if (live) setState({ error: err instanceof Error ? err.message : "Open land data did not load." });
      });
    return () => {
      live = false;
    };
  }, [key]);

  function use(hit: OpenLandHit) {
    const s = useStore.getState();
    // The same steps as a plot made at a pin: a new plot whose type defaults to the best fit.
    s.markNewPlot();
    s.applyInputs(plotInputsFor(hit));
    s.setPin(null);
    s.selectDesign(null);
    useLandSearch.getState().clear();
    setUsed(hit.id);
    onUsed?.(hit);
  }

  const hits = state && "hits" in state ? state.hits : null;

  return (
    <section aria-label="Open land search" className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-3 text-xs">
      <header className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <LandPlot className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {hits ? `${hits.length === 0 ? "No" : hits.length} open ${hits.length === 1 ? "spot" : "spots"}` : "Open land"}, {rangeText(range)}
          </p>
          <p className="text-muted-foreground">{OPEN_LAND_CAVEAT}</p>
        </div>
      </header>

      {state === null && <p className="text-muted-foreground">Searching the map data...</p>}
      {state && "error" in state && <p className="rounded-xl border border-overdue/40 bg-overdue/8 px-2.5 py-1.5">{state.error}</p>}

      {state && "hits" in state && state.hits.length === 0 && (
        <div className="space-y-1.5">
          <p className="text-muted-foreground">Nothing that size looks open along a road in the area we cover.</p>
          {state.nearestSizes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground">Nearest sizes:</span>
              {state.nearestSizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRange({ minSqm: Math.round(s * 0.8), maxSqm: Math.round(s * 1.4), targetSqm: s })}
                  className="rounded-full border border-border bg-background/70 px-2.5 py-1 font-medium tabular-nums transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {n0(s)} sqm
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {hits && hits.length > 0 && (
        <ol className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
          {hits.map((hit, i) => {
            const f = hit.frontage;
            const focused = focusId === hit.id;
            return (
              <li
                key={hit.id}
                className={`rounded-xl border bg-background/70 p-2 transition-colors ${focused ? "border-primary" : "border-border"}`}
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-4 shrink-0 text-right font-medium text-muted-foreground tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-medium tabular-nums">
                      {n0(hit.areaSqm)} sqm <span className="font-normal text-muted-foreground">({rai(hit.areaSqm)})</span>
                      {hit.carvedFromSqm !== undefined && (
                        <span className="font-normal text-muted-foreground"> in an open area of {n0(hit.carvedFromSqm)} sqm</span>
                      )}
                    </p>
                    <p className="truncate">
                      On {f.roadName ?? "an unnamed soi"}, {m(f.widthM)}
                      {f.widthSource === "road-class" ? " (estimated)" : ""}
                    </p>
                    <p className="flex items-center gap-1 text-muted-foreground">
                      <TrainFront className="size-3 shrink-0" aria-hidden />
                      {hit.station.network} {hit.station.name},{" "}
                      {hit.stationWalkMin !== undefined ? `about ${hit.stationWalkMin} min walk` : `${km(hit.station.distanceM)} away`}
                    </p>
                    {hit.osm && <p className="text-muted-foreground">Mapped in OSM as: {hit.osm.join(", ")}</p>}
                    <p className="text-[11px] text-muted-foreground/80">{OPEN_LAND_CAVEAT}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => useLandSearch.getState().show(hit)}
                    aria-label={`Show result ${i + 1} on the map`}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Eye className="size-3.5" aria-hidden />
                    Show
                  </button>
                  <button
                    type="button"
                    onClick={() => use(hit)}
                    disabled={used === hit.id}
                    aria-label={`Use result ${i + 1} as the plot`}
                    className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                  >
                    {used === hit.id && <Check className="size-3.5" aria-hidden />}
                    {used === hit.id ? "In use" : "Use this plot"}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
