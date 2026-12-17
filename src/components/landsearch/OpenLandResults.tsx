"use client";

import { Check, Eye, LandPlot, TrainFront } from "lucide-react";
import { useEffect, useState } from "react";
import { n0 } from "@/lib/chat/format";
import { useI18n } from "@/lib/i18n/useI18n";
import { loadOpenLand } from "@/lib/landsearch/data";
import { plotInputsFor, searchOpenLand, type OpenLandMatch, type OpenLandQuery } from "@/lib/landsearch/search";
import { useLandSearch } from "@/lib/landsearch/state";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";

/** Said on the list and on every result: open in map data is not vacant, and not for sale. */
export const OPEN_LAND_CAVEAT = "Looks open in OpenStreetMap; check on site. Not a listing.";


/**
 * Land that looks open in the map data, matching a size request. Each result can be shown on the
 * map (fly to and highlight) or used as the plot, which loads it like a drawn plot with its road edge.
 */
export function OpenLandResults({ query, near }: { query: OpenLandQuery; near?: LngLat }) {
  const { t, sqm, raiNganWah, metres, distance, minutes } = useI18n();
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
        if (live) setState({ error: err instanceof Error ? err.message : "" });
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
      ? t("land.atLeast", { min: sqm(query.minSqm) })
      : query.minSqm > 0
        ? t("land.between", { min: n0(query.minSqm), max: sqm(query.maxSqm) })
        : t("land.upTo", { max: sqm(query.maxSqm) });

  return (
    <section aria-label={t("land.title")} className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-3 text-xs">
      <header className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <LandPlot className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {state && "matches" in state
              ? state.matches.length === 0
                ? t("land.none")
                : t("land.count", { count: state.matches.length })
              : t("land.title")}
            , {size}
          </p>
          <p className="text-muted-foreground">{t("land.caveat")}</p>
        </div>
      </header>

      {state === null && <p className="text-muted-foreground">{t("land.searching")}</p>}
      {state && "error" in state && <p className="rounded-xl border border-overdue/40 bg-overdue/8 px-2.5 py-1.5">{state.error || t("land.loadFailed")}</p>}
      {state && "matches" in state && state.matches.length === 0 && (
        <p className="text-muted-foreground">{t("land.nothing")}</p>
      )}

      {state && "matches" in state && state.matches.length > 0 && (
        <ol className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
          {state.matches.map((match, i) => {
            const p = match.parcel;
            const road = p.road.name ?? t("land.unnamedSoi");
            const estimated = p.road.widthSource === "road-class" ? ` ${t("land.estimated")}` : "";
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
                      {sqm(match.areaSqm)} <span className="font-normal text-muted-foreground">({raiNganWah(match.areaSqm)})</span>
                      {match.carved && (
                        <span className="font-normal text-muted-foreground"> {t("land.inOpenArea", { area: sqm(p.areaSqm) })}</span>
                      )}
                    </p>
                    <p className="truncate">
                      {t("land.on", { road, width: metres(p.road.widthM, p.road.widthM % 1 ? 1 : 0) })}
                      {estimated}
                    </p>
                    <p className="flex items-center gap-1 text-muted-foreground">
                      <TrainFront className="size-3 shrink-0" aria-hidden />
                      {p.station.network} {p.station.name},{" "}
                      {p.station.walkMin !== undefined ? t("land.walk", { min: minutes(p.station.walkMin) }) : t("land.straight", { dist: distance(p.station.distanceM) })}
                    </p>
                    {p.osm && <p className="text-muted-foreground">{t("land.mappedAs", { tags: p.osm.join(", ") })}</p>}
                    <p className="text-[11px] text-muted-foreground/80">{t("land.caveat")}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => useLandSearch.getState().show(match)}
                    aria-label={t("land.showAria", { n: i + 1 })}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Eye className="size-3.5" aria-hidden />
                    {t("common.show")}
                  </button>
                  <button
                    type="button"
                    onClick={() => use(match)}
                    disabled={used === p.id}
                    aria-label={t("land.useAria", { n: i + 1 })}
                    className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                  >
                    {used === p.id && <Check className="size-3.5" aria-hidden />}
                    {used === p.id ? t("land.inUse") : t("land.use")}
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
