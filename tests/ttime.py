"""⏱ The end of the test: in the last 2 minutes only the clock pulses (no new message); at "time's up" the teacher can give
1 or 2 minutes to finish, after which the test ends and saves by itself; the teacher can add any number of minutes (like 13 or 17).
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
LEFT = "(ms => { ST.extraMin = (ST.extraMin || 0) + (ms - leftMs()) / 60000; tick(); })"   # set the time left (test helper)
async def begin(b, f, name, reduce=False):
    sc, sp, se = await student(b, f)
    if reduce: await sp.emulate_media(reduced_motion="reduce")
    await sp.fill("#stName", name); await sp.fill("#stCode", "TIME-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper textarea"); await sp.wait_for_timeout(3500)
    return sc, sp, se
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="TIME-2345", tcode="TCHR-7531")
        f = os.path.join(OUT, "time_exam.html"); await d.save_as(f); await c.close()
        sc, sp, se = await begin(b, f, "Wrap Up")
        await sp.evaluate(LEFT + "(150000)"); await sp.wait_for_timeout(1200)
        ok("2½ minutes left: the clock doesn't pulse yet", not await sp.evaluate("$('#bTimer').classList.contains('ending')"))
        await sp.evaluate(LEFT + "(100000)"); await sp.wait_for_timeout(1200)
        ok("under 2 minutes: the clock pulses", await sp.evaluate("$('#bTimer').classList.contains('ending') && getComputedStyle($('#bTimer')).animationName === 'clockPulse'"))
        ok("…and no new message pops up for it", "2 minutes" not in (await sp.evaluate("document.querySelector('#toast') && document.querySelector('#toast').textContent") or ""))
        await sp.evaluate(LEFT + "(-1000)"); await sp.wait_for_timeout(800)
        ok("time's up: the paper is covered until the teacher comes", await sp.is_visible("#scrTimeUp"))
        await sp.fill("#tuCode", "TCHR-7531"); await sp.click("#tuGo"); await sp.wait_for_timeout(1200)
        ok("the teacher sees 'Let them finish: 1 minute / 2 minutes' and a box for any minutes", await sp.is_visible("[data-wrap='1']") and await sp.is_visible("[data-wrap='2']") and await sp.is_visible("#tuAddN"))
        await sp.click("[data-wrap='1']"); await sp.wait_for_timeout(1300)
        ok("1 minute to finish: the student can write again, with a countdown at the bottom", await sp.is_hidden("#scrTimeUp") and await sp.is_visible("#wrapPill") and "ends in" in await sp.text_content("#wrapPill"))
        await sp.locator("#paper textarea").first.fill("my last sentence"); await sp.locator("#paper textarea").first.dispatch_event("input")
        async with sp.expect_download(timeout=60000) as dl:
            await sp.evaluate(LEFT + "(-500)")
        a = await dl.value
        await sp.wait_for_timeout(500)
        ok("when the minute is over, the test ends and saves the answers by itself (no teacher needed)", await sp.evaluate("!!ST.endedAt") and a.suggested_filename.endswith(".bee-answers"), a.suggested_filename)
        ok("…the last sentence is in it", "my last sentence" in await sp.evaluate("JSON.stringify(ST.answers)"))
        ok("…and the record says the teacher gave 1 minute to finish", await sp.evaluate("ST.log.some(l => l.kind === 'wrap-up time given' && l.min === 1)"))
        await sc.close()
        # any number of minutes, at "time's up" and in the teacher menu
        sc, sp, se2 = await begin(b, f, "Thirteen")
        await sp.evaluate(LEFT + "(-1000)"); await sp.wait_for_timeout(800)
        await sp.fill("#tuCode", "TCHR-7531"); await sp.click("#tuGo"); await sp.wait_for_timeout(1200)
        await sp.fill("#tuAddN", "13"); await sp.click("#tuAddGo"); await sp.wait_for_timeout(800)
        left = await sp.evaluate("leftMs()")
        ok("time's up, then 'other: 13 min': 13 more minutes, and the test carries on", await sp.is_hidden("#scrTimeUp") and 12.5 * 60000 < left <= 13 * 60000 and not await sp.is_visible("#wrapPill"), left)
        await sp.click("#bTeacher"); await sp.fill("#tCode", "TCHR-7531"); await sp.click("#tOk"); await sp.wait_for_timeout(1200)
        before = await sp.evaluate("ST.extraMin")
        await sp.fill("#tAddN", "17"); await sp.press("#tAddN", "Enter"); await sp.wait_for_timeout(400)
        ok("teacher menu: 'other: 17 min' adds 17 minutes", round(await sp.evaluate("ST.extraMin") - before) == 17)
        await sp.fill("#tAddN", "0"); await sp.click("#tAddGo"); await sp.wait_for_timeout(300)
        ok("…a wrong number (0) is refused with a reason", "1 to 240" in (await sp.evaluate("document.querySelector('#toast').textContent") or "") and round(await sp.evaluate("ST.extraMin") - before) == 17)
        await sc.close()
        # less motion: the clock changes colour instead of pulsing
        sc, sp, se3 = await begin(b, f, "Calm", reduce=True)
        await sp.evaluate(LEFT + "(90000)"); await sp.wait_for_timeout(1200)
        ok("a computer set to 'reduce motion': the clock is outlined instead of pulsing", await sp.evaluate("getComputedStyle($('#bTimer')).animationName === 'none' && $('#bTimer').classList.contains('ending')"))
        await sc.close()
        ok("no script errors", not (e0 or se or se2 or se3), [e0, se, se2, se3])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
