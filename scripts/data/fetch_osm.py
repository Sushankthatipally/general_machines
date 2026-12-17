"""Download buildings and roads for the demo box from Overpass, once.

Usage: python -I scripts/data/fetch_osm.py <out_dir>
Writes <out_dir>/buildings.json and <out_dir>/roads.json (raw Overpass output, untrusted).
Reads the box from public/data/demo-area.json.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
URL = "https://overpass-api.de/api/interpreter"
UA = "gm-takehome-dataprep/1.0 (one-off extract, see repo docs)"
ROAD_CLASSES = (
    "motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street"
    "|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link"
)


def run(query: str, out: Path) -> None:
    data = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(4):
        try:
            req = urllib.request.Request(URL, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                out.write_bytes(r.read())
            return
        except Exception as e:  # busy server: wait and retry
            print("retry", attempt, e)
            time.sleep(20)
    raise SystemExit("Overpass failed")


def main() -> None:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    w, s, e, n = json.loads((ROOT / "public/data/demo-area.json").read_text())["bbox"]
    box = f"({s},{w},{n},{e})"
    run(f"[out:json][timeout:120];way[building]{box};out tags geom;", out_dir / "buildings.json")
    time.sleep(5)
    run(
        f'[out:json][timeout:120];way[highway~"^({ROAD_CLASSES})$"]{box};out tags geom;',
        out_dir / "roads.json",
    )


if __name__ == "__main__":
    main()
