"""📦 "BEE is moving": the notice opens every time on the GitHub website, closes by button, ✕ and Esc, and never elsewhere."""
import asyncio, sys
from playwright.async_api import async_playwright
U = "http://127.0.0.1:8765/index.html"; res = []
def ok(n, c, i=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + ("" if c else f"   → {i}"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); g = await b.new_page(); await g.goto(U); await g.wait_for_selector("#startModal.open"); ok("not on other addresses or in the offline copy", not await g.locator("#moving").count())
        # the real address, answered from the local files (service worker off)
        c = await b.new_context(service_workers="block", viewport={"width": 1280, "height": 800}); g = await c.new_page(); errs = []; g.on("pageerror", lambda e: errs.append(str(e)))
        async def h(r):
            x = await c.request.get(r.request.url.replace("https://jishnu-suresh.github.io/ExamBuilder/", "http://127.0.0.1:8765/")); await r.fulfill(response=x)
        await c.route("https://jishnu-suresh.github.io/**", h); R = "https://jishnu-suresh.github.io/ExamBuilder/"
        for i, how in enumerate(("Close", "✕", "Esc")):
            await g.goto(R + "index.html"); await g.wait_for_selector("#moving"); await g.wait_for_selector("#startModal.open"); await g.wait_for_timeout(700)
            if not i:
                await g.screenshot(path="/tmp/moving.png"); t = await g.inner_text("#moving"); ok("says the date and the new address", "4 January 2027" in t and "buildeditevaluate.com" in t and "BEE Pass" in t and "Save as" in t and "1 January" not in t, t); ok("the link", await g.get_attribute("#moving a", "href") == "https://buildeditevaluate.com/"); ok("Close has the focus", await g.evaluate("document.activeElement.textContent") == "Close")
            if how == "Close": await g.click("#moving .mv-c")
            elif how == "✕": await g.click("#moving .mv-x")
            else: await g.keyboard.press("Escape")
            await g.wait_for_timeout(200); ok(f"opens again on each visit, closes with {how}; the start window stays", not await g.locator("#moving").count() and await g.locator("#startModal.open").count() == 1)
        await g.set_viewport_size({"width": 390, "height": 780}); await g.goto(R + "index.html"); await g.wait_for_selector("#moving"); await g.wait_for_timeout(700); await g.screenshot(path="/tmp/moving_m.png")
        ok("fits a phone", await g.evaluate("(() => { const r = document.querySelector('#moving .mv').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()")); ok("no script errors", not errs, errs); await b.close()
    print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
