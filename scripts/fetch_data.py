"""Fetch Gwangju zones (C-ITS) and parking lots (national list). Reads the key from DATA_GO_KR_KEY.

Writes raw responses to data/raw/ and a run summary to data/raw/status.json.
The key is never printed or written: only exception types and redacted bodies are.
An operation that fails keeps its previously saved file.
"""
import datetime
import json
import os
import pathlib
import signal
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

CITS = "https://apis.data.go.kr/6290000/gjcitsdata/"
LOTS = "https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api"
# The list files Gwangju under its post-merger name; the old name returns nothing.
DISTRICTS = ["전남광주통합특별시 " + d for d in ("동구", "서구", "남구", "북구", "광산구")]
PAGE = 500
BUDGET = 300  # seconds; the job is cancelled at 10 minutes, and then nothing at all is saved
START = time.monotonic()
OUT = pathlib.Path("data/raw")
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
KEY_DECODED = urllib.parse.unquote(KEY)
KEY_ENCODED = urllib.parse.quote(KEY_DECODED, safe="")


def redact(text):
    for k in {KEY, KEY_DECODED, KEY_ENCODED}:
        if k:
            text = text.replace(k, "[KEY]")
    return text


def give_up(signum, frame):
    raise TimeoutError


def fetch(address, params):
    url = address + "?serviceKey=" + KEY_ENCODED
    if params:
        url += "&" + urllib.parse.urlencode(params)
    error = "not attempted"
    for attempt in range(4):
        if time.monotonic() - START > BUDGET:
            return None, f"out of time, last error: {error}"
        if attempt:
            time.sleep(3 * attempt)
        # The socket timeout restarts with every byte, so a server that trickles needs a hard stop too.
        signal.alarm(45)
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(request, timeout=30) as response:
                return redact(response.read().decode("utf-8", "replace")), None
        except urllib.error.HTTPError as e:
            body = redact(e.read().decode("utf-8", "replace"))[:300]
            error = f"HTTP {e.code}: {body}"
        except Exception as e:  # the message could contain the URL, so keep the type only
            error = type(e).__name__
        finally:
            signal.alarm(0)
    return None, error


def fetch_lots(district):
    """Every lot one district lists. Returns (rows, error)."""
    rows, total, page = [], 1, 1
    while len(rows) < total:
        body, error = fetch(LOTS, {"type": "json", "instt_nm": district, "pageNo": page, "numOfRows": PAGE})
        if error:
            return [], error
        try:
            content = json.loads(body)["body"]
            total = int(content["totalCount"])
            batch = content["items"]["item"]
        except (ValueError, KeyError, TypeError):
            return [], "unexpected response: " + body[:300]
        if not batch:
            return [], f"page {page} was empty"
        rows += batch
        page += 1
    return rows, None


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty or not set")
    signal.signal(signal.SIGALRM, give_up)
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
    lots, entry = [], {"operation": "tn_pubr_prkplce_info_api", "counts": {}}
    for district in DISTRICTS:
        rows, error = fetch_lots(district)
        entry["counts"][district] = len(rows)
        if error:
            entry["error"] = f"{district}: {error}"
            break
        lots += rows
    if "error" not in entry:  # all five or nothing, so no district silently disappears
        (OUT / "lots.json").write_text(json.dumps(lots, ensure_ascii=False, indent=1), encoding="utf-8")
    status["calls"]["lots"] = entry
    print("lots", entry)
    (OUT / "status.json").write_text(
        json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


main()
