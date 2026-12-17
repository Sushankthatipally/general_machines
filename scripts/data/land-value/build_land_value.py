"""Build public/data/land-value.json from the hand-extracted tables in extracted.json.

Run from the repo root: python3 scripts/data/land-value/build_land_value.py
Checks every source id is defined and every range is ordered, then writes the file.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[2] / "public" / "data" / "land-value.json"
TYPES = ["condo", "office", "hotel", "mixed-use", "serviced-apartment"]


def check_range(name, r):
    if not (0 < r["low"] <= r["mid"] <= r["high"]):
        sys.exit(f"{name}: low <= mid <= high violated")


def main():
    d = json.loads((HERE / "extracted.json").read_text(encoding="utf8"))
    ids = {s["id"] for s in d["sources"]}
    if len(ids) != len(d["sources"]):
        sys.exit("duplicate source id")

    def need(name, source_ids):
        missing = [i for i in source_ids if i not in ids]
        if missing:
            sys.exit(f"{name}: unknown source ids {missing}")

    for r in d["roads"]:
        need(r["nameEn"], r["sourceIds"])
        if r["appraisalPerSqWah"] <= 0:
            sys.exit(f"{r['nameEn']}: bad rate")
    check_range("market", d["market"])
    need("market", d["market"]["sourceIds"])
    if set(d["construction"]) != set(TYPES):
        sys.exit("construction must cover every building type")
    for k, v in {**d["construction"], **d["sellingPrice"]}.items():
        check_range(k, v)
        need(k, v["sourceIds"])
    need("fees", d["fees"]["sourceIds"])

    out = {
        "round": d["round"],
        "roads": [{**r, "round": "2566-2569"} for r in d["roads"]],
        "market": d["market"],
        "construction": d["construction"],
        "sellingPrice": d["sellingPrice"],
        "fees": d["fees"],
        "sources": d["sources"],
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(f"wrote {OUT} ({len(out['roads'])} roads, {len(out['sources'])} sources)")


if __name__ == "__main__":
    main()
