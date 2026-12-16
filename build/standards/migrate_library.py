#!/usr/bin/env python3
"""Moves library questions (index.json + q/*.json of a GitHub test library) to the standard catalogue's names.
   python3 build/standards/migrate_library.py LIBDIR   (uses LIBDIR/curriculum.json as the OLD list, then replaces it)"""
import json, sys, os, re, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bee_catalogue import parse, build, migration
D = sys.argv[1]; old = json.load(open(f"{D}/curriculum.json", encoding="utf-8"))
if "BEE standard catalogue" in old.get("source", ""): sys.exit("already the standard catalogue")
courses, extra = parse(); new, pool, used = build(old, courses, extra); mig = migration(old, courses)
byname = {c["course"]: c for c in courses}
W = lambda t: set(w for w in re.findall(r"[a-z]{4,}", t.lower()))
def move(e):
    g, c, u = e.get("grade"), e.get("course"), e.get("unit", "")
    n = int(re.sub(r"\D", "", g or "0") or 0)
    hit = mig.get((g, c, u))
    if hit: nc, nu = hit
    else:
        cands = [k for k in courses if n in k["grades"] and (c in k["was"] or c == k["course"])]
        nc = cands[0]["course"] if cands else c; nu = None
    k = byname.get(nc)
    if k and not nu and u:   # a unit name that isn't on the roadmap: closest unit by name and topics
        best = max(k["units"], key=lambda x: len(W(u) & (W(x["name"]) | W(" ".join(x["topics"])))))
        if W(u) & (W(best["name"]) | W(" ".join(best["topics"]))): nu = best["name"]
    if k: e["course"], e["subject"], e["discipline"] = nc, k["subject"], k["discipline"]
    e["unit"] = nu or ""
    return e
ix = json.load(open(f"{D}/index.json", encoding="utf-8")); changes = []
for e in ix["items"]:
    before = (e["course"], e.get("unit")); move(e); changes.append((before, (e["course"], e["unit"])))
json.dump(ix, open(f"{D}/index.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for f in glob.glob(f"{D}/q/*.json"):
    E = json.load(open(f, encoding="utf-8")); t = E.get("tags") or {}
    if t.get("course"): move(t); json.dump(E, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
json.dump(new, open(f"{D}/curriculum.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for a, b in changes: print(f"  {a[0]} / {a[1]}  →  {b[0]} / {b[1] or '(no unit)'}")
print(f"curriculum v{new['v']}: {sum(len(c['units']) for c in courses)} units; {len(changes)} questions moved")
