"use client";

import { useEffect, useState } from "react";
import type { LandQuery } from "@/lib/chat/land-request";
import { n0 } from "@/lib/chat/format";
import { ringCentroid } from "@/lib/context";
import { loadOpenLand } from "@/lib/landsearch/data";
import { searchOpenLand, type OpenLandQuery } from "@/lib/landsearch/search";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";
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
  // Fixed when the card first shows, so panning the map later does not move the search.
  const [near] = useState<LngLat | null>(() =>
    query.near === "plot" && ring.length >= 3 ? ringCentroid(ring) : query.near === "pin" && pin ? pin : mapCenter,
  );
  const [empty, setEmpty] = useState(false);
  const search: OpenLandQuery = {
    minSqm: query.minSqm,
    ...(query.maxSqm !== undefined ? { maxSqm: query.maxSqm } : {}),
    ...(query.targetSqm !== undefined ? { targetSqm: query.targetSqm } : {}),
    ...(near ? { near } : {}),
    limit: 5,
  };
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
          <p className="text-xs text-muted-foreground">Or make a plot of that size by hand instead:</p>
          <PlotCard
            proposal={{ at: query.near === "pin" ? "pin" : "map-center", areaSqm: target, size: `${n0(target)} sqm` }}
          />
        </>
      )}
    </div>
  );
}
