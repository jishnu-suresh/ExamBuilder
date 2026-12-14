"""The to-do batch on the library branch (bee-todo-checklist.md): each block checks one numbered item.
#5 read aloud keeps the spaces around bold and italic words. #20 file names start with subject, class, title. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))

SETUP = r"""() => { S.d.subject = "Mathematics"; S.d.className = "G8"; S.d.title = "SemExam1"; S.items.push(
  { id: "t5a", type: "q", text: "Choose **all** the even numbers, then *circle* one.", marks: "1", lines: "1" },
  { id: "t5b", type: "q", text: "**Bold** start and *end in italics*", marks: "1", lines: "1" }); saveLocal(); }"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="TODO-2345", tcode="TCHR-7531", setup=SETUP)
        # ---- #20 file names start with subject, class, title
        ok("#20 computer version is named Mathematics_G8_SemExam1_computer-version.html", d.suggested_filename == "Mathematics_G8_SemExam1_computer-version.html", d.suggested_filename)
        n20 = await pg.evaluate("[fileName(), examStem({ subject: 'English', className: 'Grade 8', title: 'English Semester 1' }), examStem({ title: 'Quiz' })]")
        ok("#20 paper PDF: Mathematics_G8_SemExam1.pdf; subject already in the title isn't repeated; empty details left out",
           n20 == ["Mathematics_G8_SemExam1.pdf", "Grade-8_English-Semester-1", "Quiz"], n20)
        f = os.path.join(OUT, "todo_exam.html"); await d.save_as(f)
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Tia Todo"); await sp.fill("#stCode", "TODO-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#q-t5a"); await sp.wait_for_timeout(500)
        # ---- #5 read aloud: spaces around bold and italic words
        p5 = await sp.evaluate("PAPER.items.filter(i => i.id === 't5a' || i.id === 't5b').map(i => i.plain)")
        ok("#5 read aloud: 'Choose all the even numbers, then circle one' (spaces kept around bold and italics)", "Choose all the even numbers, then circle one" in p5[0], p5)
        ok("#5 …a sentence that starts in bold and ends in italics reads normally", "Bold start and end in italics" in p5[1], p5)
        await sc.close()
        ok("no script errors", not errs and not se, errs + se)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
