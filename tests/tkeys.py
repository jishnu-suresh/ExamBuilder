"""⌨️ During the test students only type: Cmd / the Windows key / Ctrl + any key warn (beep, blocked) the first time
and lock the test when pressed again within 3 seconds; holding a key counts once;
Shift and Option/AltGr (capitals, symbols, accents) never do; copy, cut, paste and drop are off everywhere.
Needs the website served on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student, FAKE_TTS
from playwright.async_api import async_playwright

os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))

UNLOCK = "async () => { $('#lkCode').value = 'LOCK-2468'; await $('#lkGo').onclick(); }"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="KEYS-2345", tcode="LOCK-2468")
        f = os.path.join(OUT, "keys_exam.html"); await d.save_as(f); await c.close()
        sc, sp, serrs = await student(b, f)
        await sp.fill("#stName", "Leo"); await sp.fill("#stCode", "KEYS-2345"); await sp.click("#stGo"); await sp.wait_for_timeout(2500)
        ta = sp.locator("#paper textarea").first; await ta.click()
        await sp.keyboard.type("Hello World? (a+b)=2"); await sp.keyboard.press("Shift+A")
        await sp.keyboard.down("Alt"); await sp.keyboard.press("e"); await sp.keyboard.up("Alt")          # Option+E (accents on a Mac)
        await sp.keyboard.down("Control"); await sp.keyboard.down("Alt"); await sp.keyboard.press("2"); await sp.keyboard.up("Alt"); await sp.keyboard.up("Control")   # AltGr+2 on Windows
        await sp.wait_for_timeout(300)
        ok("typing with Shift, Option and AltGr never locks", not await sp.is_visible("#scrLock") and (await ta.input_value()).startswith("Hello World? (a+b)=2A"), await ta.input_value())
        W = "Cmd" if sys.platform == "darwin" else "the Windows key"
        cases = [("Meta", W), ("Meta+Space", W), ("Control+c", "Ctrl + C"), ("Control+v", "Ctrl + V"),
                 ("Control+z", "Ctrl + Z"), ("Control+t", "Ctrl + T"), ("Meta+Tab", W)]
        for keys, what in cases:
            await ta.click(); b0 = await sp.evaluate("beeps"); n0 = await sp.evaluate("ST.log.filter(l => l.kind === 'tried to leave with the keyboard').length")
            await sp.keyboard.press(keys); await sp.wait_for_timeout(250)
            warned = await sp.evaluate("beeps") > b0 and await sp.evaluate("ST.log.filter(l => l.kind === 'tried to leave with the keyboard').length") > n0
            ok(f"{keys} once → beep and a warning, no lock", warned and not await sp.is_visible("#scrLock") and "Press again" in (await sp.text_content("body")), warned)
            await sp.keyboard.press(keys); await sp.wait_for_timeout(250)
            locked = await sp.is_visible("#scrLock")
            last = await sp.evaluate("(ST.log.filter(l => l.kind === 'left').pop() || {}).how || ''")
            ok(f"{keys} again within 3 s → the test locks, recorded", locked and last == "pressed " + what + " twice within 3 seconds", [locked, last])
            await sp.evaluate(UNLOCK); await sp.wait_for_timeout(400)
            if await sp.is_visible("#scrLock"): ok(f"teacher code reopens it after {keys}", False); break
        # holding the key down counts once; after 3 quiet seconds it is only a warning again
        await ta.click(); await sp.keyboard.down("Meta"); await sp.keyboard.down("Meta"); await sp.keyboard.down("Meta"); await sp.keyboard.up("Meta")
        await sp.wait_for_timeout(250)
        ok("holding Cmd down (key repeat) is one press, no lock", not await sp.is_visible("#scrLock"))
        await sp.wait_for_timeout(3200); await sp.keyboard.press("Meta"); await sp.wait_for_timeout(250)
        ok("a press 3+ seconds later only warns again", not await sp.is_visible("#scrLock"))
        await sp.wait_for_timeout(3200)
        ok("the teacher code reopens the test each time", not await sp.is_visible("#scrLock"))
        # pasting, even into an answer, and copying out
        await ta.click()
        r = await sp.evaluate("""() => { const t = document.querySelector('#paper textarea'); const before = t.value;
          const dt = new DataTransfer(); dt.setData('text/plain', 'COPIED FROM THE WEB');
          const pe = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); t.dispatchEvent(pe);
          const ce = new ClipboardEvent('copy', { bubbles: true, cancelable: true }); t.dispatchEvent(ce);
          const de = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }); t.dispatchEvent(de);
          return [pe.defaultPrevented, ce.defaultPrevented, de.defaultPrevented, t.value === before]; }""")
        ok("paste, copy and drop are switched off, even inside an answer", r == [True, True, True, True], r)
        ok("the answer kept what was typed", (await ta.input_value()).startswith("Hello World"))
        # the lock screen itself: the teacher can type the code; extra presses don't pile up locks
        await sp.keyboard.press("Meta"); await sp.keyboard.press("Meta"); await sp.wait_for_timeout(200); await sp.keyboard.press("Meta"); await sp.wait_for_timeout(200); n = await sp.evaluate("ST.log.filter(l => l.kind === 'left').length")
        await sp.keyboard.press("Control+v"); await sp.wait_for_timeout(200)
        ok("while locked, more presses add nothing", await sp.evaluate("ST.log.filter(l => l.kind === 'left').length") == n)
        await sp.click("#lkCode"); await sp.keyboard.type("LOCK-2468"); await sp.click("#lkGo"); await sp.wait_for_timeout(500)
        ok("the teacher types the code on the lock screen and it opens", not await sp.is_visible("#scrLock"))
        ok("no errors", not serrs and not errs, (serrs + errs)[:3])
        # opened inside a locked-down preview (iPad Files, an app's attachment preview): no storage, no full screen
        pv = await b.new_page(viewport={"width": 1280, "height": 900})
        body = open(f, "rb").read()
        await pv.route("http://localhost:9/**", lambda r: r.fulfill(status=200, content_type="text/html", body=body if r.request.url.endswith("exam.html") else
            b'<iframe id="f" src="exam.html" sandbox="allow-scripts allow-forms allow-modals" style="width:1250px;height:860px;border:0"></iframe>'))
        await pv.goto("http://localhost:9/frame.html"); await pv.wait_for_timeout(2500)
        fr = await (await pv.query_selector("#f")).content_frame(); await fr.wait_for_selector("#stName", timeout=15000)
        ok("in a preview that can't save: a clear warning on the start screen", await fr.is_visible("#stPreview"))
        await fr.fill("#stName", "Mia"); await fr.fill("#stCode", "KEYS-2345"); await fr.click("#stGo"); await pv.wait_for_timeout(3000)
        ok("…the questions still appear (they used to stay blank)", await fr.evaluate("document.querySelectorAll('#paper .q').length") > 3)
        ok("…and the bar says the answers are NOT saved", "NOT saved" in await fr.text_content("#bSaved"), await fr.text_content("#bSaved"))
        await pv.close()
        await b.close()
    print(f"\n{sum(res)}/{len(res)} passed")
    sys.exit(0 if all(res) else 1)

if __name__ == "__main__": asyncio.run(main())
