# Free data and AI APIs for the Bangkok plot tool

Checked 2026-12-17 by web search snippets only. I did not open the full terms pages, so confirm numbers before relying on them. Items marked (unverified) came back thin.

## Table

| Need | Source | Verdict | Key? | Notes |
|---|---|---|---|---|
| Basemap + 3D buildings | OpenFreeMap (openfreemap.org) | USE | None | No limits, no signup. Buildings layer has `render_height` and `render_min_height` (derived from OSM levels/height tags, so many Bangkok buildings will be flat guesses). |
| Building heights | Overture buildings (PMTiles, docs.overturemaps.org) | USE (prebuilt) | None | Free. Can cut a Bangkok bbox with `pmtiles extract`. Height coverage in Bangkok unconfirmed. Licence is ODbL for the OSM-derived part (share-alike, attribute). Preprocess offline into `public/data`. |
| Building heights | Google Open Buildings 2.5D Temporal (2016-2023, height raster) | MAYBE | None | Public GCS download exists without Earth Engine (catalog page links a notebook; unofficial bulk tool: github.com/saiga143/google-2.5d-bulk-download). Raster, coarse (about 4 m effective), noisy per building. Good fallback to fill missing heights. Check licence on the dataset page before shipping derived data. |
| Building heights | Microsoft footprints, GlobalBuildingAtlas | SKIP | None | Footprints only or coverage unconfirmed. Overture already merges Microsoft. |
| Building heights | BMA / GISTDA 3D or LiDAR | SKIP | n/a | Found no free download. A Bangkok footprint layer exists without heights. |
| Transit stations | OpenStreetMap via Overpass, or Wikipedia list for codes | USE | None | Query `station` nodes in Bangkok once, save JSON in `public/data`. No runtime call. Wikidata and a GTFS feed for BTS/MRT not confirmed (Transitland `th~namtang` may be buses only). |
| Road right-of-way width | No official open source found | SKIP | n/a | OSM has `width` on few roads. Use the road width the user picks (plan already asks for it); optionally show OSM `width`/`lanes` as a hint. |
| Geocoding / search | Nominatim public server | SKIP for live search | None | 1 request/s for the whole app, no autocomplete, needs custom User-Agent, policy also says LLM-written code must follow it. Fine for one-off build-time lookups. |
| Geocoding / search | Photon (photon.komoot.io) | MAYBE | None | Free, supports typeahead, fair use, throttled, "demo" status, no guarantees. Use as primary with a clear fallback. |
| Geocoding / search | MapTiler geocoding | MAYBE | MapTiler key | Free plan about 1,000 search sessions and 100k requests/month (third-party figures), non-commercial, logo required. Thai coverage unverified. |
| Geocoding / search | Longdo Map API | MAYBE | Longdo key | Best Thai address/POI data. Free-plan numbers not published in what I found. Key via api.longdo.com/console. |
| Geocoding | Google Geocoding / Places | SKIP | Billing | Needs a billing account. |
| Photoreal 3D | Google Photorealistic 3D Tiles | SKIP | Google key + billing | About 1,000 free root-tile requests/month per the pricing table I saw, then paid. Overkill and ties us to Cesium/deck.gl, not our three.js envelope. |
| 3D / terrain | Cesium ion Community | SKIP | Cesium token | Free for non-commercial/evaluation only. Not needed. |
| Satellite imagery | Esri World Imagery | MAYBE | Maybe ArcGIS key | Free developer tier (older blog: 2M tiles/month). Attribution required. Commercial terms unclear. Optional layer toggle only. |
| Terrain | Open-Meteo elevation (90 m DEM) | MAYBE | None | Non-commercial, CC-BY, under 10k calls/day. Bangkok is flat (about 1-2 m), so skip unless needed. |
| Sun position | `suncalc` npm library | USE | None | Runs in the browser, no API. Use for the shadow/sun study. |
| Basemap alt | Protomaps, MapTiler tiles | SKIP | n/a | OpenFreeMap covers it. Not researched further. |
| AI | Gemini API free tier | USE | Gemini key | See below. |

## Gemini notes

- Get a key from Google AI Studio. New projects start on the free tier.
- Free tier prompts and responses may be used to improve Google products. The paid tier is not used for training. Never send anything private (user plots are fine, resume and keys are not).
- Per-model limits are only shown in AI Studio now, and third-party figures disagree (roughly 5-15 requests/min and tens to a thousand per day, with reports of cuts). Plan for 429s: retry, cache by plot hash, and keep a rule-based fallback so the demo never depends on AI.
- Model names change fast. Snapshots showed `gemini-3.6-flash`, `gemini-3.5-flash-lite` and a shutdown date for `gemini-2.5-flash-lite`. Read the live models page, and keep the model id in one env var, not hard-coded.
- Use it for: plain-language summary of the checklist, concept design descriptions, "why did this fail". Use structured JSON output. Do not use it for any pass/fail decision. Rules stay in the TS engine.
- Server-side only (Next route handler), key in a Vercel env var. Never ship it to the browser.
- Alternatives with free tiers (Groq, OpenRouter free models, Hugging Face): not checked. Not needed unless Gemini limits bite.

## Keys

- Must create: **Gemini API key** (AI Studio).
- Optional: **Longdo Map key** (best Thai search), **MapTiler key** (backup geocoding and terrain).
- Need none: OpenFreeMap, Overture, Overpass/OSM, Photon, suncalc, Google 2.5D downloads.

## Recommended data plan

Build-time scripts (data teammate) pull Overture and OSM for the Bangkok area plus stations into static files. Runtime calls only OpenFreeMap tiles, Photon or Longdo for search, and Gemini for text. Keep OSM/Overture/OpenFreeMap attribution on screen.

## Sources

- https://ai.google.dev/gemini-api/docs/pricing, https://ai.google.dev/gemini-api/docs/rate-limits, https://ai.google.dev/gemini-api/docs/deprecations
- https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1
- https://sola.kau.se/deprimap/2025/07/15/google-25d-download/
- https://docs.overturemaps.org/guides/buildings, https://docs.overturemaps.org/examples/overture-tiles/
- https://operations.osmfoundation.org/policies/nominatim/
- https://github.com/komoot/photon
- https://www.maptiler.com/cloud/terms/
- https://developers.google.com/maps/documentation/tile/usage-and-billing
- https://map.longdo.com/api/terms, https://api.longdo.com/console/
- https://openfreemap.org, https://maplibre.org/maplibre-gl-js/docs/examples/3d-buildings/
- https://cesium.com/platform/cesium-ion/pricing/
- https://open-meteo.com/en/terms
- https://developers.arcgis.com/documentation/mapping-apis-and-services/maps/services/basemap-layer-service/
- https://wiki.openstreetmap.org/wiki/Bangkok_MRT, https://en.wikipedia.org/wiki/List_of_rapid_transit_stations_in_Bangkok
- https://doaj.org/article/448dd0415be04be894eea68b62afa6fe
