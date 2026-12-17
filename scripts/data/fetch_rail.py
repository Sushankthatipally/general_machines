"""Download Bangkok rail transit (stations and route relations) from Overpass, once.

Usage: python -I scripts/data/fetch_rail.py <out_dir>
Writes stations.json, routes.json and arl.json (raw Overpass output, untrusted).
"""
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

URL = "https://overpass-api.de/api/interpreter"
UA = "gm-takehome-dataprep/1.0 (one-off extract, see repo docs)"
BOX = "(13.49,100.33,14.08,100.95)"  # Bangkok and the nearby provinces the lines reach (Rangsit in the north)

QUERIES = {
    "stations.json": (
        "[out:json][timeout:120];("
        f"node[railway=station][station~'^(subway|light_rail|monorail)$']{BOX};"
        f"node[railway=station][network~'BTS|MRT|SRT|Red Line|รถไฟฟ้า|Gold']{BOX};"
        f"node[public_transport=station][station~'^(subway|light_rail|monorail)$']{BOX};"
        f"node[railway=station][network=ARL]{BOX};"
        ");out;"
    ),
    "routes.json": (
        "[out:json][timeout:150];("
        f"relation[route~'^(subway|light_rail|monorail)$']{BOX};"
        f"relation[route=train][network~'SRT|Red Line|รถไฟฟ้า']{BOX};"
        f"relation[route=train][name~'Red Line|สายสีแดง']{BOX};"
        ");out geom;"
    ),
    "arl.json": (
        "[out:json][timeout:120];"
        f"relation[route=train][network=ARL]{BOX};out geom;"
    ),
}


def run(query: str, out: Path) -> None:
    data = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(5):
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
    for name, q in QUERIES.items():
        run(q, out_dir / name)
        time.sleep(8)


if __name__ == "__main__":
    main()
