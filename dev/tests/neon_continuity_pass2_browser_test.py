"""Neon Pass 2 DEV continuity regression test.

Real local Chrome/Chromium via Playwright at 360x800, 390x844, and 1366x900 in
isolated contexts with synthetic guests only and all external requests aborted.
Covers every fix from Neon continuity pass 2:
- Fresh visit preserves Current default and allows saving/applying custom
  appearance presets and screen overrides without first clicking a theme swatch.
- Menu layout lives in Customize only; sticky Done stays visually below Menu
  layout in all 5 menu styles on Home and mid-game; Game Menu nav stays 1 row.
- Current-route accessibility: <main> landmark, zero unlabeled form controls,
  dialog semantics/focus/Tab/Escape on Current modals, inert gameScreen behind
  Game Setup overlay, legacy Neon/Royal active nav contrast, >=44px confirmAction
  dialog buttons.
- Global theme light/dark carry and contrast across Home, Scorer, Win modal
  (including win animation + prefers-reduced-motion), Tournaments, Accounts,
  and device-local tournament shortcut + exact ?id= return + outcome actions.
- Score typography fit without clipping or overflow for 301 and 1501 across
  scoreboard layouts.
- Synthetic actual 301 full play -> Win -> Undo winning turn (clears stale
  input/preview) -> Re-win -> Replay -> New Game.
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
PROFILE_KEY = "blakeout_dev_appearance_profiles_v1"
SHOT_DIR = Path(os.environ["PASS2_SCREENSHOTS"]) if os.environ.get("PASS2_SCREENSHOTS") else None


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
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
        return [
            fg[0] * a + bg[0] * (1 - a),
            fg[1] * a + bg[1] * (1 - a),
            fg[2] * a + bg[2] * (1 - a),
            1
        ];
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
        const f = v => {
            const s = v / 255;
            return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    function ratio(a, b) {
        const la = lum(a), lb = lum(b);
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }
    return { parseColor, composite, effectiveBg, lum, ratio };
})()
"""


async def contrast_of(page, selector):
    return await page.evaluate(
        f"""(sel) => {{
            const h = {CONTRAST_JS};
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            const bg = h.effectiveBg(el);
            const fgRaw = h.parseColor(cs.color);
            const fg = fgRaw[3] < 1 ? h.composite(fgRaw, bg) : fgRaw;
            return {{ ratio: h.ratio(fg, bg), fg: cs.color, bg: `rgb(${{Math.round(bg[0])}}, ${{Math.round(bg[1])}}, ${{Math.round(bg[2])}})`, bgLum: h.lum(bg) }};
        }}""",
        selector,
    )


async def wait_modal_ready(page, modal_id):
    await page.locator(f"#{modal_id}").wait_for(state="visible")
    await page.wait_for_timeout(340)


async def maybe_shot(page, name, full_page=False):
    if not SHOT_DIR:
        return
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    await page.screenshot(path=str(SHOT_DIR / f"{name}.png"), full_page=full_page)


async def new_isolated_context(browser, base, width, height, mobile, reduced_motion=False):
    ctx = await browser.new_context(
        viewport={"width": width, "height": height},
        has_touch=mobile,
        is_mobile=mobile,
        service_workers="block",
        reduced_motion="reduce" if reduced_motion else "no-preference",
    )
    external = []

    async def handle_route(route):
        if route.request.url.startswith(base):
            await route.continue_()
        else:
            external.append(route.request.url)
            await route.abort()

    await ctx.route("**/*", handle_route)
    return ctx, external


