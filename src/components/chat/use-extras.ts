"use client";

import { useEffect, useMemo, useState } from "react";
import { valueFacts, type SiteFacts } from "@/lib/chat/extras";
import type { Extras } from "@/lib/chat/fallback";
import { contextFacts, ringCentroid } from "@/lib/context";
import { loadSiteContext } from "@/lib/context/client";
import type { LngLat, PlotInput } from "@/lib/types";
import { landValue } from "@/lib/value";
import { nearbyRoads } from "@/lib/value/nearby";
import { useValueData } from "../value/useValueData";

/**
 * What is nearby and what the land is worth for the current plot, loaded the same way the panels
 * load them. Null while loading or when there is no plot.
 */
export function useExtras(input: PlotInput | null, ring: LngLat[], plotAreaSqm: number | null): Extras {
  const [site, setSite] = useState<{ key: string; facts: SiteFacts } | null>(null);
  const { data, lines } = useValueData();

  // Rounded so dragging a corner a little does not reload.
  const origin = input && ring.length >= 3 ? ringCentroid(ring) : null;
  const key = origin ? `${origin[0].toFixed(4)},${origin[1].toFixed(4)}` : "";

  useEffect(() => {
    if (!key) return;
    let live = true;
    const at = key.split(",").map(Number) as LngLat;
    loadSiteContext(at)
      .then((l) => live && setSite({ key, facts: { ...contextFacts(l.context), amenitiesFailed: l.amenitiesFailed } }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [key]);

  const value = useMemo(() => {
    if (!data || !input || plotAreaSqm === null) return null;
    const frontageRoads = input.roads.map((r) => r.roadName).filter((n): n is string => !!n);
    return valueFacts(landValue({ plotAreaSqm, frontageRoads, nearbyRoads: nearbyRoads(ring, lines) }, data), data);
  }, [data, lines, input, ring, plotAreaSqm]);

  return { site: site && site.key === key ? site.facts : null, value };
}
