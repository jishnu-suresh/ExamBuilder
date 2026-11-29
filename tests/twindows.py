"""🪟 The same test opened in a second window: the newest window carries on, the older one stops saving and says so,
so answers typed in one window are never lost by the other. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="WIND-2345", tcode="TCHR-7531")
        f = os.path.join(OUT, "windows_exam.html"); await d.save_as(f); await c.close()
        cx = await b.new_context(viewport={"width": 1280, "height": 860}); a = await cx.new_page(); ea = []; a.on("pageerror", lambda e: ea.append(str(e)))
        await a.goto("file://" + f); await a.wait_for_timeout(1300)
        await a.fill("#stName", "Two Windows"); await a.fill("#stCode", "WIND-2345"); await a.click("#stGo"); await a.wait_for_selector("#paper textarea")
        t = a.locator("#paper textarea")
        await t.nth(0).fill("first answer, window A"); await t.nth(0).dispatch_event("input"); await a.wait_for_timeout(3500)
        bw = await cx.new_page(); eb = []; bw.on("pageerror", lambda e: eb.append(str(e)))
        await bw.goto("file://" + f); await bw.wait_for_timeout(1300)
        await bw.fill("#stCode", "WIND-2345"); await bw.click("#stGo"); await bw.wait_for_selector("#paper textarea"); await bw.wait_for_timeout(1200)
        ok("the second window carries on with the answers so far", await bw.locator("#paper textarea").nth(0).input_value() == "first answer, window A")
        await a.wait_for_timeout(4000)
        ok("the first window says the test is open in another window", await a.is_visible("#scrElsewhere"))
        # whatever happens in the old window is never saved over the new one
        await a.evaluate("document.querySelectorAll('#paper textarea')[1].value = 'typed in the OLD window'; document.querySelectorAll('#paper textarea')[1].dispatchEvent(new Event('input', {bubbles:true})); changed(); saveNow()")
        await bw.locator("#paper textarea").nth(2).fill("typed in the new window"); await bw.locator("#paper textarea").nth(2).dispatch_event("input")
        await bw.evaluate("changed(); saveNow()"); await bw.wait_for_timeout(4000)
        kept = await bw.evaluate("(async () => JSON.stringify((await BC.unlock(CK, (await DB.get(RUN())).box)).answers))()")
        ok("the saved test has the new window's answers, not the old window's", "typed in the new window" in kept and "OLD window" not in kept and "first answer" in kept, kept[:200])
        ok("the old window can't end the test", await a.evaluate("(async () => { await endTest('student'); return !ST.endedAt })()"))
        ok("no lock alarm in the old window", not await a.is_visible("#scrLock"))
        ok("no script errors", not ea and not eb, [ea, eb])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
