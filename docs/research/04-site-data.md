# Site data for the demo area

Demo area: Phaya Thai / Samsen Nai, Bangkok. Centre lng 100.5125, lat 13.7875. Box (west, south, east, north) 100.5033, 13.7785, 100.5217, 13.7965, about 2 x 2 km. About 63% of the box is official ย.8 land (the rest is other zones). It was picked by scanning the official ย.8 polygons for boxes with the most ย.8 share, then keeping the one with a well-mapped, condo-heavy street grid (6,359 OSM buildings). Two other high-share boxes (Ratchayothin, Thonburi south) had only about 100 to 1,300 mapped buildings.

## Files

| File | What | Source | Licence |
|---|---|---|---|
| `public/data/zone-y8.geojson` | Official ย.8 polygons (LUP_ZONE = ย.๘), clipped to the box plus 1 km, simplified to about 0.5 m. Properties: LUP_ZONE, LUP_SUBZON, LUP_FAR, LUP_OSR, LUP_DEST, id | BMA City Plan 2556 layer, `GI_Platform/BMAGI_Planing/MapServer/1`, queried 2026-12-17 | Official public data from สำนักผังเมืองกรุงเทพมหานคร (BMA City Planning Department). No licence text found on the service; credit the source. |
| `public/data/buildings.geojson` | Building footprints with `height`, `height_source`, `building`, optional `levels`, `name` | Footprints: OpenStreetMap via Overpass API, queried 2026-12-17. Heights: OSM tags or Google Open Buildings 2.5D Temporal (2023) | ODbL (OSM); CC BY 4.0 or ODbL (Open Buildings) |
| `public/data/roads.geojson` | Roads with `name`, `name_th`, `name_en`, `highway`, `width`, `width_source`, optional `lanes`, `oneway` | OpenStreetMap via Overpass API, queried 2026-12-17 | ODbL |
| `public/data/demo-area.json` | Name, bbox `[west, south, east, north]`, centre `[lng, lat]` | Chosen here | n/a |

| `public/data/stations.geojson` | Rail transit stations (points): `name`, `name_th`, `name_en`, `network`, `line`, `colour`, optional `ref` | OpenStreetMap via Overpass, queried 2026-12-17 | ODbL |
| `public/data/rail-lines.geojson` | Rail lines (one feature per line): `id`, `name`, `network`, `line`, `colour` | OpenStreetMap route relations via Overpass, queried 2026-12-17, merged and simplified to about 3 m | ODbL |

Total size about 2.4 MB.

### Attribution text

Show in the app: "Map data © OpenStreetMap contributors (ODbL). Building heights: Google Open Buildings 2.5D Temporal (CC BY 4.0). Zoning: สำนักผังเมืองกรุงเทพมหานคร, Bangkok City Plan 2556."

## Assumptions

Buildings (height in metres, `height_source` says which rule was used):
1. `osm_height`: the OSM `height` tag. None of the buildings in this box has one.
2. `osm_levels`: `building:levels` x 3 m. Sources disagree on metres per level (3 to 3.66); 3 is used. 44 buildings.
3. `open-buildings-2.5d`: Google Open Buildings 2.5D Temporal, 2023 (building_height band). The 75th percentile of the raster inside the footprint, used when OSM has no height or levels, and only if it is at least 3 m. Heights are capped at 100 m in the source. The stated error (1.5 m) was only measured in North America, Europe and Japan. Our own check against the 44 OSM `building:levels` buildings in the box: correlation 0.92, raster about 0.87 of OSM height at the median. 6,070 buildings.
4. `default_class`: a default by OSM building class, only where the raster has no usable value (245 buildings). House, detached, terrace 6; residential 9; apartments and dormitory 15; commercial and retail 12; office and hotel 20; industrial and warehouse 8; sheds, garages 3; building=yes and unlisted classes 9. The app should show every non-OSM height as estimated.
5. Only OSM ways are used. Buildings mapped as multipolygon relations are left out, so a few large buildings with courtyards are missing.

