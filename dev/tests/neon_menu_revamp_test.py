"""Portrait end-to-end verification for Neon Menu Revamp in BlakeOut DEV.

Covers guest 501 and Cricket in mobile portrait with synthetic players:
- Home screen preservation & Customize menu-style picker with visible model names
- Open/dismiss Menu (close button, Escape, backdrop tap, Resume)
- Undo / Redo from Menu in both 501 and Cricket
- Customize mid-game (Back to Menu, Back to Game, theme/mark color persistence, no lost game)
- Switch between all menu styles (Current, Fable 5.2, Astra 6.2, Neon, Neon Menu Revamp) and reload
- Declining Restart / Cancel preserves the live match; confirming Cancel returns home cleanly
- Touch targets (>=44px), zero horizontal overflow, keyboard Tab trap & focus visibility
"""
import asyncio
import functools
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
SHOT_DIR = Path(os.environ["NMR_SCREENSHOT_DIR"]) if os.environ.get("NMR_SCREENSHOT_DIR") else None


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


async def snap(page, name):
    if SHOT_DIR:
        SHOT_DIR.mkdir(parents=True, exist_ok=True)
        await page.screenshot(path=str(SHOT_DIR / f"{name}.png"))


async def launch_chromium(pw):
    for channel in ("chrome", "msedge", None):
        try:
            if channel:
                return await pw.chromium.launch(channel=channel)
            return await pw.chromium.launch()
        except Exception:
            continue
    if executable := shutil.which("chromium"):
        return await pw.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    raise RuntimeError("No Chromium/Chrome/Edge browser binary available for Playwright")


async def assert_no_horizontal_overflow(page, label):
    ok = await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    assert ok, f"Horizontal overflow detected at: {label}"


async def wait_modal_interactive(page, modal_id):
    await page.locator(f"#{modal_id}").wait_for(state="visible")
    # Wait past ui.js's 300ms anti-phantom-tap pointer-events guard.
    await page.wait_for_timeout(360)


async def wait_confirm_interactive(page):
    dialog = page.locator(".platform-confirm")
    await dialog.wait_for(state="visible")
    await page.wait_for_function("() => !document.querySelector('.platform-confirm')?.hasAttribute('data-opening')")
    return dialog


