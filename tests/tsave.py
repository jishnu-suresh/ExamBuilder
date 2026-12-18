"""💾 When this browser can't keep the exam (private window, full disk…) and no project file is chosen,
the save chip turns red and says so, and a notice explains. A demo opens without the tour.
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
from playwright.async_api import async_playwright
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1366, "height": 768}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8765/"); await pg.wait_for_timeout(1200)
        await pg.click("#stDemo"); await pg.wait_for_timeout(2500)
        ok("a demo opens straight into the exam (no tour)", await pg.evaluate("tourAt") < 0)
        ok("the Basic/all-options button says what it is", "All options" in await pg.text_content("#btnMode"))
        ok("normally the chip is not red", "Not" not in await pg.text_content("#saveChip"))
        await pg.evaluate("window.__bad = true; IDB.set = async () => { throw new Error('quota') }; const o = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if(k === STORE_KEY && v.length > 3000) throw new Error('full'); return o.call(this, k, v); }; S.d.title = 'X'; saveLocal()")
        await pg.wait_for_timeout(1200)
        chip = await pg.text_content("#saveChip")
        ok("the browser can't keep it: the chip turns red", "Not" in chip and await pg.evaluate("$('#saveChip').classList.contains('bad')"), chip)
        ok("…and a notice says to save to a file", "Save the exam to a file" in (await pg.evaluate("document.querySelector('#toast') && document.querySelector('#toast').textContent") or ""))
        await pg.evaluate("IDB.set = async () => {}; saveLocal()"); await pg.wait_for_timeout(1000)
        ok("once the browser can keep it again, the chip is back to normal", "Not" not in await pg.text_content("#saveChip"), await pg.text_content("#saveChip"))
        # 🪶 the light offline file opens from disk, works, and explains that photo reading isn't inside
        lp = await b.new_page(); lerrs = []; lp.on("pageerror", lambda e: lerrs.append(str(e)))
        await lp.goto("file://" + os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "download", "Exam_Builder_offline_light.html"))); await lp.wait_for_timeout(2500)
        await lp.click("#stDemo"); await lp.wait_for_timeout(2500)
        msg = await lp.evaluate("getTess().then(() => 'ok', e => e.message)")
        ok("the light offline file opens a demo and says photo reading isn't inside", "light offline file" in msg and await lp.evaluate("S.items.length") > 5 and not lerrs, [msg, lerrs])
        # 🔐 the teacher code: 10 letters and digits by default (v3.12); a short one is refused (it could be guessed from the student file)
        await pg.evaluate("openStudentDialog()"); await pg.wait_for_timeout(400)
        tc = await pg.input_value("#stuTCode")
        ok("a new computer version gets a 10-character teacher code", len(tc.replace("-", "")) == 10 and any(ch.isalpha() for ch in tc + "A"), tc)
        await pg.fill("#stuTCode", "123456"); await pg.click("#stuGo"); await pg.wait_for_timeout(400)
        ok("a 6-digit teacher code is refused, with a reason", "10 letters or digits" in (await pg.text_content("#toast") or "") and await pg.is_visible("#stuForm"), await pg.text_content("#toast"))
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
