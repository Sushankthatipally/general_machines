# Bangkok site data and stack (research agent report)

Raw report from a research subagent on 2026-12-17. Not yet verified line by line.

I found free, no-login sources for both footprints and roads. The weak point is height: in Bangkok almost every building's height has to be estimated. I used web search and fetch only, and created, changed or pushed nothing.

## 1. OpenStreetMap buildings and heights
- Thailand-wide counts from taginfo.geofabrik.de, data as of 2026-12-16: 1,814,549 objects tagged `building`, 5,749 with `height` (about 0.3%) and 48,334 with `building:levels` (about 2.7%). These are country totals. I could not get a Bangkok-only count. High confidence. Sources: https://taginfo.geofabrik.de/asia:thailand/api/4/key/stats?key=height and the same URL with `key=building` or `key=building:levels`.
- A blog audit found 84.6% of Bangkok buildings at the 4 m default. It gives no date or method, so treat it as indicative only.
- Sources disagree on how many metres one level is worth: 3 m (OSM-3D wiki, https://wiki.openstreetmap.org/wiki/OSM-3D.org) versus 3.66 m (a secondary source for OpenMapTiles). The official OpenMapTiles schema only says `render_height` is "approximated", so the 3.66 m factor and 5 m default are unconfirmed (https://openmaptiles.org/schema/).

## 2. Other building datasets
- **Overture buildings:** has `height`, `num_floors`, `min_height` and `roof_height` (in metres), and is ODbL (https://docs.overturemaps.org/schema/reference/buildings/building/, https://docs.overturemaps.org/attribution/). Its heights come mostly from OSM, so in Bangkok it adds footprints, not heights. Medium confidence.
- **Google Open Buildings 2.5D Temporal:** Thailand is listed ("THA Thailand"). It is a yearly raster for 2016 to 2023, about 4 m effective resolution, heights capped at 100 m. The stated error is 1.5 m, but that was "only evaluated in North America, Europe, and Japan". Licence is your choice of CC BY 4.0 or ODbL, and it downloads from Earth Engine or Google Cloud Storage (https://sites.research.google/gr/open-buildings/temporal/). High confidence. The 100 m cap means towers in Sathorn and Ratchada will come out too short.
- **Microsoft footprints:** heights only for some regions, and Thailand is not listed (https://github.com/microsoft/GlobalMLBuildingFootprints). The licence is a conflict: the repo now says CDLA-Permissive-2.0, while Overture's attribution page still says ODbL.
- **Thai government data:** none with heights found, which matches https://github.com/Thrivbe/situational-globe/issues/5. I found no Thai-language source.

## 3. Map tile providers (current pricing pages)
| Provider | Free | Commercial use | Heights |
|---|---|---|---|
| OpenFreeMap | No key, "no limits"; attribution required; no warranty, "may discontinue at any time" | FAQ says "Yes." (https://openfreemap.org/, /tos/) | `render_height`, from OSM |
| MapTiler | 5,000 sessions and 100,000 requests a month, logo shown, pauses at the cap | "Testing, PoC… non-commercial"; paid from $30/month (https://www.maptiler.com/cloud/pricing/) | From OSM |
| Stadia | 200,000 credits a month | "Commercial use not allowed"; Starter $20/month (https://stadiamaps.com/pricing/) | From OSM |
| Protomaps | Hosted API needs a key and is non-commercial; self-hosted PMTiles are ODbL (https://protomaps.com/api) | Yes, if self-hosted | `height`, `min_height` from z15 (https://docs.protomaps.com/basemaps/layers) |

All four take their heights from OSM, so Bangkok will look flat on every one of them.

## 4. Google Photorealistic 3D Tiles
- Cost: 1,000 free root requests a month, then $6.00 per 1,000 (falling to $2.40 above 5M). One root request covers about 3 hours of tile loading (https://developers.google.com/maps/billing-and-pricing/pricing, https://developers.google.com/maps/documentation/tile/3d-tiles). High confidence.
- Rules: no extracting or tracing objects, "build 3D or terrain models" is prohibited, offline use is prohibited, and the attribution line must always show (https://developers.google.com/maps/documentation/tile/policies).
- Not verified: Bangkok coverage (an old forum report said Bangkok was missing). Google's page names only Cesium as a renderer. deck.gl `Tile3DLayer` and the three.js 3DTilesRenderer have Google examples, but deck.gl inside MapLibre has open bugs.

## 5. Roads, names and widths
- OSM Thailand: 2.95M highway ways. Only 18,640 combine `highway` with `width` (about 0.6%), 100,627 ways have `lanes` (3.4%), and `est_width` appears 30 times. `name:th` and `name:en` are both in use (taginfo combinations, same site). High confidence.
- OSM `width` is kerb to kerb in metres and excludes sidewalks (https://wiki.openstreetmap.org/wiki/Key:width). Overture roads carry `width_rules`, `lanes` and names under ODbL (https://docs.overturemaps.org/schema/v1.18.0/reference/transportation/segment/).
- Overpass public server: about 10,000 requests and 1 GB a day, HTTP 429 when throttled. Its policy says an app for more than OSM mappers that relies on the public instance as its backend is a problem (https://dev.overpass-api.de/overpass-doc/en/preface/commons.html). Use it during development, then pre-extract the data (Geofabrik Thailand PBF or Overture).
- Width estimate: use `width`, else `lanes` × lane width, else a default per road class, and label it as estimated. The lane width (3.0 to 3.5 m) is my assumption; I did not verify it. The Thai terms ถนน (thanon, road) and ซอย (soi, side lane) are general knowledge; I found no source for them.
- Road the plot faces: for each plot edge, find the nearest road segment that runs roughly parallel to it (turf `nearestPointOnLine` plus a bearing check).

## 6. JavaScript libraries
- **Drawing:** Terra Draw with `terra-draw-maplibre-gl-adapter`; MapLibre has an official example (https://maplibre.org/maplibre-gl-js/docs/examples/draw-geometries-with-terra-draw/).
- **Turf `buffer`:** uses `@turf/jsts` and d3-geo, distances default to kilometres, and negative buffers "may be invalid" (https://turfjs.org/docs/api/buffer). Issue #745 reports NaN coordinates.
- **polygon-clipping:** union, intersection, difference and xor only, no offsetting (https://github.com/mfogel/polygon-clipping).
- **Clipper2 ports:** `clipper2-ts` (TypeScript, has `inflatePaths`) or `clipper2-wasm`. Angus Johnson's docs confirm the offset behaviour (https://www.angusj.com/clipper2/Docs/Units/Clipper.Offset/_Body.htm). Set `arcTolerance` explicitly; a value of 0 was reported as very slow. I could not open the npm page (403), so the exact version is unverified.

## Recommendation
1. **Base map:** MapLibre with OpenFreeMap. It is free, allows commercial use, and needs no key. The trade-off is no SLA, so keep Protomaps PMTiles as a self-hosted fallback.
2. **Buildings:** a one-time preprocessing step over a Bangkok bounding box. Take Overture footprints. For height, use the OSM `height` tag, else `building:levels` × 3 m, else the 75th percentile of the Open Buildings 2.5D raster inside the footprint, else a default. For towers over 100 m use Wikidata or published heights. Store a `height_source` per building, show estimated ones paler, and serve the result as your own PMTiles extruded with `fill-extrusion`. The trade-off is satellite error (only checked outside Asia) and imagery that stops at 2023.
3. **Roads:** pre-extract OSM or Overture roads with `name:th`, `name:en`, `width` and `lanes` into the same tiles. Do not call Overpass live in production.
4. **Setbacks:** convert the plot to metres (UTM 47N, EPSG:32647) and use Clipper2 (miter join) for an even inset. For different setbacks per edge (front versus side), make a strip along each edge as deep as its setback and subtract them from the plot. That works on concave plots, where a single negative buffer can produce invalid shapes. Check every result is a valid polygon.
5. **Massing:** MapLibre `fill-extrusion` is enough for stacked blocks. Sloped planes (sky-plane limits) need a three.js custom layer or deck.gl.
6. **Google 3D Tiles:** leave out of the first version. Bangkok coverage is unverified, the rules forbid deriving anything from it, it costs $6 per 1,000 sessions after the free 1,000, and mixing it with MapLibre is buggy. At most, offer it later as a view-only "photoreal" toggle.