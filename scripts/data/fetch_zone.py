"""Download the official ย.8 polygons (BMA City Plan 2556) and clip them for the app.

Usage: python -I scripts/data/fetch_zone.py <out_dir>
Needs shapely (uv run --with shapely). The BMA server resets connections from outside
Thailand; set the env var ALL_PROXY-style value in ZONE_PROXY (socks5h://host:port) and
install pysocks, or place a saved query result at <out_dir>/y8.json and the script reuses it.
Writes <out_dir>/y8.json (raw) and public/data/zone-y8.geojson (clipped to demo box + 1 km).
"""
import json
import math
import os
import sys
import urllib.parse
from pathlib import Path

from shapely.geometry import box, mapping, shape

ROOT = Path(__file__).resolve().parents[2]
LAYER = "https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Planing/MapServer/1/query"
Y8 = "ย.๘"  # ย.8 written with Thai digits
KEEP = ["LUP_ZONE", "LUP_SUBZON", "LUP_FAR", "LUP_OSR", "LUP_DEST"]


def download(path: Path) -> None:
    import requests  # only needed when downloading

    proxy = os.environ.get("ZONE_PROXY")
    params = {"where": f"LUP_ZONE='{Y8}'", "outFields": "*", "outSR": "4326", "f": "geojson"}
    r = requests.get(LAYER, params=params, timeout=90,
                     proxies={"https": proxy} if proxy else None)
    r.raise_for_status()
    path.write_bytes(r.content)


def main() -> None:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    raw = out_dir / "y8.json"
    if not raw.exists():
        download(raw)
    area = json.loads((ROOT / "public/data/demo-area.json").read_text())
    w, s, e, n = area["bbox"]
    pad_y = 1000 / 110574
    pad_x = 1000 / (111320 * math.cos(math.radians((s + n) / 2)))
    clip = box(w - pad_x, s - pad_y, e + pad_x, n + pad_y)
    feats = []
    for f in json.loads(raw.read_text(encoding="utf-8"))["features"]:
        g = shape(f["geometry"]).buffer(0).intersection(clip)
        if g.is_empty:
            continue
        g = g.simplify(0.000005)  # about 0.5 m
        props = {k: f["properties"].get(k) for k in KEEP}
        props["id"] = f["properties"].get("LUP_ID")
        feats.append({"type": "Feature", "properties": props, "geometry": mapping(g)})
    out = ROOT / "public/data/zone-y8.geojson"
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("zone-y8.geojson", len(feats), "features", round(out.stat().st_size / 1e3), "KB")


if __name__ == "__main__":
    main()
