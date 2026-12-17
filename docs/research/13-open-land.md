# Find open land

"Search for 1000 sqm open land" finds real spots in the demo area where nothing is mapped, along a public road, inside the ย.8 zone. It is not a land listing.

**Looks open in OpenStreetMap; check on site. Not a listing.** Every result and the list header say this. A spot that looks open in our data can be a car park, a private garden, a yard, a building OSM and Google have not mapped yet, or land that is simply not for sale. Nothing here says who owns it or whether it is for sale.

## What the app does

- The chat or a search box turns the request into a size range (`parseLandQuery`): "100 sqm", "1,000 sqm", "1 rai", "1 ไร่", "400 sq wah", "1 rai 2 ngan", "between 1 and 2 rai". A plain size means about that size, 0.8 to 1.4 times it, so 1,000 sqm searches 800 to 1,400 sqm. "Exactly" keeps it within 5%. "At least" and "or more" leave the top open; "up to" and "under" leave the bottom open. 1 rai = 4 ngan = 400 sq wah = 1,600 sqm.
- `searchOpenLand` ranks the baked spots. Whole spots in the range come first, closest to the asked size (in 10% steps), then on the wider road, then nearer to a point if one is given (the pin or the map centre). A spot bigger than the range is offered after those as a plot of the asked size carved out of it, on the same road front, and it says "in an open area of N sqm".
- Each result shows the area, the road it fronts and its width (marked estimated when the width is a class default), the nearest rail station on the same side of the Chao Phraya with a rough walk time, and any OSM tag that says what the land is used for (car park, garden, grass, construction site). The walk time is the straight line times 1.3 at 80 m a minute, and is left out past 2 km (183 of 374 spots have one).
- When nothing fits, the list offers up to three of the nearest sizes there are, and tapping one searches again.
- "Show" flies the map to the spot and highlights it. "Use this plot" loads it like a drawn plot: the rectangle, with its front edge marked as the road edge at the road's width.

## How the spots were found

Script: `scripts/data/open-land/build_open_land.py`, run once; output `public/data/open-land.json` (374 spots, 141 KB).

1. Grid of 0.5 m cells over the demo box, in UTM zone 47N.
2. Marked as taken:
   - OSM building footprints (`buildings.geojson`, 6,359), grown by 1 m.
   - Google Open Buildings 2.5D Temporal (2023) `building_presence` of 0.5 or more, grown by 1 m. This catches buildings OSM does not have: 293,544 sqm of building pixels in the box are not in the OSM footprints.
   - Road corridors: half the road width either side of the centre line (`roads.geojson`, widths as in `04-site-data.md`), all classes including service roads.
   - Rail lines, 6 m either side (all lines in this box run on viaducts or at grade).
   - Water (rivers, khlongs, ponds; khlong centre lines at 10 m wide unless OSM gives a width).
   - Public, religious and protected grounds from OSM: schools, universities, temples and other places of worship, parks, pitches, playgrounds, sports grounds, hospitals, clinics, government offices, police, fire stations, courts, military land, cemeteries, railway land, land use education, religious, institutional, recreation ground.
   - Everything outside the ย.8 zone outline.
   After this, 22.4% of the zone is free.
3. Along every segment of a public road (primary, secondary, tertiary, unclassified, residential, living street; not service roads or slip roads) of at least 6 m, on both sides, the script measures at each metre how far the free land runs back from a line 0.5 m past the road edge, up to 80 m.
4. Each maximal rectangle under that depth profile is a candidate: front on the road, at least 5 m wide, 8 m deep and 80 sqm, depth at most 4 times the front. 4,496 candidates.
5. Near duplicates are dropped, largest first: a candidate goes when half of it lies inside one already kept. 464 left.
6. The biggest are kept per size band, and each spot gets the frontage road, the nearest station whose straight line to the spot does not cross the Chao Phraya, and any OSM car park, garden, grass, meadow, construction or brownfield outline covering at least 30% of it.

Counts in the baked file:

| Size | Spots |
| --- | --- |
| 80 to 200 sqm | 160 (of 250 found) |
| 200 to 500 sqm | 146 |
| 500 to 1,000 sqm | 44 |
| 1,000 to 1,600 sqm | 11 |
| 1,600 to 3,200 sqm (1 to 2 rai) | 11 |
| 3,200 sqm and up | 2 (largest 5,200 sqm) |

303 front residential sois (113 of them unnamed), 71 front tertiary, secondary or primary roads. 15 are tagged in OSM as a garden, grass, car park or construction site.

## Limits

- Open in map data is not vacant. OSM is incomplete in Bangkok; Open Buildings misses low or tree-covered roofs and is from 2023. Car parks, yards, gardens, markets, temporary structures and new buildings will show as open.
- Plots are rectangles fronting one road. Real land parcels have their own shapes and boundaries; we have no cadastral data (the Department of Lands map is not open data).
- Access: the front is on the road centre line's corridor. A canal, wall or private strip between the road and the land would not show.
- Road widths are mostly class defaults (318 of 374 spots), so the width rules on a used plot should be checked.
- Station walk times are a rule of thumb from the straight line, not a route. Khlongs and walls can make the real walk longer.
- Only the demo box and only zone ย.8.
- The land use outlines came from an Overpass mirror (overpass.kumi.systems) whose data was as of 2026-07-28, because the main instance returned errors; buildings and roads are from 2026-12-17.

## Sources and licences

- OpenStreetMap contributors, ODbL 1.0, via the Overpass API: buildings, roads, land use, water, public grounds.
- Google Open Buildings 2.5D Temporal, 2023, `building_presence` band, CC BY 4.0: tile `gs://open-buildings-temporal-data/v1/geotiffs/30e2c_2023_06_30/tile_e8vOJWI2QUE.tif`, read over HTTP for the demo box only.
- Bangkok City Plan 2556, zone ย.8 outline (`zone-y8.geojson`).

## How to rebuild

```
python3 -I scripts/data/open-land/fetch_landuse.py .tmp-data/open-land
UV_CACHE_DIR=.uv-cache uv run --no-project --with rasterio --with pyproj --with shapely --with numpy --with pillow \
  python -I scripts/data/open-land/build_open_land.py .tmp-data/open-land --preview .tmp-data/open-land/preview.png
```

Set `OVERPASS_URL` to a mirror if the main Overpass instance is busy. The first build reads the Open Buildings window over HTTP and keeps it in `.tmp-data/open-land/presence.tif`.