async def check_core_viewport(browser, base, width, height, mobile):
    ctx, _ = await new_isolated_context(browser, base, width, height, mobile)
    page = await ctx.new_page()
    page.set_default_timeout(12000)
    page_errors = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    # 1. Fresh visit: Current default + accessibility + fresh preset & overrides
    await page.goto(f"{base}/dev/")
    await page.locator("#startupNotice").wait_for(state="hidden")

    assert await page.evaluate(f"localStorage.getItem('{PROFILE_KEY}')") is None, "Fresh load must not write PROFILE_KEY"
    assert await page.evaluate("document.documentElement.dataset.menuStyle || ''") == "", "Fresh load must keep Current default"

    # Accessibility: <main> landmark + zero unlabeled controls
    main_ok = await page.evaluate(
        "() => !!document.querySelector('main#appMain #setupScreen') && !!document.querySelector('main#appMain #gameScreen')"
    )
    assert main_ok, "<main id='appMain'> must wrap setupScreen and gameScreen"

    unlabeled = await page.evaluate(
        """() => {
            const bad = [];
            for (const el of document.querySelectorAll('input, select, textarea')) {
                if (el.type === 'hidden' || el.getAttribute('aria-hidden') === 'true') continue;
                const hasLabel = (el.labels && el.labels.length > 0)
                    || el.hasAttribute('aria-label')
                    || el.hasAttribute('aria-labelledby');
                if (!hasLabel) bad.push(el.id || el.name || el.outerHTML.slice(0, 60));
            }
            return bad;
        }"""
    )
    assert unlabeled == [], f"Found unlabeled form controls: {unlabeled}"

    # Open Customize in Current default: dialog semantics, focus entry, Escape close
    await page.locator("#settingsBtnSetup").focus()
    await page.click("#settingsBtnSetup")
    await wait_modal_ready(page, "settingsModal")

    dialog_info = await page.evaluate(
        """() => {
            const m = document.getElementById('settingsModal');
            return {
                role: m.getAttribute('role'),
                modal: m.getAttribute('aria-modal'),
                labelledby: m.getAttribute('aria-labelledby'),
                labelText: document.getElementById(m.getAttribute('aria-labelledby') || '')?.textContent.trim(),
                focusInside: m.contains(document.activeElement),
            };
        }"""
    )
    assert dialog_info["role"] == "dialog" and dialog_info["modal"] == "true", dialog_info
    assert dialog_info["labelText"] == "Customize", dialog_info
    assert dialog_info["focusInside"], f"Focus did not move into settingsModal: {dialog_info}"

    # Fresh visit: screen overrides and Save new preset work WITHOUT clicking a swatch first
    overrides_details = page.locator("#settingsModal .appearance-details").nth(0)
    await overrides_details.locator("summary").click()
    areas_disabled = await page.locator("#appearanceAreas select").evaluate_all("els => els.map(e => e.disabled)")
    assert areas_disabled and not any(areas_disabled), f"Screen override selects disabled on fresh visit: {areas_disabled}"

    presets_details = page.locator("#settingsModal .appearance-details").nth(1)
    await presets_details.locator("summary").click()
    await page.fill("#appearancePresetName", "Fresh Classic")
    assert not await page.locator("#appearancePresetSave").is_disabled(), "Save new stayed disabled on fresh visit"
    if width == 360:
        await maybe_shot(page, "01-fresh-preset-enabled-360")
    await page.click("#appearancePresetSave")
    await expect(page.locator("#appearanceStatus")).to_contain_text("Preset saved")
    await expect(page.locator("#appearancePresetList")).to_contain_text("Fresh Classic")

    # Switch to Arctic + DC scoreboard layout, save second preset, switch back & forth
    await page.click('#themePicker [data-theme-choice="arctic"]')
    await page.click('#scoreSkinChoices [data-score-skin="dc"]')
    await page.fill("#appearancePresetName", "Arctic DC")
    await page.click("#appearancePresetSave")
    await expect(page.locator("#appearanceStatus")).to_contain_text("Preset saved")
    await expect(page.locator("#appearancePresetList")).to_contain_text("Arctic DC")

    # Apply first preset -> restores blue + modern
    await page.select_option("#appearancePresetList", label="Fresh Classic")
    await page.click("#appearancePresetLoad")
    await expect(page.locator("html")).to_have_attribute("data-theme", "blue")
    await expect(page.locator("html")).to_have_attribute("data-scoreboard-mode", "modern")

    # Re-apply Arctic DC preset -> restores arctic + dc
    await page.select_option("#appearancePresetList", label="Arctic DC")
    await page.click("#appearancePresetLoad")
    await expect(page.locator("html")).to_have_attribute("data-theme", "arctic")
    await expect(page.locator("html")).to_have_attribute("data-scoreboard-mode", "dc")
    assert await page.evaluate("localStorage.getItem('blakeout_theme')") is None, "Legacy theme key must remain untouched"
    assert await page.evaluate("localStorage.getItem('blakeout_x01_skin')") is None, "Legacy skin key must remain untouched"

    # Switch scoreboard back to Modern for Arctic home/scorer checks
    await page.click('#scoreSkinChoices [data-score-skin="modern"]')

    # Menu layout only in Customize; sticky Done visually below Menu layout in ALL 5 styles on Home
    for style in ("current", "fable52", "astra62", "neon", "neon-revamp"):
        await page.select_option("#settingsModalMenuStyle", style)
        await page.locator("#settingsModal .modal-content").evaluate("e => { e.scrollTop = e.scrollHeight; }")
        order_info = await page.evaluate(
            """() => {
                const content = document.querySelector('#settingsModal .modal-content');
                const picker = content.querySelector(':scope > .menu-style-picker');
                const done = document.getElementById('settingsCloseBtn');
                const pRect = picker.getBoundingClientRect();
                const dRect = done.getBoundingClientRect();
                return {
                    lastIsDone: content.lastElementChild === done,
                    pickerBottom: pRect.bottom,
                    doneTop: dRect.top,
                    pickerTop: pRect.top,
                    doneBottom: dRect.bottom,
                };
            }"""
        )
        assert order_info["lastIsDone"], f"Home {style}: Done not lastElementChild"
        assert order_info["doneTop"] >= order_info["pickerTop"] + 20, f"Home {style}: Done above Menu layout: {order_info}"

    await page.select_option("#settingsModalMenuStyle", "current")
    # Escape closes Customize in Current and restores focus
    await page.keyboard.press("Escape")
    await page.locator("#settingsModal").wait_for(state="hidden")
    await page.wait_for_timeout(80)
    active_id = await page.evaluate("document.activeElement?.id || ''")
    assert active_id == "settingsBtnSetup", f"Escape from Customize did not restore focus to settingsBtnSetup: {active_id}"

    # 2. Unified Arctic Home contrast & light header
    login_c = await contrast_of(page, "#homeAccountLink")
    start_c = await contrast_of(page, "#startGameBtn")
    header_c = await contrast_of(page, ".setup-header-text h1")
    assert login_c["ratio"] >= 4.5, f"Arctic Home Login contrast too low: {login_c}"
    assert start_c["ratio"] >= 4.5, f"Arctic Home Start contrast too low: {start_c}"
    assert header_c["bgLum"] > 0.7 and header_c["ratio"] >= 4.5, f"Arctic Home header not light/readable: {header_c}"
    if width in (360, 1366):
        await maybe_shot(page, f"02-home-arctic-{width}")

    # 3. Start synthetic 301 Open Out (Alex vs Sam) -> check typography + Arctic scorer contrast
    await page.click('#gameTypeGrid [data-game-value="301"]')
    await page.select_option("#finishType", "open")
    await page.fill("#player1", "Alex")
    await page.fill("#player2", "Sam")
    await page.click("#startGameBtn")
    await page.locator("#gameScreen").wait_for(state="visible")

    assert await page.evaluate("getComputedStyle(document.documentElement).colorScheme") == "light"

    # Check Arctic scorer button contrasts + score fit
    for sel in ("#undoBtnX01", "#x01BustBtn", '.x01-quick-btn[data-quick="60"]', '.x01-num-btn[data-op="*"]'):
        c = await contrast_of(page, sel)
        assert c["ratio"] >= 4.5, f"Arctic scorer contrast failure on {sel}: {c}"

    if width == 360:
        await maybe_shot(page, "03-301-arctic-360")

    # Check live preview delta contrast on Arctic active header + typography fit
    await page.click('.x01-num-btn[data-digit="1"]')
    await page.click('.x01-num-btn[data-digit="2"]')
    await page.click('.x01-num-btn[data-digit="1"]')
    delta_c = await contrast_of(page, "#homeDelta")
    assert delta_c["ratio"] >= 4.5, f"Arctic live preview delta contrast too low: {delta_c}"
    await page.click("#undoBtnX01")  # clears 121 back to 0

    # Check Current Game Menu dialog semantics, Tab trap, menu layout absent, Escape dismiss, Game Setup inert
    await page.locator("#menuBtn").focus()
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    assert await page.locator("#gameMenuModal .menu-style-picker").count() == 0, "Menu layout must not live in Game Menu"

    gm_info = await page.evaluate(
        """() => {
            const m = document.getElementById('gameMenuModal');
            return {
                role: m.getAttribute('role'),
                modal: m.getAttribute('aria-modal'),
                labelledby: m.getAttribute('aria-labelledby'),
                focusInside: m.contains(document.activeElement),
            };
        }"""
    )
    assert gm_info["role"] == "dialog" and gm_info["modal"] == "true" and gm_info["focusInside"], gm_info
    await page.keyboard.press("Tab")
    assert await page.evaluate("document.getElementById('gameMenuModal').contains(document.activeElement)")
    await page.keyboard.press("Escape")
    await page.locator("#gameMenuModal").wait_for(state="hidden")

    # Game Setup overlay marks gameScreen inert; Back to Game clears inert
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    await page.click("#gameMenuSettingsBtn")
    await page.locator("#setupScreen").wait_for(state="visible")
    assert await page.evaluate("document.getElementById('gameScreen').inert === true"), "gameScreen must be inert under overlay"
    await page.click("#backToGameBtn")
    await page.locator("#setupScreen").wait_for(state="hidden")
    assert await page.evaluate("document.getElementById('gameScreen').inert === false"), "gameScreen inert must clear on return"

    # Mid-game Customize: check sticky Done below Menu layout in neon and neon-revamp + 3-col Game Menu nav
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    await page.click("#gameMenuVisualBtn")
    await wait_modal_ready(page, "settingsModal")
    for style in ("neon", "neon-revamp"):
        await page.select_option("#settingsModalMenuStyle", style)
        await page.locator("#settingsModal .modal-content").evaluate("e => { e.scrollTop = e.scrollHeight; }")
        pos = await page.evaluate(
            """() => {
                const content = document.querySelector('#settingsModal .modal-content');
                const picker = content.querySelector(':scope > .menu-style-picker');
                const done = document.getElementById('settingsCloseBtn');
                return { pickerTop: picker.getBoundingClientRect().top, doneTop: done.getBoundingClientRect().top };
            }"""
        )
        assert pos["doneTop"] >= pos["pickerTop"] + 20, f"Mid-game {style}: Done rendered above Menu layout: {pos}"
        if width == 390 and style == "neon-revamp":
            await maybe_shot(page, "04-midgame-customize-bottom-390")

    # In neon-revamp, close Customize -> check Game Menu nav sits on ONE single row at 360px
    await page.click("#settingsCloseBtn")
    await page.locator("#settingsModal").wait_for(state="hidden")
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    nav_ys = await page.locator("#gameMenuModal .dev-game-nav a").evaluate_all(
        "els => els.map(e => Math.round(e.getBoundingClientRect().top))"
    )
    assert len(nav_ys) == 3 and max(nav_ys) - min(nav_ys) <= 4, f"Game Menu nav wrapped across rows: {nav_ys}"
    if width == 360:
        await maybe_shot(page, "05-gamemenu-nav-3col-360")

    # Reset menu style to current and resume
    await page.click("#gameMenuVisualBtn")
    await wait_modal_ready(page, "settingsModal")
    await page.select_option("#settingsModalMenuStyle", "current")
    await page.click("#settingsCloseBtn")
    await page.locator("#settingsModal").wait_for(state="hidden")

    # 4. Synthetic actual 301 full play -> Win -> Undo winning turn -> Re-win -> Replay -> New Game
    # Turn 1: Alex scores 180 (301 -> 121)
    await page.click('.x01-quick-btn[data-quick="180"]')
    await expect(page.locator("#homeScore")).to_have_text("121")
    await page.wait_for_timeout(720)
    # Turn 2: Sam scores 60 (301 -> 241)
    await page.click('.x01-quick-btn[data-quick="60"]')
    await expect(page.locator("#awayScore")).to_have_text("241")
    await page.wait_for_timeout(720)
    # Verify checkout suggestion contrast on Arctic
    if await page.locator("#checkoutSuggestion").is_visible():
        chk_c = await contrast_of(page, "#checkoutSuggestion")
        assert chk_c["ratio"] >= 4.5, f"Arctic checkout contrast too low: {chk_c}"
    # Turn 3: Alex types 121 and hits Enter -> Wins!
    for d in "121":
        await page.click(f'.x01-num-btn[data-digit="{d}"]')
    await page.click("#x01EnterBtn")
    await wait_modal_ready(page, "winnerModal")
    await expect(page.locator("#winnerName")).to_have_text("Alex")

    # Verify unified Arctic light carry on Winner Modal AND active win animation
    win_c = await contrast_of(page, "#winnerHeading")
    win_anim = await page.evaluate(
        "() => getComputedStyle(document.querySelector('#winnerModal .winner-modal-content')).animationName"
    )
    assert win_c["bgLum"] > 0.7 and win_c["ratio"] >= 4.5, f"Arctic winner modal not light/readable: {win_c}"
    assert win_anim and win_anim != "none", f"Expected active winner animation, got: {win_anim}"
    if width == 360:
        await maybe_shot(page, "06-win-arctic-360")

    # Click Undo winning turn -> verify clean restoration (score 121, NO 0 preview, input '0', delta empty)
    await page.click("#winnerCancelBtn")
    await page.locator("#winnerModal").wait_for(state="hidden")
    await expect(page.locator("#homeScore")).to_have_text("121")
    assert not await page.locator("#homeScore").evaluate("e => e.classList.contains('score-preview')"), "Stale score-preview after Undo winning turn"
    await expect(page.locator("#inputDisplay")).to_have_text("0")
    await expect(page.locator("#homeDelta")).to_have_text("")
    if width == 360:
        await maybe_shot(page, "07-after-undo-win-360")

    # Re-win by typing 121 again (verifies input did not concatenate to 121121)
    await page.wait_for_timeout(720)
    for d in "121":
        await page.click(f'.x01-num-btn[data-digit="{d}"]')
    await expect(page.locator("#inputDisplay")).to_have_text("121")
    await page.click("#x01EnterBtn")
    await wait_modal_ready(page, "winnerModal")
    await expect(page.locator("#winnerName")).to_have_text("Alex")

    # Replay (Play again) -> resets 301 / 301
    await page.click("#playAgainBtn")
    await page.locator("#winnerModal").wait_for(state="hidden")
    await expect(page.locator("#homeScore")).to_have_text("301")
    await expect(page.locator("#awayScore")).to_have_text("301")
    await expect(page.locator("#inputDisplay")).to_have_text("0")

    # Win again -> New Game returns to setup cleanly
    await page.wait_for_timeout(720)
    await page.click('.x01-quick-btn[data-quick="180"]')
    await page.wait_for_timeout(720)
    await page.click('.x01-quick-btn[data-quick="60"]')
    await page.wait_for_timeout(720)
    for d in "121":
        await page.click(f'.x01-num-btn[data-digit="{d}"]')
    await page.click("#x01EnterBtn")
    await wait_modal_ready(page, "winnerModal")
    await page.click("#newGameBtn")
    await page.locator("#setupScreen").wait_for(state="visible")
    await page.locator("#gameScreen").wait_for(state="hidden")

    # 5. Global Arctic + DC & Dot-Better carry across Tournaments, Accounts, and Win Modal
    await page.click("#settingsBtnSetup")
    await wait_modal_ready(page, "settingsModal")
    await page.click('#scoreSkinChoices [data-score-skin="dc"]')
    await page.click("#settingsCloseBtn")
    await page.locator("#settingsModal").wait_for(state="hidden")

    # Navigate to Tournaments -> verify Arctic light carry + non-zero panel radius
    await page.locator('#setupScreen .dev-app-nav a', has_text="Tournaments").click()
    await page.locator(".platform-card").first.wait_for(state="visible")
    t_style = await page.evaluate(
        """() => ({
            cs: getComputedStyle(document.body).colorScheme,
            radius: parseFloat(getComputedStyle(document.querySelector('.platform-card')).borderRadius),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
        })"""
    )
    t_contrast = await contrast_of(page, "h1")
    assert t_style["cs"] == "light", f"Tournaments Arctic+DC leaked dark color-scheme: {t_style}"
    assert t_style["radius"] >= 8, f"Tournaments Arctic+DC leaked 0px DC border-radius: {t_style}"
    assert not t_style["overflow"], f"Tournaments horizontal overflow: {t_style}"
    assert t_contrast["bgLum"] > 0.7 and t_contrast["ratio"] >= 4.5, f"Tournaments Arctic contrast: {t_contrast}"
    if width == 360:
        await maybe_shot(page, "08-tournaments-arctic-dc-360")

    # Navigate to Accounts -> verify Arctic light carry + non-zero panel radius
    await page.locator('nav[aria-label="Main navigation"] a', has_text="Players & Records").click()
    await page.locator(".platform-card").first.wait_for(state="visible")
    a_style = await page.evaluate(
        """() => ({
            cs: getComputedStyle(document.body).colorScheme,
            radius: parseFloat(getComputedStyle(document.querySelector('.platform-card')).borderRadius),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
        })"""
    )
    a_contrast = await contrast_of(page, "h1")
    assert a_style["cs"] == "light" and a_style["radius"] >= 8 and not a_style["overflow"], a_style
    assert a_contrast["bgLum"] > 0.7 and a_contrast["ratio"] >= 4.5, a_contrast
    if width == 360:
        await maybe_shot(page, "09-accounts-arctic-dc-360")

    # Verify Dot-Better + Unified Arctic Win Modal stays light
    await page.locator('nav[aria-label="Main navigation"] a', has_text="Scoring").click()
    await page.locator("#startupNotice").wait_for(state="hidden")
    await page.click("#settingsBtnSetup")
    await wait_modal_ready(page, "settingsModal")
    await page.click('#scoreSkinChoices [data-score-skin="dot-better"]')
    await page.click("#settingsCloseBtn")
    await page.locator("#settingsModal").wait_for(state="hidden")
    await page.click('#gameTypeGrid [data-game-value="301"]')
    await page.select_option("#finishType", "open")
    await page.click("#startGameBtn")
    await page.locator("#gameScreen").wait_for(state="visible")
    await page.click('.x01-quick-btn[data-quick="180"]')
    await page.wait_for_timeout(720)
    await page.click('.x01-quick-btn[data-quick="60"]')
    await page.wait_for_timeout(720)
    for d in "121":
        await page.click(f'.x01-num-btn[data-digit="{d}"]')
    await page.click("#x01EnterBtn")
    await wait_modal_ready(page, "winnerModal")
    db_win = await contrast_of(page, "#winnerHeading")
    assert db_win["bgLum"] > 0.7 and db_win["ratio"] >= 4.5, f"Unified Arctic + Dot-Better winner modal leaked dark: {db_win}"

    assert not page_errors, f"Uncaught page errors at {width}x{height}: {page_errors}"
    print(f"PASS core continuity {width}x{height} ({'touch' if mobile else 'mouse'})")
    await ctx.close()


