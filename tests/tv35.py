"""v3.5 checks: the versions window warns about questions that mention another question; the student's first Tab
offers 'Skip to the first question'; the start screen keeps the backup button under 👩‍🏫 Teacher options; the answers window
has the answer-key choice and the ZIP on top, students in name order, a 'To look at' column, and the class in file names.
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="VTHR-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "v35_exam.html"); await d.save_as(f)
        # 🔀 versions: a question that says "question 2"
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        await pg.evaluate("(() => { const q = S.items.filter(i => i.type === 'q')[3]; q.text = 'Using your answer to question 2, find y.'; render(); })()")
        await pg.evaluate("openModal('#verModal'); verRefs()"); await pg.wait_for_timeout(200)
        w = await pg.text_content("#verWarn") if await pg.is_visible("#verWarn") else ""
        ok("versions: a question that mentions 'question 2' is named in a warning", "4" in w and "another question" in w, w)
        await pg.uncheck("#verQ"); ok("…the warning goes when shuffling is off", await pg.is_hidden("#verWarn"))
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        # students: names out of order, one in another class; one pastes
        files = []
        for name, cls, paste in [("Zoe Young", "10B", False), ("Adam Abel", "10B", True), ("Mia Moss", "10A", False)]:
            sc, sp, se = await student(b, f)
            await sp.fill("#stName", name); await sp.fill("#stClass", cls)
            ok(f"start screen ({name}): backup button tucked under Teacher options", not await sp.is_visible("#stBackup") and await sp.is_visible("#stTeach summary")) if name == "Zoe Young" else None
            await sp.fill("#stCode", "VTHR-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt")
            if name == "Zoe Young":
                await sp.evaluate("document.activeElement && document.activeElement.blur()"); await sp.keyboard.press("Tab")
                ok("the first Tab shows 'Skip to the first question'", await sp.evaluate("document.activeElement.id") == "bSkip" and await sp.is_visible("#bSkip"))
                await sp.keyboard.press("Enter"); await sp.wait_for_timeout(200)
                ok("…Enter goes straight to the first answer", await sp.evaluate("!!document.activeElement.closest('#paper')"))
            if paste: await sp.evaluate("logEv('tried to paste'); logEv('tried to paste'); changed()")
            await sp.click("#bEnd"); await sp.wait_for_timeout(200)
            async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "TCHR-7531-K2M"); await sp.click("#endGo")
            a = await dl.value; fn = os.path.join(OUT, a.suggested_filename); await a.save_as(fn); files.append(fn)
            if name == "Zoe Young": ok("the answers file name has the class", a.suggested_filename.endswith("Zoe-Young_10B.bee-answers"), a.suggested_filename)
            await sc.close()
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(files); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(500)
        order = await pg.evaluate("[...document.querySelectorAll('#ansList tr td:first-child b')].map(b => b.textContent)")
        ok("answers listed by class, then name", order == ["Mia Moss", "Adam Abel", "Zoe Young"], order)
        top = await pg.evaluate("(() => { const k = $('#ansKey').getBoundingClientRect().top, z = $('#ansZip').getBoundingClientRect().top, l = $('#ansList').getBoundingClientRect().top; return k < l && z < l })()")
        ok("the answer-key choice and the ZIP button are above the list", top)
        look = await pg.evaluate("[...document.querySelectorAll('#ansList tr')].slice(1).map(r => r.children[4] && r.children[4].textContent.trim())")
        ok("'To look at' says who tried to paste (×2), and '—' for the others", look[1].startswith("⚠") and "paste" in look[1] and "×2" in look[1] and look[0] == "—" and look[2] == "—", look)
        ok("the column is called 'Time writing'", "Time writing" in await pg.text_content("#ansList"))
        async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
        ok("a PDF's file name has the class", "_10A_answers.pdf" in (await dl.value).suggested_filename)
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
