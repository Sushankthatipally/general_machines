import { parseOpenLand, type OpenLandData } from "./data";

export const OPEN_LAND_URL = "/data/open-land.json";

let cached: Promise<OpenLandData> | null = null;

/** Loads the baked open-land file once per page. A failed load is not cached, so the next call tries again. */
export function loadOpenLand(fetchFn: typeof fetch = fetch): Promise<OpenLandData> {
  cached ??= fetchFn(OPEN_LAND_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Open land data did not load (${r.status}).`);
      return r.json();
    })
    .then(parseOpenLand)
    .catch((err: unknown) => {
      cached = null;
      throw err;
    });
  return cached;
}
