"""Turn raw Overpass output into the static site files used by the app.

Usage: python -I scripts/data/build_site_data.py <raw_dir>
Reads <raw_dir>/buildings.json and <raw_dir>/roads.json (untrusted data, parsed as JSON only).
Writes public/data/buildings.geojson and public/data/roads.geojson.
Heights and widths follow the assumptions in docs/research/04-site-data.md.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/data"

LEVEL_HEIGHT = 3.0  # metres per building:levels
BUILDING_DEFAULTS = {  # metres, by OSM building class
    "house": 6, "detached": 6, "semidetached_house": 6, "terrace": 6, "bungalow": 4, "hut": 3,
    "cabin": 3, "shed": 3, "garage": 3, "garages": 3, "carport": 3, "roof": 4, "kiosk": 3,
    "residential": 9, "dormitory": 15, "apartments": 15, "commercial": 12, "retail": 12,
    "office": 20, "hotel": 20, "industrial": 8, "warehouse": 8, "school": 12, "university": 15,
    "hospital": 20, "civic": 12, "public": 12, "church": 10, "temple": 12, "religious": 12,
    "parking": 12, "construction": 6,
}
BUILDING_DEFAULT_OTHER = 9  # building=yes and anything unlisted

LANE_WIDTH = 3.25  # metres per lane
# Footpath allowance in metres added to a kerb-to-kerb width, both sides together.
FOOTPATH = {
    "motorway": 0, "motorway_link": 0, "trunk": 6, "primary": 6, "secondary": 6, "tertiary": 4,
    "trunk_link": 2, "primary_link": 2, "secondary_link": 2, "tertiary_link": 2,
    "unclassified": 2, "residential": 2, "living_street": 0, "service": 0,
}
# Default right-of-way in metres incl. footpaths, when OSM has no width or lanes.
ROW_DEFAULT = {
    "motorway": 40, "trunk": 40, "primary": 30, "secondary": 24, "tertiary": 16,
    "motorway_link": 10, "trunk_link": 10, "primary_link": 10, "secondary_link": 10,
    "tertiary_link": 10, "unclassified": 8, "residential": 8, "living_street": 6, "service": 6,
}
MEDIAN = 3.0  # assumed median when mirroring a one-way carriageway of a divided road
DIVIDED_CLASSES = {"motorway", "trunk", "primary", "secondary"}


def num(v):
    """First number in a tag value like '45', '45 m', '12.5'; None if absent or odd."""
    if v is None:
        return None
    m = re.match(r"^\s*(\d+(?:[.,]\d+)?)\s*(?:m)?\s*$", str(v))
    return float(m.group(1).replace(",", ".")) if m else None


def coords(el):
    return [[round(p["lon"], 6), round(p["lat"], 6)] for p in el.get("geometry", [])]


def building_feature(el):
    ring = coords(el)
    if len(ring) < 4 or ring[0] != ring[-1]:
        return None
    t = el.get("tags", {})
    cls = t.get("building", "yes")
    h = num(t.get("height"))
    levels = num(t.get("building:levels"))
    if h and h > 0:
        height, src = h, "osm_height"
    elif levels and levels > 0:
        height, src = levels * LEVEL_HEIGHT, "osm_levels"
    else:
        height, src = BUILDING_DEFAULTS.get(cls, BUILDING_DEFAULT_OTHER), "default_class"
    props = {"id": f"way/{el['id']}", "height": round(height, 1), "height_source": src, "building": cls}
    if levels:
        props["levels"] = levels
    if t.get("name"):
        props["name"] = t["name"]
    return {"type": "Feature", "properties": props, "geometry": {"type": "Polygon", "coordinates": [ring]}}


def road_width(t):
    hw = t["highway"]
    allowance = FOOTPATH.get(hw, 2)
    w = num(t.get("width"))
    lanes = num(t.get("lanes"))
    divided = t.get("oneway") == "yes" and hw in DIVIDED_CLASSES
    if w and w > 0:
        base, src = w, "osm_width"
    elif lanes and lanes > 0:
        base, src = lanes * LANE_WIDTH, "osm_lanes"
    else:
        return float(ROW_DEFAULT.get(hw, 8)), "default_class"
    if divided and src == "osm_lanes":
        # a one-way carriageway of a divided road: mirror it and add a median
        base = base * 2 + MEDIAN
        src = "osm_lanes_divided"
    return round(base + allowance, 1), src


def road_feature(el):
    line = coords(el)
    t = el.get("tags", {})
    if len(line) < 2 or "highway" not in t:
        return None
    width, src = road_width(t)
    props = {
        "id": f"way/{el['id']}", "highway": t["highway"], "width": width, "width_source": src,
    }
    for key, out in (("name", "name"), ("name:th", "name_th"), ("name:en", "name_en"),
                     ("lanes", "lanes"), ("oneway", "oneway")):
        if t.get(key):
            props[out] = t[key]
    if "name_th" not in props and "name" in props and re.search(r"[\u0E00-\u0E7F]", props["name"]):
        props["name_th"] = props["name"]
    return {"type": "Feature", "properties": props, "geometry": {"type": "LineString", "coordinates": line}}


def write(name, features):
    path = OUT / name
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                               ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(name, len(features), "features", round(path.stat().st_size / 1e6, 2), "MB")


def main():
    raw = Path(sys.argv[1])
    b = json.loads((raw / "buildings.json").read_text(encoding="utf-8"))["elements"]
    r = json.loads((raw / "roads.json").read_text(encoding="utf-8"))["elements"]
    write("buildings.geojson", [f for f in map(building_feature, b) if f])
    write("roads.geojson", [f for f in map(road_feature, r) if f])


if __name__ == "__main__":
    main()