Roads (`width` is the legal right-of-way including footpaths, in metres; `width_source` says which rule was used):
1. `osm_width`: OSM `width` plus a footpath allowance. No road in this box has a `width` tag.
2. `osm_lanes`: lanes x 3.25 m plus the allowance. If the way is a one-way carriageway of a divided trunk, primary or secondary road, the carriageway is mirrored and a 3 m median is added (`osm_lanes_divided`), because OSM draws each direction as its own way.
3. `default_class`: a default right-of-way by road class, with no allowance added: trunk 40, primary 30, secondary 24, tertiary 16, residential and unclassified 8, living street and service 6, links 10. 698 of 752 roads (93%).
4. Footpath allowance (both sides together): trunk, primary, secondary 6; tertiary 4; links 2; residential and unclassified 2; service, living street and motorway 0.

All estimated widths are guesses. Real soi widths vary a lot (many are 4 to 6 m), so the app must let the user override the width and show the source beside it. The `default_class` value is a starting point, not a survey.

## Rail transit

Bangkok-wide (box 13.49 to 14.08 N, 100.33 to 100.95 E), for a Transit layer with 500 m rings and the office "within 500 m of a station" rule.

- Lines: route relations (subway, light_rail, monorail, and train for the SRT Red Lines and ARL). Lines kept: BTS Sukhumvit, Silom, Gold; MRT Blue, Purple, Yellow, Pink and the Pink Muang Thong Thani branch; SRT Dark Red and Light Red; Airport Rail Link. Both directions are merged into one line. The Suvarnabhumi airport people mover is left out. `colour` is the OSM relation colour.
- Stations: OSM station nodes (railway=station or public_transport=station with station=subway, light_rail or monorail, or a BTS, MRT, SRT or ARL network tag). OSM route stop nodes are not the station nodes, so each station gets the lines that run within 150 m of it; interchange stations list several (`line` is joined with " / ", `network` with "/"). Stations with no line within 150 m are dropped, and duplicate nodes for one place and line set are merged. 185 stations, 11 lines.
- Limits: OSM only, as of the query date. Lines or stations still being built are included only if OSM already draws them in a route relation. Station points are OSM positions, not the exact platform or exit, so a 500 m ring is measured from that point. `name` is the English name, else the Thai one.

## Rebuild

The proxy step is only needed outside Thailand. Raw downloads go in a scratch folder outside `public/` (here `.tmp-data/`, not committed).

```
python -I scripts/data/fetch_osm.py .tmp-data        # Overpass, two queries, reads demo-area.json
python -I scripts/data/build_site_data.py .tmp-data  # writes buildings.geojson and roads.geojson
# zone: save the BMA query result as .tmp-data/y8.json (needs a Thai IP), then
UV_CACHE_DIR=.uv-cache uv run --no-project --with shapely python -I scripts/data/fetch_zone.py .tmp-data
python -I scripts/data/check_site_data.py            # asserts heights, widths, sources, size
```

The BMA query is `.../MapServer/1/query?where=LUP_ZONE='ย.๘'&outFields=*&outSR=4326&f=geojson`. It returned 27 ย.8 polygons for all of Bangkok. The service resets connections from outside Thailand; this extract was fetched through a Thai-IP SOCKS proxy. `fetch_zone.py` can also download by itself with `ZONE_PROXY=socks5h://host:port` and the `requests` and `pysocks` packages.

Raster heights (run after `build_site_data.py`): the demo box falls in one 12.5 km tile of 2023, `gs://open-buildings-temporal-data/v1/geotiffs/30e2c_2023_06_30/tile_e8vOJWI2QUE.tif`, found through the manifest `v1/manifests/31_EPSG_32647_2023_06_30.json` (public, no login). The file is about 1.9 GB, so it is not committed.

```
curl -o .tmp-data/tile.tif https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/30e2c_2023_06_30/tile_e8vOJWI2QUE.tif
UV_CACHE_DIR=.uv-cache uv run --no-project --with rasterio --with pyproj --with shapely python -I scripts/data/add_open_buildings_heights.py .tmp-data/tile.tif
```

Rail data:

```
python -I scripts/data/fetch_rail.py .tmp-rail
UV_CACHE_DIR=.uv-cache uv run --no-project --with shapely python -I scripts/data/build_rail_data.py .tmp-rail
```

Overpass was used at dev time only. The app never calls it.

## Check script

`scripts/data/check_site_data.py` fails if any building lacks a positive `height` or a valid `height_source`, any road lacks a positive `width` or valid `width_source`, the zone or area file is missing or empty, there are fewer than 100 stations or 8 lines, a station lacks a name, network, line or point, a line lacks a name, network or colour, or the data files together exceed 5 MB.
