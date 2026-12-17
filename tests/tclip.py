"""✂ Cut, copy and paste buttons in the computer version: they work inside the test only (BEE's own clipboard),
from an answer or from the question paper into an answer; the answer is saved; the teacher can switch them off.
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
SEL = """(el, [a, b]) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, pos = 0, r = document.createRange(), sa = null;
  while((n = w.nextNode())){ const L = n.data.length; if(sa === null && a <= pos + L){ r.setStart(n, a - pos); sa = 1; } if(b <= pos + L){ r.setEnd(n, b - pos); break; } pos += L; }
  if(sa === null){ r.selectNodeContents(el); r.collapse(false); } el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }"""
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="CLIP-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "clip_exam.html"); await d.save_as(f)
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); openStudentDialog()"); await pg.wait_for_timeout(300)
        ok("the Computer version window offers the option, on by default", await pg.is_checked("#stuClip"))
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Lit Student"); await sp.fill("#stCode", "CLIP-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt"); await sp.wait_for_timeout(500)
        ok("the student sees ✂ Cut, ⧉ Copy and 📋 Paste (Paste waits until something is copied)", all([await sp.is_visible(s) for s in ("#bCut", "#bCopy", "#bPaste")]) and await sp.is_disabled("#bPaste"))
        t = sp.locator("#paper .rt")
        await t.nth(0).click(); await sp.keyboard.type("The quick brown fox")
        await t.nth(0).evaluate(SEL, [4, 10])
        await sp.click("#bCut"); await sp.wait_for_timeout(200)
        ok("✂ Cut takes the selected words out of the answer", await t.nth(0).inner_text() == "The brown fox", await t.nth(0).inner_text())
        await t.nth(1).click(); await sp.keyboard.type("A dog"); await t.nth(1).evaluate(SEL, [2, 2])
        await sp.click("#bPaste"); await sp.wait_for_timeout(200)
        ok("📋 Paste puts them where the cursor is, in another answer", await t.nth(1).inner_text() == "A quick dog", await t.nth(1).inner_text())
        await t.nth(1).evaluate(SEL, [2, 7]); await sp.click("#bCopy"); await t.nth(0).click(); await t.nth(0).evaluate(SEL, [99, 99]); await sp.click("#bPaste"); await sp.wait_for_timeout(200)
        ok("⧉ Copy leaves the answer as it was, and pastes elsewhere", await t.nth(1).inner_text() == "A quick dog" and await t.nth(0).inner_text() == "The brown foxquick", [await t.nth(0).inner_text(), await t.nth(1).inner_text()])
        # quoting the paper: select words in a question, copy, paste into an answer
        q = await sp.evaluate("""(() => { const el = [...document.querySelectorAll('#paper .rich')].find(e => e.textContent.trim().split(/\\s+/).length > 3); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim().length > 8 ? 1 : 2 }); const n = w.nextNode();
            const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 8); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return r.toString(); })()""")
        await sp.wait_for_timeout(150); await sp.click("#bCopy"); await t.nth(2).click(); await sp.click("#bPaste"); await sp.wait_for_timeout(200)
        ok("words selected in a question can be copied into an answer (to quote it)", await t.nth(2).inner_text() == q.strip(), [q, await t.nth(2).inner_text()])
        # the highlighter may clear the selection right away: Copy still has the words
        await sp.click("#bHigh") if await sp.is_visible("#bHigh") else None
        await sp.evaluate("""(() => { const el = [...document.querySelectorAll('#paper .rich')].filter(e => e.textContent.trim().split(/\\s+/).length > 3)[1]; const n = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim().length > 8 ? 1 : 2 }).nextNode();
            const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 6); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()""")
        await sp.wait_for_timeout(1200); await sp.click("#bCopy"); await sp.wait_for_timeout(100)
        ok("…even with the highlighter on (it clears the selection)", len(await sp.evaluate("CLIP.text")) >= 4, await sp.evaluate("CLIP.text"))
        saved = await sp.evaluate("JSON.stringify(ST.answers)")
        ok("the pasted words are saved with the answers", "A quick dog" in saved and q.strip() in saved)
        ok("the teacher sees that cut/copy/paste was used (once in the record)", await sp.evaluate("ST.log.filter(l => l.kind === 'used cut, copy and paste').length") == 1)
        ok("nothing went to the computer's clipboard (copy events stay blocked)", await sp.evaluate("(() => { let got = false; const h = e => { got = !e.defaultPrevented; }; document.addEventListener('copy', h); document.execCommand('copy'); document.removeEventListener('copy', h); return !got; })()"))
        await sc.close()
        # the teacher switches it off
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); openStudentDialog()"); await pg.wait_for_timeout(300)
        await pg.evaluate("stuTab('tools')"); await pg.uncheck("#stuClip"); await pg.fill("#stuCode", "CLOF-2345"); await pg.fill("#stuTCode", "TCHR-7531-K2M")
        from tstudent import export_student
        d2, _ = await export_student(pg); f2 = os.path.join(OUT, "clip_off.html"); await d2.save_as(f2)
        sc, sp, se2 = await student(b, f2)
        await sp.fill("#stName", "No Clip"); await sp.fill("#stCode", "CLOF-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt")
        ok("switched off: no cut, copy or paste buttons", not any([await sp.is_visible(s) for s in ("#bCut", "#bCopy", "#bPaste")]))
        await sc.close()
        ok("no script errors", not (e0 or se or se2), [e0, se, se2])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
