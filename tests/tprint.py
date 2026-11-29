"""⚠ Characters the printed paper can't show: common emoji become printable signs (✅ → ✓), and anything else
(🐝, Arabic, Chinese…) is named on the question card. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1300, "height": 900}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8765/"); await pg.wait_for_timeout(1200); await pg.click("#stDemoSimple"); await pg.wait_for_timeout(2500)
        ok("a normal exam: no warning on any question", await pg.locator(".card .noprint").count() == 0)
        ta = pg.locator(".card textarea[data-f=text]").first
        await ta.click(); await ta.press("End"); await ta.type(" ✅ right ❌ wrong 👉 look ⭐ 🐝 中文"); await pg.wait_for_timeout(700)
        note = await pg.text_content(".card .noprint") if await pg.locator(".card .noprint").count() else ""
        ok("typing 🐝 and Chinese: the card says they won't show on paper", "🐝" in note and "中" in note and "✅" not in note.split(":")[1].split(".")[0], note)
        await pg.evaluate("render()"); await pg.wait_for_timeout(300)
        ok("…and the note stays after the list is redrawn", await pg.locator(".card .noprint").count() == 1)
        s = await pg.evaluate("buildPDF({}).output('datauristring')")
        pf = os.path.join(OUT, "print_swap.pdf"); open(pf, "wb").write(base64.b64decode(s.split(",", 1)[1]))
        try:
            from pypdf import PdfReader
            txt = " ".join(x.extract_text() or "" for x in PdfReader(pf).pages)
            ok("the paper prints ✓ ✗ → ★ in place of ✅ ❌ 👉 ⭐", all(c in txt for c in "✓✗→★"), txt[txt.find("right") - 30: txt.find("right") + 60])
        except ImportError: print("NOTE pypdf missing: PDF text not checked")
        await ta.fill("A plain question again"); await ta.dispatch_event("input"); await pg.wait_for_timeout(700)
        ok("removing them takes the note away", await pg.locator(".card .noprint").count() == 0)
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
