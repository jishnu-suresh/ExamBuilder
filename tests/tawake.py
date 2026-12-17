"""☀️ The screen stays awake for the whole test: the wake lock is asked for again whenever the browser drops it; where the
browser says no, a tiny silent video keeps the screen on; both stop at the end. A computer that goes to sleep after minutes
with no one touching it still locks the test, and the reason says so. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
# a wake lock the test controls: it counts requests, and can be dropped ("released") like a browser does
FAKE_WL = """(() => { window.__wl = { asked: 0, refuse: %s, cur: null };
  const mk = () => { const t = new EventTarget(); t.released = false; t.release = async () => { t.released = true; t.dispatchEvent(new Event('release')); }; return t; };
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { __wl.asked++; if (__wl.refuse) throw new DOMException('battery saver', 'NotAllowedError'); return __wl.cur = mk(); } } }); })()"""
async def start(b, f, name, refuse):
    ctx = await b.new_context(viewport={"width": 1280, "height": 860}); await ctx.add_init_script(FAKE_WL % ("true" if refuse else "false"))
    sp = await ctx.new_page(); errs = []; sp.on("pageerror", lambda e: errs.append(str(e)))
    await sp.goto("file://" + f); await sp.wait_for_timeout(1200)
    await sp.fill("#stName", name); await sp.fill("#stCode", "WAKE-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt"); await sp.wait_for_timeout(1500)
    return ctx, sp, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="WAKE-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "wake_exam.html"); await d.save_as(f); await c.close()
        ctx, sp, errs = await start(b, f, "Wake Lock", False)
        ok("the screen wake lock is asked for when the test starts", await sp.evaluate("__wl.asked") >= 1)
        await sp.evaluate("__wl.cur.release()"); await sp.wait_for_timeout(1500)
        ok("the browser drops it: BEE asks again by itself", await sp.evaluate("__wl.asked") >= 2 and await sp.evaluate("!!wake && !wake.released"))
        ok("…no video needed while the wake lock holds", await sp.evaluate("!awakeVid || awakeVid.paused"))
        await sp.evaluate("lastInput = Date.now() - 5 * 60000; Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        await sp.wait_for_timeout(400)
        how = await sp.evaluate("ST.locked && ST.locked.how")
        ok("a computer that went to sleep after 5 minutes untouched: the test locks, and the reason says so", how and "went to sleep" in how and "5 min" in how, how)
        await ctx.close()
        ctx, sp, errs2 = await start(b, f, "Battery Saver", True)
        ok("the browser says no (battery saver): a tiny silent video keeps the screen on", await sp.evaluate("!!awakeVid && !awakeVid.paused && awakeVid.muted"), await sp.evaluate("[!!awakeVid, awakeVid && awakeVid.paused]"))
        ok("…it can't be seen or clicked", await sp.evaluate("awakeVid.getBoundingClientRect().width <= 2 && getComputedStyle(awakeVid).pointerEvents === 'none' && +getComputedStyle(awakeVid).opacity < .05"))
        ok("…and no 'keep the charger plugged in' message is needed", "charger" not in (await sp.evaluate("document.querySelector('#toast') && document.querySelector('#toast').textContent") or ""))
        await sp.click("#bEnd"); await sp.wait_for_timeout(200)
        async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "TCHR-7531-K2M"); await sp.click("#endGo")
        await sp.wait_for_timeout(500)
        ok("the test ends: the video stops", await sp.evaluate("awakeVid.paused"))
        await ctx.close()
        ok("no script errors", not (e0 or errs or errs2), [e0, errs, errs2])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
