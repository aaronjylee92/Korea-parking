"""Turn data/raw/*.json into the compact app/data/zones.json the app ships."""
import collections
import json
import pathlib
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


def main():
    status = json.loads((RAW / "status.json").read_text(encoding="utf-8"))
    if status["calls"]["parking_zones"].get("error"):
        sys.exit("Zone fetch failed, keeping the existing app data")
    school_rows = load("school_zones") or load("school_zones_20211231")
    enforcement = convert(load("parking_zones"), "enforcement")
    school = convert(school_rows, "school")
    if len(enforcement) < MIN_ZONES or len(school) < MIN_ZONES:
        sys.exit(f"Too few zones ({len(enforcement)}, {len(school)}), keeping the existing app data")
    lots = {}
    for row in load("parking_spaces"):
        # Free-space counts are left out: some sensors look stuck, and this file is a snapshot.
        lots[row["id"]] = {
            "id": row["id"], "name": row["name"], "address": row["address"],
            "spaces": int(row["totalAbleCnt"]), "at": [float(row["latitude"]), float(row["longitude"])],
        }
    data = {
        "fetched": status["fetched_at"][:10],
        "schoolYear": collections.Counter(r["modifyDate"][:4] for r in school_rows).most_common(1)[0][0],
        "zones": enforcement + school,
        "lots": list(lots.values()),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(enforcement), "enforcement,", len(school), "school,", len(lots), "lots,", OUT.stat().st_size, "bytes")


main()
