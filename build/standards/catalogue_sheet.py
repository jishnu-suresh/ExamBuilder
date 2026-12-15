"""Review workbook for the BEE standard catalogue."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
A = "Arial"; HEAD = PatternFill("solid", fgColor="1F3A5F"); INP = PatternFill("solid", fgColor="FFF8DC"); BAND = PatternFill("solid", fgColor="F3F1EC")
def header(ws, H, widths):
    for j, h in enumerate(H, 1):
        c = ws.cell(row=1, column=j, value=h); c.font = Font(name=A, bold=True, color="FFFFFF"); c.fill = HEAD; c.alignment = Alignment(vertical="center", wrap_text=True)
    for j, w in enumerate(widths, 1): ws.column_dimensions[chr(64 + j)].width = w
    ws.freeze_panes = "A2"
def row(ws, r, vals, inputs=(), band=False, wrap=()):
    for j, v in enumerate(vals, 1):
        c = ws.cell(row=r, column=j, value=v); c.font = Font(name=A, size=10); c.alignment = Alignment(vertical="top", wrap_text=j in wrap)
        if j in inputs: c.fill = INP
        elif band: c.fill = BAND
def write(path, courses, new, old, mig):
    wb = Workbook(); info = wb.active; info.title = "How to check"
    L = [("BEE Library: standard courses, units and topics (draft, 15 Dec 2026)", 14, True), ("", 10, False),
     ("Teachers pick a course and unit the way any US school names them, without knowing our roadmap. Each course appears once; the grade is a separate tag.", 10, False),
     ("Sources: Common Core (Maths, English), NGSS (Science), California History-Social Science (Grades 6-8), the College Board AP units, CEFR levels (French).", 10, False),
     ("Pre-AP versions are part of the regular course (Algebra 1, Geometry, Biology…). AP courses keep the College Board unit names.", 10, False),
     ("Our roadmap unit names are kept: typing one in 📚 From library still finds the new unit (sheet \"Old → new\").", 10, False), ("", 10, False),
     ("How to check", 12, True),
     ("1. Sheet \"Courses\": the 45 courses, their grades, and the old course names they replace.", 10, False),
     ("2. Sheet \"Units & topics\": one row per unit with its topics and standards. In the yellow columns: Keep? (empty = fine, or Remove / Change / Add) and your new wording.", 10, False),
     ("3. To add a unit, insert a row under the course (Keep? = Add).", 10, False),
     ("4. Sheet \"Old → new\": where each roadmap unit went. Tell me if one should go elsewhere.", 10, False),
     ("5. Send it back: Claude loads it, and BEE gets the admin button 🔄 Update units and topics (the SharePoint library is still empty, so nothing needs moving).", 10, False)]
    for i, (t, sz, b) in enumerate(L, 1): c = info.cell(row=i, column=1, value=t); c.font = Font(name=A, size=sz, bold=b)
    info.column_dimensions["A"].width = 140
    ws = wb.create_sheet("Courses"); header(ws, ["Department", "Course", "Grades", "Units", "Replaces (old names)", "Keep?", "Change to / note"], [16, 36, 12, 7, 46, 10, 34])
    for i, c in enumerate(courses, 2):
        row(ws, i, [c["subject"], c["course"], ", ".join(map(str, c["grades"])), len(c["units"]), "; ".join(c["was"]), "", ""], inputs=(6, 7), wrap=(5, 7))
    ws.auto_filter.ref = f"A1:G{len(courses)+1}"
    ws2 = wb.create_sheet("Units & topics")
    header(ws2, ["Department", "Course", "Grades", "Unit", "Topics", "Standards", "Replaces roadmap units", "Keep?", "Change to / add", "Note"], [14, 28, 10, 34, 70, 26, 36, 9, 34, 22])
    std_by = {}
    for g in new["grades"]:
        for c in g["courses"]:
            for u in c["units"]: std_by.setdefault((c["course"], u["name"]), set()).update(s.split(" – ")[0] for s in u["standards"])
    r = 2
    for k, c in enumerate(courses):
        for u in c["units"]:
            codes = sorted(std_by.get((c["course"], u["name"]), []))
            short = ", ".join(codes[:12]) + (f" … ({len(codes)})" if len(codes) > 12 else "")
            row(ws2, r, [c["subject"], c["course"], ", ".join(map(str, c["grades"])), u["name"], "; ".join(u["topics"]), short, "; ".join(u["was"]), "", "", ""], inputs=(8, 9, 10), band=k % 2 == 1, wrap=(4, 5, 6, 7, 9, 10)); r += 1
    dv = DataValidation(type="list", formula1='"Remove,Change,Add"', allow_blank=True); ws2.add_data_validation(dv); dv.add(f"H2:H{r+200}")
    dv2 = DataValidation(type="list", formula1='"Remove,Change,Add"', allow_blank=True); ws.add_data_validation(dv2); dv2.add(f"F2:F{len(courses)+60}")
    ws2.auto_filter.ref = f"A1:J{r-1}"
    ws3 = wb.create_sheet("Old → new"); header(ws3, ["Grade", "Old course", "Old roadmap unit", "→ New course", "→ New unit", "Should go elsewhere?"], [10, 30, 46, 30, 42, 30])
    for i, ((g, c, u), v) in enumerate(mig.items(), 2):
        row(ws3, i, [g, c, u, v[0] if v else "", v[1] if v else "", ""], inputs=(6,), wrap=(3, 5))
    ws3.auto_filter.ref = f"A1:F{len(mig)+1}"
    wb.save(path)
