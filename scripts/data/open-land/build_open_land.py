"""Find land that looks open in our map data and bake it to public/data/open-land.json.

Usage:
  UV_CACHE_DIR=.uv-cache uv run --no-project --with rasterio --with pyproj --with shapely --with numpy \
      --with pillow python -I scripts/data/open-land/build_open_land.py <raw_dir> [--preview out.png]

Reads <raw_dir>/landuse.json (from fetch_landuse.py) and the site files in public/data.
The Google Open Buildings building_presence band for the box is read over HTTP once and kept
in <raw_dir>/presence.tif.

How it works, on a 0.5 m grid over the demo box (UTM 47N):
1. Mark everything taken: OSM building footprints grown by 1 m, Open Buildings pixels that look
   like a building (presence >= PRESENCE_MIN) grown by 1 m, road corridors (half the road width
   from the centre line), rail lines, water, and public or protected grounds (schools, temples,
   parks, pitches, government, military, cemeteries...). Anything outside the zone ย.8 outline
   is taken too.
2. Walk along each public road segment, both sides. In a strip that starts 0.5 m past the road
   edge, measure at every metre how deep the free land runs away from the road.
3. Every maximal rectangle under that depth profile is a candidate: its front edge sits on the
   road, it is at least MIN_SQM, at least MIN_FRONT wide and MIN_DEPTH deep.
4. Drop near duplicates (keep the larger), keep the biggest few per size band, and record the
   frontage road, the nearest station and any OSM tag that says what the land is used for.

Open in OSM does not mean vacant or for sale. See docs/research/13-open-land.md.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely import transform as transform_xy
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "public/data"
OUT = DATA / "open-land.json"
PRESENCE_URL = (
    "/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/"
    "30e2c_2023_06_30/tile_e8vOJWI2QUE.tif"
)
PRESENCE_BAND = 3  # building_presence

CELL = 0.5  # metres per grid cell
BUILDING_BUFFER = 1.0
PRESENCE_MIN = 0.5
ROAD_GAP = 0.5  # metres between the road edge and the plot's front edge, as in plotAt
RAIL_HALF_M = 6.0
MAX_DEPTH = 80  # metres looked into from the road
MAX_ASPECT = 4.0  # depth at most this many times the frontage
MIN_SQM = 80
MIN_FRONT = 5
MIN_DEPTH = 8
MIN_SEGMENT = 6  # metres; shorter road pieces are skipped
OVERLAP_DROP = 0.5  # drop a candidate when this share of it lies in a kept, larger one
BANDS = [(80, 200, 160), (200, 500, 150), (500, 1000, 100), (1000, 2000, 100), (2000, 1e9, 100)]

RIVER_NAME = "แม่น้ำเจ้าพระยา"
WALK_DETOUR = 1.3  # street route over straight line, a common rule of thumb
WALK_M_PER_MIN = 80
WALK_MAX_M = 2000  # no walk time beyond this
FRONTAGE_HIGHWAYS = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street"}
WATERWAY_WIDTH = {"river": 40, "canal": 10, "stream": 4, "drain": 3, "ditch": 2}

EXCLUDE = [
    ("natural", {"water"}),
    ("waterway", {"riverbank"}),
    ("landuse", {"reservoir", "basin", "cemetery", "military", "railway", "religious", "education",
                 "recreation_ground", "government", "institutional"}),
    ("leisure", {"park", "pitch", "playground", "sports_centre", "stadium", "track"}),
    ("amenity", {"school", "university", "college", "kindergarten", "place_of_worship", "monastery",
                 "hospital", "clinic", "townhall", "police", "fire_station", "courthouse", "prison",
                 "grave_yard", "public_building", "library"}),
    ("office", {"government"}),
]
# Kept as candidates, but the result says what OSM maps there.
NOTE = [
    ("amenity", "parking", "car park"),
    ("leisure", "garden", "garden"),
    ("landuse", "grass", "grass"),
    ("landuse", "meadow", "grass"),
    ("landuse", "construction", "construction site"),
    ("landuse", "brownfield", "brownfield"),
    ("landuse", "greenfield", "greenfield"),
]


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def el_geometry(el):
    """Shapely geometry (lng/lat) of an Overpass element with 'out geom'; None if unusable."""
    if el["type"] == "way":
        pts = [(p["lon"], p["lat"]) for p in el.get("geometry", []) if p]
        if len(pts) < 2:
            return None
        if len(pts) >= 4 and pts[0] == pts[-1]:
            return Polygon(pts)
        return LineString(pts)
    if el["type"] == "relation":
        outers, inners = [], []
        for m in el.get("members", []):
            pts = [(p["lon"], p["lat"]) for p in m.get("geometry", []) or [] if p]
            if len(pts) < 2:
                continue
            (inners if m.get("role") == "inner" else outers).append(LineString(pts))
        polys = list(polygonize(unary_union(outers))) if outers else []
        if not polys:
            return None
        g = unary_union(polys)
        if inners:
            holes = list(polygonize(unary_union(inners)))
            if holes:
                g = g.difference(unary_union(holes))
        return g
    return None


def classify(tags):
    for key, values in EXCLUDE:
        if tags.get(key) in values:
            return "exclude", f"{key}={tags[key]}"
    if "government" in tags or "military" in tags:
        return "exclude", "government"
    if tags.get("railway"):
        return "exclude", "railway"
    for key, value, label in NOTE:
        if tags.get(key) == value:
            return "note", label
    if tags.get("waterway") in WATERWAY_WIDTH:
        return "exclude", f"waterway={tags['waterway']}"
    return None, None


def width_num(v):
    try:
        return float(str(v).replace("m", "").strip())
    except (TypeError, ValueError):
        return None


def main():
    raw = Path(sys.argv[1])
    preview = sys.argv[sys.argv.index("--preview") + 1] if "--preview" in sys.argv else None

    area = load("demo-area.json")
    w, s, e, n = area["bbox"]
    to_utm = Transformer.from_crs(4326, 32647, always_xy=True).transform
    to_ll = Transformer.from_crs(32647, 4326, always_xy=True).transform
    utm = lambda g: transform_xy(g, lambda xy: np.column_stack(to_utm(xy[:, 0], xy[:, 1])))  # noqa: E731

    bx = utm(box(w, s, e, n)).bounds
    x0, y0 = math.floor(bx[0]), math.floor(bx[1])
    x1, y1 = math.ceil(bx[2]), math.ceil(bx[3])
    cols, rows = int((x1 - x0) / CELL), int((y1 - y0) / CELL)
    tf = from_origin(x0, y1, CELL, CELL)
    print("grid", cols, "x", rows)

    shapes = []  # (geometry in UTM, 1) marking taken land
    # Buildings.
    for f in load("buildings.geojson")["features"]:
        shapes.append(utm(shape(f["geometry"])).buffer(BUILDING_BUFFER))
    n_buildings = len(shapes)

    # Roads: corridor of half the width either side of the centre line.
    roads = load("roads.geojson")["features"]
    road_lines = []
    for f in roads:
        p = f["properties"]
        line = utm(shape(f["geometry"]))
        half = max(float(p.get("width") or 6), 3) / 2
        shapes.append(line.buffer(half, cap_style="flat"))
        shapes.append(Point(line.coords[0]).buffer(half))
        shapes.append(Point(line.coords[-1]).buffer(half))
        road_lines.append((line, p))

    # Rail: in this box every line runs on a viaduct or at grade (the Blue Line is elevated along
    # Charan Sanit Wong), so its column line takes land.
    for f in load("rail-lines.geojson")["features"]:
        shapes.append(utm(shape(f["geometry"])).buffer(RAIL_HALF_M))

    # Land use, water, public grounds.
    landuse = json.loads((raw / "landuse.json").read_text(encoding="utf-8"))
    notes = []  # (geometry UTM, label)
    excluded = 0
    for el in landuse["elements"]:
        tags = el.get("tags", {})
        kind, label = classify(tags)
        if not kind:
            continue
        g = el_geometry(el)
        if g is None or g.is_empty:
            continue
        g = utm(g)
        if not g.is_valid:
            g = g.buffer(0)
        if g.geom_type in ("LineString", "MultiLineString"):
            if kind != "exclude":
                continue
            ww = width_num(tags.get("width")) or WATERWAY_WIDTH.get(tags.get("waterway"), 6 if tags.get("railway") else 4)
            g = g.buffer(ww / 2 + (0 if not tags.get("railway") else 1))
        if kind == "exclude":
            shapes.append(g)
            excluded += 1
        else:
            notes.append((g, label))
    print("buildings", n_buildings, "landuse excluded", excluded, "noted", len(notes))

    taken = rasterize(((g, 1) for g in shapes if not g.is_empty), out_shape=(rows, cols), transform=tf,
                      fill=0, all_touched=True, dtype="uint8").astype(bool)

    # Outside ย.8 is not a candidate.
    zone = unary_union([utm(shape(f["geometry"])) for f in load("zone-y8.geojson")["features"]])
    inside = rasterize([(zone, 1)], out_shape=(rows, cols), transform=tf, fill=0, dtype="uint8").astype(bool)
    taken |= ~inside

    # Google Open Buildings presence, for buildings OSM does not have.
    cache = raw / "presence.tif"
    if not cache.exists():
        with rasterio.open(PRESENCE_URL) as r:
            win = from_bounds(x0, y0, x1, y1, r.transform)
            arr = r.read(PRESENCE_BAND, window=win, out_shape=(rows, cols), boundless=True, fill_value=0)
        with rasterio.open(cache, "w", driver="GTiff", width=cols, height=rows, count=1, dtype="float32",
                           crs="EPSG:32647", transform=tf, compress="deflate") as out:
            out.write(arr.astype("float32"), 1)
    with rasterio.open(cache) as r:
        presence = r.read(1)
    ob = (presence >= PRESENCE_MIN) & np.isfinite(presence)
    ob_only = ob & ~taken
    # Grow by the building buffer (1 m = 2 cells) with shifts.
    grow = int(round(BUILDING_BUFFER / CELL))
    obg = ob.copy()
    for dy in range(-grow, grow + 1):
        for dx in range(-grow, grow + 1):
            obg |= np.roll(np.roll(ob, dy, 0), dx, 1)
    print("open-buildings cells not in OSM data", int(ob_only.sum()), f"({ob_only.sum() * CELL * CELL:.0f} sqm)")
    taken |= obg
    free_share = 1 - taken[inside].mean()
    print(f"free share of the zone: {free_share:.3f}")

    def is_taken(xs, ys):
        c = np.floor((xs - x0) / CELL).astype(int)
        r = np.floor((y1 - ys) / CELL).astype(int)
        ok = (c >= 0) & (c < cols) & (r >= 0) & (r < rows)
        out = np.ones(xs.shape, dtype=bool)
        out[ok] = taken[r[ok], c[ok]]
        return out

    # Candidates along each frontage road segment.
    cands = []
    steps_t = np.arange(MAX_DEPTH) + 0.5
    for line, p in road_lines:
        if p.get("highway") not in FRONTAGE_HIGHWAYS:
            continue
        half = max(float(p.get("width") or 6), 3) / 2
        co = list(line.coords)
        for (ax, ay), (bx_, by_) in zip(co, co[1:]):
            L = math.hypot(bx_ - ax, by_ - ay)
            if L < MIN_SEGMENT:
                continue
            ux, uy = (bx_ - ax) / L, (by_ - ay) / L
            ns = int(L)
            steps_s = np.arange(ns) + 0.5 + (L - ns) / 2
            for side in (1, -1):
                nx, ny = -uy * side, ux * side
                t0 = half + ROAD_GAP
                S, T = np.meshgrid(steps_s, t0 + steps_t)  # T rows, S cols
                xs = ax + ux * S + nx * T
                ys = ay + uy * S + ny * T
                tk = is_taken(xs, ys)
                # Free depth from the front at each metre along the road.
                first = np.where(tk.any(axis=0), tk.argmax(axis=0), MAX_DEPTH)
                h = first.astype(int)
                # Maximal rectangles under the histogram h (one per distinct bar height and span).
                seen = set()
                stack = []
                left = [0] * ns
                for i in range(ns + 1):
                    cur = h[i] if i < ns else -1
                    start = i
                    while stack and h[stack[-1]] >= cur:
                        j = stack.pop()
                        lo = left[j]
                        width = i - lo
                        depth = int(h[j])
                        key = (lo, i, depth)
                        if depth > 0 and key not in seen:
                            seen.add(key)
                            d = min(depth, int(MAX_ASPECT * width))
                            if width >= MIN_FRONT and d >= MIN_DEPTH and width * d >= MIN_SQM:
                                cands.append((ax, ay, ux, uy, nx, ny, t0, steps_s[lo] - 0.5, width, d, p))
                        start = lo
                    if i < ns:
                        left[i] = start
                        stack.append(i)
    print("raw candidates", len(cands))

    # Polygons in UTM, larger first; drop those mostly inside a kept larger one.
    def rect(c):
        ax, ay, ux, uy, nx, ny, t0, s0, width, d, _ = c
        fx, fy = ax + ux * s0 + nx * t0, ay + uy * s0 + ny * t0
        pts = [(fx, fy), (fx + ux * width, fy + uy * width),
               (fx + ux * width + nx * d, fy + uy * width + ny * d), (fx + nx * d, fy + ny * d)]
        return Polygon(pts)

    polys = [(rect(c), c) for c in cands]
    polys.sort(key=lambda pc: -pc[0].area)
    kept = []
    for poly, c in polys:
        if any(k.intersects(poly) and k.intersection(poly).area > OVERLAP_DROP * poly.area for k, _ in kept):
            continue
        kept.append((poly, c))
    print("after dedupe", len(kept))

    stations = []
    for f in load("stations.geojson")["features"]:
        pp = f["properties"]
        x, y = to_utm(*f["geometry"]["coordinates"])
        stations.append((x, y, pp.get("name_en") or pp.get("name"), pp.get("network")))
    # The Chao Phraya has few crossings here: a station on the other bank is not a walk.
    river = unary_union([
        utm(el_geometry(el)) for el in landuse["elements"]
        if el["type"] == "way" and el.get("tags", {}).get("waterway") == "river"
        and el.get("tags", {}).get("name") == RIVER_NAME
    ])
    note_tree = STRtree([g for g, _ in notes]) if notes else None

    def ring_ll(poly):
        return [[round(v, 7) for v in to_ll(x, y)] for x, y in list(poly.exterior.coords)[:4]]

    out_rows = []
    for poly, c in kept:
        p = c[-1]
        cx, cy = poly.centroid.x, poly.centroid.y
        by_dist = sorted(stations, key=lambda st: (st[0] - cx) ** 2 + (st[1] - cy) ** 2)
        same_bank = [st for st in by_dist[:20] if not LineString([(cx, cy), st[:2]]).intersects(river)]
        best = same_bank[0] if same_bank else by_dist[0]
        dist = math.hypot(best[0] - cx, best[1] - cy)
        walk = max(1, round(dist * WALK_DETOUR / WALK_M_PER_MIN)) if same_bank and dist <= WALK_MAX_M else None
        tags = set()
        if note_tree is not None:
            for i in note_tree.query(poly):
                g, label = notes[int(i)]
                if g.intersection(poly).area > 0.3 * poly.area:
                    tags.add(label)
        name = p.get("name_en") or p.get("name") or None
        ws = p.get("width_source")
        out_rows.append({
            "ring": ring_ll(poly),
            "areaSqm": round(poly.area),
            "frontM": round(c[8], 1),
            "depthM": round(c[9], 1),
            "road": {k: v for k, v in {
                "name": name,
                "nameTh": p.get("name_th") if p.get("name_th") != name else None,
                "widthM": float(p.get("width") or 6),
                "widthSource": "osm-width" if ws == "osm_width" else "osm-lanes" if ws and ws.startswith("osm_lanes") else "road-class",
                "highway": p.get("highway"),
            }.items() if v is not None},
            "station": {k: v for k, v in {"name": best[2], "network": best[3], "distanceM": round(dist / 10) * 10,
                                          "walkMin": walk}.items() if v is not None},
            **({"osm": sorted(tags)} if tags else {}),
        })

    # Keep the biggest per size band.
    final = []
    for lo, hi, cap in BANDS:
        band = [r for r in out_rows if lo <= r["areaSqm"] < hi]
        band.sort(key=lambda r: -r["areaSqm"])
        final.extend(band[:cap])
        print(f"band {lo}-{hi if hi < 1e9 else 'up'}: {len(band)} found, kept {min(len(band), cap)}")
    final.sort(key=lambda r: -r["areaSqm"])
    for r in final:
        lng, lat = r["ring"][0]
        r["id"] = f"ol-{round(lng * 1e5)}-{round(lat * 1e5)}-{r['areaSqm']}"
        # id first for readability
    final = [{"id": r.pop("id"), **r} for r in final]

    doc = {
        "about": "Land that looks open in OpenStreetMap and Google Open Buildings; check on site. Not a listing.",
        "method": "docs/research/13-open-land.md",
        "sources": [
            "OpenStreetMap contributors (ODbL 1.0), via Overpass API",
            "Google Open Buildings 2.5D Temporal 2023, building_presence (CC BY 4.0)",
            "Bangkok City Plan 2556 zone ย.8 outline",
        ],
        "osmBase": landuse.get("osm3s", {}).get("timestamp_osm_base"),
        "bbox": area["bbox"],
        "gridM": CELL,
        "minSqm": MIN_SQM,
        "results": final,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("wrote", OUT, len(final), "results", OUT.stat().st_size, "bytes")

    if preview:
        from PIL import Image, ImageDraw

        img = np.full((rows, cols, 3), 255, dtype=np.uint8)
        img[taken] = (205, 205, 205)
        img[~inside] = (240, 240, 240)
        img[obg & ~taken] = (150, 150, 150)
        im = Image.fromarray(img).convert("RGBA")
        overlay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        dr = ImageDraw.Draw(overlay)
        for r in final:
            xy = [((to_utm(*pt)[0] - x0) / CELL, (y1 - to_utm(*pt)[1]) / CELL) for pt in r["ring"]]
            a = r["areaSqm"]
            col = (37, 99, 235) if a >= 1000 else (234, 88, 12) if a >= 200 else (22, 163, 74)
            dr.polygon(xy, fill=col + (110,), outline=col + (255,))
        im = Image.alpha_composite(im, overlay).convert("RGB")
        im = im.resize((cols // 2, rows // 2))
        im.save(preview)
        print("preview", preview)


if __name__ == "__main__":
    main()
