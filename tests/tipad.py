"""📱 Read aloud and the highlighter on an iPad.
Read aloud: iPad Safari silently drops speech started straight after stopping the old speech, and the first speech must
come from a tap — imitated by a fake voice with the same rules. Highlighter: words selected with a long press send no
"mouse up", and a tap on a word highlights it. #18: selected words get a bar with 🔊 Read aloud and 🖍 Highlight. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
# a voice with iPad Safari's rules: speak() within 100 ms of cancel() is dropped without a word; nothing is said
# until a first speak() has happened during a tap
IOS_TTS = """(() => { const f = { speaking: false, pending: false, paused: false, said: [], cut: 0, awake: false, inTap: false,
  speak(u){ if(!this.awake && !this.inTap) return; this.awake = true; if(Date.now() - this.cut < 100) return; this.said.push(u.text); if(u.text.trim()) this.speaking = true; },
  cancel(){ this.speaking = false; this.paused = false; this.cut = Date.now(); }, pause(){ this.paused = true; }, resume(){ this.paused = false; },
  getVoices(){ return []; }, addEventListener(){} };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: f });
  ["pointerdown", "touchstart"].forEach(ev => window.addEventListener(ev, () => { f.inTap = true; setTimeout(() => f.inTap = false, 0); }, true)); })()"""
async def open_test(b, f, **kw):
    ctx = await b.new_context(**kw); await ctx.add_init_script(IOS_TTS); sp = await ctx.new_page(); errs = []
    sp.on("pageerror", lambda e: errs.append(str(e)))
    await sp.goto("file://" + f); await sp.wait_for_timeout(1200)
    return ctx, sp, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="IPAD-2345", tcode="TCHR-7531-K2M")
        f = os.path.join(OUT, "ipad_exam.html"); await d.save_as(f); await c.close()
        IPAD = dict(viewport={"width": 1024, "height": 1366}, is_mobile=True, has_touch=True)
        ctx, sp, errs = await open_test(b, f, **IPAD)
        await sp.tap("#stName"); await sp.keyboard.type("Ipad Reader"); await sp.tap("#stCode"); await sp.keyboard.type("IPAD-2345"); await sp.tap("#stGo")
        await sp.wait_for_selector("#paper [data-say]"); await sp.wait_for_timeout(3500)
        await sp.tap("#paper [data-say] >> nth=0"); await sp.wait_for_timeout(500)
        said = await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")
        ok("iPad: tapping 🔊 reads the question aloud", len(said) >= 1, said)
        await sp.tap("#paper [data-say] >> nth=1"); await sp.wait_for_timeout(500)
        said2 = await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")
        ok("iPad: tapping another 🔊 while it reads switches to that question (not dropped)", len(said2) > len(said), [said, said2])
        await sp.evaluate("stopReading()")
        # highlighter: words selected with a long press (no mouse up)
        await sp.tap("#bHigh"); await sp.wait_for_timeout(300)
        await sp.evaluate("""(() => { const el = [...document.querySelectorAll('#paper .rich')].find(e => e.textContent.trim().split(/\\s+/).length > 3); const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
            const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, Math.min(8, t.textContent.length)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()""")
        await sp.wait_for_timeout(1300)
        bar = await sp.evaluate("""(() => { const b = document.getElementById('selBar'), r = getSelection().getRangeAt(0).getBoundingClientRect(), q = b.getBoundingClientRect();
            return { shown: !b.classList.contains('hidden'), below: b.classList.contains('down') && q.top >= r.bottom, read: !document.getElementById('sbRead').classList.contains('hidden'), high: !document.getElementById('sbHigh').classList.contains('hidden') }; })()""")
        ok("#18 iPad: when a long-press selection rests, the bar shows below the words (clear of the iPad's own menu) with 🔊 and 🖍", bar == {"shown": True, "below": True, "read": True, "high": True}, bar)
        ok("#18 …and nothing is highlighted until 🖍 is pressed", await sp.evaluate("document.querySelectorAll('#paper mark.hl').length") == 0)
        sel = await sp.evaluate("getSelection().toString().trim()")
        await sp.evaluate("speechSynthesis.said.length = 0"); await sp.tap("#sbRead"); await sp.wait_for_timeout(600)
        saidSel = await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")
        ok("#18 iPad: 🔊 Read aloud reads just the selected words", saidSel and saidSel[0].strip() == sel and len(saidSel) == 1, [sel, saidSel])
        await sp.evaluate("stopReading()")
        # select the same words again, then 🖍
        await sp.evaluate("""(() => { const el = [...document.querySelectorAll('#paper .rich')].find(e => e.textContent.trim().split(/\\s+/).length > 3); const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
            const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, Math.min(8, t.textContent.length)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()""")
        await sp.wait_for_timeout(1300); await sp.tap("#sbHigh"); await sp.wait_for_timeout(300)
        n1 = await sp.evaluate("document.querySelectorAll('#paper mark.hl').length")
        ok("iPad: 🖍 in the bar highlights the selected words, and the bar goes away", n1 >= 1 and await sp.evaluate("document.getElementById('selBar').classList.contains('hidden')"), n1)
        # a tap on a word highlights that word
        pos = await sp.evaluate("""(() => { const els = [...document.querySelectorAll('#paper .rich')].filter(e => !e.querySelector('mark.hl') && e.textContent.trim().split(/\\s+/).length > 3); const el = els[1] || els[0];
            el.scrollIntoView({ block: 'center' }); const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim().length > 6 ? 1 : 2 }).nextNode(); const i = t.textContent.search(/\\S/);
            const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 2); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()""")
        await sp.mouse.move(0, 0); await sp.touchscreen.tap(pos[0], pos[1]); await sp.wait_for_timeout(400)
        n2 = await sp.evaluate("document.querySelectorAll('#paper mark.hl').length")
        word = await sp.evaluate("[...document.querySelectorAll('#paper mark.hl')].map(m => m.textContent).pop()")
        ok("iPad: a tap on a word highlights the whole word", n2 > n1 and word and " " not in word.strip() and len(word) > 1, [n1, n2, word])
        await sp.touchscreen.tap(pos[0], pos[1]); await sp.wait_for_timeout(400)
        ok("iPad: a tap on a highlight removes it", await sp.evaluate("document.querySelectorAll('#paper mark.hl').length") == n1)
        ok("highlights are kept with the answers", await sp.evaluate("Object.keys(ST.hl || {}).length") >= 1)
        await ctx.close()
        # a computer: selecting with the mouse still works, and nothing is highlighted while the button is still down
        ctx, sp, errs2 = await open_test(b, f, viewport={"width": 1366, "height": 860})
        await sp.click("#stName"); await sp.keyboard.type("Mouse User"); await sp.click("#stCode"); await sp.keyboard.type("IPAD-2345"); await sp.click("#stGo")
        await sp.wait_for_selector("#paper [data-say]"); await sp.wait_for_timeout(3500)
        await sp.click("#paper [data-say] >> nth=0"); await sp.wait_for_timeout(400)
        ok("computer: 🔊 reads aloud too", len(await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")) >= 1)
        await sp.evaluate("stopReading()"); await sp.click("#bHigh")
        box = await sp.evaluate("""(() => { const el = [...document.querySelectorAll('#paper .rich')].find(e => e.textContent.trim().split(/\\s+/).length > 4); const b = el.getBoundingClientRect(); return [b.left + 4, b.top + 10, b.left + Math.min(b.width - 4, 160)]; })()""")
        await sp.mouse.move(box[0], box[1]); await sp.mouse.down(); await sp.mouse.move(box[2], box[1], steps=5); await sp.wait_for_timeout(1200)
        during = await sp.evaluate("document.querySelectorAll('#paper mark.hl').length")
        barDuring = await sp.evaluate("!document.getElementById('selBar').classList.contains('hidden')")
        await sp.mouse.up(); await sp.wait_for_timeout(300)
        barAfter = await sp.evaluate("(() => { const b = document.getElementById('selBar'); return !b.classList.contains('hidden') && b.classList.contains('up'); })()")
        ok("#18 computer: no bar and no highlight while the mouse button is down; the bar shows above the words when let go", during == 0 and not barDuring and barAfter, [during, barDuring, barAfter])
        sel = await sp.evaluate("getSelection().toString().trim()")
        await sp.evaluate("speechSynthesis.said.length = 0"); await sp.click("#sbRead"); await sp.wait_for_timeout(600)
        saidSel = await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")
        lab = await sp.evaluate("document.getElementById('ttsLab').textContent")
        ok("#18 computer: 🔊 Read aloud reads only the selected words, in the reading bar", saidSel and " ".join(saidSel).split() == sel.split() and "Selected" in lab, [sel, saidSel, lab])
        await sp.wait_for_timeout(800)
        ok("#18 …and stops at their end (even with Keep reading)", len(await sp.evaluate("speechSynthesis.said.filter(t => t.trim())")) == len(saidSel))
        await sp.evaluate("stopReading()")
        ok("#18 the bar stays after 🔊, so the same words can be highlighted next", await sp.is_visible("#sbHigh"))
        await sp.click("#sbHigh"); await sp.wait_for_timeout(300)
        after = await sp.evaluate("document.querySelectorAll('#paper mark.hl').length")
        ok("computer: 🖍 in the bar highlights the selected words", after >= 1, after)
        ok("no script errors", not (e0 or errs or errs2), [e0, errs, errs2])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