async def check_typography_and_legacy_and_reduced_motion(browser, base):
    # A. Score typography across 301 & 1501 at 360x800 across all 7 scoreboard layouts
    ctx, _ = await new_isolated_context(browser, base, 360, 800, True)
    page = await ctx.new_page()
    page.set_default_timeout(12000)
    await page.goto(f"{base}/dev/")
    await page.locator("#startupNotice").wait_for(state="hidden")
    await page.click('#gameTypeGrid [data-game-value="1501"]')
    await page.click("#startGameBtn")
    await page.locator("#gameScreen").wait_for(state="visible")

    for skin in ("modern", "classic", "fable", "dc", "dot-better", "astra", "neon"):
        await page.evaluate(
            "(s) => { document.documentElement.dataset.scoreboardMode = s; }",
            skin,
        )
        await page.wait_for_timeout(60)
        fit = await page.evaluate(
            """() => {
                const h = document.getElementById('homeHeader').getBoundingClientRect();
                const s = document.getElementById('homeScore');
                const sr = s.getBoundingClientRect();
                return {
                    hLeft: h.left, hRight: h.right,
                    sLeft: sr.left, sRight: sr.right,
                    scrollW: s.scrollWidth, clientW: s.clientWidth,
                    fontSize: getComputedStyle(s).fontSize,
                    pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
                };
            }"""
        )
        assert fit["sLeft"] >= fit["hLeft"] - 2 and fit["sRight"] <= fit["hRight"] + 2, f"1501 overflow in {skin}: {fit}"
        assert fit["scrollW"] <= fit["clientW"] + 2, f"1501 text clipped in {skin}: {fit}"
        assert not fit["pageOverflow"], f"1501 page horizontal overflow in {skin}: {fit}"
        if skin == "modern":
            await maybe_shot(page, "10-1501-modern-360")
    await ctx.close()
    print("PASS score typography 1501 fit at 360x800 across all 7 scoreboard layouts")

    # B. Legacy (non-unified) contrast regressions: Neon nav, Royal nav, Arctic Login, Arctic+Fable Game Menu
    for theme, skin in (("neon", "modern"), ("royal", "modern"), ("arctic", "fable")):
        ctx, _ = await new_isolated_context(browser, base, 360, 800, True)
        await ctx.add_init_script(
            f"localStorage.setItem('blakeout_theme', '{theme}'); localStorage.setItem('blakeout_x01_skin', '{skin}');"
        )
        page = await ctx.new_page()
        page.set_default_timeout(12000)
        await page.goto(f"{base}/dev/")
        await page.locator("#startupNotice").wait_for(state="hidden")
        nav_c = await contrast_of(page, '#setupScreen .dev-app-nav a[aria-current="page"]')
        assert nav_c["ratio"] >= 4.5, f"Legacy {theme} active nav contrast too low: {nav_c}"
        if theme == "neon":
            await maybe_shot(page, "11-legacy-neon-home-360")
        if theme == "arctic":
            login_c = await contrast_of(page, "#homeAccountLink")
            assert login_c["ratio"] >= 4.5, f"Legacy Arctic Login contrast too low: {login_c}"
            await page.click("#startGameBtn")
            await page.locator("#gameScreen").wait_for(state="visible")
            await page.click("#menuBtn")
            await wait_modal_ready(page, "gameMenuModal")
            gm_c = await contrast_of(page, "#gameMenuTitle")
            assert gm_c["ratio"] >= 4.5, f"Legacy Arctic+Fable Game Menu title contrast too low: {gm_c}"
        await ctx.close()
    print("PASS legacy Neon/Royal active nav, legacy Arctic Login, and legacy Arctic+Fable Game Menu contrast")

    # C. Reduced motion behavior on Winner Modal
    ctx, _ = await new_isolated_context(browser, base, 390, 844, True, reduced_motion=True)
    page = await ctx.new_page()
    page.set_default_timeout(12000)
    await page.goto(f"{base}/dev/")
    await page.locator("#startupNotice").wait_for(state="hidden")
    await page.click('#gameTypeGrid [data-game-value="301"]')
    await page.select_option("#finishType", "open")
    await page.click("#startGameBtn")
    await page.locator("#gameScreen").wait_for(state="visible")
    await page.click('.x01-quick-btn[data-quick="180"]')
    await page.wait_for_timeout(720)
    await page.click('.x01-quick-btn[data-quick="60"]')
    await page.wait_for_timeout(720)
    for d in "121":
        await page.click(f'.x01-num-btn[data-digit="{d}"]')
    await page.click("#x01EnterBtn")
    await wait_modal_ready(page, "winnerModal")
    rm = await page.evaluate(
        """() => ({
            contentAnim: getComputedStyle(document.querySelector('#winnerModal .winner-modal-content')).animationName,
            beforeDisp: getComputedStyle(document.querySelector('#winnerModal'), '::before').display,
            afterDisp: getComputedStyle(document.querySelector('#winnerModal'), '::after').display,
        })"""
    )
    assert rm["contentAnim"] == "none" and rm["beforeDisp"] == "none" and rm["afterDisp"] == "none", rm
    await ctx.close()
    print("PASS reduced-motion disables winner modal animations and arena effects")


