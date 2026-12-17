# Site context: nearby places and flooding

What a Bangkok developer and their buyer ask first about a plot: how far is the train, which schools,
hospitals, malls, markets, parks and universities are close, and does it flood. All data here is free
and open, and every fact carries its source.

## What the panel shows

- For each category, the count within 1 km of the plot centre (straight line) and the nearest three with
  minutes on foot.
- Rail stations always list the nearest three, even past 1 km, because the station file covers all of Bangkok.
- Flooding: distance to the nearest cell a satellite radar map flagged as likely flooded in the
  27 September 2026 rain event, and how many flagged cells lie within 1 km.
- A "Show on map" switch that hands the points (GeoJSON) to the map.
- Attribution for OSM (ODbL) and the flood map (CC BY) under the list.

## Sources

| Data | File | Source | Licence | Date |
| --- | --- | --- | --- | --- |
| Schools, hospitals, malls, department stores, markets, parks, universities, colleges | `public/data/context-poi.json` (94 places) | OpenStreetMap via Overpass API (https://overpass-api.de, mirror https://maps.mail.ru/osm/tools/overpass/api/interpreter) | ODbL 1.0, https://www.openstreetmap.org/copyright | OSM base 2026-12-17 |
| Rail stations | `public/data/stations.geojson` (existing) | OpenStreetMap via Overpass, see 04-site-data.md | ODbL 1.0 | 2026-12-17 |
| Roads for walking routes | `public/data/roads.geojson` (existing) | OpenStreetMap via Overpass, see 04-site-data.md | ODbL 1.0 | 2026-12-17 |
| Flood cells | `public/data/context-flood.json` (340 cells, 8 KB) | EOS-RS Flood Proxy Map: Bangkok, Thailand, Floods, 29 September 2026, v0.8, Earth Observatory of Singapore Remote Sensing Lab, from Copernicus Sentinel-1. https://data.humdata.org/dataset/eos-rs-thailand-flood-bangkok-sep-2026, event page https://sf.earthobservatory.sg/event/EOSRS_2026_016_THA_FL_202609_Bangkok | CC BY (HDX `cc-by`), credit "EOS-RS, contains modified Copernicus Sentinel data (2026)" | Radar pass 2026-09-27 |

OSM tags used: `amenity=school`, `amenity=hospital`, `amenity=university|college`,
`shop=mall|department_store`, `amenity=marketplace`, `leisure=park`. Ways and relations use their centre point.
Names use `name:en`, else `name` (many are Thai only).

## How distances work

- Walk speed 80 m a minute (4.8 km/h).
- Inside the demo area: shortest route along the OSM road lines (roads that share a vertex are joined,
  motorways left out), plus the straight walk from each end to its nearest road. A place more than 200 m
  from any road, or outside the road file, gets an estimate instead.
- Estimate: straight line x 1.3, marked with "~" in the panel and "straight line x 1.3" in the chat facts.
- The road file has no footpaths, so routes can run a little long. It also stops at the demo box edge:
  across the Chao Phraya (for example Bang Phlat station from the demo centre) the panel shows an estimate
  that does not know where the bridge is, so the real walk is longer.

## Outside the demo area

The panel asks a public Overpass server for the same tags within 1 km of the plot centre, once per
~100 m spot per session (in-memory cache), trying overpass-api.de and then the mail.ru mirror.
Walks are estimates there because the road file does not reach. If Overpass is down the panel says so and
still shows stations and flooding. Earlier research (03-site-data-and-stack.md) notes the Overpass
usage policy discourages apps that lean on the public server; one small query per plot placed outside
the demo area keeps this light, and the demo area never calls it.

## Flood data search

| Candidate | Verdict |
| --- | --- |
| BMA Drainage and Sewerage Department flood-risk points (จุดเสี่ยงน้ำท่วม, about 216 points for 2025), https://dds.bangkok.go.th | Not usable: published as lists in news and PDFs, no coordinates or GIS download found. |
| BMA open data, https://data.bangkok.go.th | Could not check: the server reset the connection. |
| Thailand open data, https://data.go.th (CKAN API) | Blocked by a bot check for the API. Dataset `ced48` (BMA risk areas register, 2568) is a general hazard list, not flood points. |
| GISTDA repeated flood areas 2011 to 2023 (พื้นที่น้ำท่วมซ้ำซาก), https://opendata.gistda.or.th/en/dataset/disasters-01 | Best data (polygons with yearly counts, Open Data Common licence), but the API needs a registered key. Not used; a key would make this the better source. |
| GISTDA flood check and STAC services | Need a key or token. |
| Traffy Fondue flood complaints (Hugging Face copy) | District level only, no coordinates. |
| EOS-RS Flood Proxy Map, Sep 2026, on HDX | **Used.** Keyless download, CC BY, 30 m pixels. |

What the flood figure means: cells where Sentinel-1 radar saw new standing water on 27 September 2026,
after heavy rain. It is one event, preliminary (v0.8), and the publisher warns it is less reliable over
dense urban areas, where radar double bounce hides water between buildings. So "no flagged cell nearby"
does not mean "does not flood". The panel and the chat say this.

## Rebuild

```sh
mkdir -p .tmp-context
OVERPASS_URL=https://maps.mail.ru/osm/tools/overpass/api/interpreter python3 -I scripts/data/context/fetch_poi.py .tmp-context
python3 -I scripts/data/context/build_poi.py .tmp-context

# flood: download the zip from the HDX page above into its own folder and unzip it, then
UV_CACHE_DIR=.uv-cache uv run --no-project --with rasterio --with numpy \
  python -I scripts/data/context/build_flood.py .tmp-context/hdx/EOSRS_2026_016_THA_FL_20260929_FPM_S1_Bangkok_v0.8.tif
```

`fetch_poi.py` grows the demo box by about 1.2 km so a plot at the edge still sees everything within 1 km.
`build_flood.py` keeps cells within about 6.5 km of the demo box, grouping 4 x 4 pixels (about 120 m) into one
point. The panel reports "none within N km" when the nearest cell is past the edge of the extract.

## For the chat

`contextFacts(computeContext(...))` from `src/lib/context` returns plain facts: counts, nearest three per
category with minutes and method, the flood figure with its caveat, and the sources with licences.
On the server, build the input from the same files: `parseBakedPoi`, `parseStations`, `parseFlood` and
`buildWalkGraph(roads.geojson)`.
