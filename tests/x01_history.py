"""Exercise the production V3 x01 history using isolated browser profiles."""
import asyncio
import functools
import http.server
import os
from pathlib import Path
import sys
import threading
from playwright.async_api import async_playwright, expect

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

async def exercise(browser, base, width, game):
    context = await browser.new_context(viewport={"width": width, "height": 844}, service_workers="block")
    await context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
    page = await context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(base + "/v3/")
    await page.locator(f'[data-do="setup:{game}"]').click()
    await page.locator('[data-do="start"]').click()
    history = page.locator(".x01-recent-list li")
    for score in range(11, 21):
        for digit in str(score):
            await page.locator(f'[data-do="key:{digit}"]').click()
        await page.locator('[data-do="enter"]').click()
    count = 4 if width <= 900 else 8
    async def check(latest):
        await expect(history).to_have_count(8)
        await expect(history.filter(visible=True)).to_have_count(count)
        for side in range(2):
            lane=page.locator(f'[data-score-side="{side}"]')
            scores=lane.locator("li:visible strong")
            top=latest if (latest-11)%2==side else latest-1
            await expect(scores).to_have_text([str(top-2*i) for i in range(count//2)])
            name=await page.locator(".scoreboard .score").nth(side).locator("b").first.inner_text()
            await expect(lane.locator("h4")).to_have_text(name)
            card=await page.locator(".scoreboard .score").nth(side).bounding_box()
            col=await lane.bounding_box()
            assert abs(card["x"]+card["width"]/2-col["x"]-col["width"]/2)<18
        last=page.locator(f'[data-score-side="{(latest-11)%2}"]').get_by_label("Latest turn")
        await expect(last).to_be_visible()
        await expect(page.get_by_label("Latest turn")).to_have_count(1)
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    await check(20)
    await page.get_by_role("button", name="Full history", exact=True).click()
    await expect(page.locator("dialog .line")).to_have_count(10)
    await page.keyboard.press("Escape")
    await page.reload()
    await check(20)
    await page.locator('[data-do="undo"]').click()
    await check(19)
    await page.locator('[data-do="redo"]').click()
    await check(20)
    assert not errors, errors
    print(f"PASS {game} {width}px: {count} visible, player lanes, newest first, full log, reload, undo, redo")
    await context.close()

async def main(base):
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
        await asyncio.gather(*(exercise(browser, base, w, g) for w, g in ((390, "501"), (820, "501"), (1280, "301"))))
        await browser.close()

if __name__=="__main__":
    if len(sys.argv)>1:
        asyncio.run(main(sys.argv[1].rstrip("/")))
    else:
        handler = functools.partial(QuietHandler, directory=Path(__file__).resolve().parents[1])
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                asyncio.run(main(f"http://127.0.0.1:{server.server_port}"))
            finally:
                server.shutdown()
