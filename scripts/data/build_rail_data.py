"""Turn raw Overpass rail output into public/data/stations.geojson and rail-lines.geojson.

Usage: python -I scripts/data/build_rail_data.py <raw_dir>
Needs shapely (uv run --with shapely). Reads stations.json, routes.json, arl.json.
Lines come from route relations; each station gets the lines that run within
LINE_SNAP_M metres of it, because OSM stop nodes are not the station nodes.
Stations that are not within reach of an open or under-construction-free line are dropped.
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.geometry import LineString, MultiLineString, Point, mapping
from shapely.ops import linemerge, transform, unary_union

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/data"
LINE_SNAP_M = 150
DEDUPE_M = 150
SIMPLIFY_M = 3
LAT0 = 13.75
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574

# Thai words in the route name -> (key, network, English line name). First match wins.
LINES = [
    ("สุขุมวิท", "bts-sukhumvit", "BTS", "Sukhumvit Line"),
    ("สีลม", "bts-silom", "BTS", "Silom Line"),
    ("สีทอง", "bts-gold", "BTS", "Gold Line"),
    ("สีน้ำเงิน", "mrt-blue", "MRT", "Blue Line"),
    ("สีม่วง", "mrt-purple", "MRT", "Purple Line"),
    ("สีเหลือง", "mrt-yellow", "MRT", "Yellow Line"),
    ("เมืองทองธานี", "mrt-pink-impact", "MRT", "Pink Line (Muang Thong Thani branch)"),
    ("สีชมพู", "mrt-pink", "MRT", "Pink Line"),
    ("แดงเข้ม", "srt-dark-red", "SRT", "Dark Red Line"),
    ("แดงอ่อน", "srt-light-red", "SRT", "Light Red Line"),
]
ARL = ("arl", "ARL", "Airport Rail Link")


def line_of(rel):
    name = rel["tags"].get("name", "")
    if rel["tags"].get("network") == "ARL":
        return ARL
    for word, key, network, en in LINES:
        if word in name:
            return key, network, en
    return None


def to_m(x, y, z=None):
    return (x * KX, y * KY)


def to_deg(x, y, z=None):
    return (x / KX, y / KY)


def main() -> None:
    raw = Path(sys.argv[1])
    stations = json.loads((raw / "stations.json").read_text(encoding="utf-8"))["elements"]
    rels = (json.loads((raw / "routes.json").read_text(encoding="utf-8"))["elements"]
            + json.loads((raw / "arl.json").read_text(encoding="utf-8"))["elements"])

    lines = {}  # key -> {meta, ways{id: coords}}
    for rel in rels:
        info = line_of(rel)
        if not info:
            continue  # for example the airport people mover
        key, network, en = info
        entry = lines.setdefault(key, {"network": network, "line": en, "colour": rel["tags"].get("colour"), "ways": {}})
        for m in rel.get("members", []):
            if m["type"] == "way" and m.get("geometry"):
                entry["ways"][m["ref"]] = [(p["lon"], p["lat"]) for p in m["geometry"]]

    line_feats, line_geom_m = [], {}
    for key, e in lines.items():
        merged = linemerge(MultiLineString([LineString(c) for c in e["ways"].values()]))
        gm = transform(to_m, merged).simplify(SIMPLIFY_M)
        line_geom_m[key] = gm
        gd = transform(to_deg, gm)
        coords = [[[round(x, 5), round(y, 5)] for x, y in ls.coords] for ls in (gd.geoms if hasattr(gd, "geoms") else [gd])]
        geom = {"type": "LineString", "coordinates": coords[0]} if len(coords) == 1 else {"type": "MultiLineString", "coordinates": coords}
        line_feats.append({"type": "Feature", "properties": {"id": key, "name": e["line"], "network": e["network"], "line": e["line"], "colour": e["colour"]}, "geometry": geom})

    out, seen = [], []
    for s in sorted(stations, key=lambda s: s["id"]):
        t = s["tags"]
        p = Point(s["lon"] * KX, s["lat"] * KY)
        near = [k for k, g in line_geom_m.items() if g.distance(p) <= LINE_SNAP_M]
        if not near:
            continue
        # one station per place and line set: skip duplicate nodes (station and public_transport copies)
        sig = frozenset(near)
        if any(sig == q and p.distance(pp) < DEDUPE_M for q, pp in seen):
            continue
        seen.append((sig, p))
        th = t.get("name:th") or (t.get("name") if re.search(r"[\u0E00-\u0E7F]", t.get("name", "")) else None)
        en = t.get("name:en")
        names = [lines[k] for k in sorted(near)]
        props = {
            "id": f"node/{s['id']}",
            "name": en or th or t.get("name"),
            "name_th": th,
            "name_en": en,
            "network": "/".join(dict.fromkeys(n["network"] for n in names)),
            "line": " / ".join(n["line"] for n in names),
            "colour": names[0]["colour"],
        }
        if t.get("ref"):
            props["ref"] = t["ref"]
        out.append({"type": "Feature", "properties": props, "geometry": {"type": "Point", "coordinates": [round(s["lon"], 6), round(s["lat"], 6)]}})

    for name, feats in (("stations.geojson", out), ("rail-lines.geojson", line_feats)):
        path = OUT / name
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(name, len(feats), "features", round(path.stat().st_size / 1e3), "KB")


if __name__ == "__main__":
    main()
