"""Test splash-to-ready and recovery on all four public BlakeOut builds.

Requires Playwright and an installed Chromium. Set CHROMIUM_PATH to select it.
BLAKEOUT_QA_OUTPUT optionally saves screenshots. Every test uses an isolated
browser context and blocks non-local requests; no real board or account traffic.
"""
import asyncio
import functools
import http.server
import json
import os
from pathlib import Path
import threading
from urllib.parse import urlparse

from playwright.async_api import async_playwright

REGISTRY = Path(__file__).resolve().parents[1] / 'release-registry.json'
VERSIONS = {
    "v1": ("/", "/js/app.js", "#setupScreen"),
    "v2": ("/v2/dev/", "/v2/dev/js/app.js", "#setupScreen"),
    "v3": ("/v3/", "/v3/app.mjs", "main"),
    "v4": ("/v4/", "/v4/js/app.js", "#setupScreen"),
}
if REGISTRY.exists():
    active = {v['id'].lower() for v in json.loads(REGISTRY.read_text())['versions'] if v['status']=='active'}
    VERSIONS = {k:v for k,v in VERSIONS.items() if k in active}
OUTPUT = os.environ.get("BLAKEOUT_QA_OUTPUT")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


async def capture(page, name):
    if OUTPUT:
        out = Path(OUTPUT)
        out.mkdir(parents=True, exist_ok=True)
        await page.screenshot(path=out / (name + ".png"))


async def exercise(browser, base, version, width, height, mode="normal", motion="no-preference"):
    path, app_entry, app = VERSIONS[version]
    context = await browser.new_context(
        viewport={"width": width, "height": height},
        service_workers="block",
        reduced_motion=motion,
        java_script_enabled=mode != "nojs",
    )
    page = await context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    release = asyncio.Event()

    async def route(req):
        url = urlparse(req.request.url)
        if url.netloc != urlparse(base).netloc:
            await req.abort()
            return
        if url.path == app_entry:
            if mode == "failure":
                await req.abort()
                return
            if mode in ("normal", "slow"):
                await release.wait()
        await req.continue_()

    try:
        await page.route("**/*", route)
        await page.goto(base + path, wait_until="commit")
        splash = page.locator("#startupNotice")
        await splash.wait_for(state="visible", timeout=8000)
        if mode == "nojs":
            await page.wait_for_load_state("domcontentloaded")
            assert "JavaScript is disabled." in await splash.inner_text()
            assert not await page.locator("#startupRetry").is_visible()
            assert await splash.get_by_role("link", name="Open the simple scorer").is_visible()
            await capture(page, version + "-nojs")
        elif mode == "failure":
            await page.locator("#startupNotice[data-startup-state=failed]").wait_for(timeout=8000)
            assert await page.locator("#startupRetry").is_visible()
            assert await splash.get_by_role("link", name="Open the simple scorer").is_visible()
            assert "Don’t clear website data" in await splash.inner_text()
            assert await page.locator(app).evaluate("(el)=>getComputedStyle(el).visibility") == "hidden"
            await capture(page, version + "-failure")
        else:
            await page.locator(app).wait_for(state="attached")
            assert await splash.get_attribute("data-startup-state") == "loading"
            assert await page.locator(app).evaluate("(el)=>getComputedStyle(el).visibility") == "hidden"
            assert not await page.locator("#startupRetry").is_visible()
            assert not await page.locator("#startupDismiss").is_visible()
            assert await splash.evaluate("(el)=>{const r=el.getBoundingClientRect();return Math.abs(r.width-innerWidth)<1&&Math.abs(r.height-innerHeight)<1}")
            if motion == "reduce":
                assert await splash.locator(".boot-progress").evaluate("(el)=>getComputedStyle(el,'::after').animationName") == "none"
            await capture(page, f"{version}-{width}-splash")
            if mode == "slow":
                await page.locator("#startupNotice[data-startup-state=slow]").wait_for(timeout=15000)
                assert await page.locator("#startupRetry").is_visible()
                await capture(page, version + "-slow")
            release.set()
            await page.locator("#startupNotice[data-startup-state=ready]").wait_for(state="attached", timeout=15000)
            await splash.wait_for(state="hidden", timeout=3000)
            assert await page.locator("html").get_attribute("data-blakeout-boot") is None
            assert await page.locator(app).evaluate("(el)=>getComputedStyle(el).visibility") == "visible"
            await capture(page, f"{version}-{width}-ready")
            # Verify the actual user-facing game-launch entry point, not just the guard.
            if version == "v3":
                await page.locator('[data-do="setup:501"]').click()
                await page.locator('[data-do="start"]').click()
                await page.locator("body[data-page=Match]").wait_for()
            else:
                assert await page.locator("#gameTypeGrid [data-game-value]").count() > 0
                await page.locator("#startGameBtn").click()
                await page.locator("#gameScreen").wait_for(state="visible")
            assert not errors, errors
        print(f"PASS {version} {width}×{height} {mode} {motion}", flush=True)
    finally:
        release.set()
        await context.close()


async def main(base):
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
        try:
            for w, h, motion in ((390, 844, "no-preference"), (1280, 800, "reduce")):
                await asyncio.gather(*(exercise(browser, base, v, w, h, motion=motion) for v in VERSIONS))
            await asyncio.gather(*(exercise(browser, base, v, 844, 390, mode="failure") for v in VERSIONS))
            await asyncio.gather(
                exercise(browser, base, next(iter(VERSIONS)), 390, 844, mode="slow"),
                exercise(browser, base, list(VERSIONS)[-1], 390, 844, mode="nojs"),
            )
        finally:
            await browser.close()


if __name__ == "__main__":
    handler = functools.partial(QuietHandler, directory=Path(__file__).resolve().parents[1])
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            asyncio.run(main(f"http://127.0.0.1:{server.server_port}"))
        finally:
            server.shutdown()
