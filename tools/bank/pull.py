"""Look every name in lists.py up in open data and write candidates.json. Run with python3 -I pull.py <scratch dir>."""
import csv, json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import duckdb
from lists import L

S = sys.argv[1]
db = duckdb.connect(f"{S}/base.duckdb", read_only=True)
UNIT = {  # Wikidata unit -> (kind, factor)
    "Q11573": ("m", 1), "Q828224": ("m", 1000), "Q3710": ("m", .3048), "Q253276": ("m", 1609.344), "Q174728": ("m", .01),
    "Q712226": ("km2", 1), "Q232291": ("km2", 2.589988), "Q35852": ("km2", .01), "Q25343": ("km2", 1e-6), "Q81292": ("km2", .00404686),
    "Q483261": ("u", 1), "Q13147228": ("gcc", 1), "Q844211": ("gcc", .001), "Q199": ("n", 1), "": ("n", 1),
}
def year(tm):
    m = re.match(r"([+-])(\d+)-", tm or "")
    return None if not m else (1 if m[1] == "+" else -1) * int(m[2])
def amounts(title, props, kind):
    out = []
    for p, rank, a, u in db.execute("select c.p,c.rank,c.amount,split_part(coalesce(c.unit,''),'/',5) from ent e join claim c using(qid) where e.title=? and list_contains(?,c.p) and c.amount is not null and c.rank<>'deprecated'", [title, props]).fetchall():
        k = UNIT.get(u)
        if k and k[0] == kind: out.append((p, rank, abs(float(a)) * k[1]))
    return out
def years(title, props):
    return [(p, rank, year(tm), prec) for p, rank, tm, prec in db.execute("select c.p,c.rank,c.tm,c.prec from ent e join claim c using(qid) where e.title=? and list_contains(?,c.p) and c.tm is not null and c.rank<>'deprecated'", [title, props]).fetchall()]
def info(title):
    r = db.execute("select e.qid,e.med,v.intro from ent e left join vital v on v.title=e.title where e.title=?", [title]).fetchone()
    return r
AMOUNT = {"area": (["P2046"], "km2"), "mountain": (["P2044"], "m"), "river": (["P2043"], "m"), "tower": (["P2048"], "m"), "element": (["P2067"], "u"),
          "density": (["P2054"], "gcc"), "lake": (["P2046"], "km2"), "island": (["P2046"], "km2"), "state": (["P1082"], "n"), "moon": (["P2120", "P2386"], "m")}
YEAR = {"born": ["P569"], "founded": ["P571"], "web": ["P577", "P571", "P1619", "P580"], "film": ["P577"], "bolly": ["P577"], "book": ["P577", "P571"],
        "university": ["P571"], "event": ["P585", "P580"], "built": ["P1619", "P571", "P580"], "space": ["P619"]}
out = {}
for k, names in L.items():
    rows = []
    for n in dict.fromkeys(names.split("|")):
        i = info(n)
        if not i: continue
        qid, fame, intro = i
        vals = []
        if k in AMOUNT:
            a = amounts(n, *AMOUNT[k])
            pref = [x for x in a if x[1] == "preferred"] or a
            if k == "moon": pref = [(p, r, v * (2 if p == "P2120" else 1) / 1000) for p, r, v in pref]
            if k == "river": pref = [(p, r, v / 1000) for p, r, v in pref]
            vals = sorted({round(x[2], 4) for x in pref})
        elif k in YEAR:
            y = years(n, YEAR[k])
            for p in YEAR[k]:
                got = [x for x in y if x[0] == p and x[2] is not None]
                got = [x for x in got if x[1] == "preferred"] or got
                if got: vals = sorted({x[2] for x in got}); break
        if not vals: continue
        text = (intro or "").replace(",", "")
        rows.append({"title": n, "qid": qid, "fame": fame, "vals": vals[:6], "seen": [v for v in vals[:6] if re.search(rf"(?<!\d){int(abs(v))}(?!\d)", text)] if intro else None})
    out[k] = rows
pop = {}
for r in csv.DictReader(open(f"{S}/raw/population.csv")):
    pop[r["Country Name"]] = (int(r["Year"]), int(float(r["Value"])))
ALIAS = {"Russia": "Russian Federation", "Egypt": "Egypt, Arab Rep.", "Iran": "Iran, Islamic Rep.", "Turkey": "Turkiye", "South Korea": "Korea, Rep.", "Vietnam": "Viet Nam"}
fame = dict(db.sql("select title,med from ent").fetchall())
out["population"] = [{"title": n, "fame": fame.get(n), "vals": [pop[ALIAS.get(n, n)][1]], "year": pop[ALIAS.get(n, n)][0]} for n in L["population"].split("|") if ALIAS.get(n, n) in pop]
print("no population:", [n for n in L["population"].split("|") if ALIAS.get(n, n) not in pop], file=sys.stderr)
json.dump(out, open(f"{S}/candidates.json", "w"), ensure_ascii=False, indent=0)
for k, rows in out.items():
    print(f"\n## {k} ({len(rows)})")
    print("; ".join(f"{r['title']}={'/'.join(str(int(v)) if v == int(v) else str(v) for v in r['vals'])}{'' if r.get('seen') is None or r['seen'] else '?'}" for r in rows))
