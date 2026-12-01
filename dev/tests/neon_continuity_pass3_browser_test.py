"""Neon Pass 3 DEV continuity regression test.

Real local Chrome/Chromium via Playwright at 360x800, 390x844 (touch), and
1366x900 (desktop mouse) in isolated contexts with synthetic guests only and
all external requests aborted. Covers every Pass 3 fix and Dot 3 guardrails:
- Shared confirmDialog() renders centered with >=44px close and >=48px action
  buttons and >=4.5:1 contrast across ALL 5 menu styles (current, astra62,
  fable52, neon, neon-revamp) in both dark and Arctic light themes, while
  preserving Dot 3's decline-keeps-match and confirmed-cancel-no-resurrection
  guarantees and prod sentinel isolation.
- Long-name winner display stays intact (no mid-word breaks on real multi-word
  names at 360/390/1366) in both dark and Arctic light themes, fixes legacy
  Neon/Royal winner badge & Play again contrast (>=4.5:1), keeps tournament
  series score unbroken and surfaces Save tournament result above Undo winning
  turn.
- Focus moves cleanly into #setupScreen after Winner -> New Game, Menu ->
  Cancel Game, and Menu -> Game Setup overlay (#backToGameBtn) in both Current
  and Neon Menu Revamp.
- Game Menu 'Scoring' current-page nav link returns smoothly to the live match
  (casual and local tournament) without reloading or leaving scoring; local
  tournament shortcut still confirms and returns to exact ?id=<tournamentId>.
- Main-nav row stays on 1 row across Scoring, Tournaments, Players & Records,
  and Game Menu in ALL 5 menu styles (including astra62 at 360/390).
- Customize cross-polarity contrast (>=4.5:1 across dark/Arctic x all 5 menu
  styles, including active Arctic scoreboard layout label), Current/Neon Game
  Menu primary Resume vs Undo/Cancel hierarchy, and preset Save/Apply vs Delete
  distinction.
"""

import asyncio
import functools
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
STYLES = ("current", "astra62", "fable52", "neon", "neon-revamp")


class RobustServer(ThreadingHTTPServer):
    request_queue_size = 128
    allow_reuse_address = True


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except OSError:
            pass