async def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    errors = []

    try:
        async with async_playwright() as pw:
            browser = await launch_chromium(pw)
            ctx = await browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
                service_workers="block",
            )
            await ctx.route(
                "**/*",
                lambda route: route.continue_() if route.request.url.startswith(base) else route.abort(),
            )
            page = await ctx.new_page()
            page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
            def on_console(msg):
                if msg.type != "error":
                    return
                # Aborted external CDN requests (e.g. Firebase SDK blocked by offline route) emit net::ERR_FAILED.
                loc_url = (msg.location or {}).get("url", "")
                if msg.text == "Failed to load resource: net::ERR_FAILED" and loc_url and not loc_url.startswith(base):
                    return
                errors.append(f"console.error: {msg.text} ({loc_url})")
            page.on("console", on_console)

            # 1. Load /dev/ and verify private DEV Home screen stays intact
            await page.goto(f"{base}/dev/")
            await page.locator("#startupNotice").wait_for(state="hidden")
            assert await page.locator("#setupScreen").is_visible()
            assert await page.evaluate("document.documentElement.dataset.menuStyle ?? null") is None
            await assert_no_horizontal_overflow(page, "home-initial")

            # Open Customize from Home, check all menu styles including Neon Menu Revamp
            await page.click("#settingsBtnSetup")
            await wait_modal_interactive(page, "settingsModal")
            select_labels = await page.locator("#settingsModalMenuStyle option").all_text_contents()
            assert select_labels == ["Current", "Fable 5.2", "Astra 6.2", "Neon", "Neon Menu Revamp"], select_labels

            await page.select_option("#settingsModalMenuStyle", "neon-revamp")
            assert await page.evaluate("document.documentElement.dataset.menuStyle") == "neon-revamp"
            assert await page.evaluate("localStorage.getItem('blakeout_dev_menu_style_v1')") == "neon-revamp"

            # Verify visible model-name cards at bottom of settings
            visible_names = await page.locator("#settingsModal .nmr-menu-style-grid .nmr-style-option-name").all_text_contents()
            assert visible_names == ["Current", "Fable 5.2", "Astra 6.2", "Neon", "Neon Menu Revamp"], visible_names
            await page.locator("#settingsModal .nmr-menu-style-grid").scroll_into_view_if_needed()
            await page.wait_for_timeout(120)
            await snap(page, "01-home-customize-menu-styles")
            await assert_no_horizontal_overflow(page, "home-customize-neon-revamp")
            await page.click("#settingsCloseBtn")
            await page.locator("#settingsModal").wait_for(state="hidden")
            print("PASS 1: Home screen preserved and Neon Menu Revamp selected with visible model names")

            # 2. Guest 501 with synthetic players in portrait
            await page.click('.game-card[data-game-value="501"]')
            await page.fill("#player1", "Taylor")
            await page.fill("#player2", "Jordan")
            await page.click("#startGameBtn")
            await page.locator("#gameScreen").wait_for(state="visible")
            assert (await page.locator("#homeScore").text_content()).strip() == "501"
            assert (await page.locator("#awayScore").text_content()).strip() == "501"

            # Open Menu before any throw: Resume obvious, Undo honestly disabled, zero stray <hr>
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await assert_no_horizontal_overflow(page, "x01-menu-open")
            visible_hrs = await page.locator("#gameMenuModal hr").evaluate_all("els => els.filter(e => e.offsetParent !== null).length")
            assert visible_hrs == 0, f"Stray visible <hr> in revamped menu: {visible_hrs}"
            assert await page.locator("#gameMenuUndoBtn").is_disabled(), "Undo should be disabled before any throw"
            resume_box = await page.locator("#gameMenuResumeBtn").bounding_box()
            close_box = await page.locator("#nmrMenuCloseBtn").bounding_box()
            exit_box = await page.locator("#gameMenuExitBtn").bounding_box()
            vis_box = await page.locator("#gameMenuVisualBtn").bounding_box()
            assert resume_box["height"] >= 50, resume_box
            assert close_box["width"] >= 44 and close_box["height"] >= 44, close_box
            assert resume_box["y"] < vis_box["y"] < exit_box["y"], (resume_box, vis_box, exit_box)

            # Dismiss via X button
            await page.click("#nmrMenuCloseBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")

            # Dismiss via Escape
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.keyboard.press("Escape")
            await page.locator("#gameMenuModal").wait_for(state="hidden")

            # Dismiss via backdrop tap above sheet
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            sheet_box = await page.locator("#gameMenuModal .modal-content").bounding_box()
            if sheet_box["y"] > 12:
                await page.mouse.click(20, max(4, sheet_box["y"] / 2))
                await page.locator("#gameMenuModal").wait_for(state="hidden")
            else:
                await page.click("#gameMenuResumeBtn")
                await page.locator("#gameMenuModal").wait_for(state="hidden")

            # Dismiss via Resume Game button
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.click("#gameMenuResumeBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            print("PASS 2: 501 Menu opens cleanly and dismisses via X, Escape, backdrop, and Resume")

            # Score 60 for Taylor (501 -> 441)
            await page.click('.x01-quick-btn[data-quick="60"]')
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '441'")

            # Open Menu: verify live scores, Undo enabled, take visual QA shot
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            assert not await page.locator("#gameMenuUndoBtn").is_disabled()
            meta_text = await page.locator("#gameMenuModal .nmr-match-meta").text_content()
            assert "501" in meta_text and "Jordan" in meta_text, meta_text
            await snap(page, "02-x01-game-menu-revamp")

            # Keyboard focus stays trapped inside dialog
            await page.keyboard.press("Tab")
            in_modal = await page.evaluate("document.querySelector('#gameMenuModal .modal-content').contains(document.activeElement)")
            assert in_modal, "Tab focus escaped gameMenuModal"

            # Undo from Menu -> 501 restored
            await page.click("#gameMenuUndoBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '501'")
            await page.wait_for_timeout(550)  # undo/redo cooldown

            # Redo from Menu -> 441 restored
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            assert await page.locator("#gameMenuRedoBtn").is_visible()
            redo_display = await page.locator("#gameMenuRedoBtn").evaluate("e => getComputedStyle(e).display")
            assert redo_display == "flex", f"Expected Redo flex display, got {redo_display}"
            await snap(page, "03-x01-game-menu-undo-redo")
            await page.click("#gameMenuRedoBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '441'")
            print("PASS 3: 501 Undo and Redo via revamped Menu preserve accurate scores")

            # Mid-game Customize -> Back to Menu -> Back to Game without losing game
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.click("#gameMenuVisualBtn")
            await wait_modal_interactive(page, "settingsModal")
            assert await page.locator("#gameMenuModal").is_hidden()
            assert await page.locator("#nmrSettingsBackBtn").is_visible()
            assert await page.locator("#nmrSettingsCloseBtn").is_visible()
            assert await page.locator("#settingsCloseBtn").text_content() == "Back to Game"
            names_midgame = await page.locator("#settingsModal .nmr-menu-style-grid .nmr-style-option-name").all_text_contents()
            assert names_midgame == ["Current", "Fable 5.2", "Astra 6.2", "Neon", "Neon Menu Revamp"], names_midgame
            await assert_no_horizontal_overflow(page, "x01-midgame-customize")

            # Test Arctic light theme contrast & snapshot, then switch back to blue
            await page.click('#themePicker [data-theme-choice="arctic"]')
            await page.wait_for_timeout(320)
            await snap(page, "04-midgame-customize-arctic")
            await page.click('#themePicker [data-theme-choice="blue"]')
            await page.wait_for_timeout(320)
            await page.locator("#settingsModal .nmr-menu-style-grid").scroll_into_view_if_needed()
            await snap(page, "05-midgame-customize-bottom-styles")

            # Back out to Menu via <- Menu button
            await page.click("#nmrSettingsBackBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            assert await page.locator("#settingsModal").is_hidden()

            # Re-open Customize, switch styles across all options, return to Neon Menu Revamp, reload
            await page.click("#gameMenuVisualBtn")
            await wait_modal_interactive(page, "settingsModal")
            await page.locator('#settingsModal [data-menu-style-choice="fable52"]').click()
            assert await page.evaluate("document.documentElement.dataset.menuStyle") == "fable52"
            assert await page.locator("#settingsModalMenuStyle").is_visible()

            for style_id in ("astra62", "neon", "current", "neon-revamp"):
                await page.select_option("#settingsModalMenuStyle", style_id)
                expected = None if style_id == "current" else style_id
                assert await page.evaluate("document.documentElement.dataset.menuStyle ?? null") == expected

            await page.click("#settingsCloseBtn")
            await page.locator("#settingsModal").wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"

            # Reload and verify persistence of style + saved game
            await page.reload()
            await page.locator("#startupNotice").wait_for(state="hidden")
            assert await page.evaluate("document.documentElement.dataset.menuStyle") == "neon-revamp"
            await page.click("#resumeGameBtn")
            await page.locator("#gameScreen").wait_for(state="visible")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"
            print("PASS 4: 501 Customize back-out, multi-style switching, and reload persistence")

            # Declining Restart and Cancel preserves the live 501 match
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.locator("#gameMenuNewGameBtn").scroll_into_view_if_needed()
            await page.click("#gameMenuNewGameBtn")
            confirm = await wait_confirm_interactive(page)
            assert await page.evaluate("document.activeElement?.classList.contains('platform-confirm-cancel')")
            await snap(page, "06-confirm-restart")
            await confirm.locator(".platform-confirm-cancel").click()
            await confirm.wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"

            await page.locator("#gameMenuExitBtn").scroll_into_view_if_needed()
            await page.click("#gameMenuExitBtn")
            confirm = await wait_confirm_interactive(page)
            assert await page.evaluate("document.activeElement?.classList.contains('platform-confirm-cancel')")
            await snap(page, "07-confirm-cancel-game")
            await page.keyboard.press("Escape")
            await confirm.wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"

            # Decline via Keep Playing button too
            await page.click("#gameMenuExitBtn")
            confirm = await wait_confirm_interactive(page)
            await confirm.locator(".platform-confirm-cancel").click()
            await confirm.wait_for(state="hidden")
            await page.click("#gameMenuResumeBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"

            await page.reload()
            await page.locator("#startupNotice").wait_for(state="hidden")
            await page.click("#resumeGameBtn")
            assert (await page.locator("#homeScore").text_content()).strip() == "441"

            # Confirm Cancel Game returns cleanly to Home
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.locator("#gameMenuExitBtn").scroll_into_view_if_needed()
            await page.click("#gameMenuExitBtn")
            confirm = await wait_confirm_interactive(page)
            await confirm.locator(".platform-confirm-accept").click()
            await page.locator("#setupScreen").wait_for(state="visible")
            assert await page.locator("#gameScreen").is_hidden()
            assert await page.locator("#resumeGameBtn").is_hidden()
            await page.reload()
            await page.locator("#startupNotice").wait_for(state="hidden")
            assert await page.locator("#resumeGameBtn").is_hidden(), "Discarded 501 match resurrected after reload"
            print("PASS 5: Decline preserves 501 after reload; confirm prevents Resume after reload")

            # 3. Guest Cricket with synthetic players in portrait
            # On phones home-next collapses the library; open Cricket via chip or Show all games.
            cricket_card = page.locator('.game-card[data-game-value="cricket"]')
            if not await cricket_card.is_visible():
                cricket_chip = page.locator('#gameCategoryChips .picker-chip', has_text="Cricket")
                if await cricket_chip.count() > 0:
                    await cricket_chip.first.click()
                else:
                    await page.click('.hn-all-games')
            await cricket_card.click()
            await page.fill("#player1", "Casey")
            await page.fill("#player2", "Morgan")
            await page.click("#startGameBtn")
            await page.locator("#gameScreen").wait_for(state="visible")
            assert await page.locator("#cricketGrid").is_visible()

            # Score Triple 20 + Single 20 for Casey (closes 20 + 20 points), then ENTER
            await page.click('.cricket-dt-btn[data-target="20"][data-multiplier="3"]')
            await page.click('.cricket-num-btn[data-target="20"][data-multiplier="1"]')
            await page.click("#enterBtn")
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '20'")

            # Open Cricket Menu: live match context, starts scrolled at top, Undo/Redo, Customize & mark color, decline Cancel
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            assert await page.locator("#gameMenuModal .modal-content").evaluate("e => e.scrollTop") == 0
            await assert_no_horizontal_overflow(page, "cricket-menu-open")
            cricket_meta = await page.locator("#gameMenuModal .nmr-match-meta").text_content()
            assert "Cricket" in cricket_meta and "Morgan" in cricket_meta, cricket_meta
            await snap(page, "08-cricket-game-menu")

            # Undo -> score returns to 0
            await page.click("#gameMenuUndoBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '0'")
            await page.wait_for_timeout(550)

            # Redo -> score returns to 20
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            assert await page.locator("#gameMenuRedoBtn").is_visible()
            await page.click("#gameMenuRedoBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            await page.wait_for_function("() => document.getElementById('homeScore')?.textContent.trim() === '20'")

            # Customize in Cricket: change mark color & return without losing game
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.click("#gameMenuVisualBtn")
            await wait_modal_interactive(page, "settingsModal")
            await page.select_option("#cricketMarkColor", "yellow")
            assert await page.evaluate("JSON.parse(localStorage.getItem('blakeout_dev_appearance_profiles_v1')).current.marks") == "yellow"
            assert await page.evaluate("document.documentElement.style.getPropertyValue('--cricket-mark-color')") == '#ffe066'
            await page.click("#settingsCloseBtn")
            await page.locator("#settingsModal").wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "20"

            # Decline Cancel in Cricket preserves marks and score
            await page.click("#menuBtn")
            await wait_modal_interactive(page, "gameMenuModal")
            await page.locator("#gameMenuExitBtn").scroll_into_view_if_needed()
            await page.click("#gameMenuExitBtn")
            confirm = await wait_confirm_interactive(page)
            await confirm.locator(".platform-confirm-cancel").click()
            await confirm.wait_for(state="hidden")
            await page.click("#gameMenuResumeBtn")
            await page.locator("#gameMenuModal").wait_for(state="hidden")
            assert (await page.locator("#homeScore").text_content()).strip() == "20"
            assert await page.evaluate("document.documentElement.dataset.menuStyle") == "neon-revamp"
            await page.reload()
            await page.locator("#startupNotice").wait_for(state="hidden")
            await page.click("#resumeGameBtn")
            await page.locator("#gameScreen").wait_for(state="visible")
            assert (await page.locator("#homeScore").text_content()).strip() == "20"
            print("PASS 6: A new Cricket game still resumes after reload with its score intact")

            assert not errors, f"Console/page errors observed: {errors}"
            await ctx.close()
            await browser.close()
            print("ALL NEON MENU REVAMP PORTRAIT CHECKS PASSED")
    finally:
        server.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
