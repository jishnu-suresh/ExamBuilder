"""🐝 The practice page (practice-site/index.html, made by build/practice.py): PRACTICE shows everywhere, both codes are
on the start screen, the lock opens with the practice teacher code, and the end gives a watermarked PDF of the answers
(no sealed .bee-answers file). Screenshots go to tests/out/practice_*.png."""
import asyncio, io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from playwright.async_api import async_playwright
from pypdf import PdfReader
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "practice-site", "index.html")
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    if not os.path.exists(PAGE): print("SKIP no practice page (run build/practice.py)"); return
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c = await b.new_context(accept_downloads=True, viewport={"width": 1366, "height": 860}); sp = await c.new_page()
        errs = []; sp.on("pageerror", lambda e: errs.append(str(e)))
        downs = []; sp.on("download", lambda d: downs.append(d))
        await sp.goto("file://" + PAGE); await sp.wait_for_selector("#scrStart:not(.hidden)")
        ok("start screen: PRACTICE badge and both codes", await sp.is_visible("#scrStart .pr-badge") and "ABCD-EFGH" in await sp.text_content(".pr-codes") and "A1B2-C3D4" in await sp.text_content(".pr-codes"))
        ok("…and the PDF, not a file for the teacher, in the rules", "PDF of your answers" in await sp.text_content("#stRules"))
        await sp.screenshot(path=os.path.join(OUT, "practice_start.png"))
        await sp.fill("#stName", "Maya Test"); await sp.fill("#stCode", "ABCD-EFGH"); await sp.click("#stGo"); await sp.wait_for_selector("#paper textarea")
        await sp.wait_for_timeout(3500)
        ok("the PRACTICE pill stays on screen during the test", await sp.is_visible(".pr-pill"))
        qs = await sp.evaluate("PAPER.items.filter(i => i.k === 'q').map(i => i.id)")
        ok("all the practice questions are there", len(qs) == 10, qs)
        await sp.click("#q-p03 .opt >> nth=1"); await sp.click("#q-p04 .opt >> nth=1"); await sp.click("#q-p04 .opt >> nth=2")
        cells = sp.locator("#q-p05 input.cell-in");
        for k, v in enumerate(["4", "10", "18"]): await cells.nth(k).fill(v)
        await sp.fill("#q-p07 textarea", "1786")
        await sp.evaluate("""() => { const A = ST.answers.p08 = ST.answers.p08 || {}; A.areas = { main: [{ t: "math", v: "\\\\frac{5}{6}" }] }; renderPaper(); }""")
        await sp.evaluate("""() => { const A = ST.answers.p09 = ST.answers.p09 || {}; const cv = document.createElement('canvas'); cv.width = 300; cv.height = 200;
          const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,300,200); x.strokeStyle = '#1a4'; x.lineWidth = 4; x.beginPath(); x.moveTo(20,180); x.lineTo(280,20); x.stroke();
          A.areas = { main: [{ t: "draw", bg: { kind: "axes" }, ops: [{}], png: cv.toDataURL('image/png'), w: 300, h: 200 }, { t: "text", v: "" }] }; renderPaper(); }""")
        await sp.fill("#q-p13 textarea", "87 years")
        tas = sp.locator("#q-p14 textarea"); await tas.nth(0).fill("of the people, by the people, for the people"); await tas.nth(1).fill("To make the idea stick in the listener's mind.")
        await sp.fill("#q-p15 textarea", "He asks them to finish the work the soldiers died for, so that freedom and democracy go on — and that “government of the people” never ends.")
        await sp.screenshot(path=os.path.join(OUT, "practice_paper.png"))
        await sp.locator("#q-p12").scroll_into_view_if_needed() if await sp.locator("#q-p12").count() else None
        await sp.locator("#q-p18 textarea").click(); await sp.keyboard.press("Control"); await sp.keyboard.press("Control+c"); await sp.wait_for_timeout(400)
        ok("pressing Ctrl locks the practice too, with the teacher code shown", await sp.is_visible("#scrLock") and "A1B2-C3D4" in await sp.text_content("#scrLock"))
        await sp.screenshot(path=os.path.join(OUT, "practice_lock.png"))
        await sp.fill("#lkCode", "A1B2-C3D4"); await sp.keyboard.press("Enter"); await sp.wait_for_timeout(1500)
        ok("the practice teacher code opens it again", not await sp.is_visible("#scrLock"))
        await sp.fill("#q-p18 textarea", "yes — can I use the calculator in every test?")
        await sp.click("#bEnd"); await sp.wait_for_timeout(300); await sp.fill("#endCode", "A1B2-C3D4"); await sp.click("#endGo")
        await sp.wait_for_selector("#scrEnded:not(.hidden)"); await sp.wait_for_timeout(1500)
        names = [d.suggested_filename for d in downs]
        ok("the end gives a PDF, and no .bee-answers file", any(n.endswith(".pdf") for n in names) and not any(n.endswith(".bee-answers") for n in names), names)
        ok("end screen: PRACTICE, the PDF's name, Download again", await sp.is_visible("#scrEnded .pr-badge") and ".pdf" in await sp.text_content("#scrEnded") and "PDF again" in await sp.text_content("#enAgain"))
        await sp.screenshot(path=os.path.join(OUT, "practice_end.png"))
        pdf = [d for d in downs if d.suggested_filename.endswith(".pdf")][0]; fn = os.path.join(OUT, pdf.suggested_filename); await pdf.save_as(fn)
        r = PdfReader(fn); txt = "\n".join(pg.extract_text() for pg in r.pages)
        ok("PDF: the name, the title and the answers", all(s in txt for s in ["Maya Test", "Practice test: try BEE", "1786", "87 years", "of the people, by the people", "Paris"]), txt[:600])
        ok("PDF: maths answers readable", "5" in txt and "6" in txt)
        ok("PDF: PRACTICE / NOT AN EXAM on every page", all("PRACTICE" in pg.extract_text() and "NOT AN EXAM" in pg.extract_text() for pg in r.pages), len(r.pages))
        ok("PDF: the drawing is in it", sum(len(pg.images) for pg in r.pages) >= 1)
        await sp.reload(); await sp.wait_for_timeout(1500)
        ok("after a reload the end screen (and the PDF) are still there", await sp.is_visible("#scrEnded") and "PDF again" in await sp.text_content("#enAgain"))
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
