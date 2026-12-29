import concurrent.futures as f, json, os, time, urllib.parse, urllib.request
K = urllib.parse.quote(urllib.parse.unquote(os.environ["DATA_GO_KR_KEY"].strip()), safe="")
N = "https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api"
S = "https://apis.data.go.kr/B553881/Parking_v1/"
def red(t):
    for k in (K, urllib.parse.unquote(K)): t = t.replace(k, "[KEY]")
    return t
def go(job):
    name, url, p = job; t0 = time.time(); out = "?"
    for i in range(3):
        try:
            q = urllib.request.Request(url + "?serviceKey=" + K + "&" + urllib.parse.urlencode(p), headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(q, timeout=40) as r: out = red(r.read().decode("utf-8", "replace")); break
        except urllib.error.HTTPError as e: out = f"HTTP {e.code} " + red(e.read().decode("utf-8", "replace"))[:200]
        except Exception as e: out = type(e).__name__
        time.sleep(2)
    return name, {"s": round(time.time() - t0, 1), "len": len(out), "head": out[:1500]}
jobs = [("k_all", S + "PrkSttusInfo_v1", dict(pageNo=1, numOfRows=3, format=2))]
for c in (29, 12, 46, 52): jobs.append((f"k_sido{c}", S + "PrkSttusInfo_v1", dict(pageNo=1, numOfRows=3, format=2, sidoCd=c)))
for c in (29110, 29200): jobs.append((f"k_gu{c}", S + "PrkSttusInfo_v1", dict(pageNo=1, numOfRows=3, format=2, sidoCd=29, sigunguCd=c)))
for o in ("PrkOprInfo_v1", "PrkRealtimeInfo_v1"): jobs.append(("k_" + o, S + o, dict(pageNo=1, numOfRows=3, format=2, sidoCd=29)))
jobs.append(("n_all", N, dict(pageNo=1, numOfRows=3, type="json")))
jobs.append(("n_all1000", N, dict(pageNo=1, numOfRows=1000, type="json")))
for p in ("전남광주통합특별시 ", "광주광역시 "):
    for g in ("동구", "서구", "남구", "북구", "광산구"): jobs.append(("n_" + p[:2] + g, N, {"pageNo": 1, "numOfRows": 3, "type": "json", "instt_nm": p + g}))
with f.ThreadPoolExecutor(5) as x: res = dict(x.map(go, jobs))
json.dump(res, open("data/raw/probe.json", "w"), ensure_ascii=False, indent=1)
