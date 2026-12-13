#!/usr/bin/env python3
"""Adds units and US standards to the library's curriculum.json from the filled-in template
   "BEE Library - units and standards template.xlsx".
   Usage:  python3 build/curriculum_units.py "units.xlsx" path/to/curriculum.json
   - rows marked EXAMPLE and rows without a Unit are skipped
   - one row per standard; a unit with no standard code is kept with an empty list
   - a course's units are replaced by what the sheet says (courses not in the sheet keep theirs)
   - Unit "(any unit)": course-level standards, offered for every unit that has no codes of its own"""
import json, sys
from collections import OrderedDict
from openpyxl import load_workbook

xlsx, cur_path = sys.argv[1], sys.argv[2]
cur = json.load(open(cur_path, encoding="utf-8"))
ws = load_workbook(xlsx, data_only=True)["Units and standards"]
clean = lambda v: " ".join(str(v).split()) if v is not None else ""
found, problems = OrderedDict(), []
ANY = "(any unit)"
for n, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
    grade, subject, course, unit, code, desc, note = (list(row) + [None] * 7)[:7]
    grade, subject, course, unit, code, desc = map(clean, (grade, subject, course, unit, code, desc))
    if clean(note).upper() == "EXAMPLE" or not unit: continue
    if not (grade and course): problems.append(f"row {n}: Grade and Course are needed"); continue
    units = found.setdefault((grade, course), OrderedDict())
    stds = units.setdefault(unit, [])
    if code:
        s = f"{code} – {desc}" if desc else code
        if s not in stds: stds.append(s)

index = {(g["grade"], c["course"]): c for g in cur["grades"] for c in g["courses"]}
done = 0
for (grade, course), units in found.items():
    c = index.get((grade, course))
    if not c: problems.append(f"'{grade} / {course}' isn't in the subject list: check the spelling"); continue
    c["units"] = [{"name": u, "standards": s} for u, s in units.items() if u != ANY]
    if ANY in units: c["standards"] = units[ANY]
    else: c.pop("standards", None)
    done += 1
json.dump(cur, open(cur_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"units added to {done} course(s): {sum(len([k for k in u if k != ANY]) for u in found.values())} units, {sum(len(s) for u in found.values() for s in u.values())} standards")
for p in problems: print("  ⚠", p)
