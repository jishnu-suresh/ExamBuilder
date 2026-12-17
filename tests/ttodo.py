"""The to-do batch on the library branch (bee-todo-checklist.md): each block checks one numbered item.
#1 tall half-width pairs. #2 page border break over pages. #3 numbering on each part card. #4 change an item's kind. #19 picture options. #5 read aloud keeps the spaces around bold and italic words. #20 file names start with subject, class, title. Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _bee import OUT
from tstudent import make_student_file, student
from playwright.async_api import async_playwright
os.makedirs(OUT, exist_ok=True)
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))

SETUP = r"""() => { S.d.subject = "Mathematics"; S.d.className = "G8"; S.d.title = "SemExam1";
  const pic = col => { const c = document.createElement("canvas"); c.width = 200; c.height = 120; const g = c.getContext("2d"); g.fillStyle = col; g.fillRect(0, 0, 200, 120); return { src: c.toDataURL("image/png"), w: 200, h: 120 }; };
  S.items.push({ id: "t19", type: "q", mcq: "single", text: "Which graph shows a steady rise?", marks: "1", options: ["{pic: pa1} Graph going down", "{pic: pb2} Graph with a steady rise", "{pic: pc3}", "None of these"], correct: [1], pics: { pa1: pic("#c33"), pb2: pic("#3a3"), pc3: pic("#33c") } });
  S.items.push(
  { id: "t5a", type: "q", text: "Choose **all** the even numbers, then *circle* one.", marks: "1", lines: "1" },
  { id: "t5b", type: "q", text: "**Bold** start and *end in italics*", marks: "1", lines: "1" }); saveLocal(); }"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        c, pg, errs, d = await make_student_file(b, code="TODO-2345", tcode="TCHR-7531-K2M", setup=SETUP)
        # ---- #20 file names start with subject, class, title
        ok("#20 computer version is named Mathematics_G8_SemExam1_computer-version.html", d.suggested_filename == "Mathematics_G8_SemExam1_computer-version.html", d.suggested_filename)
        n20 = await pg.evaluate("[fileName(), examStem({ subject: 'English', className: 'Grade 8', title: 'English Semester 1' }), examStem({ title: 'Quiz' })]")
        ok("#20 paper PDF: Mathematics_G8_SemExam1.pdf; subject already in the title isn't repeated; empty details left out",
           n20 == ["Mathematics_G8_SemExam1.pdf", "Grade-8_English-Semester-1", "Quiz"], n20)
        f = os.path.join(OUT, "todo_exam.html"); await d.save_as(f)
        sc, sp, se = await student(b, f)
        await sp.fill("#stName", "Tia Todo"); await sp.fill("#stCode", "TODO-2345"); await sp.click("#stGo"); await sp.wait_for_selector("#q-t5a"); await sp.wait_for_timeout(500)
        # ---- #5 read aloud: spaces around bold and italic words
        p5 = await sp.evaluate("PAPER.items.filter(i => i.id === 't5a' || i.id === 't5b').map(i => i.plain)")
        ok("#5 read aloud: 'Choose all the even numbers, then circle one' (spaces kept around bold and italics)", "Choose all the even numbers, then circle one" in p5[0], p5)
        ok("#5 …a sentence that starts in bold and ends in italics reads normally", "Bold start and end in italics" in p5[1], p5)
        # ---- #19 picture options on the student's screen
        s19 = await sp.evaluate("""(() => { const q = document.getElementById('q-t19'); const it = PAPER.items.find(i => i.id === 't19');
            return { grid: !!q.querySelector('.opts.pics'), imgs: q.querySelectorAll('.opt .optpic img').length, caps: [...q.querySelectorAll('.opt .optcap')].map(e => e.textContent.trim()), plain: it.opts.map(o => o.plain) }; })()""")
        ok("#19 student screen: picture options in a grid, each with its picture and caption", s19["grid"] and s19["imgs"] == 3 and s19["caps"] == ["Graph going down", "Graph with a steady rise"], s19)
        ok("#19 read aloud says 'picture: <caption>' (or just 'picture')", s19["plain"][:3] == ["picture: Graph going down", "picture: Graph with a steady rise", "picture"] and s19["plain"][3] == "None of these", s19["plain"])
        await sc.close()
        # ---- #1 answers PDF: two half-width questions with a very long typed answer must break over pages, not run off
        long = " ".join(f"Sentence {i} of a very long answer that a student typed in the half-width box." for i in range(1, 161)) + " THE-LAST-WORDS"
        b64 = await pg.evaluate("""(long) => { const keep = JSON.stringify(S.items);
          S.items = [{ id: "h1", type: "q", text: "Left half question", marks: "2", lines: "3", width: "half" },
                     { id: "h2", type: "q", text: "Right half question", marks: "2", lines: "3", width: "half" },
                     { id: "h3", type: "q", text: "Short left", marks: "1", lines: "2", width: "half" },
                     { id: "h4", type: "q", text: "Short right", marks: "1", lines: "2", width: "half" }];
          const resp = { name: "Tia Todo", cls: "G8", answers: { h1: { areas: { main: [{ t: "text", v: long }] } }, h2: { areas: { main: [{ t: "text", v: "Short answer" }] } } } };
          let doc; try{ doc = buildPDF({ final: true, resp }); } finally { S.items = JSON.parse(keep); }
          const u = new Uint8Array(doc.output("arraybuffer")); let s = ""; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }""", long)
        import base64, pdfplumber
        f1 = os.path.join(OUT, "todo1_answers.pdf"); open(f1, "wb").write(base64.b64decode(b64))
        with pdfplumber.open(f1) as pdf:
            off = [(i + 1, round(c["top"])) for i, pgx in enumerate(pdf.pages) for c in pgx.chars if c["bottom"] > pgx.height - 5 or c["top"] < 0]
            text = "\n".join(pgx.extract_text() or "" for pgx in pdf.pages); n = len(pdf.pages)
            short_side = [pgx for pgx in pdf.pages if "Short left" in (pgx.extract_text() or "")]
            ws = short_side[0].extract_words() if short_side else []; W = short_side[0].width if short_side else 0
            sl = [w for w in ws if w["text"] == "left"]; sr = [w for w in ws if w["text"] == "right"]
        ok("#1 a very long answer in a half-width question goes over several pages, nothing below the page edge", n >= 3 and not off and "THE-LAST-WORDS" in text, (n, off[:5]))
        ok("#1 …both questions of the tall pair are kept, and the short pair after it", all(w in text for w in ["Left half question", "Right half question", "Short left", "Short right"]), text[:300])
        ok("#1 …a pair that fits still sits side by side", bool(sl and sr) and abs(sl[0]["top"] - sr[0]["top"]) < 2 and sl[0]["x0"] < W / 2 < sr[0]["x0"], (sl[:1], sr[:1]))
        # ---- #3 numbering is set on each part card
        r3 = await pg.evaluate("""() => { const keep = JSON.stringify(S.items);
          S.items = [{ id: "A", type: "section", text: "Part A" }, { id: "a1", type: "q", text: "x" }, { id: "a2", type: "q", text: "x" },
                     { id: "B", type: "section", text: "Part B", restart: true }, { id: "b1", type: "q", text: "x" },
                     { id: "C", type: "section", text: "Part C" }, { id: "c1", type: "q", text: "x" }];
          const m = computeMeta().meta, nums = [m.a1, m.a2, m.b1, m.c1]; render();
          const btn = id => document.querySelector(`.card[data-id="${id}"] [data-act=restart]`);
          const shown = [!!btn("A"), btn("B") && btn("B").textContent, btn("C") && btn("C").textContent];
          btn("C").click(); const after = computeMeta().meta.c1;
          const printTab = !!document.querySelector('#detPanel [data-k=restartNumbering]');
          S.items = JSON.parse(keep); render(); return { nums, shown, after, printTab }; }""")
        ok("#3 Part B starts again at 1, Part C carries on: 1, 2, 1, 2", r3["nums"] == [1, 2, 1, 2], r3)
        ok("#3 part cards show the numbering button (not on the first part)", r3["shown"][0] is False and "starts at 1" in r3["shown"][1] and "carries on" in r3["shown"][2], r3)
        ok("#3 clicking it on Part C starts that part at 1 too", r3["after"] == 1, r3)
        ok("#3 the old switch is gone from Exam details › Printing", not r3["printTab"], r3)
        old = await pg.evaluate("""() => { const keep = JSON.parse(JSON.stringify(S));
          window.__exam.set({ d: { title: "Old", restartNumbering: true }, items: [{ id: "A", type: "section", text: "A" }, { id: "a1", type: "q", text: "x" },
            { id: "B", type: "section", text: "B" }, { id: "b1", type: "q", text: "x" }] });
          const r = { nums: [computeMeta().meta.a1, computeMeta().meta.b1], restart: S.items.filter(x => x.type === "section").map(x => !!x.restart), key: "restartNumbering" in S.d };
          window.__exam.set(keep); return r; }""")
        ok("#3 an old exam saved with 'Restart numbering in each part' opens with every part starting at 1 (same numbers)", old == {"nums": [1, 1], "restart": [True, True], "key": False}, old)
        # ---- #4 change an item's kind
        r4 = await pg.evaluate("""() => { const keep = JSON.stringify(S.items);
          S.items = [{ id: "k1", type: "q", text: "Cells and tissues\\nRead the passage, then answer.", marks: "3", lines: "4" },
                     { id: "k2", type: "q", mcq: "single", text: "Which is a plant organelle?", options: ["Nucleus", "Chloroplast", "Ribosome"], correct: [1], marks: "1" },
                     { id: "k3", type: "q", text: "Pick one:\\nA. cat\\nB. dog\\nC. owl", marks: "1" },
                     { id: "k4", type: "note", text: "Look at the photo.", img: { src: "data:image/png;base64,iVBORw0KGgo=", w: 10, h: 10 }, imgSize: 50 },
                     { id: "k5", type: "section", text: "Part II: Writing" }];
          const get = id => S.items.find(x => x.id === id);
          retype(get("k1"), "section"); retype(get("k2"), "q"); retype(get("k3"), "mcq"); retype(get("k4"), "q"); retype(get("k5"), "note");
          const out = S.items.map(x => ({ id: x.id, type: x.type, heading: !!x.heading, mcq: x.mcq || "", text: x.text, options: x.options || null, answer: x.answer || "", img: !!x.img, imgSize: x.imgSize || 0 }));
          render(); const sel = document.querySelector('.card[data-id="k5"] select[data-retype]');
          const ui = sel ? [...sel.options].map(o => o.textContent) : [];
          const pb = (S.items.push({ id: "pb", type: "note", pagebreak: true }), render(), !!document.querySelector('.card[data-id="pb"] select[data-retype]'));
          S.items = JSON.parse(keep); render(); return { out, ui, pb }; }""")
        o4 = {x["id"]: x for x in r4["out"]}
        ok("#4 question → part: the first line is the heading, the rest stays as text just below", o4["k1"]["type"] == "section" and o4["k1"]["text"] == "Cells and tissues"
           and r4["out"][1]["type"] == "note" and r4["out"][1]["text"] == "Read the passage, then answer.", r4["out"][:2])
        ok("#4 multiple choice → question: the options become A./B./C. lines and the ticked one is the model answer", o4["k2"]["type"] == "q" and not o4["k2"]["mcq"]
           and "B. Chloroplast" in o4["k2"]["text"] and o4["k2"]["answer"] == "B. Chloroplast" and not o4["k2"]["options"], o4["k2"])
        ok("#4 question with A./B./C. lines → multiple choice: the lines become the options", o4["k3"]["mcq"] == "single" and o4["k3"]["options"] == ["cat", "dog", "owl"] and o4["k3"]["text"].strip() == "Pick one:", o4["k3"])
        ok("#4 text with a picture → question: picture and its size kept", o4["k4"]["type"] == "q" and o4["k4"]["img"] and o4["k4"]["imgSize"] == 50 and o4["k4"]["text"] == "Look at the photo.", o4["k4"])
        ok("#4 part → text keeps its words", o4["k5"]["type"] == "note" and not o4["k5"]["heading"] and o4["k5"]["text"] == "Part II: Writing", o4["k5"])
        ok("#4 each card has a 'Change to' menu (Question, Multiple choice, Text, Part, Sub-heading); page breaks don't", len(r4["ui"]) == 5 and "✓ Text" in r4["ui"] and not r4["pb"], r4["ui"])
        # the menu itself, chosen like a teacher would, then ↩ Undo
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        await pg.evaluate("""() => { window.__k = JSON.stringify(S.items); S.items = [{ id: "u1", type: "note", text: "Describe the water cycle." }]; render(); changed(); }""")
        await pg.wait_for_timeout(1200)
        await pg.select_option('.card[data-id="u1"] select[data-retype]', "q"); await pg.wait_for_timeout(1200)
        after = await pg.evaluate("S.items.map(x => x.type + ':' + x.text)")
        await pg.evaluate("$('#btnUndo').click()"); await pg.wait_for_timeout(600); undone = await pg.evaluate("S.items.map(x => x.type + ':' + x.text)")
        await pg.evaluate("() => { S.items = JSON.parse(window.__k); render(); }")
        ok("#4 choosing 'Question' in the menu changes the card; ↩ Undo brings the text back", after == ["q:Describe the water cycle."] and undone == ["note:Describe the water cycle."], (after, undone))
        # ---- #19 picture options in the editor and on paper
        await pg.evaluate("""() => { window.__k19 = JSON.stringify(S.items); S.items = [{ id: "m1", type: "q", mcq: "single", text: "Which shape is a hexagon?", marks: "1", options: ["", "", ""] }]; render(); }""")
        from PIL import Image as _I; pf = os.path.join(OUT, "hex.png"); _I.new("RGB", (300, 200), (230, 170, 40)).save(pf)
        async with pg.expect_file_chooser() as fc:
            await pg.click('.card[data-id="m1"] .opt-row[data-oi="1"] [data-act=optpic]')
        await (await fc.value).set_files(pf); await pg.wait_for_timeout(1200)
        await pg.fill('.card[data-id="m1"] input[data-opt="1"]', "A hexagon"); await pg.wait_for_timeout(300)
        e19 = await pg.evaluate("""() => { const it = S.items[0], c = document.querySelector('.card[data-id="m1"]');
            return { opt: it.options[1], pic: Object.keys(it.pics || {}).length, thumb: !!c.querySelector('.opt-row[data-oi="1"] .optthumb img'), box: c.querySelector('input[data-opt="1"]').value }; }""")
        ok("#19 editor: 🖼 on option B takes a picture; the box keeps just the caption; the option stays a picture while typing", e19["opt"].startswith("{pic: ") and e19["opt"].endswith("} A hexagon") and e19["pic"] == 1 and e19["thumb"] and e19["box"] == "A hexagon", e19)
        await pg.evaluate("() => { const it = S.items[0]; it.options = ['{pic: ' + Object.keys(it.pics)[0] + '} A hexagon', 'A square', 'A triangle', 'A circle']; it.correct = [0]; }")
        b64s = await pg.evaluate("""() => { const out = []; for(const o of [{}, { key: true }, { final: true, resp: { name: "Tia", answers: { m1: { choice: [0] } } } }]){ const doc = buildPDF(o); const u = new Uint8Array(doc.output("arraybuffer")); let s = ""; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); out.push(btoa(s)); } return out; }""")
        info = []
        for k, b6 in enumerate(b64s):
            fn = os.path.join(OUT, f"todo19_{k}.pdf"); open(fn, "wb").write(base64.b64decode(b6))
            with pdfplumber.open(fn) as pdf:
                pgs = [pp for pp in pdf.pages if "hexagon" in (pp.extract_text() or "")]
                info.append((len(pgs[-1].images) if pgs else -1, "A hexagon" in (pgs[-1].extract_text() if pgs else "")))
        ok("#19 paper, answer key and answers PDF all draw the picture option with its caption", all(n >= 1 and t for n, t in info), info)
        await pg.evaluate("() => { S.items = JSON.parse(window.__k19); render(); }")
        # ---- #2 page border: Hive / Double line / Single line / No border
        await pg.evaluate("document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'))")
        b2 = await pg.evaluate("""() => { const sel = document.querySelector('#detPanel [data-pane=look] select[data-k=border]'); const keep = S.d.border, out = {};
            for(const v of ["", "double", "line", "none"]){ S.d.border = v; const doc = buildPDF({}); const u = new Uint8Array(doc.output("arraybuffer")); let s = ""; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); out[v || "hive"] = btoa(s); }
            S.d.border = keep; return { opts: sel ? [...sel.options].map(o => o.value) : null, pdfs: out }; }""")
        rects = {}
        for k, b6 in b2["pdfs"].items():
            fn = os.path.join(OUT, f"todo2_{k}.pdf"); open(fn, "wb").write(base64.b64decode(b6))
            with pdfplumber.open(fn) as pdf:
                p1 = pdf.pages[-1]; W, H = p1.width, p1.height
                big = [r for r in p1.rects if r["width"] > W * .8 and r["height"] > H * .8]
                rects[k] = (len(big), len([c for c in p1.curves if c["x0"] < 40 and c["top"] < 40]))
        ok("#2 Look tab has the Page border choice: Hive, Double line, Single line, No border", b2["opts"] == ["", "double", "line", "none"], b2["opts"])
        ok("#2 Hive: two frame lines + hexagon corners; Double: two lines; Single: one; None: nothing", rects["hive"][0] == 2 and rects["hive"][1] > 0 and rects["double"] == (2, 0) and rects["line"] == (1, 0) and rects["none"] == (0, 0), rects)
        ok("no script errors", not errs and not se, errs + se)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
