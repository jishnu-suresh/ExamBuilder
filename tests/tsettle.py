"""🔒 The first seconds of a test: going full screen can take the focus for a moment (Safari on a Mac animates it),
which must not lock the test — but a student who really leaves is still locked, with the reason on the lock screen.
On a touch-only device (iPad) BEE doesn't ask for full screen, and switching apps still locks.
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def start(b, f, name, **kw):
    ctx = await b.new_context(**kw); sp = await ctx.new_page(); errs = []; sp.on("pageerror", lambda e: errs.append(str(e)))
    await sp.goto("file://" + f); await sp.wait_for_timeout(1200)
    await sp.fill("#stName", name); await sp.fill("#stCode", "SETL-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper textarea")
    return ctx, sp, errs
FOCUS_OFF = "document.hasFocus = () => false; window.dispatchEvent(new Event('blur'))"
FOCUS_ON = "delete document.hasFocus; window.dispatchEvent(new Event('focus'))"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="SETL-2345", tcode="TCHR-7531")
        f = os.path.join(OUT, "settle_exam.html"); await d.save_as(f); await c.close()
        ctx, sp, errs = await start(b, f, "Flick")
        await sp.evaluate(FOCUS_OFF); await sp.wait_for_timeout(600); await sp.evaluate(FOCUS_ON); await sp.wait_for_timeout(3500)
        ok("focus lost for a moment as the test starts (full screen opening): no lock", not await sp.evaluate("!!ST.locked"))
        await sp.evaluate(FOCUS_OFF); await sp.wait_for_timeout(500)
        ok("leaving once the test has settled: locked at once", await sp.evaluate("ST.locked && ST.locked.how") == "clicked outside the test")
        ok("…and the lock screen says why", "Reason: clicked outside the test" in await sp.text_content("#lkWhy"))
        await ctx.close()
        ctx, sp, errs2 = await start(b, f, "Stays Away")
        await sp.evaluate(FOCUS_OFF); await sp.wait_for_timeout(1000)
        early = await sp.evaluate("!!ST.locked"); await sp.wait_for_timeout(3000)
        ok("leaving in the first seconds and staying away: locked when things settle", not early and await sp.evaluate("ST.locked && ST.locked.how") == "clicked outside the test")
        await ctx.close()
        ctx, sp, errs3 = await start(b, f, "Keys")
        await sp.keyboard.down("Control"); await sp.keyboard.press("t"); await sp.keyboard.up("Control"); await sp.wait_for_timeout(400)
        ok("shortcut keys in the first seconds still lock at once", await sp.evaluate("!!ST.locked && /pressed/.test(ST.locked.how)"))
        await ctx.close()
        ctx, sp, errs4 = await start(b, f, "Ipad Kid", viewport={"width": 820, "height": 1180}, is_mobile=True, has_touch=True)
        await sp.wait_for_timeout(3500)
        ok("iPad (touch only): BEE doesn't ask for full screen", await sp.evaluate("touchOnly() && !fullWanted && !document.fullscreenElement"))
        await sp.evaluate("document.dispatchEvent(new Event('fullscreenchange'))"); await sp.wait_for_timeout(300)
        ok("…the on-screen keyboard closing full screen doesn't lock", not await sp.evaluate("!!ST.locked"))
        await sp.evaluate("Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))"); await sp.wait_for_timeout(400)
        ok("…switching to another app still locks", await sp.evaluate("ST.locked && ST.locked.how") == "switched to another window or app, or minimised")
        await ctx.close()
        ok("no script errors", not (e0 or errs or errs2 or errs3 or errs4), [e0, errs, errs2, errs3, errs4])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
