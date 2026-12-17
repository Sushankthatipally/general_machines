"""Check the site data files. Usage: python -I scripts/data/check_site_data.py"""
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "public/data"
BUILD_SRC = {"osm_height", "osm_levels", "open-buildings-2.5d", "default_class"}
ROAD_SRC = {"osm_width", "osm_lanes", "osm_lanes_divided", "default_class"}
errors = []


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))["features"]


def check(name, feats, field, source_field, sources, geom):
    if not feats:
        errors.append(f"{name}: no features")
    for f in feats:
        p = f["properties"]
        v = p.get(field)
        if not isinstance(v, (int, float)) or v <= 0:
            errors.append(f"{name} {p.get('id')}: bad {field} {v!r}")
        if p.get(source_field) not in sources:
            errors.append(f"{name} {p.get('id')}: bad {source_field} {p.get(source_field)!r}")
        if f["geometry"]["type"] != geom:
            errors.append(f"{name} {p.get('id')}: geometry {f['geometry']['type']}")


b = load("buildings.geojson")
r = load("roads.geojson")
check("buildings", b, "height", "height_source", BUILD_SRC, "Polygon")
check("roads", r, "width", "width_source", ROAD_SRC, "LineString")
area = json.loads((DATA / "demo-area.json").read_text(encoding="utf-8"))
if not (len(area.get("bbox", [])) == 4 and len(area.get("center", [])) == 2):
    errors.append("demo-area.json: need bbox [w,s,e,n] and center [lng,lat]")
zone = load("zone-y8.geojson")
if not zone:
    errors.append("zone-y8.geojson: no features")
total = sum((DATA / n).stat().st_size for n in ("buildings.geojson", "roads.geojson", "zone-y8.geojson"))
stations = load("stations.geojson")
rail = load("rail-lines.geojson")
if len(stations) < 100:
    errors.append(f"stations.geojson: only {len(stations)} stations")
for f in stations:
    p = f["properties"]
    if not (p.get("name") and p.get("network") and p.get("line")) or f["geometry"]["type"] != "Point":
        errors.append(f"stations {p.get('id')}: needs name, network, line and a Point")
if len(rail) < 8:
    errors.append(f"rail-lines.geojson: only {len(rail)} lines")
for f in rail:
    p = f["properties"]
    if not (p.get("name") and p.get("network") and p.get("colour")):
        errors.append(f"rail-lines {p.get('id')}: needs name, network and colour")
    if f["geometry"]["type"] not in ("LineString", "MultiLineString"):
        errors.append(f"rail-lines {p.get('id')}: geometry {f['geometry']['type']}")
total += sum((DATA / n).stat().st_size for n in ("stations.geojson", "rail-lines.geojson"))
if total > 5e6:
    errors.append(f"data files total {total / 1e6:.1f} MB, over 5 MB")
print(f"stations {len(stations)}, rail lines {len(rail)}")
print(f"buildings {len(b)}, roads {len(r)}, zone features {len(zone)}, {total / 1e6:.2f} MB")
if errors:
    print("\n".join(errors[:20]))
    sys.exit(1)
print("ok")
