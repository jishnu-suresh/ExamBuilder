"""✏️ Drawings are saved apart from the rest (a save every 3 s stays small), come back after reopening the test
and from a backup on another computer, and reach the teacher as pictures (without the strokes behind them).
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
P = lambda n: os.path.join(OUT, n)
DRAW = "() => { $('#stuDraw').checked = true; $('#stuDraw').dispatchEvent(new Event('change', {bubbles:true})); }"
async def draw(sp, q):
    await sp.click(f"#paper .q >> nth={q} >> [data-add=draw]"); await sp.wait_for_timeout(400)
    cv = sp.locator(".pad canvas"); bb = await cv.bounding_box()
    await sp.mouse.move(bb["x"] + 50, bb["y"] + 50); await sp.mouse.down(); await sp.mouse.move(bb["x"] + 300, bb["y"] + 200, steps=10); await sp.mouse.up()
    await sp.click(".pad [data-done]"); await sp.wait_for_timeout(300)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="DRAW-2345", tcode="TCHR-7531-K2M", setup=DRAW)
        f = P("drawsave_exam.html"); await d.save_as(f)
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Ada Draw"); await sp.fill("#stCode", "DRAW-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#paper .rt")
        await draw(sp, 0); await draw(sp, 1)
        await sp.evaluate("changed(); saveNow()"); await sp.wait_for_timeout(1200)
        info = await sp.evaluate("""(async () => { const run = await DB.get(RUN()), pics = await DB.get(PICS_K()); const st = await BC.unlock(CK, run.box);
            const blocks = []; for (const A of Object.values(st.answers)) for (const ar of Object.values(A.areas || {})) for (const x of ar) if (x.t === 'draw') blocks.push(x);
            return { boxKB: Math.round(JSON.stringify(run.box).length / 1024), pics: Object.keys(pics || {}).length, inBox: blocks.map(x => [!!x.pid, !!x.png, (x.ops || []).length]) }; })()""")
        ok("the save keeps the pictures apart: two pictures stored, none inside the 3-second save", info["pics"] == 2 and all(x[0] and not x[1] for x in info["inBox"] if x[2] > 0) and sum(x[2] > 0 for x in info["inBox"]) == 2, info)
        # saves that don't change a drawing don't lock the pictures again
        n = await sp.evaluate("(async () => { let n = 0; const o = BC.lock; BC.lock = async (k, v) => { if (typeof v === 'string') n++; return o(k, v); }; for (let i = 0; i < 3; i++){ changed(); await saveNow(); } BC.lock = o; return n; })()")
        ok("…and saves that don't change a drawing don't redo them", n == 0, n)
        backup = await sp.evaluate("(async () => { const run = await DB.get(RUN()); return JSON.stringify({ bee: 'backup', v: 1, examId: EXAM.examId, name: ST.name, savedAt: Date.now(), box: run.box, pics: PICS }); })()")
        open(P("drawsave.bee-backup"), "w").write(backup)
        # reopen on the same computer
        sp2 = await sc.new_page(); await sp.close()
        await sp2.goto("file://" + f); await sp2.wait_for_timeout(1300)
        await sp2.fill("#stCode", "DRAW-2345"); await sp2.click("#stGo"); await sp2.wait_for_selector("#paper .rt"); await sp2.wait_for_timeout(500)
        imgs = await sp2.evaluate("[...document.querySelectorAll('#paper img')].filter(i => i.src.startsWith('data:image/png') && !i.dataset.bg).length")
        ok("reopened on the same computer: both drawings are back", imgs >= 2, imgs)
        # change one drawing: only it is stored again
        await sp2.click("#paper .q >> nth=0 >> img >> nth=0"); await sp2.wait_for_timeout(400)
        cv = sp2.locator(".pad canvas"); bb = await cv.bounding_box()
        await sp2.mouse.move(bb["x"] + 400, bb["y"] + 100); await sp2.mouse.down(); await sp2.mouse.move(bb["x"] + 500, bb["y"] + 300, steps=6); await sp2.mouse.up()
        await sp2.click(".pad [data-done]"); await sp2.wait_for_timeout(200)
        n2 = await sp2.evaluate("(async () => { let n = 0; const o = BC.lock; BC.lock = async (k, v) => { if (typeof v === 'string') n++; return o(k, v); }; changed(); await saveNow(); BC.lock = o; return [n, Object.keys(PICS).length]; })()")
        ok("a changed drawing: only that picture is stored again (the old one is dropped)", n2 == [1, 2], n2)
        # another computer: carry on from the backup
        c2 = await b.new_context(viewport={"width": 1280, "height": 860}); s3 = await c2.new_page(); e3 = []; s3.on("pageerror", lambda e: e3.append(str(e)))
        await s3.goto("file://" + f); await s3.wait_for_timeout(1300)
        await s3.click("#stTeach summary")
        async with s3.expect_file_chooser() as fc: await s3.click("#stBackup")
        await (await fc.value).set_files(P("drawsave.bee-backup")); await s3.wait_for_timeout(400)
        await s3.fill("#stCode", "DRAW-2345"); await s3.click("#stGo"); await s3.wait_for_selector("#paper .rt"); await s3.wait_for_timeout(500)
        imgs3 = await s3.evaluate("[...document.querySelectorAll('#paper img')].filter(i => i.src.startsWith('data:image/png') && !i.dataset.bg).length")
        kept3 = await s3.evaluate("DB.get(PICS_K()).then(p => Object.keys(p || {}).length)")
        ok("another computer, from the backup: both drawings are back, and kept on that computer too", imgs3 >= 2 and kept3 == 2, [imgs3, kept3, e3])
        # the answers file: pictures, no strokes
        await sp2.click("#bEnd"); await sp2.wait_for_timeout(300)
        async with sp2.expect_download(timeout=60000) as dl: await sp2.fill("#endCode", "TCHR-7531-K2M"); await sp2.click("#endGo")
        af = P("drawsave.bee-answers"); await (await dl.value).save_as(af)
        async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
        await (await fc.value).set_files(af); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(800)
        A = await pg.evaluate("(() => { const out = []; for (const a of Object.values(ANS[0].P.answers)) for (const ar of Object.values(a.areas || {})) for (const x of ar) if (x.t === 'draw' && x.png) out.push([!!x.png, 'ops' in x, 'pid' in x]); return out; })()")
        ok("the teacher gets the pictures, without the strokes", len(A) == 2 and all(x == [True, False, False] for x in A), A)
        async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
        pf = P("drawsave.pdf"); await (await dl.value).save_as(pf)
        ok("…and the answers PDF is made", open(pf, "rb").read(4) == b"%PDF")
        ok("no script errors", not errs and not se, [errs, se])
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
