"""🤖 Paste from AI (or a teacher's own document) understands the common ways of writing questions:
A) B) C) options without {mcq}, a) b) parts, **(2 marks)**, "— 2 points", Question 1: / Q1. — and doesn't turn parts into options.
Needs the website on 127.0.0.1:8765 (run_all.py does this)."""
import asyncio, sys
from playwright.async_api import async_playwright
res = []
def ok(name, cond, info=""):
    res.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"   → {info}"))
P = "t => parseText(t).filter(x => x.type === 'q').map(x => ({ text: x.text, marks: x.marks, mcq: x.mcq || '', opts: (x.options || []).filter(Boolean), subs: (x.subs || []).map(s => [s.text, s.marks]) }))"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8765/"); await pg.wait_for_timeout(1200)
        q = lambda t: pg.evaluate(P, t)
        r = await q("1. Which is a prime?\nA) 4\nB) 7\nC) 9\nD) 10")
        ok("A) B) C) D) options become a multiple-choice question", r[0]["mcq"] == "single" and r[0]["opts"] == ["4", "7", "9", "10"] and r[0]["text"] == "Which is a prime?", r)
        r = await q("1. Pick the noun:\n(a) run\n(b) table\n(c) quickly")
        ok("short (a) (b) (c) answers become options too", r[0]["mcq"] == "single" and len(r[0]["opts"]) == 3, r)
        r = await q("1. A car travels 100 km in 2 h.\n   a) Find its speed. [2]\n   b) How far in 5 h? [2]")
        ok("a) b) with marks become parts with their marks", r[0]["subs"] == [["Find its speed.", "2"], ["How far in 5 h?", "2"]] and not r[0]["mcq"], r)
        r = await q("1. Osmosis\na) Define osmosis.\nb) Give an example.\nc) Explain why cells burst.")
        ok("a) b) c) sentences without marks are NOT turned into options", not r[0]["mcq"], r)
        r = await q("**1.** What is the capital of France? **(1 mark)**\n**2.** Explain photosynthesis. **(4 marks)**")
        ok("**(1 mark)** in bold is read as marks", [x["marks"] for x in r] == ["1", "4"] and "**" not in r[0]["text"], r)
        r = await q("1. List two gases. — 2 points\n2. Name a metal - 1 mark")
        ok("'— 2 points' and '- 1 mark' are read as marks", [x["marks"] for x in r] == ["2", "1"], r)
        r = await q("Question 1: What is 2+2? (1 mark)\nQ2. Name a mammal. [2]")
        ok("'Question 1:' and 'Q2.' start questions", len(r) == 2 and [x["marks"] for x in r] == ["1", "2"], r)
        r = await q("1. In the passage, A. Smith says the river floods. Why? [3]")
        ok("a sentence with 'A. Smith' stays a normal question", not r[0]["mcq"] and r[0]["marks"] == "3", r)
        r = await q("1. Which is a prime? {mcq}\nA) 4\nB) 7 {correct}\nC) 9")
        ok("the {mcq} and {correct} markers still work", r[0]["mcq"] == "single" and r[0]["opts"] == ["4", "7", "9"], r)
        ok("no script errors", not errs, errs)
        await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
