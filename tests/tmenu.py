"""The menu bar (File · Edit · Insert · Print · Students · View · Help), the toolbar under it, keyboard shortcuts
(Ctrl+Alt+letter, ⌘/Ctrl + O and P) and the ＋ between cards. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import bee_ready
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
WEB = "http://127.0.0.1:8765/"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(accept_downloads=True, viewport={"width": 1440, "height": 900}); pg = await ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(WEB); await bee_ready(pg)
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        await pg.evaluate("""() => { S.items = [{ id: "A", type: "section", text: "Part A" }, { id: "a1", type: "q", text: "Explain osmosis.", marks: "2", lines: "3" }]; render(); }""")
        n = lambda: pg.evaluate("S.items.length")
        names = await pg.evaluate("[...document.querySelectorAll('#menuBar details.mb > summary')].map(s => s.textContent.trim())")
        ok("menu bar: File · Edit · Insert · Print · Test on computer · View · Help", names == ["File", "Edit", "Insert", "Print", "Test on computer", "View", "Help"], names)
        ok("⬇ Download is still its own button, next to the menus", await pg.is_visible("#dlMenuBtn"))
        kb = await pg.evaluate("[...document.querySelectorAll('#menuBar .mb-kbd')].map(k => k.textContent)")
        ok("menu items show their shortcuts (Ctrl+Alt+Q, Ctrl+P…)", "Ctrl+Alt+Q" in kb and "Ctrl+P" in kb and "Ctrl+O" in kb and len(kb) >= 15, kb)
        # Insert › Question, from the menu
        await pg.click("#menuBar details.mb:nth-of-type(3) summary"); await pg.click('#menuBar [data-cmd="addq"]'); await pg.wait_for_timeout(300)
        ok("Insert › Question adds a question, and the menu closes", await n() == 3 and await pg.evaluate("S.items[2].type") == "q" and not await pg.evaluate("document.querySelector('#menuBar details.mb:nth-of-type(3)').open"))
        # while one menu is open, pointing at another opens that one
        await pg.click("#menuBar details.mb:nth-of-type(1) summary")
        await pg.hover("#menuBar details.mb:nth-of-type(2) summary"); await pg.wait_for_timeout(200)
        op = await pg.evaluate("[...document.querySelectorAll('#menuBar details.mb')].map(d => d.open)")
        ok("pointing at Edit while File is open switches menus (one open at a time)", op == [False, True, False, False, False, False, False], op)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100)
        ok("Escape closes the menu", not any(await pg.evaluate("[...document.querySelectorAll('#menuBar details.mb')].map(d => d.open)")))
        # File menu keeps BEE's own buttons (#btnOpen…), so the old ways still work
        ok("File menu holds New, Open, Save as, Earlier versions", await pg.evaluate("['btnNew','btnOpen','btnSave','btnHistory'].every(id => document.querySelector('#fileMenu #' + id))"))
        # shortcuts
        await pg.click('.card[data-id="a1"] textarea'); await pg.keyboard.press("Control+Alt+KeyM"); await pg.wait_for_timeout(300)
        ok("Ctrl+Alt+M (even while typing) adds a multiple-choice question", await n() == 4 and await pg.evaluate("S.items[3].mcq") == "single")
        await pg.keyboard.press("Control+Alt+KeyP"); await pg.wait_for_timeout(300)
        ok("Ctrl+Alt+P adds a part", await pg.evaluate("S.items[S.items.length - 1].type") == "section")
        k0 = await pg.evaluate("document.getElementById('pvKey').checked")
        await pg.keyboard.press("Control+Alt+KeyK"); await pg.wait_for_timeout(300)
        k1 = await pg.evaluate("[document.getElementById('pvKey').checked, !!document.querySelector('#toolBar [data-cmd=keyview]'), document.querySelector('.keytog').textContent.trim()]")
        ok("Ctrl+Alt+K ticks 'Answer key' in the preview (the only key switch: no 🔑 in the toolbar)", k1 == [not k0, False, "Answer key"], (k0, k1))
        await pg.keyboard.press("Control+Alt+KeyK")
        async with pg.expect_download() as d:
            await pg.keyboard.press("Control+KeyP")
        ok("Ctrl+P downloads the full exam PDF (instead of printing the web page)", (await d.value).suggested_filename.endswith(".pdf"), (await d.value).suggested_filename)
        await pg.keyboard.press("Control+Alt+Slash"); await pg.wait_for_timeout(300)
        rows = await pg.evaluate("document.querySelectorAll('#kbdModal.open .kbd-table tr').length")
        ok("Ctrl+Alt+/ (Help › Keyboard shortcuts) lists the shortcuts", rows >= 15, rows)
        await pg.keyboard.press("Escape")
        # toolbar: B makes the selected words bold, in the card being written in
        await pg.evaluate("""() => { const t = document.querySelector('.card[data-id="a1"] textarea'); t.focus(); t.setSelectionRange(8, 15); t.dispatchEvent(new Event('select')); document.dispatchEvent(new Event('selectionchange')); }""")
        await pg.wait_for_timeout(200); await pg.click('#toolBar [data-tbfmt="b"]'); await pg.wait_for_timeout(300)
        t = await pg.evaluate("S.items.find(i => i.id === 'a1').text")
        ok("toolbar B makes the selected words bold", t == "Explain **osmosis**.", t)
        ok("toolbar: Paste from AI, Add photos and ＋ Question are buttons at the top", all([await pg.is_visible("#toolBar #tilePaste"), await pg.is_visible("#toolBar #tilePhoto"), await pg.is_visible('#toolBar [data-cmd="addq"]')]))
        await pg.click("#toolBar #tilePaste"); await pg.wait_for_timeout(300)
        ok("toolbar 🤖 Paste from AI opens the paste window", await pg.evaluate("document.getElementById('pasteModal').classList.contains('open')"))
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        # ＋ between cards: visible, a click opens it, and it can add a sub-heading there
        g = await pg.query_selector('.ins-gap[data-after="A"] .ins-gap-plus')
        ok("the ＋ between cards can be seen without hovering", g and await g.is_visible() and float(await g.evaluate("e => getComputedStyle(e).opacity")) > .5)
        await pg.evaluate("""() => document.querySelector('.ins-gap[data-after="A"] .ins-gap-plus').click()""")
        ok("clicking ＋ (touch screens) opens the choices", await pg.evaluate("""document.querySelector('.ins-gap[data-after="A"]').classList.contains('open')"""))
        await pg.evaluate("""() => document.querySelector('.ins-gap[data-after="A"] [data-gap="sub"]').click()"""); await pg.wait_for_timeout(300)
        ok("…and ＋ Sub-heading goes right there (after Part A)", await pg.evaluate("[S.items[1].type, !!S.items[1].heading]") == ["note", True])
        # View › Show / hide the preview
        await pg.evaluate("""() => { document.querySelector('#menuBar [data-cmd="preview"]').click(); }"""); await pg.wait_for_timeout(300)
        off = await pg.evaluate("document.querySelector('main.grid').classList.contains('pv-off')")
        await pg.keyboard.press("Control+Alt+KeyD"); await pg.wait_for_timeout(300)
        on = not await pg.evaluate("document.querySelector('main.grid').classList.contains('pv-off')")
        ok("View › Show / hide the preview, and Ctrl+Alt+D brings it back", off and on, (off, on))
        # Basic mode hides the advanced menu items too
        await pg.keyboard.press("Control+Alt+KeyO"); await pg.wait_for_timeout(300)
        await pg.click("#menuBar details.mb:nth-of-type(4) summary")
        vis = await pg.evaluate("""[...document.querySelectorAll('#menuBar details.mb:nth-of-type(4) [data-cmd]')].filter(x => x.offsetParent).map(x => x.dataset.cmd)""")
        ok("Basic mode (Ctrl+Alt+O): Print shows only the everyday items", "dl-versions" not in vis and "dl-full" in vis and "dl-key" in vis, vis)
        await pg.keyboard.press("Escape"); await pg.keyboard.press("Control+Alt+KeyO")
        # narrow screens
        await pg.set_viewport_size({"width": 420, "height": 860}); await pg.wait_for_timeout(400)
        ok("phone width: menus, toolbar and Download all still on screen", all([await pg.is_visible("#menuBar"), await pg.is_visible("#tilePaste"), await pg.is_visible("#dlMenuBtn")]))
        # quick tooltips: name + shortcut, shown fast, the browser's own one switched off
        await pg.set_viewport_size({"width": 1440, "height": 900}); await pg.wait_for_timeout(300)
        await pg.hover('#toolBar [data-cmd="addq"]'); await pg.wait_for_timeout(450)
        tip = await pg.evaluate("(() => { const t = document.querySelector('.qtip'); return { on: t.classList.contains('on'), text: t.textContent, title: document.querySelector('#toolBar [data-cmd=addq]').getAttribute('title') }; })()")
        ok("pointing at ＋ Question shows a quick tip: 'Add a question  Ctrl+Alt+Q'", tip["on"] and tip["text"] == "Add a questionCtrl+Alt+Q" and tip["title"] is None, tip)
        await pg.hover('.card[data-id="a1"] [data-act="up"]'); await pg.wait_for_timeout(450)
        ok("card buttons get the quick tip too (↑)", await pg.evaluate("document.querySelector('.qtip').classList.contains('on') && document.querySelector('.qtip').textContent.length > 3"))
        help_ = await pg.evaluate("[...document.querySelectorAll('#menuBar details.mb:last-of-type .mb-item')].map(x => x.textContent.trim())")
        ok("Help holds 'For students': practice test and student guide; To library in File", any("Practice test" in x for x in help_) and any("Student guide" in x for x in help_)
           and await pg.evaluate("!!document.querySelector('#fileMenu [data-libshare]') && document.querySelector('#toolBar [data-libshare]').textContent.includes('To library')"), help_)
        # ⇅ Arrange in the toolbar
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        await pg.click('#toolBar [data-cmd="arrange"]'); await pg.wait_for_timeout(400)
        ok("toolbar ⇅ (after 📈) opens Arrange", await pg.evaluate("!!document.querySelector('.modal.open')") and await pg.evaluate("(() => { const b = [...document.querySelectorAll('#toolBar .tb-btn')]; return b.findIndex(x => x.dataset.cmd === 'arrange') === b.findIndex(x => x.dataset.cmd === 'graph') + 1; })()"))
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        # clicking into a question scrolls the preview to it (the reverse of clicking the PDF)
        await pg.evaluate("""() => { S.items = []; for(let i = 1; i <= 40; i++) S.items.push({ id: "z" + i, type: "q", text: "Question number " + i + " about something.", marks: "2", lines: "6" }); render(); setFold("detPanel", true, true); setFold("rbPanel", true, true); changed(); }""")
        await pg.wait_for_function("pvMap.regions.some(r => r.id === 'z35') && document.querySelectorAll('#pv canvas[data-page]').length >= 4", timeout=30000)
        await pg.wait_for_timeout(800)
        page = await pg.evaluate("pvMap.regions.find(r => r.id === 'z35').p")
        s0 = await pg.evaluate("document.getElementById('pv').scrollTop")
        await pg.click('.card[data-id="z35"] textarea'); await pg.wait_for_timeout(800)
        typing = await pg.evaluate("document.getElementById('pv').scrollTop")
        ok("clicking into the text doesn't move the preview", abs(typing - s0) < 5, (s0, typing))
        await pg.click('.card[data-id="z35"] > .badge'); await pg.wait_for_timeout(1300)
        r = await pg.evaluate("""(p) => { const pv = document.getElementById('pv'), c = pv.querySelector(`canvas[data-page="${p}"]`), cr = c.getBoundingClientRect(), pr = pv.getBoundingClientRect(),
            b = pv.querySelector('.pv-here').getBoundingClientRect();
            return { top: pv.scrollTop, pageOnScreen: cr.bottom > pr.top + 40 && cr.top < pr.bottom - 40, boxOnScreen: b.top >= pr.top - 2 && b.bottom <= pr.bottom + 2 && b.height > 10, boxOnPage: b.top >= cr.top - 4 && b.bottom <= cr.bottom + 8 }; }""", page)
        ok(f"clicking question 35's number badge scrolls the preview to page {page} and outlines it", r["top"] > s0 + 200 and r["pageOnScreen"] and r["boxOnScreen"] and r["boxOnPage"], (s0, r))
        await pg.click('.card[data-id="z2"] > .badge'); await pg.wait_for_timeout(1300)
        r2 = await pg.evaluate("document.getElementById('pv').scrollTop")
        ok("…and question 2's badge goes back up", r2 < r["top"] - 200, (r2, r["top"]))
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
