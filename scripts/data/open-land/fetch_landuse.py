"""Download land use, water and public-ground outlines for the demo box from Overpass, once.

Usage: [OVERPASS_URL=...] python -I scripts/data/open-land/fetch_landuse.py <out_dir>
Writes <out_dir>/landuse.json (raw Overpass output, untrusted; parsed as JSON only later).
Reads the box from public/data/demo-area.json, grown a little so edge plots see their neighbours.
Data: OpenStreetMap contributors, ODbL 1.0.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
URL = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
UA = "plotline-dataprep/1.0 (one-off extract for a take-home, github.com/Sushankthatipally/general_machines)"
PAD = 0.002  # about 200 m

FILTERS = [
    # Water: areas and lines (khlongs are often only a centre line).
    'wr["natural"="water"]',
    'wr["waterway"="riverbank"]',
    'way["waterway"~"^(river|canal|stream|drain|ditch)$"]',
    'wr["landuse"~"^(reservoir|basin)$"]',
    # Public, religious and protected grounds.
    'wr["landuse"~"^(cemetery|military|railway|religious|education|recreation_ground|government|institutional)$"]',
    'wr["leisure"~"^(park|garden|pitch|playground|sports_centre|stadium|track)$"]',
    'wr["amenity"~"^(school|university|college|kindergarten|place_of_worship|monastery|hospital|clinic|townhall|police|fire_station|courthouse|prison|grave_yard|public_building|library)$"]',
    'wr["office"="government"]',
    'wr["government"]',
    'wr["military"]',
    'way["railway"~"^(rail|light_rail|monorail|narrow_gauge)$"]',
    # Not excluded, only reported on a result: in use, or a hint the land is changing.
    'wr["amenity"="parking"]',
    'wr["landuse"~"^(construction|brownfield|greenfield|grass|meadow)$"]',
]


def main() -> None:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    w, s, e, n = json.loads((ROOT / "public/data/demo-area.json").read_text())["bbox"]
    box = f"({s - PAD},{w - PAD},{n + PAD},{e + PAD})"
    body = "".join(f"{f}{box};" for f in FILTERS)
    query = f"[out:json][timeout:120];({body});out tags geom;"
    data = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(4):
        try:
            req = urllib.request.Request(URL, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                (out_dir / "landuse.json").write_bytes(r.read())
            print("ok", box)
            return
        except Exception as ex:  # busy server: wait and retry
            print("retry", attempt, ex)
            time.sleep(20)
    raise SystemExit("Overpass failed")


if __name__ == "__main__":
    main()
