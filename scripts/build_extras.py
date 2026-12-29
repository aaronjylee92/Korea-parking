"""Build app/data/places.json and app/data/enforcement.json from files downloaded by hand.

Usage: build_extras.py FOLDER, holding these data.go.kr CSVs named by their number:
15067528 bus stops, 15054971 Gwangsan-gu hydrants, and ticket records for
15142136 Dong-gu, 15065552 Nam-gu, 15086023 Buk-gu, 15039753 Gwangsan-gu.
"""
import collections
import csv
import io
import json
import pathlib
import re
import sys

DATA = pathlib.Path("app/data")
TICKETS = {
    "Dong-gu": ("15142136", "위반일자", "위반장소명"), "Nam-gu": ("15065552", "단속일자", "단속장소"),
    "Buk-gu": ("15086023", "단속일시", "단속장소"), "Gwangsan-gu": ("15039753", "단속일시", "단속장소"),
}
KOREAN = {"Dong-gu": "동구", "Nam-gu": "남구", "Buk-gu": "북구", "Gwangsan-gu": "광산구"}


def rows(folder, number):
    raw = (folder / f"{number}.csv").read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp949")
    return [r for r in csv.DictReader(io.StringIO(text)) if any(v for v in r.values() if isinstance(v, str))]


def inside(p, rings):
    hit = False
    for ring in rings:
        for a, b in zip(ring, ring[-1:] + ring[:-1]):
            if (a[0] > p[0]) != (b[0] > p[0]) and p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1]:
                hit = not hit
    return hit


def points(records, districts):
    found = set()
    for r in records:
        try:
            p = (round(float(r["위도"]), 5), round(float(r["경도"]), 5))
        except ValueError:
            continue
        if any(inside(p, d["rings"]) for d in districts):
            found.add(p)
    return sorted(found)


def main():
    folder = pathlib.Path(sys.argv[1])
    districts = json.loads((DATA / "districts.json").read_text(encoding="utf-8"))
    places = {"stops": points(rows(folder, "15067528"), districts), "hydrants": points(rows(folder, "15054971"), districts)}
    (DATA / "places.json").write_text(json.dumps(places, separators=(",", ":")), encoding="utf-8")

    tickets = {}
    for name, (number, date, place) in TICKETS.items():
        records = rows(folder, number)
        counts = collections.Counter()
        for r in records:
            spot = re.sub(r"\bB\d{3}\s+", "", " ".join((r[place] or "").split()))
            area = (r.get("단속동") or "").strip()
            if spot:
                counts[spot if not area or spot.startswith(area) else f"{area} {spot}"] += 1
        days = sorted(r[date][:10] for r in records if r[date])
        # Bare plot numbers mean nothing to a driver, so only named places are listed.
        named = [(s, n) for s, n in counts.most_common(200) if not re.search(r"\d+(-\d+)?( 부근.*)?$", s)]
        tickets[name] = {"korean": KOREAN[name], "from": days[0], "to": days[-1], "top": named[:10]}
    cameras = json.loads(pathlib.Path("data/raw/donggu_cameras.json").read_text(encoding="utf-8"))
    (DATA / "enforcement.json").write_text(
        json.dumps({"tickets": tickets, "cameras": cameras["cameras"]}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({k: len(v) for k, v in places.items()}, {k: (v["from"], v["to"], v["top"][:3]) for k, v in tickets.items()})


if __name__ == "__main__":
    main()
