"""candidates.json + review.py -> src/bank/bank.json. Run with python3 -I make.py <scratch dir>."""
import json, math, os, re, sys
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from review import DROP, SPAN, NAME, CITY, TABLES
S = sys.argv[1]
cand = json.load(open(f"{S}/candidates.json"))
import duckdb
db = duckdb.connect(f"{S}/base.duckdb", read_only=True)
fame = dict(db.sql("select title,med from ent").fetchall())
cand["statearea"] = []
for r in cand["state"]:
    v = db.execute("select cast(c.amount as double) from ent e join claim c using(qid) where e.title=? and c.p='P2046' and c.unit like '%Q712226' order by c.rank='preferred' desc limit 1", [r["title"]]).fetchone()
    if v: cand["statearea"].append({"title": r["title"], "fame": r["fame"], "vals": [v[0]]})
places = json.load(open(f"{S}/raw/ne_10m_populated_places_simple.geojson"))["features"]
where = {}
for f in places:
    p = f["properties"]
    for n in {p["name"], p["nameascii"]}:
        k = (n, p["adm0name"])
        if k not in where or p["pop_max"] > where[k]["pop_max"]: where[k] = p
def km(a, b):
    r = math.radians; x = math.sin(r(b[0] - a[0]) / 2) ** 2 + math.cos(r(a[0])) * math.cos(r(b[0])) * math.sin(r(b[1] - a[1]) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(x))
hub = where[("Delhi", "India")] if ("Delhi", "India") in where else where[("New Delhi", "India")]
cand["north"], cand["delhi"] = [], []
for c in CITY.split("|"):
    n, country = c.split(";")
    p = where.get((n, country)) or next((q for (m, _), q in where.items() if m == n and q["pop_max"] > 1e6), None)
    if not p: print("no city", c); continue
    f = fame.get(n) or fame.get(n + " City") or 0
    cand["north"].append({"title": n, "fame": f, "vals": [round(p["latitude"], 2)]})
    d = km((hub["latitude"], hub["longitude"]), (p["latitude"], p["longitude"]))
    if d > 50 and p["latitude"] and country not in ("United States of America", "Canada", "Mexico", "Brazil", "Argentina", "Peru", "Chile", "Colombia", "Cuba"): cand["delhi"].append({"title": n, "fame": f, "vals": [round(d)]})
def clean(t): return NAME.get(t) or re.sub(r"\s*\(.*?\)", "", t)
def sig(v): return v if abs(v) < 3000 and v == int(v) else float(f"{v:.5g}")
out = []
for id, topic, ask, win, fmt, gap in TABLES:
    items, seen = [], set()
    for r in cand[id]:
        if r["title"] in DROP.get(id, []): continue
        n = clean(r["title"])
        if n in seen: continue
        seen.add(n)
        span = SPAN.get(id, {}).get(r["title"])
        v = r["vals"]
        if span: lo, hi = span
        elif fmt == "year": lo = hi = v[0]
        elif id in ("mountain", "river", "density", "area", "island"): lo, hi = v[0], v[-1]
        else: lo, hi = v[0], v[-1]
        lo, hi = sig(lo), sig(hi)
        row = [n, int(lo) if lo == int(lo) else lo, round(r["fame"] or 0)]
        if hi != lo: row.append(int(hi) if hi == int(hi) else hi)
        items.append(row)
    items.sort(key=lambda r: r[1])
    out.append({"id": id, "topic": topic, "ask": ask, "win": win, "as": fmt, "gap": gap, "items": items})
path = os.path.join(here, "../../src/bank/bank.json")
with open(path, "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(t, ensure_ascii=False, separators=(",", ":")) for t in out) + "\n]\n")
print(sum(len(t["items"]) for t in out), "things in", len(out), "tables,", os.path.getsize(path), "bytes")
for t in out: print(t["id"], len(t["items"]), "wide:", [(r[0], r[1], r[3]) for r in t["items"] if len(r) > 3 and t["id"] not in SPAN][:6])
