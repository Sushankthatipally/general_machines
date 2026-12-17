/** Site context as plain facts the chat can quote, with their sources. Pure. */
import { DETOUR, WALK_M_PER_MIN } from "./distance";
import type { Place, SiteContext } from "./types";

export const OSM_SOURCE = {
  name: "OpenStreetMap contributors",
  licence: "ODbL 1.0",
  url: "https://www.openstreetmap.org/copyright",
} as const;

const METHOD = { network: "along roads", estimate: `straight line x ${DETOUR}` } as const;

function place(p: Place) {
  return {
    name: p.name,
    ...(p.nameTh ? { nameTh: p.nameTh } : {}),
    ...(p.detail ? { detail: p.detail } : {}),
    walkM: Math.round(p.walkM),
    walkMin: p.walkMin,
    method: METHOD[p.method],
  };
}

export function contextFacts(ctx: SiteContext) {
  const f = ctx.flood;
  return {
    plotCentre: { lng: Math.round(ctx.origin[0] * 1e6) / 1e6, lat: Math.round(ctx.origin[1] * 1e6) / 1e6 },
    walking: `Walk times at ${WALK_M_PER_MIN} m a minute. "along roads" is the shortest route on OSM road lines; "straight line x ${DETOUR}" is an estimate where no route was found.`,
    nearby: ctx.categories.map((c) => ({
      category: c.label,
      withinM: ctx.radiusM,
      count: c.count,
      nearest: c.nearest.map(place),
    })),
    flood: f
      ? {
          coveredByMap: f.covered,
          nearestFlaggedCellM: f.nearestM === null ? null : Math.round(f.nearestM),
          searchedUpToM: Math.round(f.searchedM),
          flaggedCellsWithinM: { m: ctx.radiusM, cells: f.cellsWithin },
          observed: f.observed,
          meaning: "Cells a satellite radar map flagged as likely standing water during one rain event. Not a flood risk rating.",
          caveat: f.caveat,
          source: `${f.source}. ${f.attribution}`,
          licence: f.licence,
          url: f.url,
        }
      : null,
    sources: [
      { what: "Amenities, stations, roads", by: OSM_SOURCE.name, licence: OSM_SOURCE.licence, url: OSM_SOURCE.url, via: ctx.poiSource === "baked" ? "file baked from Overpass API" : "live Overpass API" },
      ...(f ? [{ what: "Flood map", by: f.attribution, licence: f.licence, url: f.url, via: "file baked from the GeoTIFF" }] : []),
    ],
  };
}

export type ContextFacts = ReturnType<typeof contextFacts>;
