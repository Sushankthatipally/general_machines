# Site data for the demo area

Demo area: Phaya Thai / Samsen Nai, Bangkok. Centre lng 100.5125, lat 13.7875. Box (west, south, east, north) 100.5033, 13.7785, 100.5217, 13.7965, about 2 x 2 km. About 63% of the box is official ย.8 land (the rest is other zones). It was picked by scanning the official ย.8 polygons for boxes with the most ย.8 share, then keeping the one with a well-mapped, condo-heavy street grid (6,359 OSM buildings). Two other high-share boxes (Ratchayothin, Thonburi south) had only about 100 to 1,300 mapped buildings.

## Files

| File | What | Source | Licence |
|---|---|---|---|
| `public/data/zone-y8.geojson` | Official ย.8 polygons (LUP_ZONE = ย.๘), clipped to the box plus 1 km, simplified to about 0.5 m. Properties: LUP_ZONE, LUP_SUBZON, LUP_FAR, LUP_OSR, LUP_DEST, id | BMA City Plan 2556 layer, `GI_Platform/BMAGI_Planing/MapServer/1`, queried 2026-12-17 | Official public data from สำนักผังเมืองกรุงเทพมหานคร (BMA City Planning Department). No licence text found on the service; credit the source. |
| `public/data/buildings.geojson` | Building footprints with `height`, `height_source`, `building`, optional `levels`, `name` | OpenStreetMap via Overpass API, queried 2026-12-17 | ODbL |
| `public/data/roads.geojson` | Roads with `name`, `name_th`, `name_en`, `highway`, `width`, `width_source`, optional `lanes`, `oneway` | OpenStreetMap via Overpass API, queried 2026-12-17 | ODbL |
| `public/data/demo-area.json` | Name, bbox `[west, south, east, north]`, centre `[lng, lat]` | Chosen here | n/a |

Total size about 2.2 MB.

### Attribution text

Show in the app: "Map data © OpenStreetMap contributors (ODbL). Zoning: สำนักผังเมืองกรุงเทพมหานคร, Bangkok City Plan 2556."

## Assumptions

Buildings (height in metres, `height_source` says which rule was used):
1. `osm_height`: the OSM `height` tag. None of the buildings in this box has one.
2. `osm_levels`: `building:levels` x 3 m. Sources disagree on metres per level (3 to 3.66); 3 is used. 44 buildings.
3. `default_class`: a default by OSM building class. House, detached, terrace 6; residential 9; apartments and dormitory 15; commercial and retail 12; office and hotel 20; industrial and warehouse 8; sheds, garages 3; building=yes and unlisted classes 9. 6,315 buildings (99%). The app should show these as estimated.
4. Only OSM ways are used. Buildings mapped as multipolygon relations are left out, so a few large buildings with courtyards are missing.

Roads (`width` is the legal right-of-way including footpaths, in metres; `width_source` says which rule was used):
1. `osm_width`: OSM `width` plus a footpath allowance. No road in this box has a `width` tag.
2. `osm_lanes`: lanes x 3.25 m plus the allowance. If the way is a one-way carriageway of a divided trunk, primary or secondary road, the carriageway is mirrored and a 3 m median is added (`osm_lanes_divided`), because OSM draws each direction as its own way.
3. `default_class`: a default right-of-way by road class, with no allowance added: trunk 40, primary 30, secondary 24, tertiary 16, residential and unclassified 8, living street and service 6, links 10. 698 of 752 roads (93%).
4. Footpath allowance (both sides together): trunk, primary, secondary 6; tertiary 4; links 2; residential and unclassified 2; service, living street and motorway 0.

All estimated widths are guesses. Real soi widths vary a lot (many are 4 to 6 m), so the app must let the user override the width and show the source beside it. The `default_class` value is a starting point, not a survey.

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

Overpass was used at dev time only. The app never calls it.

## Check script

`scripts/data/check_site_data.py` fails if any building lacks a positive `height` or a valid `height_source`, any road lacks a positive `width` or valid `width_source`, the zone or area file is missing or empty, or the three data files together exceed 5 MB.
