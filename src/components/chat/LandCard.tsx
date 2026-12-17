"use client";

import { useEffect, useState } from "react";
import { landSearchQuery, type LandQuery } from "@/lib/chat/land-request";
import { n0 } from "@/lib/chat/format";
import { ringCentroid } from "@/lib/context";
import { loadOpenLand } from "@/lib/landsearch/data";
import { searchOpenLand, type OpenLandQuery } from "@/lib/landsearch/search";
import { useI18n } from "@/lib/i18n/useI18n";
import { useStore } from "@/lib/store";
import { OpenLandResults } from "../landsearch/OpenLandResults";
import { PlotCard } from "./PlotCard";

/**
 * Open land the chat was asked to find. The search runs here in the browser, around the pin, the
 * middle of the map or the current plot as it was when asked. With no match it also offers to make
 * a plot of that size instead.
 */
export function LandCard({ query }: { query: LandQuery }) {
  const pin = useStore((s) => s.pin);
  const mapCenter = useStore((s) => s.mapCenter);
  const ring = useStore((s) => s.ring);
  const { t } = useI18n();
  // Fixed when the card first shows, so panning the map or using a result does not move the search.
  const [search] = useState<OpenLandQuery>(() => {
    const near = query.near === "plot" && ring.length >= 3 ? ringCentroid(ring) : query.near === "pin" && pin ? pin : mapCenter;
    return landSearchQuery(query, near, ring);
  });
  const [empty, setEmpty] = useState(false);
  const key = JSON.stringify(search);

  // The results list runs the same search; this only decides whether to offer a plot by hand.
  useEffect(() => {
    let live = true;
    loadOpenLand()
      .then((data) => live && setEmpty(searchOpenLand(JSON.parse(key) as OpenLandQuery, data).length === 0))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [key]);

  const target = query.targetSqm ?? query.minSqm;
  return (
    <div className="space-y-2">
      <OpenLandResults query={search} />
      {empty && query.near !== "plot" && (
        <>
          <p className="text-xs text-muted-foreground">{t("chat.land.orMake")}</p>
          <PlotCard
            proposal={{ at: query.near === "pin" ? "pin" : "map-center", areaSqm: target, size: `${n0(target)} sqm` }}
          />
        </>
      )}
    </div>
  );
}
