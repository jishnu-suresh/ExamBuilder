"""⏱ The test's clock can't be stretched: setting the computer's clock back (during the test, or while it is closed)
leaves the time left as it was, and the teacher's report says so. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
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
        c, pg, errs, d = await make_student_file(b, code="CLOK-2345", tcode="246802")
        f = os.path.join(OUT, "clock_exam.html"); await d.save_as(f); await c.close()
        sc, sp, serrs = await student(b, f)
        await sp.fill("#stName", "Tia"); await sp.fill("#stCode", "CLOK-2345"); await sp.click("#stGo"); await sp.wait_for_timeout(2500)
        has = await sp.evaluate("!!EXAM.timeMin")
        ok("the exam has a time limit", has)
        before = await sp.evaluate("leftMs()")
        # during the test: the clock goes back one hour
        await sp.evaluate("(() => { const real = Date.now.bind(Date); window.__off = 3600000; Date.now = () => real() - window.__off; })()")
        await sp.wait_for_timeout(2500)
        after = await sp.evaluate("leftMs()")
        ok("clock set back 1 hour during the test: no extra time", before - 10000 < after <= before, [before, after])
        lg = await sp.evaluate("ST.log.filter(l => l.kind === 'clock moved back')")
        ok("…and it is written in the log (60 min)", len(lg) == 1 and lg[0]["min"] == 60, lg)
        # while the test was closed: a fresh page (no running clock to compare with) sees a time before the last one it saw
        await sp.evaluate("CLK = null; window.__off += 2 * 3600000")
        await sp.wait_for_timeout(1500)
        after2 = await sp.evaluate("leftMs()")
        ok("clock set back while the test was closed: still no extra time", after - 10000 < after2 <= after, [after, after2])
        ok("…written in the log too", await sp.evaluate("ST.log.filter(l => l.kind === 'clock moved back').length") == 2)
        # going forward (a computer asleep) is not touched
        await sp.evaluate("window.__off -= 3 * 3600000 + 600000")   # 10 minutes ahead of the real time
        await sp.wait_for_timeout(1500)
        ok("clock moved forward: the time left goes down as it should, nothing added", await sp.evaluate("leftMs()") < after2 - 500000)
        ok("no script errors", not serrs, serrs)
        await sc.close(); await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
