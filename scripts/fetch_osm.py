"""Get mapped parking areas from OpenStreetMap into app/data/osm.json. No key needed.

OpenStreetMap is edited by volunteers. These places are for finding parking only: the app never
uses them to say "Official parking here". Data © OpenStreetMap contributors, ODbL.
"""
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request

DATA = pathlib.Path("app/data")
SERVERS = ["https://overpass-api.de", "https://overpass.kumi.systems", "https://overpass.private.coffee"]
QUERY = '[out:json][timeout:60];nwr["amenity"="parking"](35.05,126.64,35.26,127.02);out tags center;'
CLOSED = {"private", "permit", "residents", "no", "employees", "delivery"}
SAME_LOT = 40  # metres
MIN_PLACES = 1000  # fewer means a broken response, not a real update


def inside(p, rings):
    odd = False
    for ring in rings:
        for a, b in zip(ring, ring[-1:] + ring[:-1]):
            if (a[0] > p[0]) != (b[0] > p[0]) and p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1]:
                odd = not odd
    return odd


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 110950, (a[1] - b[1]) * 91000)


def build(elements, districts, lots):
    places = []
    for e in elements:
        tags = e.get("tags", {})
        access = tags.get("access", "")
        spot = e.get("center", e)
        if tags.get("amenity") != "parking" or set(access.split(";")) & CLOSED or "lat" not in spot:
            continue
        at = [round(spot["lat"], 6), round(spot["lon"], 6)]
        if not any(inside(at, d["rings"]) for d in districts) or any(metres(at, lot["at"]) < SAME_LOT for lot in lots):
            continue
        spaces = tags.get("capacity", "")
        places.append({
            "name": " ".join(tags.get("name", "").split()), "at": at, "access": access,
            "type": tags.get("parking", ""), "spaces": int(spaces) if spaces.isdecimal() else 0,
            "cost": {"no": "free", "yes": "paid"}.get(tags.get("fee"), ""),
        })
    return sorted(places, key=lambda p: p["at"])


def main():
    districts = json.loads((DATA / "districts.json").read_text(encoding="utf-8"))
    lots = json.loads((DATA / "zones.json").read_text(encoding="utf-8"))["lots"]
    for server in SERVERS:
        try:
            body = urllib.parse.urlencode({"data": QUERY}).encode()
            request = urllib.request.Request(server + "/api/interpreter", body, {"User-Agent": "gwangju-parking-check/1.0"})
            with urllib.request.urlopen(request, timeout=40) as response:
                answer = json.loads(response.read())
            places = build(answer["elements"], districts, lots)
            if len(places) < MIN_PLACES:
                raise ValueError(f"only {len(places)} places")
        except Exception as e:
            print(server, type(e).__name__, e)
            continue
        out = {"date": answer["osm3s"]["timestamp_osm_base"][:10], "places": places}
        (DATA / "osm.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(len(places), "places from", server)
        return
    print("OpenStreetMap didn't answer, keeping the last list")  # not worth failing the zone update


if __name__ == "__main__":
    sys.exit(main())
