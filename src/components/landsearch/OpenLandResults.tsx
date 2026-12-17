"use client";

import { Check, Eye, LandPlot, TrainFront } from "lucide-react";
import { useEffect, useState } from "react";
import { m, n0 } from "@/lib/chat/format";
import { loadOpenLand } from "@/lib/landsearch/data";
import { plotInputsFor, searchOpenLand, type OpenLandMatch, type OpenLandQuery } from "@/lib/landsearch/search";
import { useLandSearch } from "@/lib/landsearch/state";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";

/** Said on the list and on every result: open in map data is not vacant, and not for sale. */
export const OPEN_LAND_CAVEAT = "Looks open in OpenStreetMap; check on site. Not a listing.";

const RAI_SQM = 1600;
const rai = (sqm: number) => `${(Math.round((sqm / RAI_SQM) * 100) / 100).toLocaleString("en-US")} rai`;
const km = (x: number) => (x < 1000 ? `${n0(x)} m` : `${(Math.round(x / 100) / 10).toLocaleString("en-US")} km`);

/**
 * Land that looks open in the map data, matching a size request. Each result can be shown on the
 * map (fly to and highlight) or used as the plot, which loads it like a drawn plot with its road edge.
 */
export function OpenLandResults({ query, near }: { query: OpenLandQuery; near?: LngLat }) {
  const [state, setState] = useState<{ matches: OpenLandMatch[] } | { error: string } | null>(null);
  const [used, setUsed] = useState<string | null>(null);
  const focusId = useLandSearch((s) => s.focus?.id ?? null);
  // query.excludeRing (the current plot, for "other open land like this") passes straight through.
  const key = JSON.stringify(near ? { ...query, near } : query);

  useEffect(() => {
    let live = true;
    loadOpenLand()
      .then((data) => {
        if (!live) return;
        const matches = searchOpenLand(JSON.parse(key) as OpenLandQuery, data);
        setState({ matches });
        useLandSearch.getState().setMatches(matches);
      })
      .catch((err: unknown) => {
        if (live) setState({ error: err instanceof Error ? err.message : "Open land data did not load." });
      });
    return () => {
      live = false;
    };
  }, [key]);

  function use(match: OpenLandMatch) {
    const s = useStore.getState();
    // The same steps as a plot made at a pin: a new plot, so the best-fit building type applies.
    s.markNewPlot();
    s.applyInputs(plotInputsFor(match));
    s.setPin(null);
    s.selectDesign(null);
    useLandSearch.getState().clear();
    setUsed(match.parcel.id);
  }

  const size =
    query.maxSqm === undefined
      ? `at least ${n0(query.minSqm)} sqm`
      : query.minSqm > 0
        ? `${n0(query.minSqm)} to ${n0(query.maxSqm)} sqm`
        : `up to ${n0(query.maxSqm)} sqm`;

  return (
    <section aria-label="Open land search" className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-3 text-xs">
      <header className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <LandPlot className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {state && "matches" in state ? `${state.matches.length === 0 ? "No" : state.matches.length} open ${state.matches.length === 1 ? "spot" : "spots"}` : "Open land"}, {size}
          </p>
          <p className="text-muted-foreground">{OPEN_LAND_CAVEAT}</p>
        </div>
      </header>

      {state === null && <p className="text-muted-foreground">Searching the map data...</p>}
      {state && "error" in state && <p className="rounded-xl border border-overdue/40 bg-overdue/8 px-2.5 py-1.5">{state.error}</p>}
      {state && "matches" in state && state.matches.length === 0 && (
        <p className="text-muted-foreground">Nothing that size looks open along a road in the area we cover. Try a wider range.</p>
      )}

      {state && "matches" in state && state.matches.length > 0 && (
        <ol className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
          {state.matches.map((match, i) => {
            const p = match.parcel;
            const road = p.road.name ?? "Unnamed soi";
            const estimated = p.road.widthSource === "road-class" ? " (estimated)" : "";
            const focused = focusId === p.id;
            return (
              <li
                key={p.id}
                className={`rounded-xl border bg-background/70 p-2 transition-colors ${focused ? "border-primary" : "border-border"}`}
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-4 shrink-0 text-right font-medium text-muted-foreground tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-medium tabular-nums">
                      {n0(match.areaSqm)} sqm <span className="font-normal text-muted-foreground">({rai(match.areaSqm)})</span>
                      {match.carved && (
                        <span className="font-normal text-muted-foreground"> in an open area of {n0(p.areaSqm)} sqm</span>
                      )}
                    </p>
                    <p className="truncate">
                      On {road}, {m(p.road.widthM)}
                      {estimated}
                    </p>
                    <p className="flex items-center gap-1 text-muted-foreground">
                      <TrainFront className="size-3 shrink-0" aria-hidden />
                      {p.station.network} {p.station.name},{" "}
                      {p.station.walkMin !== undefined ? `about ${p.station.walkMin} min walk` : `${km(p.station.distanceM)} in a straight line`}
                    </p>
                    {p.osm && <p className="text-muted-foreground">Mapped in OSM as: {p.osm.join(", ")}</p>}
                    <p className="text-[11px] text-muted-foreground/80">{OPEN_LAND_CAVEAT}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => useLandSearch.getState().show(match)}
                    aria-label={`Show result ${i + 1} on the map`}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Eye className="size-3.5" aria-hidden />
                    Show
                  </button>
                  <button
                    type="button"
                    onClick={() => use(match)}
                    disabled={used === p.id}
                    aria-label={`Use result ${i + 1} as the plot`}
                    className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                  >
                    {used === p.id && <Check className="size-3.5" aria-hidden />}
                    {used === p.id ? "In use" : "Use this plot"}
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
