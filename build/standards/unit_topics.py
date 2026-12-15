#!/usr/bin/env python3
"""Reads unit_topics.txt → {(grade, course, unit): [topics]} for every unit in a curriculum.json.
   python3 build/standards/unit_topics.py curriculum.json            → coverage report
   python3 build/standards/unit_topics.py curriculum.json --apply    → writes units[].topics into curriculum.json"""
import json, sys, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
def read_topics(path=os.path.join(HERE, "unit_topics.txt")):
    T, head = {}, None
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        if not line.strip() or line.startswith("# "): continue
        if line.startswith("## "):
            p = [x.strip() for x in line[3:].split("|")]; head = (p[1], p[2] if len(p) > 2 else None); continue
        # unit names contain ':' ("Unit 1: Cells"): the topics start after the LAST ': ' that is followed by a ';' list
        m = re.match(r"^(.*): ([^:]*;.*)$", line) or re.match(r"^(.*?): (.*)$", line)
        unit, tops = m.group(1).strip(), [t.strip() for t in m.group(2).split(";") if t.strip()]
        T[(head[1], head[0], unit)] = tops
    return T
def topics_for(T, grade, course, unit):
    return T.get((grade, course, unit)) or T.get((None, course, unit))
if __name__ == "__main__":
    cur = json.load(open(sys.argv[1], encoding="utf-8")); T = read_topics(); miss, n = [], 0
    for g in cur["grades"]:
        for c in g["courses"]:
            for u in c.get("units", []):
                t = topics_for(T, g["grade"], c["course"], u["name"])
                if not t: miss.append(f'{g["grade"]} | {c["course"]} | {u["name"]}'); continue
                n += len(t)
                if "--apply" in sys.argv: u["topics"] = t
    print(f"{n} topics for {sum(len(c.get('units', [])) for g in cur['grades'] for c in g['courses'])} units; missing: {len(miss)}")
    for m in miss: print("  ⚠", m)
    if "--apply" in sys.argv: json.dump(cur, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
