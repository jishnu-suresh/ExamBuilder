"""🔒 Locks and time: the lock screen shows how long it has been locked; "Give this time back" (ticked by the teacher
before Unlock) adds it to the nearest whole minute, nothing under 30 s, and is recorded; left unticked, nothing is added.
"came back after …" counts only time really spent outside the window: a key-press lock doesn't start the count (it
used to, so a later real return was measured from the old lock: "came back after 1132 s").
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
async def unlock(sp, give):
    await sp.fill("#lkCode", "TCHR-7531-K2M")
    if give: await sp.check("#lkGive")
    await sp.click("#lkGo"); await sp.wait_for_timeout(600)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="LOCK-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "lockback_exam.html"); await d.save_as(f)
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Tom Time"); await sp.fill("#stCode", "LOCK-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt")
        await sp.wait_for_timeout(3500)
        # a key-press lock: the student never left the page
        await sp.locator("#paper .rt").first.click(); await sp.keyboard.press("Meta"); await sp.wait_for_timeout(2300)
        txt = await sp.text_content("#lkFor")
        ok("the lock screen shows how long it has been locked", await sp.is_visible("#scrLock") and txt.startswith("Locked for ") and txt.endswith(" s"), txt)
        gn = await sp.text_content("#lkGiveN")
        ok("locked for 2 s: nothing to give back (the box can't be ticked)", await sp.is_disabled("#lkGive") and not await sp.is_checked("#lkGive") and "under 30 s" in gn, gn)
        ok("rounding: 29 s → 0, 30 s → 1 min, 1 min 20 s → 1, 2 min 40 s → 3", await sp.evaluate("[29000, 30000, 80000, 160000].map(backMin).join()") == "0,1,1,3")
        ok("a key-press lock doesn't start the 'came back' count", await sp.evaluate("awaySince") == 0)
        x0 = await sp.evaluate("ST.extraMin || 0")
        await unlock(sp, False)
        last = await sp.evaluate("ST.log.filter(l => l.kind === 'unlocked by teacher').pop()")
        ok("unlocked without the tick: no time added, the lock's length recorded", await sp.evaluate("ST.extraMin || 0") == x0 and not await sp.is_visible("#scrLock") and last.get("ms", 0) >= 2000, [last])
        await sp.wait_for_timeout(1500)
        # really leaving the window (focus gone), 1.5 s away
        await sp.evaluate("() => { window.__hf = document.hasFocus; document.hasFocus = () => false; settleUntil = 0; left('clicked outside the test'); }")
        await sp.wait_for_timeout(1500)
        await sp.evaluate("() => { document.hasFocus = window.__hf; window.dispatchEvent(new Event('focus')); }"); await sp.wait_for_timeout(300)
        back = await sp.evaluate("(ST.log.filter(l => l.kind === 'back').pop() || {}).ms || 0")
        ok("'came back after' is the time really away (~1.5 s), not since the earlier key lock", 1000 <= back <= 3000, back)
        await sp.evaluate("ST.locked.at -= 98000; lkTime()")          # as if locked for about 1 min 40 s
        gn = await sp.text_content("#lkGiveN")
        ok("locked for 1 min 40 s: 'Give this time back (+2 min)', not ticked", not await sp.is_disabled("#lkGive") and not await sp.is_checked("#lkGive") and gn == "(+2 min)", gn)
        await unlock(sp, True)
        gave = await sp.evaluate("ST.log.filter(l => l.kind === 'time given back after the lock').pop()")
        back = await sp.evaluate("ST.backMs || 0")
        ok("ticked: 2 minutes given back, recorded with the real lock length", await sp.evaluate("ST.extraMin || 0") == x0 and gave and gave.get("min") == 2 and back == 120000 and gave.get("ms", 0) >= 98000, [gave, back])
        left_after = await sp.evaluate("allowedMs() - (EXAM.timeMin + (ST.extraMin || 0)) * 60000")
        ok("…and the timer counts it", abs(left_after - back) < 5, [left_after, back])
        ok("…with a message on screen", "given back" in (await sp.text_content("#toast") or ""))
        # the next lock starts with the box unticked again
        await sp.locator("#paper .rt").first.click(); await sp.keyboard.press("Control+c"); await sp.wait_for_timeout(400)
        ok("the next lock starts with 'Give this time back' unticked", await sp.is_visible("#scrLock") and not await sp.is_checked("#lkGive"))
        await unlock(sp, False)
        # the report says it in minutes and seconds
        await sp.click("#bEnd"); await sp.wait_for_timeout(200)
        async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "TCHR-7531-K2M"); await sp.click("#endGo")
        a = await dl.value; af = os.path.join(OUT, a.suggested_filename); await a.save_as(af); await sc.close()
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(af); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(500)
        async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
        pf = os.path.join(OUT, "lockback.pdf"); await (await dl.value).save_as(pf)
        from pypdf import PdfReader
        t = " ".join((x.extract_text() or "") for x in PdfReader(pf).pages).replace("\n", " ")
        ok("report: 'unlocked by teacher (locked for … s)'", "unlocked by teacher (locked for" in t, t[t.find("Left the test"):][:400])
        ok("report: 'teacher gave back … s for the lock' and the time allowed shows it", "teacher gave back 2 minutes for the lock" in t and "2 min given back for locks" in t, t[t.find("Time allowed"):][:200])
        ok("no script errors", not se and not errs, se + errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
