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
GU = {"동구", "서구", "남구", "북구", "광산구"}
def codes(c):
    d = get("PrkSttusInfo_v1", sidoCd=12, sigunguCd=c, numOfRows=1)
    r = (d.get("PrkSttusInfo") or [{}])[0]
    return c, d.get("totalCount"), r.get("prk_plce_adres_sigungu"), d.get("error")
def page(n):
    d = get("PrkSttusInfo_v1", sidoCd=12, pageNo=n, numOfRows=1000)
    return n, d.get("error"), [r for r in d.get("PrkSttusInfo", []) if r.get("prk_plce_adres_sigungu") in GU]
with F.ThreadPoolExecutor(8) as x:
    out = {"codes": [c for c in x.map(codes, range(12210, 12400, 10)) if c[1] != "0"]}
    res = list(x.map(page, range(1, 132)))
rows = [r for _, _, rs in res for r in rs]
out["failed"] = [n for n, e, _ in res if e]
out["counts"] = C.Counter(" ".join([r["prk_manage_agent_nm"], r["prk_center_id"].split("-")[1]]) for r in rows).most_common()
out["public"] = [r for r in rows if r["prk_center_id"].split("-")[1].startswith("1")]
out["other"] = [r for r in rows if r["prk_center_id"].split("-")[1] in ("29392", "29399", "99999")][::12]
json.dump(out, open("data/raw/probe.json", "w"), ensure_ascii=False, indent=1)
