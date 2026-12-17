"""🤝 Codes agreed for the day: on exam days the teacher types the start and teacher codes everyone agreed;
an empty box gets a code made up for that exam only; BEE remembers today's codes in this browser until midnight
(never longer); the invigilator sheet says they are shared. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import bee_ready, export_student, student, WEB
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(accept_downloads=True, viewport={"width": 1300, "height": 900}); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(WEB + "?keyadmin=hive"); await bee_ready(pg)
        await pg.evaluate("loadDemo()"); await pg.wait_for_timeout(2500)
        async def dialog():
            await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); openStudentDialog()"); await pg.wait_for_timeout(300)
        await dialog()
        ok("by default: new codes for this exam, both filled in", await pg.evaluate("CODE_MODE") == "new" and len(await pg.input_value("#stuTCode")) == 11, await pg.input_value("#stuTCode"))
        await pg.click("[data-cm=day]")
        ok("'Codes agreed for today': empty boxes to type in, and the explanation", await pg.input_value("#stuCode") == "" and await pg.is_visible("#stuDayHint"))
        # same code twice is refused, and nothing is remembered
        await pg.fill("#stuCode", "SAME-2026-K2M"); await pg.fill("#stuTCode", "SAME-2026-K2M"); await pg.click("#stuGo"); await pg.wait_for_timeout(300)
        ok("the same code twice is refused", "must be different" in (await pg.text_content("#toast") or "") and await pg.evaluate("localStorage.getItem('bee-day-codes')") is None)
        # a short teacher code with the start box empty: refused, and the start box stays empty (no made-up code kept)
        await pg.fill("#stuCode", ""); await pg.fill("#stuTCode", "ABC"); await pg.click("#stuGo"); await pg.wait_for_timeout(300)
        ok("a refused export leaves the empty box empty", await pg.input_value("#stuCode") == "")
        await pg.fill("#stuTCode", "AAAA-1111-BCD"); await pg.wait_for_timeout(100)
        ok("an easy code gets a gentle warning", await pg.is_visible("#stuCodeWarn") and "easy to guess" in await pg.text_content("#stuCodeWarn"))
        await pg.fill("#stuTCode", "LOTUS-6637"); await pg.wait_for_timeout(100)
        ok("🛡 a teacher code under 10 letters/digits: told why, with ＋ 3 random", "at least 10" in await pg.text_content("#stuCodeWarn") and await pg.is_visible("#stuTCodePlus"))
        await pg.click("#stuTCodePlus"); await pg.wait_for_timeout(100); v = await pg.input_value("#stuTCode")
        ok("…＋ 3 random makes it LOTUS-6637-XXX, and the warning goes", v.startswith("LOTUS-6637-") and len(v) == 14 and await pg.is_hidden("#stuCodeWarn"), v)
        await pg.fill("#stuCode", "SPRG-26QX"); await pg.fill("#stuTCode", "LOTUS-6637"); await pg.click("#stuGo"); await pg.wait_for_timeout(300)
        ok("…and a short one is refused at export", "at least 10" in (await pg.text_content("#toast") or ""))
        # exam 1: both agreed codes
        await pg.fill("#stuCode", "SPRG-26QX"); await pg.fill("#stuTCode", "INVG-7Q4K-K2M")
        d, keys = await export_student(pg); f1 = os.path.join(OUT, "day_exam1.html"); await d.save_as(f1)
        ok("exam 1 is made with the agreed codes", await pg.text_content("#stuShowCode") == "SPRG-26QX" and await pg.text_content("#stuShowTCode") == "INVG-7Q4K-K2M")
        sheets = getattr(pg, "__sheets", [])
        if sheets:
            sp = os.path.join(OUT, "day_sheet.pdf"); await sheets[0].save_as(sp)
            from pypdf import PdfReader
            txt = " ".join(x.extract_text() or "" for x in PdfReader(sp).pages)
            ok("the invigilator sheet says both codes are shared with other exams today", "Both codes are shared with other exams today" in txt, txt[:200])
        else: ok("the invigilator sheet came", False)
        # exam 2: the dialog opens with today's codes already in
        await dialog()
        ok("the next exam: 'agreed for today' is chosen, with today's codes filled in", await pg.evaluate("CODE_MODE") == "day" and await pg.input_value("#stuCode") == "SPRG-26QX" and await pg.input_value("#stuTCode") == "INVG-7Q4K-K2M")
        # exam 3: only the teacher code agreed; the start code is made up for this exam only
        await pg.fill("#stuCode", "")
        d, keys = await export_student(pg); f3 = os.path.join(OUT, "day_exam3.html"); await d.save_as(f3)
        made = await pg.text_content("#stuShowCode")
        ok("an empty start box: a code is made up for this exam", len(made) == 9 and made != "SPRG-26QX" and await pg.text_content("#stuShowTCode") == "INVG-7Q4K-K2M", made)
        await dialog()
        ok("…and isn't remembered as agreed", await pg.input_value("#stuCode") == "" and await pg.input_value("#stuTCode") == "INVG-7Q4K-K2M")
        # the student file opens with the agreed start code, and the agreed teacher code unlocks
        sc, s1, se = await student(b, f1)
        await s1.fill("#stName", "Day One"); await s1.fill("#stCode", "SPRG-26QX"); await s1.click("#stGo"); await s1.wait_for_selector("#paper .rt")
        await s1.evaluate("(settleUntil = 0, left('test'))"); await s1.wait_for_timeout(300); await s1.fill("#lkCode", "INVG-7Q4K-K2M"); await s1.click("#lkGo"); await s1.wait_for_timeout(1500)
        ok("the student file opens with the agreed start code, and the agreed teacher code unlocks it", not await s1.is_visible("#scrLock"))
        await sc.close()
        # after midnight: forgotten
        await pg.evaluate("localStorage.setItem('bee-day-codes', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('bee-day-codes')), { date: '2000-01-01' })))")
        await dialog()
        ok("the next day: today's codes are gone, new codes again", await pg.evaluate("CODE_MODE") == "new" and await pg.input_value("#stuTCode") != "INVG-7Q4K-K2M" and await pg.evaluate("localStorage.getItem('bee-day-codes')") is None)
        # Forget today's codes
        await pg.click("[data-cm=day]"); await pg.fill("#stuCode", "FRGT-2026"); await pg.fill("#stuTCode", "FRGT-77ZZ-K2M")
        await pg.evaluate("localStorage.setItem('bee-day-codes', JSON.stringify({ date: new Date().toLocaleDateString('en-CA'), code: 'FRGT-2026', tcode: 'FRGT-77ZZ-K2M' }))")
        await pg.click("#stuDayForget"); await pg.wait_for_timeout(200)
        ok("'Forget today's codes' empties them", await pg.input_value("#stuTCode") == "" and await pg.evaluate("localStorage.getItem('bee-day-codes')") is None)
        ok("the agreed codes never go into the project", "INVG-7Q4K-K2M" not in await pg.evaluate("JSON.stringify(S)"))
        ok("no script errors", not errs and not se, [errs, se])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
