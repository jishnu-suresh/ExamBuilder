"""📊 Class results from answers files: by question (MCQ marked by BEE, most chosen wrong option), by unit/standard (tags),
by student, ✍️ mark by question (blind, Enter → next), ⬇ results CSV."""
import asyncio, os, sys, csv, io, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT, chrome
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
P = lambda n: os.path.join(OUT, "rs_" + n)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
TAG = """(() => { const q = S.items.filter(x => x.type === 'q'); const m = q.filter(x => x.mcq && Array.isArray(x.options));
  m.slice(0, 2).forEach(x => x.tags = { unit: 'Forces & Motion', topic: 'Newton\\'s laws', standard: 'MS-PS2-2' });
  m.slice(2, 3).forEach(x => x.tags = { unit: 'Energy', standard: 'MS-PS3-1' }); changed(); })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**chrome())
        c, pg, e0, d = await make_student_file(b, code="RSLT-2345", tcode="TCHR-7531-K2M", setup=TAG)
        f = P("exam.html"); await d.save_as(f)
        info = await pg.evaluate("(() => { const m = S.items.filter(x => x.type === 'q' && x.mcq && Array.isArray(x.options)); return m.map(x => ({ id: x.id, correct: x.correct, n: optionList(x).length, multi: x.mcq === 'multi' })); })()")
        print("MCQs:", len(info))
        files = []
        # three students: right / wrong patterns on the first three MCQs, and a written answer
        plans = [("Ana", [0, 0, 0]), ("Ben", [1, 1, 0]), ("Chloé", [1, 0, None])]   # 0 = the right option, 1 = a wrong one
        for name, pl in plans:
            sc, sp, se = await student(b, f)
            await sp.fill("#stName", name); await sp.fill("#stCode", "RSLT-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt", timeout=30000); await sp.wait_for_timeout(700)
            for k, how in enumerate(pl):
                if how is None or k >= len(info): continue
                q = info[k]; picks = q["correct"] if how == 0 else [next(i for i in range(q["n"]) if i not in q["correct"])]
                for pick in picks: await sp.locator(f'#paper input[data-choice="{q["id"]}"][value="{pick}"]').check(force=True)
            await sp.locator("#paper .rt").first.fill(f"{name}'s explanation"); await sp.wait_for_timeout(300)
            await sp.click("#bEnd"); await sp.fill("#endCode", "TCHR-7531-K2M")
            async with sp.expect_download(timeout=60000) as dl: await sp.click("#endGo")
            fa = P(name + ".bee-answers"); await (await dl.value).save_as(fa); files.append(fa); await sc.close()
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(files); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(1500)
        ok("📥 Student answers has 📊 Class results, ✍️ Mark by question and ⬇ Results (CSV)", all([await pg.is_visible(s) for s in ["#ansResults", "#ansMark", "#ansCsv"]]))
        await pg.click("#ansResults"); await pg.wait_for_timeout(800)
        await pg.set_viewport_size({"width": 1400, "height": 950}); await pg.screenshot(path="/tmp/res_q.png")
        rows = await pg.evaluate("[...document.querySelectorAll('#resBody .res-table tr')].slice(1).map(r => [...r.children].map(td => td.innerText.trim()))")
        mrows = [r for r in rows if "Multiple choice" in r[1]]
        ok("by question: one row per question", len(rows) == await pg.evaluate("S.items.filter(x => x.type === 'q').length"), len(rows))
        ok("…MCQ 1: 1 of 3 right (33%), the wrong answer most chosen shown", "33%" in mrows[0][3] and mrows[0][4] != "—", mrows[0])
        ok("…MCQ 2: 2 of 3 right (67%)", "67%" in mrows[1][3], mrows[1])
        ok("…MCQ 3: answered by 2 of 3 (67%), both right (67% of the class)", mrows[2][2] == "67%" and "67%" in mrows[2][3], mrows[2])
        ok("…hard questions (under half right) in red", await pg.evaluate("document.querySelectorAll('#resBody tr.res-hard').length") >= 1)
        await pg.click('[data-rtab="unit"]'); await pg.wait_for_timeout(500)
        u = await pg.inner_text("#resBody")
        ok("🎯 by unit / topic / standard from the questions' tags", "Forces & Motion" in u and "Energy" in u and "MS-PS2-2" in u and "Newton's laws" in u, u[:300])
        fm = await pg.evaluate("[...document.querySelectorAll('#resBody tr')].map(r => r.innerText.replace(/\\s+/g, ' ')).find(t => /^Forces & Motion \\d/.test(t))")
        ok("…Forces & Motion (Q7 worth 1, Q8 worth 2): 5 of 9 marks = 56%", fm and "56%" in fm, fm)
        await pg.click('[data-rtab="s"]'); await pg.wait_for_timeout(400)
        s = await pg.inner_text("#resBody")
        ok("👩‍🎓 by student: Ana has all 3 MCQs right; written answers are waiting to be marked", "Ana" in s and "to mark" in s, s[:300])
        # ✍️ mark the first written question
        await pg.click('[data-rtab="mark"]'); await pg.wait_for_timeout(500)
        ok("✍️ mark by question: the question, the model answer and each student's answer", await pg.locator("#resBody .res-stu").count() == 3 and "explanation" in await pg.inner_text("#resBody"))
        await pg.screenshot(path="/tmp/res_mark.png")
        await pg.check("#resBlind"); await pg.wait_for_timeout(300)
        who = await pg.evaluate("[...document.querySelectorAll('#resBody .res-who')].map(x => x.innerText)")
        ok("…'Hide names': students become Student 1, 2, 3", who == ["Student 1", "Student 2", "Student 3"], who)
        boxes = pg.locator("#resBody [data-mk]"); await boxes.nth(0).fill("2"); await boxes.nth(0).press("Enter")
        ok("…Enter goes to the next student", await pg.evaluate("document.activeElement.dataset.mk") == await boxes.nth(1).get_attribute("data-mk"))
        await pg.keyboard.type("1"); await pg.keyboard.press("Enter"); await pg.keyboard.type("0"); await pg.wait_for_timeout(200)
        await pg.click('[data-rtab="s"]'); await pg.wait_for_timeout(400); s2 = await pg.inner_text("#resBody")
        ok("…the marks count in the totals", s2 != s and "2 /" in s2, s2[:300])
        # CSV
        async with pg.expect_download() as dl: await pg.click("#resCsv")
        raw = open(await (await dl.value).path(), encoding="utf-8-sig").read(); R = list(csv.reader(io.StringIO(raw)))
        ok("⬇ results CSV: a row per student with total, % and each question", len(R) == 4 and R[0][:5] == ["Student", "Class", "Total", "Out of", "%"] and any(r[0] == "Ana" for r in R), R[:2])
        # ✓ marking points, comments, AP score, marks in the PDF, progress over the year
        await pg.click('[data-rtab="mark"]'); await pg.wait_for_timeout(400)
        for t in ["Names the process", "Gives a reason"]:
            await pg.fill("#resPtT", t); await pg.press("#resPtT", "Enter"); await pg.wait_for_timeout(300)
        ok("✓ marking points added for the question", await pg.locator("#resBody .res-guide li").count() == 2)
        st0 = pg.locator("#resBody .res-stu").first
        for i in range(2): await st0.locator("[data-pt]").nth(i).check(); await pg.wait_for_timeout(150)
        qmax = await pg.evaluate("resData().Q.find(q => q.id === RES.q).max")
        ok("…ticking both points adds up by itself (never above the question's marks)", float(await st0.locator("[data-mk]").input_value()) == min(2, qmax), (await st0.locator("[data-mk]").input_value(), qmax))
        await st0.locator("[data-cm]").fill("Good reasoning, check spelling."); await pg.wait_for_timeout(200)
        await pg.click('[data-rtab="s"]'); await pg.wait_for_timeout(300); await pg.check("#resApOn"); await pg.wait_for_timeout(400)
        ap = await pg.evaluate("[...document.querySelectorAll('#resBody .res-apn')].map(x => +x.textContent)")
        ok("🎓 AP score 1–5 for every student", len(ap) == 3 and all(1 <= x <= 5 for x in ap), ap)
        who = await pg.evaluate("(() => { const M = resStore(RES.exam); const k = Object.keys(M).find(k => M[k] && M[k]['c:' + RES.q]); return k.split('|')[0]; })()")
        b64 = await pg.evaluate(f"(async () => {{ const r = ANS.find(r => r.P && r.P.name === {who!r}); const x = await answerPDF(r); return x.doc.output('datauristring').split(',')[1]; }})()")
        import base64, pypdf; open("/tmp/ans_marks.pdf", "wb").write(base64.b64decode(b64)); txt = " ".join(pg_.extract_text() for pg_ in pypdf.PdfReader(io.BytesIO(base64.b64decode(b64))).pages)
        ok("answers PDF: score, the mark, ticked points and the comment", "Score" in txt and "AP score" in txt and "Good reasoning" in txt and "Names the process" in txt and "MARK" in txt, txt[:500])
        await pg.click('[data-rtab="prog"]'); await pg.wait_for_timeout(400)
        pt = await pg.inner_text("#resBody")
        ok("📈 progress over the year: this exam and its students are kept", "Ana" in pt and "Ben" in pt and await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('beeProgress'))).length") == 1, pt[:300])
        async with pg.expect_download() as dl: await pg.click("#progSave")
        pj = json.load(open(await (await dl.value).path()))
        ok("…⬇ Save progress file", pj["bee"] == "progress" and len(pj["exams"]) == 1)
        await pg.reload(); await pg.wait_for_timeout(2500)
        ok("the marks are kept in this browser (per exam)", await pg.evaluate("Object.keys(localStorage).some(k => k.startsWith('beeMarks:'))"))
        ok("no script errors", not e0, e0)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
