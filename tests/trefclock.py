"""📄 Reference sheet (teacher attaches it, students open it) and ⏱ the clock students can hide (back by itself for the last 5 minutes)."""
import asyncio, os, sys, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT, chrome
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**chrome())
        SETUP = """(async () => { const c = document.createElement('canvas'); c.width = 800; c.height = 1000; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,800,1000);
          x.fillStyle = '#000'; x.font = '40px serif'; x.fillText('F = m a', 100, 200); x.fillText('p = m v', 100, 300);
          const blob = await new Promise(r => c.toBlob(r)); const f = new File([blob], 'formulas.png', { type: 'image/png' });
          S.d.ref = { name: 'formulas', pages: await refPages([f]) }; drawRefInfo(); $('#stuMin').value = 60; })()"""
        c, pg, e0, d = await make_student_file(b, code="REFS-2345", tcode="TCHR-7531", extra="0", setup=SETUP)
        ok("the teacher attaches a reference sheet (a picture made into a page)", await pg.evaluate("S.d.ref.pages.length") == 1 and "1 page" in await pg.inner_text("#stuRefInfo"), await pg.inner_text("#stuRefInfo"))
        f = os.path.join(OUT, "rc_exam.html"); await d.save_as(f)
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Ref Tester"); await sp.fill("#stCode", "REFS-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt", timeout=30000); await sp.wait_for_timeout(800)
        ok("students see the 📄 Reference button", await sp.is_visible("#bRef"))
        await sp.click("#bRef"); await sp.wait_for_timeout(400)
        ok("…it opens the sheet in a panel beside the paper", await sp.is_visible("#refPanel") and await sp.locator("#refBody img").count() == 1 and await sp.is_visible("#paper"))
        w0 = await sp.evaluate("document.querySelector('#refBody img').getBoundingClientRect().width"); await sp.click("#refIn"); await sp.wait_for_timeout(200)
        ok("…＋ makes it bigger", await sp.evaluate("document.querySelector('#refBody img').getBoundingClientRect().width") > w0 * 1.2)
        ok("…and the record notes it was opened", await sp.evaluate("ST.log.some(l => /reference sheet/.test(l.kind))"))
        await sp.click("#refClose"); ok("✕ closes it", await sp.is_hidden("#refPanel"))
        # ⏱ the clock
        t0 = await sp.inner_text("#bTimer"); await sp.click("#bTimer"); await sp.wait_for_timeout(1200)
        ok("⏱ tapping the clock hides the time", "Show time" in await sp.inner_text("#bTimer") and ":" not in await sp.inner_text("#bTimer"), [t0, await sp.inner_text("#bTimer")])
        await sp.click("#bTimer"); await sp.wait_for_timeout(1200); ok("…and tapping again shows it", ":" in await sp.inner_text("#bTimer"))
        await sp.click("#bTimer"); await sp.evaluate("ST.startedAt = now() - allowedMs() + 4 * 60000"); await sp.wait_for_timeout(1300)
        ok("…hidden, it comes back by itself for the last 5 minutes", ":" in await sp.inner_text("#bTimer") and "Show" not in await sp.inner_text("#bTimer"), await sp.inner_text("#bTimer"))
        ok("no script errors", not (e0 or se), [e0, se])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
