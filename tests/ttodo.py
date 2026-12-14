"""The to-do batch on the library branch (bee-todo-checklist.md): each block checks one numbered item.
#1 tall half-width pairs break over pages. #3 numbering on each part card. #5 read aloud keeps the spaces around bold and italic words. #20 file names start with subject, class, title. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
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
        # ---- #1 answers PDF: two half-width questions with a very long typed answer must break over pages, not run off
        long = " ".join(f"Sentence {i} of a very long answer that a student typed in the half-width box." for i in range(1, 161)) + " THE-LAST-WORDS"
        b64 = await pg.evaluate("""(long) => { const keep = JSON.stringify(S.items);
          S.items = [{ id: "h1", type: "q", text: "Left half question", marks: "2", lines: "3", width: "half" },
                     { id: "h2", type: "q", text: "Right half question", marks: "2", lines: "3", width: "half" },
                     { id: "h3", type: "q", text: "Short left", marks: "1", lines: "2", width: "half" },
                     { id: "h4", type: "q", text: "Short right", marks: "1", lines: "2", width: "half" }];
          const resp = { name: "Tia Todo", cls: "G8", answers: { h1: { areas: { main: [{ t: "text", v: long }] } }, h2: { areas: { main: [{ t: "text", v: "Short answer" }] } } } };
          let doc; try{ doc = buildPDF({ final: true, resp }); } finally { S.items = JSON.parse(keep); }
          const u = new Uint8Array(doc.output("arraybuffer")); let s = ""; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }""", long)
        import base64, pdfplumber
        f1 = os.path.join(OUT, "todo1_answers.pdf"); open(f1, "wb").write(base64.b64decode(b64))
        with pdfplumber.open(f1) as pdf:
            off = [(i + 1, round(c["top"])) for i, pgx in enumerate(pdf.pages) for c in pgx.chars if c["bottom"] > pgx.height - 5 or c["top"] < 0]
            text = "\n".join(pgx.extract_text() or "" for pgx in pdf.pages); n = len(pdf.pages)
            short_side = [pgx for pgx in pdf.pages if "Short left" in (pgx.extract_text() or "")]
            ws = short_side[0].extract_words() if short_side else []; W = short_side[0].width if short_side else 0
            sl = [w for w in ws if w["text"] == "left"]; sr = [w for w in ws if w["text"] == "right"]
        ok("#1 a very long answer in a half-width question goes over several pages, nothing below the page edge", n >= 3 and not off and "THE-LAST-WORDS" in text, (n, off[:5]))
        ok("#1 …both questions of the tall pair are kept, and the short pair after it", all(w in text for w in ["Left half question", "Right half question", "Short left", "Short right"]), text[:300])
        ok("#1 …a pair that fits still sits side by side", bool(sl and sr) and abs(sl[0]["top"] - sr[0]["top"]) < 2 and sl[0]["x0"] < W / 2 < sr[0]["x0"], (sl[:1], sr[:1]))
        # ---- #3 numbering is set on each part card
        r3 = await pg.evaluate("""() => { const keep = JSON.stringify(S.items);
          S.items = [{ id: "A", type: "section", text: "Part A" }, { id: "a1", type: "q", text: "x" }, { id: "a2", type: "q", text: "x" },
                     { id: "B", type: "section", text: "Part B", restart: true }, { id: "b1", type: "q", text: "x" },
                     { id: "C", type: "section", text: "Part C" }, { id: "c1", type: "q", text: "x" }];
          const m = computeMeta().meta, nums = [m.a1, m.a2, m.b1, m.c1]; render();
          const btn = id => document.querySelector(`.card[data-id="${id}"] [data-act=restart]`);
          const shown = [!!btn("A"), btn("B") && btn("B").textContent, btn("C") && btn("C").textContent];
          btn("C").click(); const after = computeMeta().meta.c1;
          const printTab = !!document.querySelector('#detPanel [data-k=restartNumbering]');
          S.items = JSON.parse(keep); render(); return { nums, shown, after, printTab }; }""")
        ok("#3 Part B starts again at 1, Part C carries on: 1, 2, 1, 2", r3["nums"] == [1, 2, 1, 2], r3)
        ok("#3 part cards show the numbering button (not on the first part)", r3["shown"][0] is False and "starts at 1" in r3["shown"][1] and "carries on" in r3["shown"][2], r3)
        ok("#3 clicking it on Part C starts that part at 1 too", r3["after"] == 1, r3)
        ok("#3 the old switch is gone from Exam details › Printing", not r3["printTab"], r3)
        old = await pg.evaluate("""() => { const keep = JSON.parse(JSON.stringify(S));
          window.__exam.set({ d: { title: "Old", restartNumbering: true }, items: [{ id: "A", type: "section", text: "A" }, { id: "a1", type: "q", text: "x" },
            { id: "B", type: "section", text: "B" }, { id: "b1", type: "q", text: "x" }] });
          const r = { nums: [computeMeta().meta.a1, computeMeta().meta.b1], restart: S.items.filter(x => x.type === "section").map(x => !!x.restart), key: "restartNumbering" in S.d };
          window.__exam.set(keep); return r; }""")
        ok("#3 an old exam saved with 'Restart numbering in each part' opens with every part starting at 1 (same numbers)", old == {"nums": [1, 1], "restart": [True, True], "key": False}, old)
        ok("no script errors", not errs and not se, errs + se)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
