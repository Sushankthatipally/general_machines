"use client";

import { useEffect, useState } from "react";
import { linesFromGeoJson, type NamedLine } from "@/lib/value/nearby";
import type { ValueData } from "@/lib/value/types";

const cache = new Map<string, Promise<unknown>>();
function load<T>(url: string): Promise<T> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url} ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p as Promise<T>;
}

/** The land value file and the demo-area road lines, loaded once. */
export function useValueData(): { data: ValueData | null; lines: NamedLine[]; error: boolean } {
  const [state, setState] = useState<{ data: ValueData | null; lines: NamedLine[]; error: boolean }>({ data: null, lines: [], error: false });
  useEffect(() => {
    let live = true;
    Promise.all([load<ValueData>("/data/land-value.json"), load<GeoJSON.FeatureCollection>("/data/roads.geojson").then(linesFromGeoJson).catch(() => [])])
      .then(([data, lines]) => live && setState({ data, lines, error: false }))
      .catch(() => live && setState({ data: null, lines: [], error: true }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}
