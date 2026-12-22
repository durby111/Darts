"""Regression: every V4 x01 history column shares one vertical scroll viewport."""
import asyncio
import functools
import http.server
import os
from pathlib import Path
import sys
import threading

from playwright.async_api import async_playwright, expect


class QAServer(http.server.ThreadingHTTPServer):
    request_queue_size = 128

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}
    def log_message(self, *_):
        pass


async def exercise(browser, base, width, height, player_count, mobile=False):
    context = await browser.new_context(
        viewport={"width": width, "height": height}, has_touch=mobile,
        is_mobile=mobile, service_workers="block",
    )
    await context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
    page = await context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("requestfailed", lambda req: print(f"{width} requestfailed: {req.url} {req.failure}",flush=True))
    page.on("console", lambda message: print(f"{width} console: {message.text}", flush=True) if message.type=="error" else None)
    await page.goto(base + "/v4/")
    await expect(page.locator("#gameTypeGrid [data-game-value]").first).to_be_attached()
    await expect(page.locator("#startGameBtn")).to_be_visible()
    await page.locator(f'#playerCount [data-count="{player_count}"]').click()
    await page.locator("#startGameBtn").click()
    viewport = page.locator("#x01Main")
    await expect(viewport).to_be_visible()
    columns = page.locator("#x01Main .score-history-col:visible")
    rounds = page.locator("#roundNumCol")
    await expect(columns).to_have_count(player_count)
    names = ["#homeScore", "#awayScore", "#player3Score", "#player4Score"][:player_count]
    totals = [501] * player_count
    history = [[] for _ in range(player_count)]
    async def enter(text):
        if text == "Miss":
            await page.locator("#x01MissBtn").click()
        elif text == "Bust":
            await page.locator("#x01BustBtn").click()
        else:
            for digit in text:
                await page.locator(f'[data-digit="{digit}"]').click()
            await page.locator("#x01EnterBtn").click()

    async def record(player, text):
        await enter(text)
        if text not in ("Miss", "Bust"):
            totals[player] -= int(text)
        history[player].append((text, totals[player]))
        await expect(page.locator(names[player])).to_have_text(str(totals[player]))

    async def check_alignment():
        geometry = await viewport.evaluate("""node => {
            const cols = [...node.querySelectorAll('.score-history-col,.round-numbers-col')].filter(el => el.offsetParent);
            const rows = cols.map(col => [...col.children].map(row => row.getBoundingClientRect().top));
            return {rows, scroll: node.scrollTop, max: node.scrollHeight - node.clientHeight,
                    childScrolls: cols.map(col => col.scrollTop),
                    width: node.scrollWidth, clientWidth: node.clientWidth};
        }""")
        assert geometry["max"] > 0, geometry
        assert geometry["width"] <= geometry["clientWidth"] + 1, geometry
        assert all(s == 0 for s in geometry["childScrolls"]), geometry
        for ys in geometry["rows"][1:]:
            assert len(ys) == len(geometry["rows"][0]), geometry
            assert all(abs(a-b)<1 for a,b in zip(ys, geometry["rows"][0])), geometry
        for p, records in enumerate(history):
            rows = columns.nth(p).locator(".score-history-entry")
            for r, (score, left) in enumerate(records):
                await expect(rows.nth(r).locator("b")).to_have_text(score)
                await expect(rows.nth(r).locator("span")).to_have_text(str(left))
        return geometry

    for rnd in range(14):
        for player in range(player_count):
            value = "Miss" if (rnd, player)==(2,0) else "Bust" if (rnd,player)==(3,1) else str(10+rnd+player)
            await record(player, value)
    await page.wait_for_timeout(50)
    g = await check_alignment()
    assert abs(g["scroll"]-g["max"])<=1, g
    for target in [columns.first, rounds, columns.last]:
        box = await viewport.bounding_box()
        col = await target.bounding_box()
        x, y = col["x"] + col["width"]/2, box["y"] + box["height"]/2
        await page.mouse.move(x, y)
        await page.mouse.wheel(0, -10000)
        await asyncio.sleep(0.1)
        g=await check_alignment()
        assert g["scroll"]<=1, g
        await page.mouse.wheel(0, 10000)
        await asyncio.sleep(0.1)
        g=await check_alignment()
        assert abs(g["scroll"]-g["max"])<=1, g
    if mobile:
        cdp = await context.new_cdp_session(page)
        box=await viewport.bounding_box()
        c=await columns.first.bounding_box()
        x=c["x"]+c["width"]/2
        y=box["y"]+box["height"]*.25
        await cdp.send("Input.dispatchTouchEvent", {"type":"touchStart", "touchPoints":[{"x":x,"y":y}]})
        for i in range(1,8):
            await cdp.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":x,"y":y+box["height"]*.5*i/7}]})
            await asyncio.sleep(.02)
        await cdp.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
        await asyncio.sleep(.3)
        g=await check_alignment()
        assert g["scroll"] < g["max"]-10, g

    # From older rounds, entering a score must bring everyone to the newest row.
    await viewport.evaluate("node => node.scrollTop = 0")
    await record(0, "26")
    await page.wait_for_timeout(50)
    g=await check_alignment()
    assert abs(g["scroll"]-g["max"])<=1
    await page.locator("#undoBtnX01").click()
    history[0].pop()
    totals[0]+=26
    await expect(page.locator(names[0])).to_have_text(str(totals[0]))
    await page.wait_for_timeout(300)
    await check_alignment()
    await page.locator("#redoBtnX01").click()
    totals[0]-=26
    history[0].append(("26",totals[0]))
    await expect(page.locator(names[0])).to_have_text(str(totals[0]))
    await page.wait_for_timeout(50)
    await check_alignment()
    await page.reload()
    await page.locator("#resumeGameBtn").click()
    for name,total in zip(names,totals):
        await expect(page.locator(name)).to_have_text(str(total))
    await page.wait_for_timeout(50)
    g=await check_alignment()
    assert abs(g["scroll"]-g["max"])<=1
    assert not errors, errors
    print(f"PASS V4 501 {width}×{height}, {player_count} players: 14 rounds, aligned wheel{' + touch' if mobile else ''}, Miss/Bust, auto-scroll, undo/redo, resume",flush=True)
    await context.close()


async def main(base):
    async with async_playwright() as playwright:
        browser=await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or "/usr/bin/chromium",args=["--no-sandbox"])
        await asyncio.gather(*(exercise(browser,base,w,h,p,m) for w,h,p,m in (
            (390,844,2,True), (820,1180,3,True), (1363,936,4,False),
            (1363,936,2,False),
        )))
        await browser.close()


if __name__=="__main__":
    if len(sys.argv)>1:
        asyncio.run(main(sys.argv[1].rstrip("/")))
    else:
        handler=functools.partial(QuietHandler,directory=Path(__file__).resolve().parents[1])
        with QAServer(("127.0.0.1",0),handler) as server:
            worker=threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            try:
                asyncio.run(main(f"http://127.0.0.1:{server.server_port}"))
            finally:
                server.shutdown()
