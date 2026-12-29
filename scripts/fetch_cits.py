"""Fetch Gwangju C-ITS parking data. Reads the key from DATA_GO_KR_KEY.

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

BASE = "https://apis.data.go.kr/6290000/gjcitsdata/"
OUT = pathlib.Path("data/raw")
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
KEY_DECODED = urllib.parse.unquote(KEY)
KEY_ENCODED = urllib.parse.quote(KEY_DECODED, safe="")


def redact(text):
    for k in {KEY, KEY_DECODED, KEY_ENCODED}:
        if k:
            text = text.replace(k, "[KEY]")
    return text


def fetch(operation, params):
    url = BASE + operation + "?serviceKey=" + KEY_ENCODED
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
        body, error = fetch(operation, params)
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
    (OUT / "status.json").write_text(
        json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


main()
