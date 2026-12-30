"""Get parking areas (osm.json) and place names (names.json) from OpenStreetMap. No key needed.

OpenStreetMap is edited by volunteers. These places are for finding parking only: the app never
uses them to say "Official parking here". Data © OpenStreetMap contributors, ODbL.
"""
import json
import math
import pathlib
import re
import urllib.parse
import urllib.request

DATA = pathlib.Path("app/data")
SERVERS = ["https://overpass-api.de", "https://overpass.kumi.systems", "https://overpass.private.coffee"]
BOX = "(35.05,126.64,35.26,127.02)"
QUERY = f'[out:json][timeout:60];nwr["amenity"="parking"]{BOX};out tags center;'
KINDS = "amenity|shop|tourism|leisure|office|healthcare|historic|railway|station|building|landuse|place|natural|craft|junction"
NAMES_QUERY = (f'[out:json][timeout:60];(nwr[name][~"^({KINDS})$"~"."]{BOX};'
               f'nwr["addr:housenumber"]["addr:street"]{BOX};);out tags center;')
CLOSED = {"private", "permit", "residents", "no", "employees", "delivery"}
SAME_LOT = 40  # metres
MIN_PLACES = 1000  # fewer means a broken response, not a real update
MIN_NAMES = 5000
SAME_PLACE = 300  # metres; one station or mall is often mapped several times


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


def build_names(elements, districts):
    """Returns ([name, English name, lat, lng, district number], ...) and {street: {number: [lat, lng]}}."""
    names, streets = {}, {}
    for e in elements:
        tags = e.get("tags", {})
        spot = e.get("center", e)
        if "lat" not in spot:
            continue
        at = [round(spot["lat"], 5), round(spot["lon"], 5)]
        district = next((i for i, d in enumerate(districts) if inside(at, d["rings"])), None)
        if district is None:
            continue
        name = " ".join(tags.get("name", "").split())
        if name and tags.get("amenity") != "parking":
            if tags.get("railway") == "station" and re.search("[가-힣]$", name) and not name.endswith("역"):
                name += "역"
            known = names.setdefault(name, [])
            if not any(metres(at, k[2:4]) < SAME_PLACE for k in known):
                english = " ".join(tags.get("name:en", "").split())
                known.append([name, "" if english == name else english, *at, district])
        street = tags.get("addr:street", "").replace(" ", "")
        number = tags.get("addr:housenumber", "").replace(" ", "")
        if street and re.fullmatch(r"\d+(-\d+)?", number):
            streets.setdefault(street, {}).setdefault(number, at)
    return [n for known in names.values() for n in known], streets


def ask(query, timeout, build, least):
    """Tries each server until one gives a believable answer. Returns (date, result) or None."""
    for server in SERVERS:
        try:
            body = urllib.parse.urlencode({"data": query}).encode()
            request = urllib.request.Request(server + "/api/interpreter", body, {"User-Agent": "gwangju-parking-check/1.0"})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                answer = json.loads(response.read())
            result = build(answer["elements"])
            size = len(result[0]) if isinstance(result, tuple) else len(result)
            if size < least:
                raise ValueError(f"only {size} results")
            print(size, "from", server)
            return answer["osm3s"]["timestamp_osm_base"][:10], result
        except Exception as e:
            print(server, type(e).__name__, e)
    print("OpenStreetMap didn't answer, keeping the last list")  # not worth failing the zone update
    return None


def save(name, data):
    (DATA / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    districts = json.loads((DATA / "districts.json").read_text(encoding="utf-8"))
    lots = json.loads((DATA / "zones.json").read_text(encoding="utf-8"))["lots"]
    parking = ask(QUERY, 40, lambda found: build(found, districts, lots), MIN_PLACES)
    if parking:
        save("osm.json", {"date": parking[0], "places": parking[1]})
    named = ask(NAMES_QUERY, 70, lambda found: build_names(found, districts), MIN_NAMES)
    if named:
        save("names.json", {"date": named[0], "names": named[1][0], "streets": named[1][1]})


if __name__ == "__main__":
    main()
