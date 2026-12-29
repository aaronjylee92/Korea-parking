import json, os, urllib.parse, urllib.request
K = urllib.parse.quote(urllib.parse.unquote(os.environ["DATA_GO_KR_KEY"].strip()), safe="")
out = {}
for n in ("tn_pubr_public_ffus_wtrcns_api", "tn_pubr_public_unmanned_traffic_camera_api"):
    for who in ("", "전남광주통합특별시 동구", "전남광주통합특별시 광산구"):
        p = {"pageNo": 1, "numOfRows": 3, "type": "json"}
        if who: p["instt_nm"] = who
        try:
            q = urllib.request.Request(f"https://api.data.go.kr/openapi/{n}?serviceKey={K}&" + urllib.parse.urlencode(p), headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(q, timeout=30) as r: t = r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e: t = f"HTTP {e.code} " + e.read().decode("utf-8", "replace")
        except Exception as e: t = type(e).__name__
        out[n + "|" + who] = t.replace(K, "[KEY]").replace(urllib.parse.unquote(K), "[KEY]")[:1600]
json.dump(out, open("data/raw/probe.json", "w"), ensure_ascii=False, indent=1)
