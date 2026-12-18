"""⏱ Timed sections (AP-style): the next part stays hidden until the current one is handed in, no going back, a break
in between; ✕ cross out options; 📝 private notes. Needs the website on 127.0.0.1:8765."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
LEFT = "(ms => { ST.extraMin = (ST.extraMin || 0) + (ms - leftMs()) / 60000; tick(); })"
# Part I 10 min + Part II (with it) → break 2 min; Part III 15 + Part IV (with it); Part V 5 min. Extra time +25%.
SETUP = """(() => { $('#stuSecOn').checked = true; $('#stuSecOn').dispatchEvent(new Event('change'));
  const P = S.items.filter(x => x.type === 'section'), set = (sel, v) => { const i = $(sel); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
  set(`[data-secmin="${P[0].id}"]`, 10); set(`[data-secbrk="${P[1].id}"]`, 2); set(`[data-secmin="${P[2].id}"]`, 15); set(`[data-secmin="${P[4].id}"]`, 5); })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, e0, d = await make_student_file(b, code="SECT-2345", tcode="TCHR-7531-K2M", setup=SETUP)
        ok("teacher: the total time is the sum of the sections (30 min)", await pg.input_value("#stuMin") == "30" and await pg.is_disabled("#stuMin"))
        f = os.path.join(OUT, "sec_exam.html"); await d.save_as(f)
        X = await pg.evaluate("lastExport.sections.map(s => [s.min, s.breakMin])")
        ok("…three sections with extra time: 13, 19, 6 min; a 2-min break after the first", X == [[13, 2], [19, 0], [6, 0]], X)
        await c.close()
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Sana"); await sp.fill("#stCode", "SECT-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .q"); await sp.wait_for_timeout(2500)
        txt = await sp.inner_text("#paper")
        ok("Section 1: the header says 'Section 1 of 3'", "Section 1 of 3" in await sp.inner_text("#bSec"))
        ok("…Parts I and II are on screen; Parts III–V are not there at all", "Quick answers" in txt and "Multiple choice" in txt and "Biology" not in txt and "Physics" not in txt and await sp.evaluate("!document.querySelector('#paper').innerHTML.includes('Part III')"), txt[:600])
        ok("…the clock shows this section's time (13 min)", 12 * 60 <= await sp.evaluate("leftMs() / 1000") <= 13 * 60)
        # ✕ cross out
        opt = sp.locator("#paper .opt").first; qid = await sp.locator("#paper [data-choice]").first.get_attribute("data-choice")
        await opt.locator("[data-choice]").check(force=True); await sp.wait_for_timeout(200)
        await opt.locator(".xout").click(); await sp.wait_for_timeout(200)
        ok("✕ crosses out an option (greyed, struck through)", await opt.evaluate("e => e.classList.contains('xed')") and await sp.evaluate(f"ST.xout['{qid}'].length") == 1)
        ok("…crossing out the chosen option un-chooses it", await sp.evaluate(f"(ST.answers['{qid}'].choice || []).length") == 0)
        await opt.locator(".xout").click(); await sp.wait_for_timeout(200)
        ok("…↺ brings it back", not await opt.evaluate("e => e.classList.contains('xed')"))
        await opt.locator(".xout").click(); await sp.wait_for_timeout(200)
        await opt.scroll_into_view_if_needed(); await sp.screenshot(path="/tmp/sec_x.png")
        # 📝 notes (the view settings are applied first, as when a student changes the text size: the closed note box must not be squashed)
        await sp.evaluate("applyPrefs()")
        q1 = sp.locator("#paper .q").first; await q1.locator("[data-note]").click(); await sp.wait_for_timeout(200)
        await q1.locator("[data-qnote]").fill("check units!"); await sp.wait_for_timeout(300)
        ok("📝 a note opens under the question and is kept", await q1.locator(".qnote").is_visible() and await sp.evaluate("Object.values(ST.notes)[0]") == "check units!")
        h = await q1.locator("[data-qnote]").evaluate("t => t.getBoundingClientRect().height")
        ok("📝 the note box keeps its height (was squashed to a sliver by the view settings)", h > 40, h)
        # finish section 1
        await sp.click("#bEnd"); await sp.wait_for_timeout(300)
        ok("'Finish section ✓': no teacher code needed, it warns there's no going back", await sp.is_visible("#endSecGo") and await sp.is_hidden("#endGo") and await sp.is_hidden("#endCode") and "can't come back to Section 1" in await sp.inner_text("#mEnd"))
        await sp.screenshot(path="/tmp/sec_end.png"); await sp.click("#endSecGo"); await sp.wait_for_timeout(1500); await sp.screenshot(path="/tmp/sec_brk.png")
        ok("…then the break: paper covered, a 2-minute countdown", await sp.is_visible("#scrSecBreak") and (await sp.inner_text("#sbLeft")).startswith(("2:00", "1:5")), await sp.inner_text("#sbLeft"))
        await sp.click("#sbGo"); await sp.wait_for_timeout(1500); txt = await sp.inner_text("#paper")
        ok("Section 2 starts: Parts III–IV only; Parts I–II gone", "Section 2 of 3" in await sp.inner_text("#bSec") and "Biology" in txt and "Quick answers" not in txt, txt[:200])
        ok("…with its own time (19 min)", 18 * 60 <= await sp.evaluate("leftMs() / 1000") <= 19 * 60)
        # section 2 runs out: 30 s grace, then section 3 by itself (no break)
        await sp.evaluate(LEFT + "(-1000)"); await sp.wait_for_timeout(1300)
        ok("Section 2 time up: the 30-second bar", await sp.is_visible("#graceBar") and not await sp.evaluate("!!ST.endedAt"))
        await sp.evaluate("ST.graceAt -= 31000"); await sp.wait_for_timeout(1500); txt = await sp.inner_text("#paper")
        ok("…then Section 3 starts by itself (the test doesn't end)", "Section 3 of 3" in await sp.inner_text("#bSec") and "Physics" in txt and not await sp.evaluate("!!ST.endedAt") and await sp.is_hidden("#graceBar"))
        ok("…its clock: 6 min", 5 * 60 <= await sp.evaluate("leftMs() / 1000") <= 6 * 60)
        ok("last section: 'End the test' needs the teacher again", (await sp.inner_text("#bEnd")).strip() == "End the test")
        # reopen: still in section 3
        await sp.reload(); await sp.wait_for_timeout(1500); await sp.fill("#stCode", "SECT-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .q"); await sp.wait_for_timeout(1500)
        ok("reopened after a crash: still Section 3, earlier sections stay closed", "Section 3 of 3" in await sp.inner_text("#bSec") and "Quick answers" not in await sp.inner_text("#paper"))
        log = await sp.evaluate("ST.log.map(l => l.kind)")
        ok("the record: section 1 handed in, break, section 2 handed in (time up)", "section 1 handed in" in log and "section 2 handed in (time up)" in log and any(l.startswith("started the next section early") for l in log), log)
        await sp.click("#bEnd"); await sp.fill("#endCode", "TCHR-7531-K2M")
        async with sp.expect_download(timeout=60000) as dl: await sp.click("#endGo")
        ok("ending the last section saves the answers file", (await dl.value).suggested_filename.endswith(".bee-answers"))
        ok("no script errors", not se and not e0, (se, e0))
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
