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
        c, pg, errs, d = await make_student_file(b, code="CLOK-2345", tcode="LOCK-2468-K2M")
        f = os.path.join(OUT, "clock_exam.html"); await d.save_as(f)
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
        # the clock is put right again (the computer's time sync): the correction is undone, and no time is lost
        await sp.evaluate("window.__off = 0"); await sp.wait_for_timeout(1500)
        after3 = await sp.evaluate("leftMs()")
        ok("clock put right again: the student loses no time", after2 - 10000 < after3 <= after2, [after2, after3])
        ok("…and the correction is gone", await sp.evaluate("ST.clockFix") == 0, await sp.evaluate("ST.clockFix"))
        # going forward on its own (a computer asleep) is not touched
        await sp.evaluate("window.__off = -600000"); await sp.wait_for_timeout(1500)
        ok("clock moved forward: the time left goes down as it should, nothing added", await sp.evaluate("leftMs()") < after3 - 500000)
        await sp.evaluate("window.__off = 0"); await sp.wait_for_timeout(1200)
        ok("no script errors", not serrs, serrs)
        # the teacher's answers PDF says the clock was set back
        await sp.click("#bEnd"); await sp.wait_for_timeout(300)
        async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "LOCK-2468-K2M"); await sp.click("#endGo")
        af = os.path.join(OUT, "clock.bee-answers"); await (await dl.value).save_as(af); await sc.close()
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(af); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(1500)
        async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
        pf = os.path.join(OUT, "clock_answers.pdf"); await (await dl.value).save_as(pf)
        from pypdf import PdfReader
        txt = " ".join((pg2.extract_text() or "") for pg2 in PdfReader(pf).pages).replace("\n", " ")
        ok("the answers PDF says the computer's clock was set back (190 min in all) and put right and the timer was kept right", "clock was set back 190 min" in txt and "put right again" in txt and "kept right" in txt, txt[txt.find("clock") - 80: txt.find("clock") + 160] if "clock" in txt else txt[:300])
        await c.close(); await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
