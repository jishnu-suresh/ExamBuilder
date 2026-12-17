"""🐝 The practice test for students — its own page on the student link: take-a-test/practice/

   python3 build/practice.py        (after build/build.py; needs Playwright, as the tests do)

BEE makes the exam itself, exactly as a teacher would: app/practice/practice.exam.json → ⬇ computer version, with the
practice codes (start ABCD-EFGH, teacher A1B2-C3D4-E5). Then the practice add-on (app/practice/practice.css + .js, and the
PDF maker) is added after the player's own script. Real exams and BEE never get the add-on.
Run it again whenever the student player changes, then copy practice-site/index.html to take-a-test/practice/."""
import asyncio, json, os, re, subprocess, sys, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
from tstudent import export_student, bee_ready                       # the same steps the tests use to make a student file
from playwright.async_api import async_playwright
START, TEACH, MINUTES = "ABCD-EFGH", "A1B2-C3D4-E5", "20"
PR = os.path.join(ROOT, "app", "practice"); OUT = os.path.join(ROOT, "practice-site"); os.makedirs(OUT, exist_ok=True)
WEB = "http://127.0.0.1:8765/"

def server():
    try: urllib.request.urlopen(WEB, timeout=2); return None
    except Exception: pass
    p = subprocess.Popen([sys.executable, "-m", "http.server", "8765"], cwd=os.path.join(ROOT, "docs"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2); return p

async def make():
    exam = json.load(open(os.path.join(PR, "practice.exam.json"), encoding="utf-8"))
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(accept_downloads=True, viewport={"width": 1300, "height": 900}); pg = await ctx.new_page()
        await pg.goto(WEB + "?keyadmin=hive"); await bee_ready(pg)
        await pg.evaluate("o => { applyState(o); saveLocal(); }", exam); await pg.wait_for_timeout(1200)
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); typeof tourAt !== 'undefined' && tourAt >= 0 && endTour()")
        await pg.evaluate("openStudentDialog()"); await pg.wait_for_timeout(400)
        await pg.fill("#stuCode", START); await pg.fill("#stuTCode", TEACH)
        await pg.fill("#stuMin", MINUTES); await pg.select_option("#stuExtra", "0"); await pg.evaluate("stuTab('tools')"); await pg.select_option("#stuCalc", "scientific")
        for c in ["#stuRead", "#stuDraw", "#stuClip"]:
            if not await pg.is_checked(c): await pg.check(c)
        d, _ = await export_student(pg)
        f = os.path.join(OUT, "exam.html"); await d.save_as(f)
        await b.close()
    return open(f, encoding="utf-8").read()

srv = server()
try: html = asyncio.run(make())
finally:
    if srv: srv.terminate()
rd = lambda *p: open(os.path.join(*p), encoding="utf-8").read()
addon = ("<style>\n" + rd(PR, "practice.css") + "</style>\n"
         "<script>" + rd(ROOT, ".vendor", "jspdf", "jspdf.umd.min.js").replace("</script", "<\\/script") + "</script>\n"
         "<script>\n" + rd(PR, "practice.js").replace("</script", "<\\/script") + "</script>\n")
i = html.rindex("</body>")
html = html[:i] + addon + html[i:]
html = html.replace("<title>", '<meta name="robots" content="noindex"><title>', 1)
open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(html)
os.remove(os.path.join(OUT, "exam.html"))
open(os.path.join(OUT, "README.md"), "w").write("Made by build/practice.py — don't edit here. Published as take-a-test/practice/ (the practice test for students).\n")
print("practice page:", os.path.join(OUT, "index.html"), f"{len(html) / 1e6:.1f} MB")
