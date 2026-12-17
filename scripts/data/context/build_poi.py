"""Turn raw Overpass amenities into public/data/context-poi.json.

Usage: python -I scripts/data/context/build_poi.py <raw_dir>
Reads <raw_dir>/poi.json from fetch_poi.py. Categories match src/lib/context/overpass.ts.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def category(t: dict) -> tuple[str, str] | None:
    a, shop, leisure = t.get("amenity"), t.get("shop"), t.get("leisure")
    if a == "school":
        return "school", "school"
    if a == "hospital":
        return "hospital", "hospital"
    if a in ("university", "college"):
        return "university", a
    if shop in ("mall", "department_store"):
        return "shopping", shop
    if a == "marketplace":
        return "shopping", "market"
    if leisure == "park":
        return "park", "park"
    return None


def main() -> None:
    raw = json.loads((Path(sys.argv[1]) / "poi.json").read_text())
    w, s, e, n = json.loads((ROOT / "public/data/demo-area.json").read_text())["bbox"]
    pois = []
    for el in raw["elements"]:
        t = el.get("tags", {})
        cat = category(t)
        pt = el.get("center") or ({"lon": el["lon"], "lat": el["lat"]} if "lon" in el else None)
        if not cat or not pt:
            continue
        p = {"id": f'{el["type"]}/{el["id"]}', "cat": cat[0], "kind": cat[1], "lng": round(pt["lon"], 6), "lat": round(pt["lat"], 6)}
        name = t.get("name:en") or t.get("name")
        if name:
            p["name"] = name
        if t.get("name") and t.get("name") != name:
            p["nameTh"] = t["name"]
        pois.append(p)
    pois.sort(key=lambda p: (p["cat"], p["id"]))
    out = {
        "source": "OpenStreetMap contributors, via Overpass API",
        "licence": "ODbL 1.0",
        "osmBase": raw["osm3s"]["timestamp_osm_base"],
        # Area where the file is complete for a 1 km search: the demo box. The file itself reaches ~1.2 km further.
        "bbox": [w, s, e, n],
        "pois": pois,
    }
    dest = ROOT / "public/data/context-poi.json"
    dest.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(len(pois), "pois ->", dest, dest.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
