"""Multiple-choice options with maths in the answers PDF: the chosen option (blue) and, with the answer key, the right
one (red) used to print as "[LaTeX error: {\\color{#1F4FB8}64^\\circ}]". Needs the website on 127.0.0.1:8765."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
from pypdf import PdfReader
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
SETUP = r"""() => { S.items.push(
  { id: "mm1", type: "q", text: "Two angles of a triangle are $52^\\circ$ and $64^\\circ$. The third angle is:", marks: "1", lines: "", mcq: "single", optCols: "4",
    options: ["$54^\\circ$", "$64^\\circ$", "$74^\\circ$", "$116^\\circ$"], correct: [1] },
  { id: "mm2", type: "q", text: "The solutions of $x^2 + x - 12 = 0$ are:", marks: "1", lines: "", mcq: "single", optCols: "2",
    options: ["$-3$ and $4$", "$3$ and $4$", "$-3$ and $-4$", "$3$ and $-4$"], correct: [3] }); saveLocal(); }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="MATH-2345", tcode="TCHR-7531-K2M", setup=SETUP)
        f = os.path.join(OUT, "mcqmath_exam.html"); await d.save_as(f)
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Ana Angle"); await sp.fill("#stCode", "MATH-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#q-mm1")
        await sp.wait_for_timeout(3500)
        await sp.click("#q-mm1 .opt >> nth=1"); await sp.click("#q-mm2 .opt >> nth=3")
        await sp.click("#bEnd"); await sp.wait_for_timeout(200)
        async with sp.expect_download(timeout=60000) as dl: await sp.fill("#endCode", "TCHR-7531-K2M"); await sp.click("#endGo")
        a = await dl.value; af = os.path.join(OUT, a.suggested_filename); await a.save_as(af); await sc.close()
        for key in [False, True]:
            async with pg.expect_file_chooser() as fc: await pg.evaluate("pickAnswers()")
            await (await fc.value).set_files(af); await pg.wait_for_selector("[data-anspdf]"); await pg.wait_for_timeout(500)
            if await pg.is_checked("#ansKey") != key: await pg.click("#ansKey")
            async with pg.expect_download(timeout=120000) as dl: await pg.click("[data-anspdf]")
            pf = os.path.join(OUT, f"mcqmath_{key}.pdf"); await (await dl.value).save_as(pf)
            txt = " ".join((x.extract_text() or "") for x in PdfReader(pf).pages)
            ok(f"answers PDF{' with the key' if key else ''}: no LaTeX error in the multiple-choice options", "LaTeX error" not in txt and "color{" not in txt, txt[txt.find("LaTeX"):][:120])
            ok(f"…the chosen options are marked", txt.count("◀") >= 2 or txt.count("◀") >= 2 or "B." in txt)
            await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