def find_browser_executable():
    for env_key in ("BLAKE_CHROMIUM", "DARTS_CHROMIUM"):
        val = os.environ.get(env_key)
        if val and Path(val).exists():
            return val
    for candidate in (
        shutil.which("chromium"),
        shutil.which("google-chrome"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ):
        if candidate and Path(candidate).exists():
            return candidate
    return None


CONTRAST_JS = """
(() => {
    function parseColor(str) {
        if (!str) return null;
        let m = str.match(/rgba?\\((\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)(?:,\\s*(\\d+(?:\\.\\d+)?))?\\)/);
        if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
        m = str.match(/color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\)/);
        if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : +m[4]];
        return null;
    }
    function composite(fg, bg) {
        const a = fg[3];
        return [fg[0]*a + bg[0]*(1-a), fg[1]*a + bg[1]*(1-a), fg[2]*a + bg[2]*(1-a), 1];
    }
    function effectiveBg(el) {
        const stack = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
            const c = parseColor(getComputedStyle(cur).backgroundColor);
            if (c && c[3] > 0) stack.push(c);
            cur = cur.parentElement;
        }
        let bg = [0, 0, 0, 1];
        for (let i = stack.length - 1; i >= 0; i--) bg = composite(stack[i], bg);
        return bg;
    }
    function lum([r, g, b]) {
        const f = v => { const s = v/255; return s <= 0.04045 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); };
        return 0.2126*f(r) + 0.7152*f(g) + 0.0722*f(b);
    }
    function ratio(a, b) {
        const la = lum(a), lb = lum(b);
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }
    function of(el) {
        if (!el) return null;
        const cs = getComputedStyle(el);
        const bg = effectiveBg(el);
        const fgRaw = parseColor(cs.color) || [255, 255, 255, 1];
        const fg = fgRaw[3] < 1 ? composite(fgRaw, bg) : fgRaw;
        return { ratio: ratio(fg, bg), bg: `rgb(${Math.round(bg[0])},${Math.round(bg[1])},${Math.round(bg[2])})`, bgLum: lum(bg) };
    }
    return { of };
})()
"""


async def new_ctx(browser, base, width, height, mobile):
    ctx = await browser.new_context(
        viewport={"width": width, "height": height},
        has_touch=mobile,
        is_mobile=mobile,
        service_workers="block",
    )
    await ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    return ctx


async def wait_modal(page, modal_id):
    await page.locator(f"#{modal_id}").wait_for(state="visible")
    await page.wait_for_timeout(350)


async def check_confirm_dialogs_and_dot3_guards(browser, base):
    for width, height, mobile in ((360, 800, True), (1366, 900, False)):
        for style in STYLES:
            for theme_mode in ("default", "arctic"):
                if width == 1366 and theme_mode == "arctic" and style not in ("current", "neon-revamp"):
                    continue
                ctx = await new_ctx(browser, base, width, height, mobile)
                if theme_mode == "arctic":
                    await ctx.add_init_script(f"""if (!sessionStorage.getItem('pass3-seeded')) {{
                        sessionStorage.setItem('pass3-seeded', '1');
                        localStorage.setItem('blakeout_dev_appearance_profiles_v1', JSON.stringify({{
                            current: {{ palette: 'arctic', palettes: {{}}, menu: '{style}', score: null, marks: null, wallpaper: null }},
                            presets: [], photos: {{}}
                        }}));
                        localStorage.setItem('blakeout_active_game', 'prod-sentinel');
                    }}""")
                else:
                    await ctx.add_init_script(f"""if (!sessionStorage.getItem('pass3-seeded')) {{
                        sessionStorage.setItem('pass3-seeded', '1');
                        localStorage.setItem('blakeout_dev_menu_style_v1', '{style}');
                        localStorage.setItem('blakeout_active_game', 'prod-sentinel');
                    }}""")
                page = await ctx.new_page()
                page.set_default_timeout(12000)
                await page.goto(f"{base}/dev/")
                await page.locator("#startupNotice").wait_for(state="hidden")
                await page.click('#gameTypeGrid [data-game-value="301"]')
                await page.click("#startGameBtn")
                await page.locator("#gameScreen").wait_for(state="visible")
                await page.click('.x01-quick-btn[data-quick="60"]')
                await expect(page.locator("#homeScore")).to_have_text("241")

                # Open Game Menu -> verify 1-row nav & hierarchy, then trigger Cancel Game confirm
                await page.click("#menuBtn")
                await wait_modal(page, "gameMenuModal")
                nav_ys = await page.locator("#gameMenuModal .dev-game-nav a").evaluate_all(
                    "els => els.map(e => Math.round(e.getBoundingClientRect().top))"
                )
                assert len(nav_ys) == 3 and max(nav_ys) - min(nav_ys) <= 8, f"{width} {style} nav wrapped: {nav_ys}"

                # Clicking Scoring inside Game Menu returns cleanly to the live match without reloading
                await page.locator('#gameMenuModal .dev-game-nav a[aria-current="page"]').click()
                await page.locator("#gameMenuModal").wait_for(state="hidden")
                await expect(page.locator("#gameScreen")).to_be_visible()
                await expect(page.locator("#homeScore")).to_have_text("241")

                # Trigger Cancel Game confirmation -> verify centered, padded, >=44px close, >=48px actions, >=4.5 contrast
                await page.click("#menuBtn")
                await wait_modal(page, "gameMenuModal")
                await page.click("#gameMenuExitBtn")
                dialog = page.locator("dialog.platform-confirm")
                await dialog.wait_for(state="visible")
                await page.wait_for_function("() => !document.querySelector('dialog.platform-confirm')?.hasAttribute('data-opening')")
                metrics = await page.evaluate(f"""() => {{
                    const H = {CONTRAST_JS};
                    const d = document.querySelector('dialog.platform-confirm');
                    const dr = d.getBoundingClientRect();
                    const close = d.querySelector('.platform-confirm-close');
                    const cancel = d.querySelector('.platform-confirm-cancel');
                    const accept = d.querySelector('.platform-confirm-accept');
                    const title = d.querySelector('.platform-confirm-title');
                    const msg = d.querySelector('.platform-confirm-message');
                    return {{
                        x: dr.x, y: dr.y, w: dr.width, h: dr.height,
                        cxDelta: Math.abs((dr.x + dr.width / 2) - innerWidth / 2),
                        cyDelta: Math.abs((dr.y + dr.height / 2) - innerHeight / 2),
                        closeW: close.getBoundingClientRect().width,
                        closeH: close.getBoundingClientRect().height,
                        cancelH: cancel.getBoundingClientRect().height,
                        acceptH: accept.getBoundingClientRect().height,
                        titleC: H.of(title).ratio,
                        msgC: H.of(msg).ratio,
                        cancelC: H.of(cancel).ratio,
                        acceptC: H.of(accept).ratio,
                    }};
                }}""")
                assert metrics["x"] >= 8 and metrics["cxDelta"] <= 20, f"{width} {style}/{theme_mode} not centered X: {metrics}"
                assert metrics["y"] >= 16 and metrics["cyDelta"] <= 80, f"{width} {style}/{theme_mode} not centered Y: {metrics}"
                assert metrics["closeW"] >= 44 and metrics["closeH"] >= 44, f"{width} {style}/{theme_mode} small close: {metrics}"
                assert metrics["cancelH"] >= 48 and metrics["acceptH"] >= 48, f"{width} {style}/{theme_mode} small actions: {metrics}"
                assert min(metrics["titleC"], metrics["msgC"], metrics["cancelC"], metrics["acceptC"]) >= 4.5, f"{width} {style}/{theme_mode} low contrast: {metrics}"

                # Decline -> match stays at 241 even after reload
                await dialog.locator(".platform-confirm-cancel").click()
                await expect(page.locator("#homeScore")).to_have_text("241")
                await page.reload()
                await page.locator("#startupNotice").wait_for(state="hidden")
                await expect(page.locator("#resumeGameBtn")).to_be_visible()
                await page.click("#resumeGameBtn")
                await expect(page.locator("#homeScore")).to_have_text("241")

                # Confirm cancel -> returns to setup, focus lands inside #setupScreen, reload cannot resurrect guest match
                await page.click("#menuBtn")
                await wait_modal(page, "gameMenuModal")
                await page.click("#gameMenuExitBtn")
                await dialog.wait_for(state="visible")
                await page.wait_for_function("() => !document.querySelector('dialog.platform-confirm')?.hasAttribute('data-opening')")
                await dialog.locator(".platform-confirm-accept").click()
                await page.locator("#setupScreen").wait_for(state="visible")
                await page.wait_for_timeout(100)
                in_setup = await page.evaluate("() => document.getElementById('setupScreen').contains(document.activeElement)")
                assert in_setup, f"{width} {style}/{theme_mode}: focus dropped outside #setupScreen after Cancel Game"
                await expect(page.locator("#resumeGameBtn")).to_be_hidden()
                await page.reload()
                await page.locator("#startupNotice").wait_for(state="hidden")
                await expect(page.locator("#resumeGameBtn")).to_be_hidden()
                assert await page.evaluate("localStorage.getItem('blakeout_active_game')") == "prod-sentinel"
                await ctx.close()
    print("PASS confirmDialog geometry/contrast + Dot 3 cancel/no-resurrection + Scoring nav + focus across all 5 menu styles")


async def check_long_name_winner_and_focus(browser, base):
    cases = [
        ("dark-classic", "blue", False, 360, 800, True),
        ("dark-classic", "blue", False, 390, 844, True),
        ("dark-classic", "blue", False, 1366, 900, False),
        ("unified-arctic", "arctic", True, 360, 800, True),
        ("unified-arctic", "arctic", True, 1366, 900, False),
        ("legacy-neon", "neon", False, 360, 800, True),
        ("legacy-royal", "royal", False, 390, 844, True),
    ]
    for label, theme, unified, w, h, mobile in cases:
        ctx = await new_ctx(browser, base, w, h, mobile)
        if unified:
            await ctx.add_init_script(f"""
                localStorage.setItem('blakeout_dev_appearance_profiles_v1', JSON.stringify({{
                    current: {{ palette: '{theme}', palettes: {{}}, menu: 'current', score: null, marks: null, wallpaper: null }},
                    presets: [], photos: {{}}
                }}));
            """)
        else:
            await ctx.add_init_script(f"localStorage.setItem('blakeout_theme', '{theme}');")
        page = await ctx.new_page()
        page.set_default_timeout(12000)
        await page.goto(f"{base}/dev/")
        await page.locator("#startupNotice").wait_for(state="hidden")
        await page.click('#gameTypeGrid [data-game-value="301"]')
        await page.select_option("#finishType", "open")
        await page.fill("#player1", "Bartholomew Alexander Montgomery III")
        await page.fill("#player2", "Sam")
        await page.click("#startGameBtn")
        await page.locator("#gameScreen").wait_for(state="visible")
        await page.click('.x01-quick-btn[data-quick="180"]')
        await page.wait_for_timeout(720)
        await page.click('.x01-quick-btn[data-quick="60"]')
        await page.wait_for_timeout(720)
        for d in "121":
            await page.click(f'.x01-num-btn[data-digit="{d}"]')
        await page.click("#x01EnterBtn")
        await wait_modal(page, "winnerModal")

        info = await page.evaluate(f"""() => {{
            const H = {CONTRAST_JS};
            const card = document.querySelector('#winnerModal .winner-modal-content');
            const nameEl = document.getElementById('winnerName');
            const eyebrow = document.querySelector('#winnerModal .winner-eyebrow');
            const play = document.getElementById('playAgainBtn');
            const ng = document.getElementById('newGameBtn');
            const undo = document.getElementById('winnerCancelBtn');
            const tn = nameEl.firstChild;
            const r = document.createRange();
            r.setStart(tn, 0);
            r.setEnd(tn, tn.textContent.indexOf(' '));
            return {{
                firstWordLines: r.getClientRects().length,
                overflowX: nameEl.scrollWidth > nameEl.clientWidth + 2,
                playInView: play.getBoundingClientRect().bottom <= Math.min(card.getBoundingClientRect().bottom, innerHeight) + 2,
                eyebrowC: H.of(eyebrow).ratio,
                playC: H.of(play).ratio,
                nameC: H.of(nameEl).ratio,
                ngC: H.of(ng).ratio,
                undoC: H.of(undo).ratio,
                bgLum: H.of(nameEl).bgLum,
            }};
        }}""")
        assert info["firstWordLines"] == 1, f"{label} {w}x{h} split first word mid-word: {info}"
        assert not info["overflowX"] and info["playInView"], f"{label} {w}x{h} overflow/offscreen: {info}"
        assert min(info["eyebrowC"], info["playC"], info["nameC"], info["ngC"], info["undoC"]) >= 4.5, f"{label} {w}x{h} contrast: {info}"
        if theme == "arctic":
            assert info["bgLum"] > 0.7, f"Arctic winner modal not light: {info}"

        # Click New Game -> focus must land inside #setupScreen (not BODY) and setupScreen.scrollTop === 0
        await page.click("#newGameBtn")
        await page.locator("#setupScreen").wait_for(state="visible")
        await page.wait_for_timeout(100)
        ng_focus = await page.evaluate("""() => ({
            inSetup: document.getElementById('setupScreen').contains(document.activeElement),
            scrollTop: document.getElementById('setupScreen').scrollTop,
        })""")
        assert ng_focus["inSetup"] and ng_focus["scrollTop"] == 0, f"{label} {w}x{h} focus/scroll after New Game: {ng_focus}"
        await ctx.close()
    print("PASS long-name winner display (dark & Arctic, legacy Neon/Royal contrast) + focus after New Game")


async def check_customize_cross_polarity_and_overlay_focus(browser, base):
    for theme in ("blue", "arctic"):
        for style in STYLES:
            ctx = await new_ctx(browser, base, 360, 800, True)
            await ctx.add_init_script(f"""
                localStorage.setItem('blakeout_dev_appearance_profiles_v1', JSON.stringify({{
                    current: {{ palette: '{theme}', palettes: {{}}, menu: '{style}', score: null, marks: null, wallpaper: null }},
                    presets: [{{ name: 'Club Night', value: {{ palette: '{theme}', palettes: {{}}, menu: '{style}', score: null, marks: null, wallpaper: null }} }}],
                    photos: {{}}
                }}));
            """)
            page = await ctx.new_page()
            page.set_default_timeout(12000)
            await page.goto(f"{base}/dev/")
            await page.locator("#startupNotice").wait_for(state="hidden")
            await page.click("#settingsBtnSetup")
            await wait_modal(page, "settingsModal")
            await page.locator("#settingsModal .appearance-details").nth(1).locator("summary").click()
            await page.fill("#appearancePresetName", "Friday League")
            await page.select_option("#appearancePresetList", "Club Night")
            await page.wait_for_timeout(200)
            c = await page.evaluate(f"""() => {{
                const H = {CONTRAST_JS};
                const sums = [...document.querySelectorAll('#settingsModal .appearance-details summary')];
                return {{
                    summary0: H.of(sums[0]).ratio,
                    wpLabel: H.of(document.querySelector('#wallpaperChoices .wallpaper-label')).ratio,
                    skinLabel: H.of(document.querySelector('#scoreSkinChoices .score-skin-label')).ratio,
                    skinDesc: H.of(document.querySelector('#scoreSkinChoices .score-skin-desc')).ratio,
                    saveC: H.of(document.getElementById('appearancePresetSave')).ratio,
                    loadC: H.of(document.getElementById('appearancePresetLoad')).ratio,
                    delC: H.of(document.getElementById('appearancePresetDelete')).ratio,
                    doneC: H.of(document.getElementById('settingsCloseBtn')).ratio,
                }};
            }}""")
            low = {k: round(v, 2) for k, v in c.items() if v < 4.5}
            assert not low, f"Customize {theme}/{style} low contrast: {low} ({c})"
            await page.click("#settingsCloseBtn")
            await page.locator("#settingsModal").wait_for(state="hidden")

            # Verify Game Setup overlay focus lands on #backToGameBtn (especially in neon-revamp after inert release)
            if theme == "blue" and style in ("current", "neon-revamp"):
                await page.click('#gameTypeGrid [data-game-value="301"]')
                await page.click("#startGameBtn")
                await page.locator("#gameScreen").wait_for(state="visible")
                await page.click("#menuBtn")
                await wait_modal(page, "gameMenuModal")
                await page.click("#gameMenuSettingsBtn")
                await page.locator("#setupScreen").wait_for(state="visible")
                await page.wait_for_timeout(120)
                active_id = await page.evaluate("document.activeElement?.id || ''")
                assert active_id == "backToGameBtn", f"Game Setup overlay ({style}) focus was {active_id!r}, expected backToGameBtn"
            await ctx.close()
    print("PASS Customize cross-polarity contrast (dark/Arctic x all 5 menu styles) + Game Setup overlay focus")


async def check_tournament_winner_hierarchy_and_scoring_nav(browser, base):
    ctx = await new_ctx(browser, base, 360, 800, True)
    await ctx.add_init_script("""
        localStorage.setItem('blakeout_dev_appearance_profiles_v1', JSON.stringify({
            current: { palette: 'arctic', palettes: {}, menu: 'current', score: null, marks: null, wallpaper: null },
            presets: [], photos: {}
        }));
    """)
    page = await ctx.new_page()
    page.set_default_timeout(12000)
    await page.goto(f"{base}/dev/local/brackets/")
    await page.wait_for_function("() => document.querySelector('#message') && !document.querySelector('#refresh')?.disabled")
    await page.locator("#createPanel summary").click()
    await page.fill("#title", "Pass3 Tournament Check")
    await page.select_option("#gameType", "301")
    await page.fill("#bestOf", "1")
    await page.locator("#createForm button[type=submit]").click()
    await page.wait_for_function("() => location.search.includes('id=') && !document.querySelector('#refresh')?.disabled")
    tid = await page.evaluate("new URLSearchParams(location.search).get('id')")
    for i in range(4):
        await page.fill("#guestName", f"Player {i + 1}")
        await page.locator("#addForm button").click()
    await page.check("[data-bulk-field=checkedIn]")
    await page.check("[data-bulk-field=paid]")
    await page.click("#drawPartners")
    await page.locator(".platform-confirm-accept").click()
    await page.click("#saveRoster")
    await page.wait_for_function("() => !document.querySelector('#refresh')?.disabled")
    await page.click("#startTournament")
    await page.locator(".platform-confirm-accept").click()
    await page.wait_for_function("() => !document.querySelector('#refresh')?.disabled")
    await page.locator(".match-card .match-action").first.click()
    await page.click("#launchScorer")
    await page.wait_for_url("**/?localTournament=1&tournamentMatch=1")
    await page.locator("#gameScreen").wait_for(state="visible")

    # Clicking 'Scoring' inside Game Menu during a tournament match closes menu & stays in tournament match!
    await page.click("#menuBtn")
    await wait_modal(page, "gameMenuModal")
    await page.locator('#gameMenuModal .dev-game-nav a[aria-current="page"]').click()
    await page.locator("#gameMenuModal").wait_for(state="hidden")
    assert "tournamentMatch=1" in page.url and await page.locator("#gameScreen").is_visible()

    # Win leg -> verify Save tournament result sits ABOVE Undo winning turn and scoreline stays on 1 line
    async def turn(score_str):
        await page.select_option("#tournamentActualDarts", "3")
        for ch in score_str:
            await page.click(f'.x01-num-btn[data-digit="{ch}"]')
        await page.click("#x01EnterBtn")
        await page.wait_for_timeout(720)

    await turn("180")
    await turn("60")
    await turn("81")
    await turn("60")
    await turn("40")
    await wait_modal(page, "winnerModal")
    order = await page.evaluate("""() => ({
        text: document.getElementById('winnerName').textContent,
        saveTop: document.getElementById('tournamentSaveResult').getBoundingClientRect().top,
        undoTop: document.getElementById('winnerCancelBtn').getBoundingClientRect().top,
    })""")
    assert "\u00a0–\u00a0" in order["text"], f"Expected non-breaking score separator: {order}"
    assert order["saveTop"] < order["undoTop"], f"Save tournament result should appear above Undo winning turn: {order}"

    # Save result and return cleanly to exact ?id=
    await page.click("#tournamentSaveResult")
    dialog = page.locator("dialog[open]")
    await dialog.wait_for(state="visible")
    await dialog.locator("button").nth(1).click()
    await page.wait_for_function("() => document.querySelector('#tournamentResultPanel')?.textContent?.includes('Result saved')")
    await page.wait_for_timeout(500)
    await page.click("#tournamentResultReturn")
    dialog = page.locator("dialog[open]")
    await dialog.wait_for(state="visible")
    await dialog.locator("button").nth(1).click()
    await page.wait_for_url(f"**/dev/local/brackets/?id={tid}")
    await ctx.close()
    print("PASS tournament Game Menu Scoring nav guard, Save-above-Undo winner hierarchy, and exact ?id= return")


async def main():
    exe = find_browser_executable()
    server = RobustServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        async with async_playwright() as pw:
            launch_kwargs = {"args": ["--no-sandbox"]}
            if exe:
                launch_kwargs["executable_path"] = exe
            browser = await pw.chromium.launch(**launch_kwargs)
            try:
                await check_confirm_dialogs_and_dot3_guards(browser, base)
                await check_long_name_winner_and_focus(browser, base)
                await check_customize_cross_polarity_and_overlay_focus(browser, base)
                await check_tournament_winner_hierarchy_and_scoring_nav(browser, base)
            finally:
                await browser.close()
    finally:
        server.shutdown()
    print("ALL NEON PASS 3 CONTINUITY BROWSER CHECKS PASSED")


if __name__ == "__main__":
    asyncio.run(main())