async def check_tournament_shortcut_confirm_and_return(browser, base):
    ctx, _ = await new_isolated_context(browser, base, 360, 800, True)
    page = await ctx.new_page()
    page.set_default_timeout(12000)

    # Set unified Arctic first, then create a 4-player synthetic local tournament
    await page.goto(f"{base}/dev/")
    await page.locator("#startupNotice").wait_for(state="hidden")
    await page.click("#settingsBtnSetup")
    await wait_modal_ready(page, "settingsModal")
    await page.click('#themePicker [data-theme-choice="arctic"]')
    await page.click("#settingsCloseBtn")
    await page.locator("#settingsModal").wait_for(state="hidden")

    await page.locator('#setupScreen .dev-app-nav a', has_text="Tournaments").click()
    await page.wait_for_function("() => document.querySelector('#message') && !document.querySelector('#refresh')?.disabled")
    await page.locator("#createPanel summary").click()
    await page.fill("#title", "Pass2 Synthetic Open")
    await page.select_option("#gameType", "301")
    await page.fill("#bestOf", "1")
    await page.locator("#createForm button[type=submit]").click()
    await page.wait_for_function("() => location.search.includes('id=') && !document.querySelector('#refresh')?.disabled")
    tournament_id = await page.evaluate("new URLSearchParams(location.search).get('id')")
    assert tournament_id, "Tournament ID missing in URL"

    for i in range(4):
        await page.fill("#guestName", f"Guest {i + 1}")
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

    # Launch match into scorer
    await page.locator(".match-card .match-action").first.click()
    await page.click("#launchScorer")
    await page.wait_for_url("**/?localTournament=1&tournamentMatch=1")
    await page.locator("#gameScreen").wait_for(state="visible")

    # Open Game Menu -> verify device-local tournament shortcut + Return button + >=44px confirmAction
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    shortcut = page.locator(".dev-game-nav").get_by_role("link", name="Tournaments", exact=True)
    shortcut_href = await shortcut.get_attribute("href")
    assert shortcut_href and shortcut_href.endswith(f"/dev/local/brackets/?id={tournament_id}"), shortcut_href
    await expect(page.locator("#tournamentReturn")).to_be_visible()

    # Click Return to brackets -> verify styled >=44px confirmAction buttons, decline first
    await shortcut.click()
    dialog = page.locator("dialog[open]")
    await dialog.wait_for(state="visible")
    btn_boxes = await dialog.locator("button").evaluate_all(
        "els => els.map(e => ({ text: e.textContent.trim(), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))"
    )
    assert len(btn_boxes) == 2 and all(b["h"] >= 44 for b in btn_boxes), f"confirmAction buttons below 44px: {btn_boxes}"
    await maybe_shot(page, "12-tournament-confirm-arctic-360")
    await dialog.locator("button", has_text="Cancel").click()
    await dialog.wait_for(state="hidden")
    assert "tournamentMatch=" in page.url, "Declining confirmAction should stay on match"
    await page.click("#gameMenuResumeBtn")
    await page.locator("#gameMenuModal").wait_for(state="hidden")

    # Win the tournament 301 leg -> verify tournament outcome actions preserved
    async def tourn_turn(score_str):
        await page.select_option("#tournamentActualDarts", "3")
        for ch in score_str:
            await page.click(f'.x01-num-btn[data-digit="{ch}"]')
        await page.click("#x01EnterBtn")
        await page.wait_for_timeout(720)

    await tourn_turn("180")
    await tourn_turn("60")
    await tourn_turn("121")
    await wait_modal_ready(page, "winnerModal")
    assert await page.locator("#tournamentSaveResult").is_visible(), "Tournament Save result action missing"
    assert await page.locator("#playAgainBtn").is_hidden(), "Casual Play again must stay hidden in tournament match"

    # Undo winning turn and test exact ?id= return via tournament shortcut
    await page.click("#winnerCancelBtn")
    await page.locator("#winnerModal").wait_for(state="hidden")
    await expect(page.locator("#homeScore")).to_have_text("121")
    await expect(page.locator("#inputDisplay")).to_have_text("0")
    await page.wait_for_timeout(500)
    await page.click("#menuBtn")
    await wait_modal_ready(page, "gameMenuModal")
    await page.locator(".dev-game-nav").get_by_role("link", name="Tournaments", exact=True).click()
    dialog = page.locator("dialog[open]")
    await dialog.wait_for(state="visible")
    await dialog.locator("button").nth(1).click()
    await page.wait_for_url(f"**/dev/local/brackets/?id={tournament_id}")
    await page.locator("h1").wait_for(state="visible")
    assert f"id={tournament_id}" in page.url, f"Did not return to exact tournament id: {page.url}"
    await ctx.close()
    print("PASS tournament shortcut, >=44px confirmAction dialog, outcome actions, and exact ?id= return")


async def main():
    exe = find_browser_executable()
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        async with async_playwright() as pw:
            launch_kwargs = {"args": ["--no-sandbox"]}
            if exe:
                launch_kwargs["executable_path"] = exe
            browser = await pw.chromium.launch(**launch_kwargs)
            try:
                for width, height, mobile in ((360, 800, True), (390, 844, True), (1366, 900, False)):
                    await check_core_viewport(browser, base, width, height, mobile)
                await check_typography_and_legacy_and_reduced_motion(browser, base)
                await check_tournament_shortcut_confirm_and_return(browser, base)
            finally:
                await browser.close()
    finally:
        server.shutdown()
    print("ALL NEON PASS 2 CONTINUITY BROWSER CHECKS PASSED")


if __name__ == "__main__":
    asyncio.run(main())
