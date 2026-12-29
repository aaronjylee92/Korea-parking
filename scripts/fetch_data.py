"""Fetch Gwangju zones (C-ITS) and parking lots (national lists). Reads the key from DATA_GO_KR_KEY.

Writes raw responses to data/raw/ and a run summary to data/raw/status.json.
The key is never printed or written: only exception types and redacted bodies are.
An operation that fails keeps its previously saved file.
"""
import datetime
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

CITS = "https://apis.data.go.kr/6290000/gjcitsdata/"
LOTS = "https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api"
KOTSA = "https://apis.data.go.kr/B553881/Parking_v1/"
BOX = (35.05, 35.26, 126.64, 127.02)  # south, north, west, east of Gwangju
OUT = pathlib.Path("data/raw")
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
KEY_DECODED = urllib.parse.unquote(KEY)
KEY_ENCODED = urllib.parse.quote(KEY_DECODED, safe="")


def redact(text):
    for k in {KEY, KEY_DECODED, KEY_ENCODED}:
        if k:
            text = text.replace(k, "[KEY]")
    return text


def fetch(address, params):
    url = address + "?serviceKey=" + KEY_ENCODED
    if params:
        url += "&" + urllib.parse.urlencode(params)
    error = "not attempted"
    for attempt in range(4):
        if attempt:
            time.sleep(3 * attempt)
        try:
            with urllib.request.urlopen(url, timeout=30) as response:
                return redact(response.read().decode("utf-8", "replace")), None
        except urllib.error.HTTPError as e:
            body = redact(e.read().decode("utf-8", "replace"))[:300]
            error = f"HTTP {e.code}: {body}"
        except Exception as e:  # the message could contain the URL, so keep the type only
            error = type(e).__name__
    return None, error


def rows_in(body):
    """Find the list of records, wherever this API nests it."""
    if isinstance(body, list):
        return body if body and isinstance(body[0], dict) else []
    if isinstance(body, dict):
        for value in body.values():
            found = rows_in(value)
            if found:
                return found
    return []


def total_in(body):
    if isinstance(body, dict):
        if "totalCount" in body:
            return int(body["totalCount"])
        return max((total_in(v) for v in body.values()), default=0)
    return 0


def in_gwangju(row):
    try:
        lat = float(row.get("latitude") or row.get("prk_plce_entrc_la"))
        lng = float(row.get("longitude") or row.get("prk_plce_entrc_lo"))
    except (TypeError, ValueError):
        return False
    return BOX[0] < lat < BOX[1] and BOX[2] < lng < BOX[3]


def fetch_pages(name, address, params, size):
    """Page through a nationwide list, keeping only rows inside Gwangju."""
    kept, seen, total, page = [], 0, 1, 1
    entry = {"operation": address.rsplit("/", 1)[-1]}
    while seen < total and page <= 400:
        body, error = fetch(address, {**params, "pageNo": page, "numOfRows": size})
        try:
            parsed = json.loads(body) if not error else None
        except ValueError:
            error = "response is not JSON: " + body[:300]
        rows = [] if error else rows_in(parsed)
        if error or not rows:
            entry["error"] = error or f"page {page} was empty: " + body[:300]
            break
        if page == 1:
            entry["columns"] = sorted(rows[0])
        total = total_in(parsed)
        seen += len(rows)
        kept += [r for r in rows if in_gwangju(r)]
        page += 1
    entry.update(total=total, seen=seen, kept=len(kept))
    if "error" not in entry:
        (OUT / f"{name}.json").write_text(json.dumps(kept, ensure_ascii=False, indent=1), encoding="utf-8")
    return entry


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty or not set")
    OUT.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc)
    yesterday = (now - datetime.timedelta(days=1)).strftime("%Y%m%d")
    calls = {
        "parking_zones": ("getParkingZone", {}),
        "school_zones": ("getSchoolZone", {"offerDate": yesterday}),
        "school_zones_20211231": ("getSchoolZone", {"offerDate": "20211231"}),
        "parking_spaces": ("getFreeParkingSpace", {}),
    }
    status = {"fetched_at": now.isoformat(timespec="seconds"), "calls": {}}
    for name, (operation, params) in calls.items():
        body, error = fetch(CITS + operation, params)
        entry = {"operation": operation, "params": params}
        if error:
            entry["error"] = error
        else:
            entry["bytes"] = len(body.encode())
            try:
                json.loads(body)
                (OUT / f"{name}.json").write_text(body, encoding="utf-8")
            except ValueError:
                entry["error"] = "response is not JSON: " + body[:300]
        status["calls"][name] = entry
        print(name, {k: v for k, v in entry.items() if k != "params"})
    for name, address, params, size in (
        ("lots_national", LOTS, {"type": "json"}, 1000),
        ("lots_kotsa", KOTSA + "PrkSttusInfo_v1", {"format": 2}, 1000),
    ):
        status["calls"][name] = fetch_pages(name, address, params, size)
        print(name, status["calls"][name])
    (OUT / "status.json").write_text(
        json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


main()
