import collections as C, concurrent.futures as F, json, os, urllib.parse, urllib.request
K = urllib.parse.quote(urllib.parse.unquote(os.environ["DATA_GO_KR_KEY"].strip()), safe="")
S = "https://apis.data.go.kr/B553881/Parking_v1/"
def get(op, **p):
    p = {"pageNo": 1, "numOfRows": 3, "format": 2, **p}
    for _ in range(3):
        try:
            q = urllib.request.Request(S + op + "?serviceKey=" + K + "&" + urllib.parse.urlencode(p), headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(q, timeout=25) as r: return json.loads(r.read())
        except Exception as e: err = type(e).__name__
    return {"error": err}
out = {}
first = get("PrkSttusInfo_v1", sidoCd=12); out["sido12"] = first
total = int(first.get("totalCount", 0))
pages = sorted({1 + i * max(1, total // 1000) // 24 for i in range(24)})
with F.ThreadPoolExecutor(4) as x: res = list(x.map(lambda n: get("PrkSttusInfo_v1", sidoCd=12, pageNo=n, numOfRows=1000), pages))
rows = [r for d in res for r in d.get("PrkSttusInfo", [])]
out["pages"] = pages; out["errors"] = [d.get("error") for d in res if "error" in d]; out["rows"] = len(rows)
out["gu"] = C.Counter(r.get("prk_plce_adres_sigungu") for r in rows).most_common(40)
g = [r for r in rows if 35.05 < float(r.get("prk_plce_entrc_la") or 0) < 35.26 and 126.64 < float(r.get("prk_plce_entrc_lo") or 0) < 127.02]
out["in_box"] = len(g); out["agent"] = C.Counter((r["prk_manage_agent_nm"], r["parkng_chrge_se_nm"], r["prk_center_id"].split("-")[1]) for r in g).most_common(30)
out["sample"] = g[:: max(1, len(g) // 25)][:25]
for op in ("PrkOprInfo_v1", "PrkRealtimeInfo_v1"): out[op] = get(op, sidoCd=12)
codes = [12110 + 10 * i for i in range(12)] + [12155, 12200, 12290, 12170]
with F.ThreadPoolExecutor(4) as x: out["codes"] = dict(zip(codes, [[d.get("totalCount"), (d.get("PrkSttusInfo") or [{}])[0].get("prk_plce_adres")] for d in x.map(lambda c: get("PrkSttusInfo_v1", sidoCd=12, sigunguCd=c), codes)]))
json.dump(out, open("data/raw/probe.json", "w"), ensure_ascii=False, indent=1)
