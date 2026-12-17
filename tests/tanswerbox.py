"""✍️ The formatted answer box (bold, italic, underline, undo/redo, cut/copy/paste inside the test), ⏰ the opening time,
and 🔒 only the teacher can end the test early. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT, chrome
from tstudent import make_student_file, student, export_student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
P = lambda n: os.path.join(OUT, "ab_" + n)
res = []
SEL = """(el, [a, b]) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, pos = 0, r = document.createRange(), sa = null;
  while((n = w.nextNode())){ const L = n.data.length; if(sa === null && a <= pos + L){ r.setStart(n, a - pos); sa = 1; } if(b <= pos + L){ r.setEnd(n, b - pos); break; } pos += L; }
  if(sa === null){ r.selectNodeContents(el); r.collapse(false); } el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }"""
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**chrome())
        # the teacher: opening time in 10 minutes
        opens = time.strftime("%Y-%m-%dT%H:%M", time.localtime(time.time() + 600))
        c, pg, e0, d = await make_student_file(b, code="OPEN-2345", tcode="TCHR-7531-K2M", setup=f"$('#stuOpen').value = '{opens}'")
        f = P("exam.html"); await d.save_as(f)
        ok("the opening time is remembered for the exam", await pg.evaluate("S.d.stuOpen") == opens, await pg.evaluate("S.d.stuOpen"))
        sc, sp, se = await student(b, f)
        ok("the start screen says when the test opens", "opens on" in (await sp.inner_text("#stOpenWait")) and await sp.is_visible("#stOpenWait"), await sp.inner_text("#stOpenWait"))
        await sp.fill("#stName", "Ana Ruiz"); await sp.fill("#stCode", "OPEN-2345"); await sp.click("#stGo"); await sp.wait_for_timeout(500)
        ok("before the time, Start refuses and offers the teacher code", "not time yet" in (await sp.inner_text("#stErr")) and await sp.is_visible("#stEarlyRow"), await sp.inner_text("#stErr"))
        await sp.fill("#stEarlyCode", "WRONG-1111"); await sp.click("#stEarlyGo"); await sp.wait_for_timeout(1500)
        ok("a wrong teacher code doesn't open it early", "not the teacher code" in await sp.inner_text("#stErr"))
        await sp.fill("#stEarlyCode", "TCHR-7531-K2M"); await sp.click("#stEarlyGo"); await sp.wait_for_timeout(1800)
        await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt", timeout=30000); await sp.wait_for_timeout(600)
        ok("the teacher code starts it early, and the record says so", await sp.evaluate("ST.log.some(l => /started early/.test(l.kind))"))
        # ✍️ formatting
        ed = sp.locator("#paper .rt").first
        ok("each written answer has the toolbar: B I U, undo, redo, cut, copy, paste", await sp.locator("#paper .rt-bar").first.locator("button").count() == 8)
        await ed.click(); await sp.keyboard.type("Plants need light")
        await ed.evaluate(SEL, [0, 6])
        bar = sp.locator("#paper .rt-bar").first
        await bar.locator('[data-rt="bold"]').click(); await sp.wait_for_timeout(150)
        await ed.evaluate(SEL, [12, 17])
        await bar.locator('[data-rt="italic"]').click(); await bar.locator('[data-rt="underline"]').click(); await sp.wait_for_timeout(150)
        A = await sp.evaluate("(() => { const a = Object.values(ST.answers).find(a => a.areas && Object.values(a.areas).some(bl => bl.some(b => b.t === 'text' && b.v))); return Object.values(a.areas).flat().find(b => b.t === 'text' && b.v); })()")
        ok("bold, italic and underline are saved with the answer (plain text kept too)", A["v"] == "Plants need light" and A.get("r") and A["r"][0][0] == {"s": "Plants", "b": 1} and A["r"][0][-1].get("i") == 1 and A["r"][0][-1].get("u") == 1, A)
        await ed.evaluate(SEL, [99, 99]); await sp.keyboard.press("Enter"); await sp.keyboard.type("Second line")
        A = await sp.evaluate("(() => Object.values(ST.answers).map(a => Object.values(a.areas || {}).flat()).flat().find(b => b.t === 'text' && /Second/.test(b.v)))()")
        ok("Enter starts a new line in the saved answer", A and A["v"].split("\n")[-1] == "Second line", A and A["v"])
        await bar.locator('[data-rt="undo"]').click(); await sp.wait_for_timeout(150)
        u = await sp.evaluate("(() => Object.values(ST.answers).map(a => Object.values(a.areas || {}).flat()).flat().find(b => b.t === 'text' && /Plants/.test(b.v)).v)()")
        ok("↶ Undo takes back the last typing", "Second line" not in u, u)
        await bar.locator('[data-rt="redo"]').click(); await sp.wait_for_timeout(150)
        u = await sp.evaluate("(() => Object.values(ST.answers).map(a => Object.values(a.areas || {}).flat()).flat().find(b => b.t === 'text' && /Plants/.test(b.v)).v)()")
        ok("↷ Redo puts it back", "Second line" in u, u)
        # ✂ cut / 📋 paste into another answer, inside the test only
        await ed.evaluate(SEL, [17, 23])
        await bar.locator('[data-rt="cut"]').click(); await sp.wait_for_timeout(150)
        ed2 = sp.locator("#paper .rt").nth(1); await ed2.click(); await sp.keyboard.type("Its ")
        await sp.locator("#paper .rt-bar").nth(1).locator('[data-rt="paste"]').click(); await sp.wait_for_timeout(200)
        t2 = await ed2.inner_text(); t1 = await ed.inner_text()
        ok("✂ Cut takes words out, 📋 Paste puts them in another answer", "Second" in t2 and "Second" not in t1, [t1, t2])
        ok("nothing reached the computer's clipboard", await sp.evaluate("(() => { let got = false; const h = e => { got = !e.defaultPrevented; }; document.addEventListener('copy', h); document.execCommand('copy'); document.removeEventListener('copy', h); return !got; })()"))
        # accents still go into the formatted box
        if await sp.locator("[data-ch]").count():
            await ed2.evaluate(SEL, [999, 999]); await sp.evaluate("document.querySelector('[data-ch]').click()"); await sp.wait_for_timeout(150)
            ok("the accent buttons type into the formatted box", len(await ed2.inner_text()) > len(t2), [t2, await ed2.inner_text()])
        # 🔒 ending early
        await sp.click("#bEnd"); await sp.wait_for_timeout(300)
        ok("End the test: the window asks the student to check, Back is the main button", await sp.is_visible("#endBack") and "Only your teacher can end the test" in await sp.inner_text("#mEnd"))
        await sp.click("#endGo"); await sp.wait_for_timeout(300)
        ok("without the teacher code, the test doesn't end", not await sp.evaluate("!!ST.endedAt") and "Ask your teacher" in await sp.inner_text("#endErr"))
        await sp.fill("#endCode", "NOPE-0000"); await sp.click("#endGo"); await sp.wait_for_timeout(1500)
        ok("a wrong code doesn't end it either", not await sp.evaluate("!!ST.endedAt") and "not the teacher code" in await sp.inner_text("#endErr"))
        await sp.fill("#endCode", "TCHR-7531-K2M")
        async with sp.expect_download(timeout=60000) as dl: await sp.click("#endGo")
        a1 = await dl.value; await a1.save_as(P("ana.bee-answers"))
        ok("the teacher code ends it (by the teacher, in the record)", await sp.evaluate("ST.endedBy") == "teacher" and await sp.evaluate("ST.log.some(l => /ended early by the teacher/.test(l.kind))"))
        await sc.close()
        # the teacher's answers PDF shows the formatting
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(P("ana.bee-answers")); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(2000)
        async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
        pdf = await dl.value; await pdf.save_as(P("ana.pdf")); raw = open(P("ana.pdf"), "rb").read()
        ok("the answers PDF is made with the formatted answer", raw[:4] == b"%PDF" and len(raw) > 5000)
        txt = await pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const pdf = await pdfjsLib.getDocument({ data: bytes }).promise; let fonts = new Set(), text = '';
          for(let i = 1; i <= pdf.numPages; i++){ const pgx = await pdf.getPage(i), tc = await pgx.getTextContent(); tc.items.forEach(it => { text += it.str + ' '; if(/Plants|light/.test(it.str)) fonts.add(tc.styles[it.fontName].fontFamily + '|' + it.fontName); }); } return { text, fonts: [...fonts] }; }""", __import__("base64").b64encode(raw).decode())
        ok("…with the answer's words in it, in more than one style (bold/italic)", "Plants" in txt["text"] and len(txt["fonts"]) >= 2, txt["fonts"])
        ok("no script errors", not (e0 or se), [e0, se])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
