"""Fill missing building heights from Google Open Buildings 2.5D Temporal (2023).

Usage: python -I scripts/data/add_open_buildings_heights.py <tile.tif>
Needs rasterio, pyproj, shapely (uv run --with rasterio --with pyproj --with shapely).
For each building whose height came from a class default, take the 75th percentile of the
raster's building_height inside the footprint. Keep the class default when the footprint
has no usable pixels or the value is under MIN_HEIGHT (below the raster's noise).
The tile covering the demo box is in the bucket open-buildings-temporal-data
(see docs/research/04-site-data.md for how it was found). Heights are capped at 100 m
in the source. Data: CC BY 4.0 / ODbL, Google Research.
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds
from shapely.geometry import shape
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[2]
PATH = ROOT / "public/data/buildings.geojson"
MIN_HEIGHT = 3.0  # metres; lower values are treated as noise
BAND_HEIGHT = 2  # 'building_height'


def main() -> None:
    tile = sys.argv[1]
    data = json.loads(PATH.read_text(encoding="utf-8"))
    to_utm = Transformer.from_crs(4326, 32647, always_xy=True).transform
    geoms = {}
    for f in data["features"]:
        geoms[f["properties"]["id"]] = transform(to_utm, shape(f["geometry"]))
    xs = [g.bounds for g in geoms.values()]
    x0, y0 = min(b[0] for b in xs) - 10, min(b[1] for b in xs) - 10
    x1, y1 = max(b[2] for b in xs) + 10, max(b[3] for b in xs) + 10
    used = 0
    with rasterio.open(tile) as r:
        win = from_bounds(x0, y0, x1, y1, r.transform).round_offsets().round_lengths()
        arr = r.read(BAND_HEIGHT, window=win)
        tf = r.window_transform(win)
        nodata = r.nodata
    for f in data["features"]:
        p = f["properties"]
        if p["height_source"] != "default_class":
            continue
        g = geoms[p["id"]]
        mask = ~geometry_mask([g], out_shape=arr.shape, transform=tf, all_touched=True)
        vals = arr[mask]
        vals = vals[np.isfinite(vals) & (vals != nodata) & (vals > 0)]
        if vals.size == 0:
            continue
        h = float(np.percentile(vals, 75))
        if h < MIN_HEIGHT:
            continue
        p["height"] = round(min(h, 100.0), 1)
        p["height_source"] = "open-buildings-2.5d"
        used += 1
    PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("updated", used, "of", len(data["features"]))


if __name__ == "__main__":
    main()
