"""v3.9 checks: going back a page stays on the test; the end screen's 📤 Send to teacher (only where the browser can
share files; offline says so); answers files open in BEE whatever their name (iPads add .json); a file that isn't an
answers file says so. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
SHARE = """() => { window.__shared = null;
  navigator.canShare = d => !!(d && d.files && d.files.length);
  navigator.share = async d => { window.__shared = d.files[0].name; }; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="NINE-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "v39_exam.html"); await d.save_as(f)
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        files = []
        for name, share in [("Sofia Strong", True), ("Leo Long", False)]:
            sc, sp, se = await student(b, f)
            await sp.fill("#stName", name); await sp.fill("#stCode", "NINE-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt")
            await sp.wait_for_timeout(3500)
            if share:
                url = sp.url
                await sp.evaluate("history.back()"); await sp.wait_for_timeout(600)
                ok("going back a page (swipe, Back button) stays on the test, no lock", sp.url == url and await sp.is_visible("#paper") and not await sp.is_visible("#scrLock"), sp.url)
                ok("…it beeps, warns and is recorded", "Going back" in await sp.text_content("#toast") and await sp.evaluate("ST.log.some(l => l.kind === 'tried to go back a page')"))
                await sp.evaluate("history.back()"); await sp.wait_for_timeout(600)
                ok("…and again the second time", sp.url == url and await sp.is_visible("#paper"))
                ok("the page can't be pulled or swiped (overscroll off)", await sp.evaluate("getComputedStyle(document.documentElement).overscrollBehaviorX") == "none")
                await sp.evaluate(SHARE)
            await sp.click("#bEnd"); await sp.wait_for_timeout(200)
            async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "TCHR-7531-K2M"); await sp.click("#endGo")
            a = await dl.value; fn = os.path.join(OUT, a.suggested_filename); await a.save_as(fn)
            await sp.wait_for_selector("#scrEnded:not(.hidden)")
            if share:
                ok("where the browser can share files: 📤 Send to teacher on the end screen", await sp.is_visible("#enSend"))
                await sp.click("#enSend"); await sp.wait_for_timeout(300)
                ok("…it sends the answers file, with its own name", await sp.evaluate("window.__shared") == a.suggested_filename, await sp.evaluate("window.__shared"))
                ok("…online: no Wi-Fi message", not await sp.is_visible("#enOffline"))
                await sc.set_offline(True); await sp.wait_for_timeout(300)
                ok("…offline: it says to turn Wi-Fi on (AirDrop works without internet)", await sp.is_visible("#enOffline") and "Wi-Fi" in await sp.text_content("#enOffline"))
                await sc.set_offline(False)
                # as an iPad renames it
                ipad = os.path.join(OUT, a.suggested_filename + "_2_0784__1_.json"); shutil.copy(fn, ipad); files.append(ipad)
            else:
                ok("where the browser can't share files: no Send button, Download as before", not await sp.is_visible("#enSend") and await sp.is_visible("#enAgain"))
                files.append(fn)
            await sc.close()
        junk = os.path.join(OUT, "holiday-photo.txt"); open(junk, "w").write("not an exam")
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        ch = await fc.value
        ok("📥 Student answers lets the teacher choose any file (no greyed-out names)", (await ch.element.get_attribute("accept") or "") == "")
        await ch.set_files(files + [junk]); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(500)
        names = await pg.evaluate("[...document.querySelectorAll('#ansList tr td:first-child b')].map(b => b.textContent)")
        ok("a file renamed by an iPad (….bee-answers_2_0784__1_.json) opens like any other", "Sofia Strong" in names and "Leo Long" in names, names)
        ok("a file that isn't an answers file says so", "not a BEE answers file" in await pg.text_content("#ansList"))
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
