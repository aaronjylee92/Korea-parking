"""Turn data/raw/*.json into the compact app/data/zones.json the app ships."""
import collections
import json
import math
import pathlib
import re
import sys

RAW = pathlib.Path("data/raw")
OUT = pathlib.Path("app/data/zones.json")
MIN_ZONES = 100  # fewer means a broken response, not a real update


def load(name):
    path = RAW / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8")).get("data", []) if path.exists() else []


def rings(offset):
    """One outline can hold several closed rings back to back. Returns [[lat, lng], ...] rings."""
    out, ring = [], []
    for token in offset.split():
        lng, lat = (round(float(v), 6) for v in token.split(","))
        point = [lat, lng]
        if ring and point == ring[-1]:
            continue
        if len(ring) >= 3 and point == ring[0]:
            out.append(ring)
            ring = []
            continue
        ring.append(point)
    if len(ring) >= 3:
        out.append(ring)
    return out


def convert(rows, kind):
    zones = []
    for row in rows:
        shape = rings(row["offset"])
        if shape:
            zones.append({"id": row["zoneId"], "name": " ".join(row["name"].split()), "kind": kind, "rings": shape})
    return zones


def number(text):
    return int(text) if text.isdigit() else None


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 110950, (a[1] - b[1]) * 91000)


def address(row):
    return " ".join((row["lnmadr"] or row["rdnmadr"]).split())


def lot_entry(row):
    fee = [number(row[k]) for k in ("basicTime", "basicCharge", "addUnitTime", "addUnitCharge", "dayCmmtkt")]
    public = row["prkplceSe"] == "공영"
    entry = {
        "name": " ".join(row["prkplceNm"].split()), "address": address(row), "spaces": number(row["prkcmprt"]) or 0,
        "public": public, "street": row["prkplceType"] == "노상",
        "cost": {"무료": "free", "유료": "paid", "혼합": "mixed"}.get(row["parkingchrgeInfo"], ""),
        "hours": [[row["weekdayOperOpenHhmm"], row["weekdayOperColseHhmm"]],
                  [row["satOperOperOpenHhmm"], row["satOperCloseHhmm"]],
                  [row["holidayOperOpenHhmm"], row["holidayCloseOpenHhmm"]]],
    }
    # Private lots all carry the same 800 won, and "200+400" style rates are unclear, so neither is shown.
    if public and entry["cost"] == "paid" and None not in fee[:4] and fee[0] and fee[2] and fee[3]:
        entry["fee"] = fee
    if row["latitude"] and row["longitude"]:
        entry["at"] = [round(float(row["latitude"]), 6), round(float(row["longitude"]), 6)]
    return entry


def build_lots(rows, sensor_lots):
    """Returns (lots with a trustworthy position, street parking known only by address)."""
    entries = [lot_entry(r) for r in rows]
    groups = collections.defaultdict(list)
    for e in entries:
        if "at" in e:
            groups[tuple(e["at"])].append(e)
    lots = []
    for group in groups.values():
        # Lots with different addresses on one point: at least one position is wrong, so trust none.
        if len({e["address"].replace(" ", "") for e in group}) == 1:
            lots.append(max(group, key=lambda e: e["spaces"]))
    for s in sensor_lots:
        if not any(e["name"][:2] == s["name"][:2] and metres(e["at"], s["at"]) < 150 for e in lots):
            lots.append(s)
    # Some entries repeat another entry's address by mistake, so those are left out.
    uses = collections.Counter(e["address"] for e in entries)
    unplaced = [
        {"name": e["name"], "address": re.sub(r"\s*(일대|부근|외 \d+필지)$", "", e["address"]), "spaces": e["spaces"], "cost": e["cost"]}
        for e in entries if e["street"] and e["public"] and "at" not in e and e["address"] and uses[e["address"]] == 1
    ]
    return lots, unplaced


def main():
    status = json.loads((RAW / "status.json").read_text(encoding="utf-8"))
    if status["calls"]["parking_zones"].get("error"):
        sys.exit("Zone fetch failed, keeping the existing app data")
    school_rows = load("school_zones") or load("school_zones_20211231")
    enforcement = convert(load("parking_zones"), "enforcement")
    school = convert(school_rows, "school")
    if len(enforcement) < MIN_ZONES or len(school) < MIN_ZONES:
        sys.exit(f"Too few zones ({len(enforcement)}, {len(school)}), keeping the existing app data")
    sensor_lots = {}
    for row in load("parking_spaces"):
        # Free-space counts are left out: some sensors look stuck, and this file is a snapshot.
        sensor_lots[row["id"]] = {
            "name": row["name"], "address": row["address"],
            "spaces": int(row["totalAbleCnt"]), "public": True, "at": [float(row["latitude"]), float(row["longitude"])],
        }
    # A failed fetch leaves the last good lots.json in place.
    path = RAW / "lots.json"
    rows = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    lots, unplaced = build_lots(rows, sensor_lots.values())
    dates = sorted(r["referenceDate"] for r in rows if r["referenceDate"])
    data = {
        "fetched": status["fetched_at"][:10],
        "schoolYear": collections.Counter(r["modifyDate"][:4] for r in school_rows).most_common(1)[0][0],
        "zones": enforcement + school,
        "lots": lots,
        "unplaced": unplaced,
        "lotDates": [dates[0], dates[-1]] if dates else [],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(enforcement), "enforcement,", len(school), "school,", len(lots), "lots,", len(unplaced), "by address only,", OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
