#!/usr/bin/env python3
"""BEE standard course catalogue → the library's curriculum.json.
   python3 build/standards/bee_catalogue.py OLD_curriculum.json NEW_curriculum.json [--xlsx sheet.xlsx]
   - one course per name (grades listed), generic units, topics, roadmap names kept as "was" (searchable)
   - standards: every code from the old file (+ %% CODES) is given to the units whose {std:} prefixes match
   - prints what didn't find a home: old units with no new unit, old codes with no unit"""
import json, re, sys, os
from collections import OrderedDict
HERE = os.path.dirname(os.path.abspath(__file__))
def gband(n): return str(n) if n <= 8 else "9-10" if n <= 10 else "11-12"
def parse(path=os.path.join(HERE, "bee_catalogue.txt")):
    courses, extra, cur, unit, mode = [], OrderedDict(), None, None, ""
    for raw in open(path, encoding="utf-8"):
        line = raw.rstrip("\n")
        if not line.strip() or line.startswith("# "): continue
        if line.startswith("%% CODES"): mode = "codes"; continue
        if line.startswith("## "):
            mode = ""; p = [x.strip() for x in line[3:].split("|")] + [""] * 5
            cur = dict(subject=p[0], course=p[1], grades=[int(x) for x in p[2].split(",") if x.strip()], discipline=p[3], was=[x.strip() for x in p[4].split(";") if x.strip()], units=[]); courses.append(cur); continue
        if mode == "codes": code, _, desc = line.partition(" – "); extra[code.strip()] = desc.strip(); continue
        if line.startswith("* "):
            body = line[2:]; std = re.search(r"\{std:\s*([^}]*)\}", body); was = re.search(r"\{was:\s*([^}]*)\}", body)
            name = re.sub(r"\s*\{(std|was):[^}]*\}", "", body).strip()
            unit = dict(name=name, std=(std.group(1).split() if std else []), was=[x.strip() for x in was.group(1).split("||")] if was else [], topics=[]); cur["units"].append(unit); continue
        if line.startswith("  ") and unit is not None: unit["topics"] = [t.strip() for t in line.split(";") if t.strip()]
    return courses, extra
def build(old, courses, extra):
    pool = OrderedDict()   # code → "code – description"
    for g in old["grades"]:
        for c in g["courses"]:
            for s in c.get("standards", []) + [s for u in c.get("units", []) for s in u.get("standards", [])]: pool.setdefault(s.split(" – ")[0].strip(), s)
    for k, v in extra.items(): pool.setdefault(k, f"{k} – {v}")
    def codes_for(prefixes, grade):
        out = []
        for p in prefixes:
            p = p.replace("G#", gband(grade))
            for code, full in pool.items():
                if (code == p or code.startswith(p + ".") or code.startswith(p + "-") or (p[-1].isalpha() and code.startswith(p))) and full not in out: out.append(full)
        return out
    new = OrderedDict((g["grade"], dict(grade=g["grade"], courses=[])) for g in old["grades"])
    used = set()
    for c in courses:
        for n in c["grades"]:
            gname = f"Grade {n}"; units = []
            for u in c["units"]:
                st = codes_for(u["std"], n); used.update(s.split(" – ")[0] for s in st)
                units.append(dict(name=u["name"], standards=st, topics=u["topics"], **({"was": u["was"]} if u["was"] else {})))
            entry = dict(category="", subject=c["subject"], discipline=c["discipline"], course=c["course"], units=units)
            if c["was"]: entry["was"] = c["was"]
            new[gname]["courses"].append(entry)
    out = dict(old); out["grades"] = list(new.values()); out["source"] = "BEE standard catalogue (US sequence), " + old.get("source", "")
    out["v"] = (old.get("v") or 1) + 1
    return out, pool, used
def migration(old, courses):
    """old (grade, course, unit) → new (course, unit); None when nothing fits"""
    m = {}
    for g in old["grades"]:
        n = int(re.sub(r"\D", "", g["grade"]))
        for c in g["courses"]:
            cands = [k for k in courses if n in k["grades"] and (c["course"] in k["was"] or c["course"] == k["course"])]
            for u in c.get("units", []):
                hit = None
                for k in cands:
                    for nu in k["units"]:
                        if u["name"] in nu["was"] or u["name"] == nu["name"]: hit = (k["course"], nu["name"]); break
                    if hit: break
                m[(g["grade"], c["course"], u["name"])] = hit or ((cands[0]["course"], None) if cands else None)
    return m
if __name__ == "__main__":
    old = json.load(open(sys.argv[1], encoding="utf-8")); courses, extra = parse()
    new, pool, used = build(old, courses, extra)
    json.dump(new, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    mig = migration(old, courses)
    nc = len(courses); nu = sum(len(c["units"]) for c in courses); nt = sum(len(u["topics"]) for c in courses for u in c["units"])
    print(f"{nc} courses (each once), {nu} units, {nt} topics; {len(used)} of {len(pool)} standard codes placed")
    lost_c = [k for k, v in mig.items() if v is None]; lost_u = [k for k, v in mig.items() if v and v[1] is None]
    print("old courses with no new course:", sorted(set((k[0], k[1]) for k in lost_c)))
    print("old units with no new unit:", lost_u)
    print("codes with no unit:", [c for c in pool if c not in used])
    print("units with no topics:", [(c["course"], u["name"]) for c in courses for u in c["units"] if not u["topics"]])
    if "--xlsx" in sys.argv:
        import catalogue_sheet; catalogue_sheet.write(sys.argv[sys.argv.index("--xlsx") + 1], courses, new, old, mig)
