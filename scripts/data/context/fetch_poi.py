"""Download amenities around the demo box from Overpass, once.

Usage: [OVERPASS_URL=...] python -I scripts/data/context/fetch_poi.py <out_dir>
Writes <out_dir>/poi.json (raw Overpass output, untrusted).
The box is the demo area from public/data/demo-area.json grown by PAD degrees (about 1.2 km),
so a plot at the edge of the demo area still sees everything within 1 km.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
# Main instance by default; set OVERPASS_URL to a mirror from wiki.openstreetmap.org/wiki/Overpass_API when it is full.
URL = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
UA = "plotline-dataprep/1.0 (one-off extract for a take-home, github.com/Sushankthatipally/general_machines)"
PAD = 0.011

# Same filters as src/lib/context/overpass.ts; keep the two in step.
FILTERS = [
    'nwr["amenity"="school"]',
    'nwr["amenity"="hospital"]',
    'nwr["amenity"~"^(university|college)$"]',
    'nwr["shop"~"^(mall|department_store)$"]',
    'nwr["amenity"="marketplace"]',
    'nwr["leisure"="park"]',
]


def main() -> None:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    w, s, e, n = json.loads((ROOT / "public/data/demo-area.json").read_text())["bbox"]
    box = f"({s - PAD},{w - PAD},{n + PAD},{e + PAD})"
    body = "".join(f"{f}{box};" for f in FILTERS)
    query = f"[out:json][timeout:90];({body});out center tags;"
    data = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(4):
        try:
            req = urllib.request.Request(URL, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                (out_dir / "poi.json").write_bytes(r.read())
            print("ok", box)
            return
        except Exception as ex:  # busy server: wait and retry
            print("retry", attempt, ex)
            time.sleep(20)
    raise SystemExit("Overpass failed")


if __name__ == "__main__":
    main()
