"""Bake the flood cells around the demo area from the EOS-RS Flood Proxy Map GeoTIFF.

Usage:
  UV_CACHE_DIR=.uv-cache uv run --no-project --with rasterio --with numpy \
    python -I scripts/data/context/build_flood.py <EOSRS_..._FPM_S1_Bangkok_v0.8.tif>
Download: https://data.humdata.org/dataset/eos-rs-thailand-flood-bangkok-sep-2026 (CC BY).

Every pixel with alpha > 0 is a "likely flooded" pixel (about 30 m). Pixels are grouped into
CELL x CELL blocks and each block with at least one flooded pixel becomes one point (the mean
of its flooded pixels), inside the demo box grown by PAD degrees. Writes public/data/context-flood.json.
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[3]
PAD = 0.06  # about 6.5 km
CELL = 4  # pixels, about 120 m


def main() -> None:
    tif = Path(sys.argv[1])
    w, s, e, n = json.loads((ROOT / "public/data/demo-area.json").read_text())["bbox"]
    box = [w - PAD, s - PAD, e + PAD, n + PAD]
    with rasterio.open(tif) as src:
        win = from_bounds(*box, transform=src.transform).round_offsets().round_lengths()
        alpha = src.read(4, window=win)
        t = src.window_transform(win)
    ys, xs = np.nonzero(alpha > 0)
    cells: dict[tuple[int, int], list[tuple[float, float]]] = {}
    for y, x in zip(ys.tolist(), xs.tolist()):
        lng = t.c + (x + 0.5) * t.a
        lat = t.f + (y + 0.5) * t.e
        cells.setdefault((y // CELL, x // CELL), []).append((lng, lat))
    points = [
        [round(sum(p[0] for p in v) / len(v), 5), round(sum(p[1] for p in v) / len(v), 5), len(v)]
        for v in cells.values()
    ]
    points.sort()
    out = {
        "source": "EOS-RS Flood Proxy Map: Bangkok, Thailand, Floods, 29 September 2026, v0.8",
        "publisher": "Earth Observatory of Singapore, Remote Sensing Lab (EOS-RS)",
        "url": "https://data.humdata.org/dataset/eos-rs-thailand-flood-bangkok-sep-2026",
        "licence": "CC BY 4.0",
        "attribution": "EOS-RS, contains modified Copernicus Sentinel data (2026)",
        "observed": "2026-09-27",
        "caveat": "Preliminary satellite radar map of likely standing water. Less reliable over dense urban areas; may miss or add pixels.",
        "bbox": [round(v, 5) for v in box],
        "cellM": CELL * 30,
        "points": points,
    }
    dest = ROOT / "public/data/context-flood.json"
    dest.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(len(points), "cells from", len(ys), "pixels ->", dest, dest.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
