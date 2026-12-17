"""Safari on a Mac: older Safari (before 16.4) only has webkitRequestFullscreen / webkitFullscreenElement, and Safari
doesn't always redraw after the window changes size. BEE asks for full screen both ways, notices leaving it both
ways, and redraws after a size change. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
# an "old Safari": no unprefixed full screen, only the webkit one (which works, like Safari's)
OLD_SAFARI = r"""
  Object.defineProperty(Element.prototype, "requestFullscreen", { value: undefined, configurable: true });
  Object.defineProperty(Document.prototype, "exitFullscreen", { value: undefined, configurable: true });
  Object.defineProperty(Document.prototype, "fullscreenElement", { get(){ return null; }, configurable: true });
  let fsNow = null; window.__fsAsked = 0;
  Object.defineProperty(Document.prototype, "webkitFullscreenElement", { get(){ return fsNow; }, configurable: true });
  Element.prototype.webkitRequestFullscreen = function(){ window.__fsAsked++; fsNow = this; setTimeout(() => document.dispatchEvent(new Event("webkitfullscreenchange")), 50); };
  Document.prototype.webkitExitFullscreen = function(){ fsNow = null; setTimeout(() => document.dispatchEvent(new Event("webkitfullscreenchange")), 50); };
  window.__leaveFs = () => { fsNow = null; document.dispatchEvent(new Event("webkitfullscreenchange")); };
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="SAFA-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "safari_exam.html"); await d.save_as(f)
        sc = await b.new_context(viewport={"width": 1000, "height": 700}); await sc.add_init_script(OLD_SAFARI); sp = await sc.new_page()
        se = []; sp.on("pageerror", lambda e: se.append(str(e)))
        await sp.goto("file://" + f); await sp.wait_for_timeout(1300)
        await sp.fill("#stName", "Sam Safari"); await sp.fill("#stCode", "SAFA-2345"); await sp.click("#stGo")
        await sp.wait_for_selector("#scrExam:not(.hidden)", timeout=15000); await sp.wait_for_timeout(1500)
        ok("old Safari: Start asks for full screen the webkit way", await sp.evaluate("window.__fsAsked") == 1 and await sp.evaluate("!!document.webkitFullscreenElement"))
        ok("…and the test runs normally (not locked)", await sp.evaluate("document.getElementById('scrLock').classList.contains('hidden')"))
        await sp.wait_for_timeout(1800)
        await sp.evaluate("window.__leaveFs()"); await sp.wait_for_timeout(1500)
        ok("old Safari: leaving full screen is noticed and locks the test", await sp.evaluate("!document.getElementById('scrLock').classList.contains('hidden')"))
        # a size change: the page is redrawn and still covers the whole window
        await sp.set_viewport_size({"width": 1400, "height": 900}); await sp.wait_for_timeout(500)
        mh = await sp.evaluate("[document.documentElement.style.minHeight, innerHeight, document.body.getBoundingClientRect().height >= innerHeight - 1]")
        ok("after the window grows, the page covers the whole window (redrawn)", mh[0] == f"{mh[1]}px" and mh[2], mh)
        ok("no script errors", not errs and not se, errs + se)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
