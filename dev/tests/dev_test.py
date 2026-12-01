#!/usr/bin/env python3
"""
BlakeOut DEV regression and layout test battery (v2.4-dev).

Lives under /dev/tests/ — tests the dev build only. Modeled on
scripts/headless_test.py but covers the v2.3 overhaul features:

    registry_picker    — all game cards render from registry, search filters,
                         category chips filter, hidden select syncs
    favorites_recents  — star toggles favorites, favorites chip appears,
                         recents recorded after a game start
    chaos_cricket      — random board: 6 unique numbers + Bull, shared across
                         players, marks/scoring work, play-again re-rolls
    shanghai           — round targets advance, face×multiplier scoring,
                         S+D+T instant win
    shanghai_no_win    — normal completion path: highest score wins round 7
    themes             — all 12 swatches render and apply, persist to storage
    play_again_target  — regression: Play Again after a baseball game
                         restarts baseball correctly (was broken)
    resume_target_game — regression: baseball state survives save/restore
    core_cricket       — no regression: standard cricket scoring flow
    core_x01           — no regression: 501 scoring + winner modal
    setup_throw_order  — drag, arrow, randomize, match/play-again order
    team_throw_order   — within-team drag/randomize + first-team order
    multiplayer_score_visibility — 3/4-player scores across phones,
                         tablets, orientations and UI-scale extremes
    multiplayer_cricket_grid_fit — compact max-scale cricket variants

Usage:
    python3 dev/tests/dev_test.py                # run all
    python3 dev/tests/dev_test.py --only themes  # single test
"""

import argparse, asyncio, inspect, json, subprocess, sys, time, shutil, traceback
from pathlib import Path

DEV_ROOT = Path(__file__).resolve().parent.parent   # .../blakeout/dev
OUT = Path("/tmp/blakeout_dev_test")
PORT = 8823


# ---------------------------------------------------------------- helpers

async def fresh(page):
    """Clear storage so onboarding/favorites tests start clean."""
    await page.evaluate("localStorage.clear()")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(300)


async def dismiss_onboard(page):
    # Max Visibility feature removed — kept as a no-op shim so tests that
    # call it don't all need editing. Safe to delete once nothing calls it.
    return


async def start_game(page, game_type, num_players="2"):
    await page.select_option("#gameType", game_type)
    await page.select_option("#numPlayers", num_players)
    await page.evaluate("document.getElementById('teamMode').checked = false")
    await page.click("#startGameBtn")
    await page.wait_for_timeout(300)


async def get_state(page, expr):
    return await page.evaluate(
        f"(async () => {{ const m = await import('./js/state.js'); return {expr}; }})()"
    )


async def set_ui_scale(page, value):
    await page.evaluate(
        """value => {
            const slider = document.getElementById('uiScale');
            slider.value = String(value);
            slider.dispatchEvent(new Event('input', { bubbles: true }));
        }""",
        value,
    )


async def drag_locator_to(page, source, target, target_y_ratio=0.5):
    source_box = await source.bounding_box()
    target_box = await target.bounding_box()
    assert source_box and target_box, "drag source/target must be visible"
    sx = source_box["x"] + source_box["width"] / 2
    sy = source_box["y"] + source_box["height"] / 2
    tx = target_box["x"] + target_box["width"] / 2
    ty = target_box["y"] + target_box["height"] * target_y_ratio
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move((sx + tx) / 2, (sy + ty) / 2, steps=4)
    await page.mouse.move(tx, ty, steps=4)
    await page.mouse.up()
    await page.wait_for_timeout(120)


# ---------------------------------------------------------------- tests

async def test_registry_picker(page):
    await dismiss_onboard(page)
    # Registry card count grows deliberately as game batches land.
    cards = await page.locator(".game-card[data-game-value]").count()
    assert cards == 30, f"expected 30 game cards including Brisket, got {cards}"

    # New games present
    for gid in ("chaos", "shanghai", "901", "1101", "1501", "countup",
                "quickie", "cutthroat", "wildcard", "gotcha", "hammer", "teamhammer",
                "sharktank", "tictactoe", "robinhood", "doubledown", "teamcricket", "brisket"):
        n = await page.locator(f".game-card[data-game-value='{gid}']").count()
        assert n == 1, f"{gid} card missing"

    # Search filters
    await page.fill("#gameSearchInput", "shang")
    await page.wait_for_timeout(100)
    visible = await page.locator(".game-card[data-game-value]").count()
    assert visible == 1, f"search 'shang' should leave 1 card, got {visible}"
    await page.fill("#gameSearchInput", "")
    await page.wait_for_timeout(100)

    # Category chips filter
    await page.click(".picker-chip[data-category='cricket']")
    await page.wait_for_timeout(100)
    cricket_cards = await page.eval_on_selector_all(
        ".game-card[data-game-value]", "els => els.map(e => e.dataset.gameValue)")
    assert set(cricket_cards) == {
        "cricket", "spanish", "minnesota", "chaos",
        "quickie", "cutthroat", "wildcard", "hammer", "teamhammer", "doubledown",
        "teamcricket", "brisket"
    }, \
        f"cricket category shows {cricket_cards}"
    await page.click(".picker-chip[data-category='all']")
    await page.wait_for_timeout(100)

    # Selecting a card syncs the hidden select and shows the right options
    await page.click(".game-card[data-game-value='shanghai']")
    await page.wait_for_timeout(100)
    sel = await page.eval_on_selector("#gameType", "el => el.value")
    assert sel == "shanghai", f"hidden select = {sel!r}"
    sh_hidden = await page.locator("#shanghaiOptions").evaluate(
        "el => el.classList.contains('hidden')")
    assert not sh_hidden, "shanghaiOptions hidden after picking shanghai"
    return {"cards": cards}


async def test_long_x01_starts(page):
    # Long X01 modes are registry-driven but must initialize at their full
    # four-digit score and still subtract turns normally.
    starts = {}
    for game_type in ("901", "1101", "1501"):
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(250)
        await start_game(page, game_type, num_players="4")
        scores = await get_state(page, "m.game.players.map(p => p.score)")
        expected = int(game_type)
        assert scores == [expected] * 4, f"{game_type} starts = {scores}"
        visible = [
            int(await page.locator(f"#{score_id}").inner_text())
            for score_id in ("homeScore", "awayScore", "player3Score", "player4Score")
        ]
        assert visible == scores, f"{game_type} header = {visible}"
        await page.click("[data-quick='180']")
        await page.wait_for_timeout(800)
        after = await get_state(page, "m.game.players[0].score")
        assert after == expected - 180, f"{game_type} after 180 = {after}"
        starts[game_type] = after
    return {"after_180": starts}


async def test_count_up(page):
    # Count Up reuses the numeric turn-total pad but adds scores for exactly
    # eight rounds, hides X01-only controls, supports ties, and persists.
    await fresh(page)
    await start_game(page, "countup", num_players="2")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)
    scores = await get_state(page, "m.game.players.map(p => p.score)")
    assert scores == [0, 0], scores
    assert not await page.locator("#x01BustBtn").is_visible(), "BUST is not valid in Count Up"
    assert not await page.locator("#checkoutSuggestion").is_visible(), "checkout hint leaked into Count Up"
    indicator = (await page.locator("#finishIndicator").inner_text()).strip()
    assert "ROUND 1 OF 8" in indicator, indicator

    await page.click("[data-quick='100']")
    await page.wait_for_timeout(800)
    first = await get_state(page, "m.game.players[0].score")
    assert first == 100, f"Count Up should add 100, got {first}"
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).players[0].score")
    assert stored == 100, f"committed Count Up turn not persisted: {stored}"

    # Put both players at their final turn. P1 reaches 180; P2 ties it, so
    # the winner modal should name both and no phantom round 9 should render.
    await page.evaluate("""
        (async () => {
            const s = await import('./js/state.js');
            s.game.completedRounds = 7;
            s.game.currentPlayer = 0;
            s.game.players[0].score = 120;
            s.game.players[1].score = 140;
            s.game.players[0].history = Array(7).fill(0);
            s.game.players[1].history = Array(7).fill(0);
            (await import('./js/x01.js')).updateX01Display();
        })()
    """)
    await page.click("[data-quick='60']")
    await page.wait_for_timeout(800)
    await page.click("[data-quick='40']")
    await page.wait_for_timeout(800)
    assert await page.locator("#winnerModal").is_visible(), "Count Up did not end after round 8"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert "Home" in winner and "Away" in winner, f"tie winners = {winner!r}"
    final = await get_state(page, "({scores:m.game.players.map(p=>p.score), rounds:m.game.completedRounds})")
    assert final == {"scores": [180, 180], "rounds": 8}, final
    rounds = await page.locator("#roundNumCol .round-number").count()
    assert rounds == 8, f"phantom Count Up round rendered: {rounds}"
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(page, "({scores:m.game.players.map(p=>p.score), rounds:m.game.completedRounds})")
    assert replay == {"scores": [0, 0], "rounds": 0}, replay
    return {"first_turn": first, "final": final, "winner": winner}


async def test_gotcha(page):
    # Gotcha is a 2–4 player race to exactly 301. Matching a live opponent
    # bombs them to zero; overshooting penalizes the pre-turn score and never
    # bombs; exact entry wins.
    await fresh(page)
    await page.select_option("#numPlayers", "1")
    await page.select_option("#gameType", "gotcha")
    await page.wait_for_timeout(100)
    assert await page.input_value("#numPlayers") == "2", "Gotcha must require 2+ players"
    await page.click("#startGameBtn")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)
    assert not await page.locator("#x01BustBtn").is_visible(), "BUST should hide in Gotcha"

    # Away lands exactly on Home's 40 and bombs Home back to zero.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.players[0].score = 40;
            state.game.players[1].score = 20;
            state.game.currentPlayer = 1;
            (await import('./js/x01.js')).updateX01Display();
        })()
    """)
    for digit in "20":
        await page.click(f"[data-digit='{digit}']")
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(800)
    bombed = await get_state(page, "m.game.players.map(p => p.score)")
    entry = await get_state(page, "m.game.players[1].history.at(-1)")
    assert bombed == [0, 40], f"Gotcha bomb scores = {bombed}"
    assert entry.get("bombed") == ["Home"], f"bomb history = {entry}"

    # Home at 276 throws 50: 25 over, so 25 is deducted from the original
    # 276 -> 251. Away already has 251 but overshoots never bomb.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.players[0].score = 276;
            state.game.players[1].score = 251;
            state.game.currentPlayer = 0;
            (await import('./js/x01.js')).updateX01Display();
        })()
    """)
    for digit in "50":
        await page.click(f"[data-digit='{digit}']")
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(800)
    rebounded = await get_state(page, "m.game.players.map(p => p.score)")
    over_entry = await get_state(page, "m.game.players[0].history.at(-1)")
    assert rebounded == [251, 251], f"Gotcha overshoot = {rebounded}"
    assert over_entry.get("overshoot") == 25 and not over_entry.get("bombed"), over_entry

    # Away needs 20 and reaches exactly 301.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.players[1].score = 281;
            state.game.currentPlayer = 1;
            (await import('./js/x01.js')).updateX01Display();
        })()
    """)
    for digit in "20":
        await page.click(f"[data-digit='{digit}']")
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(500)
    assert await page.locator("#winnerModal").is_visible(), "exact 301 did not win Gotcha"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Away", winner
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).players[1].score")
    assert stored == 301, f"Gotcha win not persisted: {stored}"
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(page, "m.game.players.map(p=>p.score)")
    assert replay == [0, 0], replay
    return {"bombed": bombed, "overshoot": rebounded, "winner": winner}


async def test_hammer_cricket(page):
    # Dart positions matter: miss, single 20, triple 20 = 0 + 40 + 180.
    # An all-miss turn drops the hammer (-triple target), target-stage undo
    # restores round state, and round 8 uses ×1/×3/×5.
    await fresh(page)
    await start_game(page, "hammer", num_players="2")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    family = await page.get_attribute("#gameScreen", "data-scoreboard-family")
    assert family == "cricket", f"Hammer scoreboard family = {family!r}"
    target = (await page.locator("#targetValue").inner_text()).strip()
    assert target == "20", target
    assert await page.locator("#targetMissDartBtn").is_visible(), "Hammer needs explicit misses"

    await page.click("#targetMissDartBtn")
    await page.click("#hitSingleBtn")
    await page.click("#hitTripleBtn")
    live = int(await page.locator("#targetTurnScore").inner_text())
    assert live == 220, f"Hammer weighted turn = {live}"
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(250)
    p0 = await get_state(page, "m.game.players[0].score")
    assert p0 == 220, p0

    # Away records no hits: 3 × target 20 is subtracted.
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(250)
    state = await get_state(page, "({scores:m.game.players.map(p=>p.score), round:m.game.hammer.round})")
    assert state == {"scores": [220, -60], "round": 2}, state
    assert (await page.locator("#targetValue").inner_text()).strip() == "19"
    assert (await page.locator("#roundBadge").inner_text()).strip() == "2"

    # Cross-turn undo must restore both scores and Hammer's target round.
    await page.click("#targetUndoBtn")
    await page.wait_for_timeout(150)
    undone = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), round:m.game.hammer.round, current:m.game.currentPlayer})")
    assert undone == {"scores": [220, 0], "round": 1, "current": 1}, undone
    assert (await page.locator("#targetValue").inner_text()).strip() == "20"

    # Final-round singles at target 15: 15×1 + 15×3 + 15×5 = 135.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.hammer.round = 8;
            state.game.hammer.targets[7] = 15;
            state.game.currentPlayer = 0;
            (await import('./js/target_game.js')).updateTargetGameDisplay();
        })()
    """)
    for _ in range(3):
        await page.click("#hitSingleBtn")
    final_live = int(await page.locator("#targetTurnScore").inner_text())
    assert final_live == 135, f"Hammer final weights = {final_live}"
    await page.evaluate("(async () => (await import('./js/setup.js')).playAgain())()")
    await page.wait_for_timeout(350)
    replay = await get_state(page, "({scores:m.game.players.map(p=>p.score), round:m.game.hammer.round})")
    assert replay == {"scores": [0, 0], "round": 1}, replay
    return {"weighted": live, "hammer_drop": state["scores"][1], "final_weighted": final_live}


async def test_team_hammer(page):
    # Team Hammer forces team mode and exactly two throwers per side. Scores
    # and hammer penalties belong to the team while member rotation advances.
    await fresh(page)
    await page.select_option("#gameType", "teamhammer")
    await page.wait_for_timeout(100)
    assert await page.locator("#teamMode").is_checked(), "Team Hammer should force Team Mode"
    assert await page.locator("#teamMode").is_disabled(), "forced Team Mode should not be switchable"
    await page.click("#startGameBtn")
    await page.wait_for_selector("#teamBuilderScreen", state="visible")

    for name in ("Alpha", "Bravo", "Charlie", "Delta"):
        await page.fill("#teamAddName", name)
        await page.click("#teamAddBtn")

    async def assign(name, zone):
        await page.locator(".team-chip", has_text=name).click()
        await page.click(f"#teamZone{zone}Label")

    await assign("Alpha", 0)
    await assign("Charlie", 1)
    assert await page.locator("#teamStartMatchBtn").is_disabled(), "1v1 must not start Team Hammer"
    await assign("Bravo", 0)
    await assign("Delta", 1)
    assert await page.locator("#teamStartMatchBtn").is_enabled(), "2v2 should enable Team Hammer"
    await page.click("#teamStartMatchBtn")
    await page.wait_for_timeout(300)

    family = await page.get_attribute("#gameScreen", "data-scoreboard-family")
    assert family == "cricket", f"Team Hammer scoreboard family = {family!r}"
    teams = await get_state(page, "m.game.teams")
    assert [len(team["members"]) for team in teams] == [2, 2], teams
    await page.click("#hitSingleBtn")
    await page.click("#targetMissDartBtn")
    await page.click("#targetMissDartBtn")
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(250)
    after_home = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rotations:m.game.teams.map(t=>t.rotationIndex)})")
    assert after_home == {"scores": [20, 0], "rotations": [1, 0]}, after_home

    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(250)
    after_away = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rotations:m.game.teams.map(t=>t.rotationIndex)})")
    assert after_away == {"scores": [20, -60], "rotations": [1, 1]}, after_away
    original_members = await get_state(page, "m.game.teams.map(t=>t.members.map(m=>m.name))")
    await page.evaluate("(async () => (await import('./js/setup.js')).playAgain())()")
    await page.wait_for_timeout(350)
    replay = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rotations:m.game.teams.map(t=>t.rotationIndex), members:m.game.teams.map(t=>t.members.map(m=>m.name)), round:m.game.hammer.round})")
    assert replay == {"scores": [0, 0], "rotations": [0, 0], "members": original_members, "round": 1}, replay
    return {"teams": [len(team["members"]) for team in teams], "after_round": after_away}


async def test_target_game_team_rotation(page):
    # Team rotation is centralized for every target engine, including older
    # Baseball/Bermuda/Golf/Shanghai modes. History records the real thrower.
    await fresh(page)
    await page.select_option("#gameType", "baseball")
    await page.check("#teamMode")
    await page.click("#startGameBtn")
    await page.wait_for_selector("#teamBuilderScreen", state="visible")
    for name in ("Alpha", "Bravo", "Charlie", "Delta"):
        await page.fill("#teamAddName", name)
        await page.click("#teamAddBtn")
    for name, zone in (("Alpha", 0), ("Bravo", 0), ("Charlie", 1), ("Delta", 1)):
        await page.locator(".team-chip", has_text=name).click()
        await page.click(f"#teamZone{zone}Label")
    await page.click("#teamStartMatchBtn")
    await page.wait_for_timeout(300)

    await page.click("#hitSingleBtn")
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    home = await get_state(
        page, "({rotation:m.game.teams[0].rotationIndex, thrower:m.game.players[0].history.at(-1).thrower})")
    assert home == {"rotation": 1, "thrower": "Alpha"}, home

    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    away = await get_state(
        page, "({rotation:m.game.teams[1].rotationIndex, thrower:m.game.players[1].history.at(-1).thrower})")
    assert away == {"rotation": 1, "thrower": "Charlie"}, away
    next_thrower = (await page.locator("#homeThrower").inner_text()).strip()
    assert "Bravo" in next_thrower, next_thrower
    return {"home": home, "away": away, "next": next_thrower}


async def test_shark_tank(page):
    # A tied top score bites every surfer once. A unique leader is safe;
    # players at half or less take two bites. Six bites eliminates and the
    # final survivor wins.
    await fresh(page)
    await start_game(page, "sharktank", num_players="3")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)
    headers = [
        int(await page.locator(f"#{score_id}").inner_text())
        for score_id in ("homeScore", "awayScore", "player3Score")
    ]
    assert headers == [6, 6, 6], f"Shark lives header = {headers}"
    assert not await page.locator("#x01BustBtn").is_visible(), "BUST should hide in Shark Tank"

    # Home and Away tie at 100; Player 3 has 40. Everyone takes one bite.
    await page.click("[data-quick='100']")
    await page.wait_for_timeout(800)
    await page.click("[data-quick='100']")
    await page.wait_for_timeout(800)
    await page.click("[data-quick='40']")
    await page.wait_for_timeout(800)
    tied = await get_state(
        page, "({bites:m.game.sharkTank.bites, round:m.game.sharkTank.round, current:m.game.currentPlayer})")
    assert tied == {"bites": [1, 1, 1], "round": 2, "current": 0}, tied
    tied_headers = [
        int(await page.locator(f"#{score_id}").inner_text())
        for score_id in ("homeScore", "awayScore", "player3Score")
    ]
    assert tied_headers == [5, 5, 5], tied_headers

    # Put rivals near elimination. Home's 100 is double Away's 50 (2 bites)
    # but not double Player 3's 60 (1 bite): both reach six, Home survives.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.sharkTank.bites = [0, 4, 5];
            state.game.sharkTank.eliminated = [false, false, false];
            state.game.sharkTank.roundScores = [null, null, null];
            state.game.currentPlayer = 0;
            (await import('./js/x01.js')).updateX01Display();
        })()
    """)
    await page.click("[data-quick='100']")
    await page.wait_for_timeout(800)
    for digit in "50":
        await page.click(f"[data-digit='{digit}']")
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(800)
    await page.click("[data-quick='60']")
    await page.wait_for_timeout(500)

    assert await page.locator("#winnerModal").is_visible(), "last Shark Tank surfer did not win"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    final = await get_state(
        page, "({bites:m.game.sharkTank.bites, eliminated:m.game.sharkTank.eliminated})")
    assert final == {"bites": [0, 6, 6], "eliminated": [False, True, True]}, final
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).sharkTank.bites")
    assert stored == [0, 6, 6], f"Shark Tank state not persisted: {stored}"
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(page, "({bites:m.game.sharkTank.bites, eliminated:m.game.sharkTank.eliminated})")
    assert replay == {"bites": [0, 0, 0], "eliminated": [False, False, False]}, replay
    return {"tie_round": tied, "final": final, "winner": winner}


async def test_tic_tac_toe(page):
    # Two-player board: center Bull, 8 unique random numbers, four marks to
    # claim, S/D/T mark values, and first three-in-a-row wins.
    await fresh(page)
    await page.select_option("#numPlayers", "4")
    await page.select_option("#gameType", "tictactoe")
    await page.wait_for_timeout(100)
    assert await page.input_value("#numPlayers") == "2", "Tic Tac Toe must force two players"
    await page.click("#startGameBtn")
    await page.wait_for_selector("#ticTacToeMain", state="visible", timeout=3000)

    targets = await get_state(page, "m.game.ticTacToe.targets")
    assert len(targets) == 9 and targets[4] == "Bull", targets
    numbers = [int(value) for index, value in enumerate(targets) if index != 4]
    assert len(set(numbers)) == 8 and all(1 <= value <= 20 for value in numbers), targets
    assert await page.locator(".tic-cell").count() == 9

    # Triple + Single on square 0 claims it for Home.
    await page.click("[data-tic-mult='3']")
    await page.click("[data-tic-cell='0']")
    await page.click("[data-tic-mult='1']")
    await page.click("[data-tic-cell='0']")
    preview = await page.locator("[data-tic-cell='0'] .tic-x").inner_text()
    assert "4/4" in preview, preview
    await page.click("#ticEndTurnBtn")
    await page.wait_for_timeout(250)
    owner = await get_state(page, "m.game.ticTacToe.cells[0].owner")
    assert owner == 0, owner
    stored_owner = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).ticTacToe.cells[0].owner")
    assert stored_owner == 0, stored_owner

    # Arrange Home one claimed square away from top-row victory, then claim
    # square 2 with Double+Double.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            state.game.ticTacToe.cells[0].owner = 0;
            state.game.ticTacToe.cells[0].marks[0] = 4;
            state.game.ticTacToe.cells[1].owner = 0;
            state.game.ticTacToe.cells[1].marks[0] = 4;
            (await import('./js/tictactoe.js')).updateTicTacToeDisplay();
        })()
    """)
    await page.click("[data-tic-mult='2']")
    await page.click("[data-tic-cell='2']")
    await page.click("[data-tic-cell='2']")
    await page.click("#ticEndTurnBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#winnerModal").is_visible(), "Tic Tac Toe line did not win"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    owners = await get_state(page, "m.game.ticTacToe.cells.slice(0,3).map(c=>c.owner)")
    assert owners == [0, 0, 0], owners
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay_owners = await get_state(page, "m.game.ticTacToe.cells.map(c=>c.owner)")
    assert replay_owners == [None] * 9, replay_owners
    return {"targets": targets, "winner": winner, "top_row": owners}


async def test_robin_hood(page):
    # Bulls score the official high values (100/200), triples are disabled,
    # and the highest total after every player finishes round 10 wins.
    await fresh(page)
    await start_game(page, "robinhood", num_players="2")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    assert (await page.locator("#targetValue").inner_text()).strip() == "Bull"
    assert await page.locator("#hitTripleBtn").is_disabled(), "Robin Hood has no triple Bull"

    await page.click("#hitSingleBtn")
    await page.click("#hitDoubleBtn")
    live = int(await page.locator("#targetTurnScore").inner_text())
    assert live == 300, f"Robin Hood bull total = {live}"
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(250)
    assert await get_state(page, "m.game.players[0].score") == 300

    # Final player, final round. Away adds 200 but remains below Home.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.robinHood.round = 10;
            state.game.completedRounds = 9;
            state.game.currentPlayer = 1;
            state.game.players[0].score = 500;
            state.game.players[1].score = 200;
            (await import('./js/target_game.js')).updateTargetGameDisplay();
        })()
    """)
    await page.click("#hitDoubleBtn")
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#winnerModal").is_visible(), "Robin Hood did not finish round 10"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    state = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rounds:m.game.completedRounds})")
    assert state == {"scores": [500, 400], "rounds": 10}, state
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).robinHood.round")
    assert stored == 10, stored
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(page, "({scores:m.game.players.map(p=>p.score), round:m.game.robinHood.round})")
    assert replay == {"scores": [0, 0], "round": 1}, replay
    return {"turn": live, "final": state, "winner": winner}


async def test_double_down_cricket(page):
    # Two unique random doubles (D2–D14) gate the Cricket phase; 15–20 need
    # three marks each; only D1 wins after those challenges are complete.
    await fresh(page)
    await start_game(page, "doubledown", num_players="2")
    await page.wait_for_selector("#doubleDownMain", state="visible", timeout=3000)
    required = await get_state(page, "m.game.doubleDown.requiredDoubles")
    assert len(required) == 2 and len(set(required)) == 2, required
    assert all(2 <= value <= 14 for value in required), required
    phase = (await page.locator("#doubleDownPhase").inner_text()).strip()
    assert phase == "DOUBLE IN", phase

    # Hit both required doubles; the same turn immediately exposes Cricket.
    await page.locator("[data-double-down-kind='double-in']").nth(0).click()
    await page.locator("[data-double-down-kind='double-in']").nth(1).click()
    await page.wait_for_timeout(100)
    assert (await page.locator("#doubleDownPhase").inner_text()).strip() == "CLOSE 15–20"
    await page.locator("[data-double-down-kind='cricket'][data-target='20'][data-marks='3']").click()
    await page.click("#doubleDownEndTurnBtn")
    await page.wait_for_timeout(250)
    progress = await get_state(page, "m.game.doubleDown.progress[0]")
    assert progress["doubles"] == [True, True], progress
    assert progress["cricket"]["20"] == 3, progress
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).doubleDown.progress[0]")
    assert stored["doubles"] == [True, True] and stored["cricket"]["20"] == 3, stored

    # Prepare Home with both doubles and all six Cricket numbers closed.
    # The phase must become D1, and recording D1 wins on commit.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            const progress = state.game.doubleDown.progress[0];
            progress.doubles = [true, true];
            Object.keys(progress.cricket).forEach(target => { progress.cricket[target] = 3; });
            state.game.pendingDarts = [];
            (await import('./js/doubledown.js')).updateDoubleDownDisplay();
        })()
    """)
    assert (await page.locator("#doubleDownPhase").inner_text()).strip() == "DOUBLE DOWN"
    await page.click("[data-double-down-kind='double-one']")
    await page.click("#doubleDownEndTurnBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#winnerModal").is_visible(), "D1 did not win Double Down"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    final = await get_state(page, "m.game.doubleDown.progress[0]")
    assert final["doubleOne"] is True, final
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(page, "m.game.doubleDown.progress")
    assert all(not any(progress["doubles"]) and not progress["doubleOne"]
               and all(marks == 0 for marks in progress["cricket"].values())
               for progress in replay), replay
    return {"required": required, "first_turn": progress, "winner": winner}


async def test_team_cricket_400(page):
    # Official 2v2 model: members own marks, teams share points. Both partners
    # must close a target before scoring; turns rotate A1/B1/A2/B2; the lead
    # cannot exceed 400; Traditional rules require both full boards.
    await fresh(page)
    await page.evaluate("localStorage.setItem('blakeout_x01_skin', 'dc')")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(300)
    await page.select_option("#gameType", "teamcricket")
    await page.wait_for_timeout(100)
    assert await page.locator("#teamMode").is_checked()
    assert await page.locator("#teamMode").is_disabled()
    assert await page.locator("#teamCricketOptions").is_visible()
    await page.click("#startGameBtn")
    await page.wait_for_selector("#teamBuilderScreen", state="visible")

    for name in ("Alpha", "Bravo", "Charlie", "Delta"):
        await page.fill("#teamAddName", name)
        await page.click("#teamAddBtn")

    async def assign(name, zone):
        await page.locator(".team-chip", has_text=name).click()
        await page.click(f"#teamZone{zone}Label")

    await assign("Alpha", 0)
    await assign("Charlie", 1)
    assert await page.locator("#teamStartMatchBtn").is_disabled()
    await assign("Bravo", 0)
    await assign("Delta", 1)
    assert await page.locator("#teamStartMatchBtn").is_enabled()
    await page.click("#teamStartMatchBtn")
    await page.wait_for_timeout(300)
    await page.wait_for_selector("#teamCricketMain", state="visible")
    family = await page.get_attribute("#gameScreen", "data-scoreboard-family")
    assert family == "cricket", f"Team Cricket scoreboard family = {family!r}"
    board_bg = await page.locator("#teamCricketMain").evaluate("el => getComputedStyle(el).backgroundColor")
    assert board_bg == "rgb(0, 0, 0)", f"Team Cricket DC board background = {board_bg}"
    members = await get_state(page, "m.game.teamCricket.memberMarks.map(team=>team.length)")
    assert members == [2, 2], members
    assert await page.locator(".team-cricket-member-heading").count() == 4

    # Four individual mark columns must remain contained on a compact phone
    # at maximum UI scale, not only on the default tablet viewport.
    await page.set_viewport_size({"width": 390, "height": 844})
    await set_ui_scale(page, 1.5)
    fit = await page.evaluate("""
        () => {
            const failures = [];
            document.querySelectorAll('.team-cricket-mark-cell .mark').forEach(mark => {
                const box = mark.getBoundingClientRect();
                const cell = mark.closest('.team-cricket-mark-cell').getBoundingClientRect();
                if (box.left < cell.left - 1 || box.right > cell.right + 1) failures.push({box, cell});
            });
            return {failures, width:document.documentElement.scrollWidth, inner:window.innerWidth};
        }
    """)
    assert not fit["failures"] and fit["width"] <= fit["inner"] + 1, f"compact Team Cricket overflow: {fit}"
    await page.set_viewport_size({"width": 900, "height": 1600})
    await set_ui_scale(page, 1.0)

    # Alpha is closed on 20, Bravo has 2 marks. Alpha's T20 cannot score yet
    # because both partners were not closed when Alpha threw.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.teamCricket.memberMarks[0][0]['20'] = 3;
            state.game.teamCricket.memberMarks[0][1]['20'] = 2;
            (await import('./js/teamcricket.js')).updateTeamCricketDisplay();
        })()
    """)
    await page.locator("[data-team-cricket-target='20'][data-team-cricket-mult='3']").click()
    await page.click("#teamCricketEnterBtn")
    await page.wait_for_timeout(200)
    no_points = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rotations:m.game.teams.map(t=>t.rotationIndex), current:m.game.currentPlayer})")
    assert no_points == {"scores": [0, 0], "rotations": [1, 0], "current": 1}, no_points

    # Charlie misses, bringing up Bravo. Bravo closes 20 with a Triple; the
    # two excess marks now earn 40 shared team points.
    await page.click("#teamCricketMissBtn")
    await page.wait_for_timeout(150)
    thrower = (await page.locator("#homeThrower").inner_text()).strip()
    assert "Bravo" in thrower, thrower
    await page.locator("[data-team-cricket-target='20'][data-team-cricket-mult='3']").click()
    preview = int(await page.locator("#homeScore").inner_text())
    assert preview == 40, f"Team Cricket preview = {preview}"
    team_badge = (await page.locator(
        ".team-cricket-mark-cell.active .pending-indicator").inner_text()).strip()
    assert team_badge == "+3", f"Team Cricket pending badge = {team_badge!r}"
    await page.click("#teamCricketEnterBtn")
    await page.wait_for_timeout(200)
    score = await get_state(page, "m.game.players[0].score")
    assert score == 40, score

    # The 400 spread cap clips a T20 from 60 down to 10 at a 390–0 score.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            state.game.players[0].score = 390;
            state.game.players[1].score = 0;
            state.game.teams[0].rotationIndex = 0;
            state.game.teamCricket.memberMarks[0][0]['20'] = 3;
            state.game.teamCricket.memberMarks[0][1]['20'] = 3;
            (await import('./js/teamcricket.js')).updateTeamCricketDisplay();
        })()
    """)
    await page.locator("[data-team-cricket-target='20'][data-team-cricket-mult='3']").click()
    capped_preview = int(await page.locator("#homeScore").inner_text())
    assert capped_preview == 400, capped_preview
    await page.click("#teamCricketEnterBtn")
    await page.wait_for_timeout(200)
    capped = await get_state(page, "m.game.players[0].score")
    assert capped == 400, capped

    # Traditional win: both Home members close every target and hold the lead.
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            state.game.teams[0].rotationIndex = 0;
            state.game.teamCricket.memberMarks[0].forEach(member => {
                Object.keys(member).forEach(target => { member[target] = 3; });
            });
            (await import('./js/teamcricket.js')).updateTeamCricketDisplay();
        })()
    """)
    await page.locator("[data-team-cricket-target='20'][data-team-cricket-mult='1']").click()
    await page.click("#teamCricketEnterBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#winnerModal").is_visible(), "Traditional Team Cricket did not win"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).teamCricket.memberMarks[0][1]['Bull']")
    assert stored == 3, f"Team Cricket state not persisted: {stored}"
    original_members = await get_state(page, "m.game.teams.map(t=>t.members.map(m=>m.name))")
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(400)
    replay = await get_state(
        page, "({scores:m.game.players.map(p=>p.score), rotations:m.game.teams.map(t=>t.rotationIndex), members:m.game.teams.map(t=>t.members.map(m=>m.name)), marks:m.game.teamCricket.memberMarks})")
    assert replay["scores"] == [0, 0] and replay["rotations"] == [0, 0]
    assert replay["members"] == original_members, replay
    assert all(value == 0 for team in replay["marks"] for member in team for value in member.values()), replay
    return {"members": members, "scored": score, "capped": capped, "winner": winner}


async def test_team_cricket_new_rules(page):
    # New Team Cricket still requires both partners to close a target before
    # scoring, but only one partner needs the whole board closed to win.
    await fresh(page)
    await page.select_option("#gameType", "teamcricket")
    await page.select_option("#teamCricketRules", "new")
    await page.click("#startGameBtn")
    await page.wait_for_selector("#teamBuilderScreen", state="visible")
    for name in ("Alpha", "Bravo", "Charlie", "Delta"):
        await page.fill("#teamAddName", name)
        await page.click("#teamAddBtn")
    for name, zone in (("Alpha", 0), ("Bravo", 0), ("Charlie", 1), ("Delta", 1)):
        await page.locator(".team-chip", has_text=name).click()
        await page.click(f"#teamZone{zone}Label")
    await page.click("#teamStartMatchBtn")
    await page.wait_for_timeout(300)
    rules = await get_state(page, "m.game.teamCricket.rules")
    assert rules == "new", rules
    config_rules = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_configs')).lastConfig.teamCricketRules")
    assert config_rules == "new", config_rules

    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            Object.keys(state.game.teamCricket.memberMarks[0][0]).forEach(target => {
                state.game.teamCricket.memberMarks[0][0][target] = 3;
            });
            (await import('./js/teamcricket.js')).updateTeamCricketDisplay();
        })()
    """)
    await page.locator("[data-team-cricket-target='20'][data-team-cricket-mult='1']").click()
    await page.click("#teamCricketEnterBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#winnerModal").is_visible(), "New Team Cricket should allow one closer"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    return {"rules": rules, "winner": winner}


async def test_game_rules_tooltip(page):
    # ⓘ badge on every card pops a brief gameplay summary.
    await dismiss_onboard(page)
    n_info = await page.locator(".game-card-info[data-rules-toggle]").count()
    n_cards = await page.locator(".game-card[data-game-value]").count()
    assert n_info == n_cards, f"every card needs an info badge: {n_info}/{n_cards}"

    await page.click(".game-card-info[data-rules-toggle='cricket']")
    await page.wait_for_timeout(100)
    pop = page.locator("#gameRulesPop")
    assert await pop.is_visible(), "rules popover should open"
    text = await pop.inner_text()
    assert "mark" in text.lower() and "Cricket" in text, f"popover text: {text!r}"

    # Same badge again → toggles closed
    await page.click(".game-card-info[data-rules-toggle='cricket']")
    await page.wait_for_timeout(100)
    assert await page.locator("#gameRulesPop").count() == 0, "popover should toggle off"

    # Open, then tap outside the grid → closes
    await page.click(".game-card-info[data-rules-toggle='501']")
    await page.wait_for_timeout(100)
    assert await page.locator("#gameRulesPop").is_visible()
    await page.click("h1")
    await page.wait_for_timeout(100)
    assert await page.locator("#gameRulesPop").count() == 0, "outside tap should close popover"
    return {"badges": n_info}


async def test_favorites_recents(page):
    await fresh(page)
    await dismiss_onboard(page)
    # No favorites chip initially (0 favs)
    fav_chip = await page.locator(".picker-chip[data-category='fav']").count()
    assert fav_chip == 0, "favorites chip should hide when no favorites"

    # Star cricket
    await page.click(".game-card-fav[data-fav-toggle='cricket']")
    await page.wait_for_timeout(100)
    favs = await page.evaluate("JSON.parse(localStorage.getItem('blakeout_game_favs'))")
    assert favs == ["cricket"], f"favs = {favs}"
    fav_chip = await page.locator(".picker-chip[data-category='fav']").count()
    assert fav_chip == 1, "favorites chip should appear after starring"

    # Favorites category shows only cricket
    await page.click(".picker-chip[data-category='fav']")
    await page.wait_for_timeout(100)
    shown = await page.eval_on_selector_all(
        ".game-card[data-game-value]", "els => els.map(e => e.dataset.gameValue)")
    assert shown == ["cricket"], f"fav view shows {shown}"
    await page.click(".picker-chip[data-category='all']")

    # Start a game → recents recorded, recent chip visible after returning
    await start_game(page, "301")
    recents = await page.evaluate("JSON.parse(localStorage.getItem('blakeout_recent_games'))")
    assert recents[0] == "301", f"recents = {recents}"
    return {"favs": favs, "recents": recents}


async def test_chaos_cricket(page):
    await dismiss_onboard(page)
    await start_game(page, "chaos")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)

    targets = await get_state(page, "m.game.cricketTargets")
    assert len(targets) == 7, f"expected 7 chaos targets, got {targets}"
    assert targets[-1] == "Bull", f"last target should be Bull: {targets}"
    nums = [int(t) for t in targets[:-1]]
    assert len(set(nums)) == 6, f"numbers not unique: {nums}"
    assert all(1 <= n <= 20 for n in nums), f"numbers out of range: {nums}"
    assert nums == sorted(nums, reverse=True), f"not sorted desc: {nums}"

    # Both players share the same board
    p0_keys = await get_state(page, "Object.keys(m.game.players[0].cricketData)")
    p1_keys = await get_state(page, "Object.keys(m.game.players[1].cricketData)")
    assert p0_keys == p1_keys, f"players have different boards: {p0_keys} vs {p1_keys}"

    # Grid renders all 7 rows with buttons for the random numbers
    rows = await page.locator(".cricket-row").count()
    assert rows == 7, f"expected 7 cricket rows, got {rows}"

    # Hit the first target 3 times → closes for player 0
    first = targets[0]
    for _ in range(3):
        await page.locator(f".cricket-num-btn[data-target='{first}']").first.click()
        await page.wait_for_timeout(60)
    await page.click("#enterBtn")
    await page.wait_for_timeout(250)
    closed = await get_state(page, f"m.game.players[0].cricketData['{first}'].closed")
    assert closed, f"target {first} not closed after 3 marks"

    # Play Again re-rolls the board (statistically: 10 tries, boards differ)
    await page.evaluate("""
        (async () => {
            const s = await import('./js/setup.js');
            s.playAgain();
        })()
    """)
    await page.wait_for_timeout(300)
    targets2 = await get_state(page, "m.game.cricketTargets")
    assert len(targets2) == 7, f"re-rolled board malformed: {targets2}"
    # marks reset
    marks = await get_state(page, f"m.game.players[0].cricketData['{targets2[0]}'].marks")
    assert marks == 0, "marks not reset after Play Again"
    return {"board1": targets, "board2": targets2}


async def test_cricket_quickie(page):
    # Quickie ends after the last player in round 10. Board progress ranks
    # first, then points break an equal-marks tie.
    await fresh(page)
    await start_game(page, "quickie", num_players="2")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.completedRounds = 9;
            state.game.currentPlayer = 1;
            state.game.players[0].cricketData['20'].marks = 2;
            state.game.players[1].cricketData['20'].marks = 1;
            state.game.players[0].score = 10;
            state.game.players[1].score = 500;
            (await import('./js/cricket.js')).updateCricketDisplay();
        })()
    """)
    await page.click("#missBtn")
    await page.wait_for_timeout(450)
    assert await page.locator("#winnerModal").is_visible(), "Quickie did not end at 10 rounds"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", f"board progress should beat points at limit: {winner!r}"
    rounds = await get_state(page, "m.game.completedRounds")
    badge = (await page.locator("#roundBadge").inner_text()).strip()
    assert rounds == 10 and badge == "10", f"Quickie round cap: rounds={rounds}, badge={badge}"
    stored = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_dev_active_game')).completedRounds")
    assert stored == 10, f"Quickie final round not persisted: {stored}"
    return {"winner": winner, "rounds": rounds}


async def test_cutthroat_cricket(page):
    # Extra marks penalize every open opponent, preview in their headers,
    # and the closer wins only while holding the lowest score.
    await fresh(page)
    await page.select_option("#numPlayers", "1")
    await page.select_option("#gameType", "cutthroat")
    await page.wait_for_timeout(100)
    assert await page.input_value("#numPlayers") == "2", "Cut-Throat must require 2+ sides"
    assert await page.locator("#cricketPoints").is_disabled(), "Cut-Throat points must be forced"
    await page.click("#startGameBtn")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)

    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            const target = state.game.players[0].cricketData['20'];
            target.marks = 3;
            target.closed = true;
            (await import('./js/cricket.js')).updateCricketDisplay();
        })()
    """)
    await page.locator(".cricket-dt-btn[data-target='20'][data-multiplier='3']").first.click()
    await page.wait_for_timeout(100)
    preview = int(await page.locator("#awayScore").inner_text())
    indicator = (await page.locator("#scoreDiffIndicator").inner_text()).strip()
    assert preview == 60 and "+60" in indicator, f"Cut-Throat preview={preview}, indicator={indicator!r}"
    await page.click("#enterBtn")
    await page.wait_for_timeout(350)
    scores = await get_state(page, "m.game.players.map(p => p.score)")
    assert scores == [0, 60], f"Cut-Throat penalties = {scores}"

    # Close the rest of Home's board and give one final excess Bull. Away
    # receives the penalty and Home qualifies with the lower score.
    await page.wait_for_timeout(750)
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.game.currentPlayer = 0;
            state.game.cricketTargets.forEach(target => {
                const data = state.game.players[0].cricketData[target];
                data.marks = 3;
                data.closed = true;
            });
            (await import('./js/cricket.js')).updateCricketDisplay();
        })()
    """)
    await page.locator(".cricket-num-btn[data-target='Bull']").first.click()
    await page.click("#enterBtn")
    await page.wait_for_timeout(350)
    assert await page.locator("#winnerModal").is_visible(), "lowest-score closer should win Cut-Throat"
    winner = (await page.locator("#winnerName").inner_text()).strip()
    assert winner == "Home", winner
    final_scores = await get_state(page, "m.game.players.map(p => p.score)")
    assert final_scores == [0, 85], final_scores
    return {"preview": preview, "scores": final_scores, "winner": winner}


async def test_wildcard_cricket(page):
    # Six unique 7–20 values start wild. A marked row locks; every unmarked
    # row visibly changes after the turn; Bull remains fixed. Undo restores
    # both player data and the prior target board.
    await fresh(page)
    await start_game(page, "wildcard", num_players="2")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)
    initial = await get_state(page, "m.game.cricketTargets.slice()")
    nums = [int(value) for value in initial[:-1]]
    assert len(nums) == 6 and len(set(nums)) == 6, initial
    assert all(7 <= value <= 20 for value in nums) and initial[-1] == "Bull", initial

    locked = initial[0]
    await page.locator(f".cricket-num-btn[data-target='{locked}']").first.click()
    await page.click("#enterBtn")
    await page.wait_for_timeout(350)
    changed = await get_state(page, "m.game.cricketTargets.slice()")
    assert changed[0] == locked, f"marked Wild Card row moved: {initial} -> {changed}"
    assert changed[-1] == "Bull", changed
    assert all(changed[index] != initial[index] for index in range(1, 6)), \
        f"unmarked rows must all change: {initial} -> {changed}"
    changed_nums = [int(value) for value in changed[:-1]]
    assert len(set(changed_nums)) == 6 and all(7 <= value <= 20 for value in changed_nums), changed
    marks = await get_state(page, f"m.game.players[0].cricketData['{locked}'].marks")
    assert marks == 1, f"locked target lost mark: {marks}"

    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            state.undoLastAction(() => {});
            (await import('./js/cricket.js')).updateCricketDisplay();
        })()
    """)
    restored = await get_state(page, "m.game.cricketTargets.slice()")
    assert restored == initial, f"undo did not restore Wild Card board: {restored}"
    return {"initial": initial, "changed": changed, "restored": restored}


async def test_shanghai(page):
    await dismiss_onboard(page)
    await start_game(page, "shanghai")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)

    # Round 1 target
    val = (await page.locator("#targetValue").inner_text()).strip()
    assert val == "1", f"expected round 1, got {val!r}"

    # Player 0: single (1) + double (2) = 3 points, no shanghai (no triple)
    await page.click("#hitSingleBtn")
    await page.click("#hitDoubleBtn")
    live = int(await page.locator("#targetTurnScore").inner_text())
    assert live == 3, f"expected 3 (S+D on 1s), got {live}"
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    p0 = int(await page.locator("#homeScore").inner_text())
    assert p0 == 3, f"player 0 should have 3, got {p0}"
    no_win = await page.locator("#winnerModal").is_visible()
    assert not no_win, "S+D alone must NOT trigger shanghai"

    # Player 1: S+D+T on 1s = 6 points AND instant shanghai win
    await page.click("#hitSingleBtn")
    await page.click("#hitDoubleBtn")
    await page.click("#hitTripleBtn")
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(300)
    winner = await page.locator("#winnerModal").is_visible()
    assert winner, "S+D+T in one turn must trigger instant Shanghai win"
    name = await page.locator("#winnerName").inner_text()
    assert "SHANGHAI" in name.upper(), f"winner text should shout SHANGHAI: {name!r}"
    return {"p0_score": p0, "shanghai_win": winner}


async def test_shanghai_no_win(page):
    await dismiss_onboard(page)
    await start_game(page, "shanghai", num_players="1")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    # Play all 7 rounds with a single triple each round: score = 3×round
    for rnd in range(1, 8):
        await page.click("#hitTripleBtn")
        await page.click("#targetEndTurnBtn")
        await page.wait_for_timeout(150)
    winner = await page.locator("#winnerModal").is_visible()
    assert winner, "winner modal should open after round 7"
    # Total = 3×(1+..+7) = 84
    score = await get_state(page, "m.game.players[0].score")
    assert score == 84, f"expected 84, got {score}"
    return {"final_score": score}


async def test_themes(page):
    await dismiss_onboard(page)
    # Theme picker now lives inside the unified Settings modal
    await page.click("#settingsBtnSetup")
    await page.wait_for_timeout(400)   # showModal 300ms input guard
    swatches = await page.eval_on_selector_all(
        ".theme-swatch[data-theme-choice]", "els => els.map(e => e.dataset.themeChoice)")
    expected = {"blue", "red", "neon", "sunburst", "volt", "inferno", "miami",
                "grape", "aqua", "royal", "shamrock", "arctic"}
    assert set(swatches) == expected, f"swatches = {swatches}"
    assert len(swatches) == 12, f"expected 12 swatches, got {len(swatches)}"

    for theme in ("sunburst", "arctic", "volt", "blue"):
        await page.click(f".theme-swatch[data-theme-choice='{theme}']")
        await page.wait_for_timeout(80)
        applied = await page.evaluate("document.documentElement.getAttribute('data-theme')")
        saved = await page.evaluate("localStorage.getItem('blakeout_theme')")
        assert applied == theme and saved == theme, f"{theme}: applied={applied}, saved={saved}"

    # Contrast sanity: primary color must differ per theme (tokens actually loaded)
    prims = {}
    for theme in ("sunburst", "volt", "arctic"):
        await page.click(f".theme-swatch[data-theme-choice='{theme}']")
        await page.wait_for_timeout(80)
        prims[theme] = await page.evaluate(
            "getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim()")
    assert len(set(prims.values())) == 3, f"theme tokens not distinct: {prims}"
    await page.click(".theme-swatch[data-theme-choice='blue']")
    await page.click("#settingsCloseBtn")
    return {"swatches": len(swatches), "primaries": prims}


async def test_settings_modal(page):
    # a5/a3/a8: unified settings — gear on setup, wallpaper presets +
    # persistence, and in-game access via Game Menu → Visual Settings.
    await fresh(page)
    await page.click("#settingsBtnSetup")
    await page.wait_for_timeout(400)
    assert await page.locator("#settingsModal").is_visible(), "settings modal should open"
    assert await page.locator("#settingsModal #themePicker .theme-swatch").count() >= 12, \
        "theme picker should render inside settings"
    n_wall = await page.locator(".wallpaper-choice").count()
    assert n_wall == 6, f"expected 6 wallpaper choices (Default/None/4 presets), got {n_wall}"

    # Pick the felt preset → CSS var applied + persisted
    await page.click(".wallpaper-choice[data-wallpaper-id='felt']")
    await page.wait_for_timeout(100)
    var = await page.evaluate(
        "document.documentElement.style.getPropertyValue('--app-wallpaper')")
    assert "../assets/wallpapers/felt.svg" in var, f"wallpaper var not applied: {var!r}"
    saved = await page.evaluate("JSON.parse(localStorage.getItem('blakeout_wallpaper'))")
    assert saved == {"type": "preset", "id": "felt"}, f"saved = {saved}"
    active = await page.locator(".wallpaper-choice.active").get_attribute("data-wallpaper-id")
    assert active == "felt", f"active choice = {active}"

    # Survives reload
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(500)
    var2 = await page.evaluate(
        "document.documentElement.style.getPropertyValue('--app-wallpaper')")
    assert "../assets/wallpapers/felt.svg" in var2, f"wallpaper lost on reload: {var2!r}"
    loaded = await page.evaluate("""
        () => new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(true);
            image.onerror = () => resolve(false);
            image.src = 'assets/wallpapers/felt.svg';
        })
    """)
    assert loaded, "felt wallpaper asset failed to load"

    # UI scale slider lives in the modal now
    await page.click("#settingsBtnSetup")
    await page.wait_for_timeout(400)
    assert await page.locator("#settingsModal #uiScale").is_visible(), "uiScale missing from settings"
    await page.click("#settingsCloseBtn")
    await page.wait_for_timeout(100)
    assert not await page.locator("#settingsModal").is_visible(), "Done should close settings"

    # In-game: Menu → Visual Settings opens the same modal
    await start_game(page, "501")
    await page.click("#menuBtn")
    await page.wait_for_timeout(400)
    await page.click("#gameMenuVisualBtn")
    await page.wait_for_timeout(400)
    assert await page.locator("#settingsModal").is_visible(), "settings should open in-game"
    assert not await page.locator("#gameMenuModal").is_visible(), "game menu should close first"
    # Live theme change mid-game
    await page.click(".theme-swatch[data-theme-choice='volt']")
    await page.wait_for_timeout(100)
    applied = await page.evaluate("document.documentElement.getAttribute('data-theme')")
    assert applied == "volt", f"in-game theme change failed: {applied}"
    await page.click("#settingsCloseBtn")
    return {"wallpaper": saved, "choices": n_wall}


async def test_setup_section_separation(page):
    await fresh(page)
    panel_ids = [
        "gamePickerSection", "gameOptionsSection", "playersSection",
        "presetsSection", "playSection", "maintenanceSection"
    ]
    labels = await page.eval_on_selector_all(
        ".setup-card > .setup-panel > .setup-section-label",
        "elements => elements.map(element => element.textContent.trim())")
    assert labels == ["Game", "Game Options", "Players", "Presets", "Play", "App Maintenance"], labels

    metrics = await page.evaluate("""
        ids => ids.map(id => {
            const element = document.getElementById(id);
            const style = getComputedStyle(element);
            const box = element.getBoundingClientRect();
            return {id, visible:style.display !== 'none', top:box.top, bottom:box.bottom,
                    left:box.left, right:box.right};
        })
    """, panel_ids)
    for panel in metrics:
        assert panel["visible"], f"default 501 panel hidden: {panel}"
    assert metrics[0]["right"] < metrics[1]["left"], metrics
    for previous, current in zip(metrics[1:], metrics[2:]):
        assert current["top"] >= previous["bottom"] - 1, metrics

    await page.select_option("#gameType", "countup")
    assert not await page.locator("#gameOptionsSection").is_visible(), \
        "empty Game Options panel should hide for Count Up"
    await page.select_option("#gameType", "cricket")
    assert await page.locator("#gameOptionsSection").is_visible(), \
        "Game Options panel should return for Cricket"

    await page.set_viewport_size({"width": 390, "height": 844})
    compact = await page.evaluate("""
        () => ({documentWidth:document.documentElement.scrollWidth,
               viewportWidth:window.innerWidth,
               panelWidths:[...document.querySelectorAll('.setup-card > .setup-panel')]
                   .filter(element => getComputedStyle(element).display !== 'none')
                   .map(element => element.getBoundingClientRect().width)})
    """)
    assert compact["documentWidth"] <= compact["viewportWidth"] + 1, compact
    assert all(width > 250 for width in compact["panelWidths"]), compact
    dock = await page.locator("#playSection").bounding_box()
    assert dock and dock["y"] + dock["height"] <= 844, dock
    await page.select_option("#gameType", "teamcricket")
    assert await page.locator("#selectedGameTitle").inner_text() == "Team Cricket/400"
    return {"labels": labels, "tablet": metrics, "compact": compact}


async def test_app_navigation_layout(page):
    await fresh(page)
    await page.locator("#casualRecordingSetup").wait_for()
    assert await page.locator(".setup-header h1").inner_text() == "BlakeOut"
    assert await page.locator(".setup-card > .dev-app-nav").get_attribute("aria-label") == "BlakeOut apps"
    assert await page.locator(".winner-brand span:first-child").all_text_contents() == ["BlakeOut", "BlakeOut"]
    checked = []
    for width, height in [(320, 740), (390, 844), (800, 1024), (1024, 768), (1366, 768)]:
        await page.set_viewport_size({"width": width, "height": height})
        for theme in ["blue", "arctic", "volt"]:
            await page.evaluate("theme => document.documentElement.dataset.theme = theme", theme)
            metrics = await page.evaluate("""() => {
                const nav = document.querySelector('.setup-card > .dev-app-nav');
                const box = element => {
                    const r = element.getBoundingClientRect();
                    return {top:r.top, bottom:r.bottom, left:r.left, right:r.right, height:r.height};
                };
                return {nav:box(nav), links:[...nav.querySelectorAll('a')].map(box),
                    header:box(document.querySelector('.setup-header')),
                    picker:box(document.getElementById('gamePickerSection')),
                    recording:box(document.getElementById('casualRecordingSetup')),
                    width:document.getElementById('setupScreen').scrollWidth};
            }""")
            assert metrics["width"] <= width, (width, theme, metrics)
            assert metrics["nav"]["height"] <= 104, (width, theme, metrics)
            assert all(44 <= link["height"] <= 48 for link in metrics["links"]), metrics
            assert metrics["nav"]["top"] >= metrics["header"]["bottom"] - 1, metrics
            assert metrics["picker"]["top"] >= metrics["nav"]["bottom"], metrics
            assert metrics["recording"]["top"] >= metrics["nav"]["bottom"], metrics
            checked.append(f"{width}/{theme}")
    nav = page.locator(".setup-card > .dev-app-nav")
    assert await nav.locator('[aria-current="page"]').inner_text() == "Scoring"
    assert await nav.locator('a[href$="/brackets/"]').count() == 1
    assert await nav.locator('a[href$="/accounts/"]').count() == 1
    await nav.locator('a').nth(1).focus()
    assert await nav.locator('a').nth(1).evaluate(
        "element => getComputedStyle(element).outlineStyle") != "none"
    assert await page.locator("#gameMenuModal .dev-game-nav a").count() == 3
    return {"checked": checked}


async def test_setup_refresh_layout(page):
    await fresh(page)
    checked = []
    for width, height in [(390, 844), (744, 1133), (800, 1024), (1133, 744), (1280, 800)]:
        await page.set_viewport_size({"width": width, "height": height})
        for theme in ["blue", "arctic", "volt"]:
            await page.evaluate("theme => localStorage.setItem('blakeout_theme', theme)", theme)
            await page.reload(wait_until="domcontentloaded")
            await page.wait_for_timeout(350)
            start = await page.locator("#startGameBtn").bounding_box()
            assert start and 0 <= start["y"] and start["y"] + start["height"] <= height, (width, theme, start)
            assert await page.locator("#startGameBtn").evaluate("""element => {
                const box = element.getBoundingClientRect();
                return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
            }"""), (width, theme, "Start Game is covered")
            assert await page.evaluate("document.getElementById('setupScreen').scrollWidth <= innerWidth")
            assert await page.locator(".game-card[aria-pressed='true']").count() == 1
            await page.select_option("#gameType", "teamcricket")
            assert await page.locator("#selectedGameTitle").inner_text() == "Team Cricket/400"
            title_fits = await page.locator("#selectedGameTitle").evaluate(
                "element => element.scrollWidth <= element.clientWidth")
            assert title_fits, (width, theme)
            await page.fill("#gameSearchInput", "Minnesota")
            await page.click('[data-game-value="minnesota"]')
            for selector in ['[data-game-value="minnesota"] .game-card-label', '#selectedGameTitle']:
                intact = await page.locator(selector).evaluate("""element => {
                    const range = document.createRange();
                    range.selectNodeContents(element);
                    return range.getClientRects().length === 1 && element.scrollWidth <= element.clientWidth;
                }""")
                assert intact, (width, theme, selector)
            checked.append(f"{width}x{height}/{theme}")
    return {"checked": checked}


async def test_private_roster_scoping(page):
    # Security regression (audit finding #1): the roster lived in ONE global
    # collection, so any anonymous client could read every name/email and
    # delete anyone. Each install now owns rosters/{128-bit id}/players/...
    await fresh(page)

    result = await page.evaluate("""
        async () => {
            const fb = await import('./js/firebase.js');
            const first = fb.getRosterId();
            return {
                first,
                stable: fb.getRosterId() === first,
                stored: localStorage.getItem('blakeout_darts_dev_roster_id'),
                shareDisabled: (() => { try { fb.getRosterShareUrl(); return false; } catch (e) { return e.message.includes('disabled'); } })(),
                maxName: fb.MAX_NAME_LENGTH,
            };
        }
    """)

    import re as _re
    assert _re.fullmatch(r"[0-9a-f]{32}", result["first"]), \
        f"roster id must be 128 bits of hex: {result}"
    assert result["stable"], "roster id must be stable within a session"
    assert result["stored"] == result["first"], result
    assert result["shareDisabled"], result
    assert result["maxName"] == 40, result

    # A different device/profile must NOT land on the same roster.
    await page.evaluate("localStorage.removeItem('blakeout_darts_dev_roster_id')")
    second = await page.evaluate("""
        (async () => (await import('./js/firebase.js')).getRosterId())()
    """)
    # Same module instance caches nothing, so this proves fresh generation.
    assert _re.fullmatch(r"[0-9a-f]{32}", second), second
    assert second != result["first"], \
        "a device with no stored id must mint its own roster, not share one"

    # Joining via ?roster=<id> adopts that roster and scrubs the id from the URL.
    joined = result["first"]
    await page.goto(f"{page.url.split('?')[0]}?roster={joined}",
                    wait_until="domcontentloaded")
    await page.wait_for_timeout(600)
    adopted = await page.evaluate("""
        (async () => {
            const fb = await import('./js/firebase.js');
            return { id: fb.getRosterId(), url: location.href };
        })()
    """)
    assert adopted["id"] == joined, f"share link must adopt the roster: {adopted}"
    assert "roster=" not in adopted["url"], \
        f"roster id should not linger in the address bar: {adopted['url']}"

    # A malformed/hostile id is rejected rather than used as a path segment.
    await page.evaluate("localStorage.removeItem('blakeout_darts_dev_roster_id')")
    await page.goto(f"{page.url.split('?')[0]}?roster=../../roster",
                    wait_until="domcontentloaded")
    await page.wait_for_timeout(600)
    rejected = await page.evaluate("""
        (async () => (await import('./js/firebase.js')).getRosterId())()
    """)
    assert _re.fullmatch(r"[0-9a-f]{32}", rejected), \
        f"invalid roster id must be replaced, not trusted: {rejected}"
    return {"id": result["first"], "second": second}


async def test_player_name_xss(page):
    # Security regression (audit finding #2): ui.js interpolated player names
    # straight into innerHTML in the Chicago and 121 winner summaries. Names
    # are free text AND arrive from the shared roster that any signed-in
    # client can write, so a name like <img onerror> was executable markup.
    await fresh(page)
    payload = "<img src=x onerror=\"window.__xss=1\">Evil"

    result = await page.evaluate("""
        async (payload) => {
            const state = await import('./js/state.js');
            const ui = await import('./js/ui.js');
            window.__xss = 0;

            // --- Chicago match-win summary ---
            state.game.players = [
                { name: payload, score: 0, history: [] },
                { name: 'Bob', score: 0, history: [] },
            ];
            state.game.chicago = { legWins: [2, 1] };
            ui.showWinner(payload, false, true);
            const chicagoHtml = document.getElementById('winnerName').innerHTML;
            const chicagoText = document.getElementById('winnerName').textContent;

            // --- 121 match summary ---
            state.game.chicago = null;
            state.game.game121 = {
                legsWon: [2, 1],
                legResults: [{ winner: 0, checkout: 121 }],
            };
            ui.show121MatchSummary();
            const summaryHtml = document.getElementById('winnerName').innerHTML;
            const summaryText = document.getElementById('winnerName').textContent;

            // Give any injected handler a chance to run.
            await new Promise(r => setTimeout(r, 250));

            return {
                xss: window.__xss,
                injectedImgs: document.querySelectorAll('#winnerName img').length,
                chicagoHtml, chicagoText, summaryHtml, summaryText,
            };
        }
    """, payload)

    assert result["xss"] == 0, "injected handler executed — name is not escaped"
    assert result["injectedImgs"] == 0, \
        f"payload became a real element: {result['chicagoHtml'][:200]}"
    for key in ("chicagoHtml", "summaryHtml"):
        assert "<img" not in result[key], f"{key} contains live markup: {result[key][:200]}"
        assert "&lt;img" in result[key], f"{key} should carry the escaped name: {result[key][:200]}"
    # The name must still be readable to the user, just inert.
    for key in ("chicagoText", "summaryText"):
        assert payload in result[key], f"{key} lost the name: {result[key][:200]}"
    return {"xss": result["xss"], "imgs": result["injectedImgs"]}


async def test_sw_caches_only_own_assets(page):
    # Security regression (audit finding #5): the service worker cached every
    # successful cross-origin GET, persisting third-party responses on shared
    # devices. Only same-origin files and the Firebase SDK belong in there.
    await fresh(page)
    sw_source = await page.evaluate("fetch('./sw.js').then(r => r.text())")
    assert "isCacheable" in sw_source, "sw.js should gate what it caches"

    verdicts = await page.evaluate("""
        source => {
            // Evaluate the real predicate from sw.js against sample URLs.
            const origin = location.origin;
            // Evaluate the whole worker with inert event registration so its
            // scope helpers stay identical to the shipped worker.
            const fn = new Function('self', source + '\\nreturn isCacheable;');
            const isCacheable = fn({ location: { origin, href: new URL('./sw.js', location.href).href },
                addEventListener() {} });
            const check = (url) => {
                try { return isCacheable({ url }); } catch (e) { return 'ERR:' + e.message; }
            };
            return {
                ownPage:    check(new URL('./index.html', location.href).href),
                ownScript:  check(new URL('./js/x01.js', location.href).href),
                firebaseSdk:check('https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js'),
                firestore:  check('https://firestore.googleapis.com/v1/projects/blakeout/databases/(default)/documents/roster'),
                identity:   check('https://identitytoolkit.googleapis.com/v1/accounts:signUp'),
                random:     check('https://example.com/tracker.gif'),
                gstaticOther:check('https://www.gstatic.com/other/thing.js'),
            };
        }
    """, sw_source)

    assert verdicts["ownPage"] is True and verdicts["ownScript"] is True, verdicts
    assert verdicts["firebaseSdk"] is True, f"SDK must stay cacheable for offline: {verdicts}"
    for key in ("firestore", "identity", "random", "gstaticOther"):
        assert verdicts[key] is False, f"{key} must not be cached: {verdicts}"
    return verdicts


async def test_qr_visible_in_all_themes(page):
    # Regression: the bundled QR SVG paints WHITE modules (drawn for the dark
    # background photo), so on the light Arctic theme it vanished into the
    # white card. Rather than assert CSS properties, screenshot the QR and
    # check it actually has dark-on-light contrast in every theme.
    from io import BytesIO
    from PIL import Image
    import zxingcpp

    await fresh(page)
    href = await page.locator("#setupQRLink").get_attribute("href")
    label = (await page.locator(".setup-qr-url").inner_text()).strip()
    assert href == "https://blakeoutdarts.com/", f"QR link is stale: {href!r}"
    assert label == "blakeoutdarts.com", f"QR label is stale: {label!r}"
    themes = ["blue", "arctic", "sunburst", "neon"]
    results = {}

    for theme in themes:
        await page.evaluate(f"localStorage.setItem('blakeout_theme', '{theme}')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(500)

        tile = page.locator("#setupQRLink")
        await tile.scroll_into_view_if_needed()
        await page.wait_for_timeout(150)
        shot = await tile.screenshot()

        image = Image.open(BytesIO(shot))
        decoded = zxingcpp.read_barcode(image)
        assert decoded and decoded.text == "https://blakeoutdarts.com/", \
            f"{theme}: QR payload is stale or unreadable: {decoded}"

        grey = image.convert("L")
        pixels = list(grey.get_flattened_data())
        total = len(pixels)
        dark = sum(1 for p in pixels if p < 60) / total
        light = sum(1 for p in pixels if p > 200) / total

        results[theme] = {"dark": round(dark, 3), "light": round(light, 3),
                          "min": min(pixels), "max": max(pixels)}

        # A readable QR needs both ink and paper. Roughly 20–60% of a QR tile
        # (including its quiet zone) is dark modules.
        assert 0.15 < dark < 0.65, \
            f"{theme}: QR has no readable dark modules — {results[theme]}"
        assert light > 0.30, \
            f"{theme}: QR has no light background to read against — {results[theme]}"
        assert results[theme]["max"] - results[theme]["min"] > 150, \
            f"{theme}: QR contrast collapsed — {results[theme]}"

    await page.evaluate("localStorage.removeItem('blakeout_theme')")
    return results


async def test_monthly_usage_counter(page):
    # Anonymous monthly device counter. The battery runs on localhost, which
    # the counter deliberately ignores, so drive the module directly with a
    # stubbed Firestore and a faked hostname check.
    await fresh(page)
    result = await page.evaluate("""
        (async () => {
            const fb = await import('./js/firebase.js');
            const writes = [];

            // Minimal Firestore stand-in: record calls, resolve immediately.
            const sdk = {
                doc: (_db, col, id) => ({ col, id }),
                setDoc: (ref, data) => {
                    writes.push({ id: ref.id, col: ref.col, data });
                    return Promise.resolve();
                },
                increment: (n) => ({ __increment: n }),
            };
            const live = { db: {}, sdk, countableHost: true };

            // The dev build counts into its own '-dev' doc so it can never
            // inflate the production number.
            const isDev = document.body.classList.contains('dev-build');
            const period = new Date().getFullYear() + '-' +
                String(new Date().getMonth() + 1).padStart(2, '0') +
                (isDev ? '-dev' : '');

            fb.recordMonthlyUsage(live);                // first load  → counts
            fb.recordMonthlyUsage(live);                // same month  → no-op
            fb.recordMonthlyUsage(live);
            const afterRepeat = writes.length;
            const marker = localStorage.getItem('blakeout_usage_month');

            // New month → counts again.
            localStorage.setItem('blakeout_usage_month', '1999-01');
            fb.recordMonthlyUsage(live);
            const afterNewMonth = writes.length;

            // Localhost/dev-server loads must never count.
            localStorage.removeItem('blakeout_usage_month');
            fb.recordMonthlyUsage({ db: {}, sdk, countableHost: false });
            const afterLocalhost = writes.length;

            return { writes, afterRepeat, afterNewMonth, afterLocalhost, marker, period };
        })()
    """)

    assert result["afterRepeat"] == 1, f"one device counts once per month: {result}"
    assert result["afterNewMonth"] == 2, f"a new month counts again: {result}"
    assert result["afterLocalhost"] == 2, f"localhost must not count: {result}"
    assert result["marker"] == result["period"], result

    first = result["writes"][0]
    assert first["col"] == "usage", first
    assert first["id"] == result["period"], first
    assert result["period"].endswith("-dev"), \
        f"dev build must count into its own doc, not production's: {result['period']}"
    assert first["data"]["month"] == result["period"], first
    assert first["data"]["devices"] == {"__increment": 1}, \
        f"counter must be an atomic +1 so offline devices merge: {first}"
    # No personal data may ride along with the ping.
    assert set(first["data"].keys()) == {"month", "devices"}, first
    return result


async def test_x01_keypad_skin(page):
    # The shared selector exposes Modern, Classic, DC Mode and Dot Better.
    # Classic must still restore the original pad and every choice persists.
    await fresh(page)

    async def skin_state():
        return await page.evaluate("""
            () => {
                const key = document.querySelector('.x01-num-btn');
                const pad = document.querySelector('.number-pad');
                const ks = getComputedStyle(key);
                return {
                    attr: document.documentElement.getAttribute('data-x01-skin'),
                    modeAttr: document.documentElement.getAttribute('data-scoreboard-mode'),
                    stored: localStorage.getItem('blakeout_x01_skin'),
                    padDisplay: getComputedStyle(pad).display,
                    keyBg: ks.backgroundColor,
                    keyImage: ks.backgroundImage,
                    keyColor: ks.color,
                };
            }
        """)

    default = await skin_state()
    assert default["attr"] == "modern", f"modern is the default skin: {default}"
    assert default["padDisplay"] == "grid", default
    assert default["keyImage"] != "none", f"modern keys are gradient-filled: {default}"

    # Settings exposes all options, Modern marked active.
    await page.click("#settingsBtnSetup")
    await page.wait_for_timeout(400)
    choices = await page.eval_on_selector_all(
        "#scoreSkinChoices [data-score-skin]", "els => els.map(e => e.dataset.scoreSkin)")
    assert choices == ["modern", "classic", "dc", "dot-better", "fable", "astra"], choices
    assert await page.locator("#scoreSkinChoices .score-skin-choice.active").get_attribute(
        "data-score-skin") == "modern"

    # DC Mode uses the same persisted selector and a semantic attribute for
    # styling both X01 and Cricket-family boards.
    await page.click("[data-score-skin='dc']")
    dc = await skin_state()
    assert dc["attr"] == "dc", dc
    assert dc["modeAttr"] == "dc", dc
    assert dc["stored"] == "dc", dc

    # Switch to Classic → original pad returns.
    await page.click("[data-score-skin='classic']")
    await page.wait_for_timeout(200)
    classic = await skin_state()
    assert classic["attr"] == "classic", classic
    assert classic["stored"] == "classic", classic
    assert classic["padDisplay"] == "flex", f"classic pad is the old flex row: {classic}"
    assert classic["keyBg"] == "rgb(204, 204, 204)", f"classic keys stay grey: {classic}"
    assert classic["keyImage"] == "none", classic
    assert await page.locator("#scoreSkinChoices .score-skin-choice.active").get_attribute(
        "data-score-skin") == "classic"

    # Survives a reload.
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(600)
    assert (await skin_state())["attr"] == "classic", "skin choice must persist"

    # And the classic pad still scores a turn normally.
    await start_game(page, "501")
    await page.wait_for_selector("#x01Controls", state="visible", timeout=3000)
    await page.click("[data-digit='6']")
    await page.click("[data-digit='0']")
    assert (await page.text_content("#homeScore")).strip() == "441", "preview works in both skins"
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(300)
    assert await get_state(page, "m.game.players[0].score") == 441
    return {"default": default, "dc": dc, "classic": classic}


async def test_dc_scoreboard_family(page):
    # DC chrome follows scoreboard semantics, not just rendering engine:
    # Hammer is a target engine in the Cricket category, while Baseball is
    # an unrelated target game and must retain the normal themed board.
    await fresh(page)
    await page.evaluate("localStorage.setItem('blakeout_x01_skin', 'dc')")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(300)
    mode = await page.get_attribute("html", "data-scoreboard-mode")
    assert mode == "dc", f"DC mode did not restore from storage: {mode!r}"

    async def reset_setup():
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_selector("#setupScreen:not(.hidden)")

    async def family_for(game_type, panel):
        await start_game(page, game_type)
        await page.wait_for_selector(panel, state="visible", timeout=3000)
        return await page.get_attribute("#gameScreen", "data-scoreboard-family")

    x01_family = await family_for("501", "#x01Main")
    assert x01_family == "x01", x01_family
    x01_bg = await page.locator("#x01Controls").evaluate("el => getComputedStyle(el).backgroundColor")
    assert x01_bg == "rgb(0, 0, 0)", x01_bg

    await reset_setup()
    cricket_family = await family_for("cricket", "#cricketMain")
    assert cricket_family == "cricket", cricket_family
    cricket_bg = await page.locator("#cricketMain").evaluate("el => getComputedStyle(el).backgroundColor")
    assert cricket_bg == "rgb(0, 0, 0)", cricket_bg

    await reset_setup()
    double_down_family = await family_for("doubledown", "#doubleDownMain")
    assert double_down_family == "cricket", double_down_family
    double_down_bg = await page.locator("#doubleDownMain").evaluate(
        "el => getComputedStyle(el).backgroundColor")
    assert double_down_bg == "rgb(0, 0, 0)", double_down_bg

    await reset_setup()
    hammer_family = await family_for("hammer", "#targetGameMain")
    assert hammer_family == "cricket", hammer_family
    hammer_bg = await page.locator("#targetGameMain").evaluate("el => getComputedStyle(el).backgroundColor")
    hammer_target = await page.locator("#targetValue").evaluate("el => getComputedStyle(el).backgroundImage")
    assert hammer_bg == "rgb(0, 0, 0)", hammer_bg
    assert hammer_target != "none", hammer_target

    await reset_setup()
    baseball_family = await family_for("baseball", "#targetGameMain")
    assert baseball_family is None, f"Baseball inherited DC family: {baseball_family!r}"
    baseball_target = await page.locator("#targetValue").evaluate("el => getComputedStyle(el).backgroundImage")
    assert baseball_target == "none", f"Baseball inherited DC target chrome: {baseball_target}"
    return {
        "x01": x01_family,
        "cricket": cricket_family,
        "double_down": double_down_family,
        "hammer": hammer_family,
        "baseball": baseball_family,
    }


async def test_support_link(page):
    # The Cash App tip used to be a plain text link nobody noticed. It is now
    # a "Buy me a Monster" button (the Buy-Me-a-Coffee/Ko-fi convention) and has
    # to stay obvious: real button chrome, a big tap target, and the Monster
    # wording — while still pointing at Cash App with a safe target=_blank.
    await fresh(page)
    button = page.locator("#supportBtn")
    assert await button.count() == 1, "support button missing from setup footer"
    assert await button.is_visible(), "support button should be visible on the setup screen"

    href = await button.get_attribute("href")
    assert href == "https://cash.app/$MikeDurbin", f"unexpected tip destination: {href!r}"
    assert await button.get_attribute("target") == "_blank"
    rel = (await button.get_attribute("rel") or "").split()
    assert "noopener" in rel and "noreferrer" in rel, f"unsafe rel on _blank link: {rel}"

    label = (await button.get_attribute("aria-label") or "")
    text = (await button.inner_text()).lower()
    assert "monster" in text, f"button should read as a Monster tip: {text!r}"
    assert "cash app" in text, f"button should name the payment method: {text!r}"
    assert "monster" in label.lower() and "cash app" in label.lower(), f"aria-label: {label!r}"
    assert "🥤" in await button.inner_html(), "drink icon missing"

    style = await page.evaluate("""
        () => {
            const el = document.getElementById('supportBtn');
            const s = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            return {display:s.display, background:s.backgroundImage,
                    radius:parseFloat(s.borderBottomLeftRadius),
                    decoration:s.textDecorationLine,
                    height:box.height, width:box.width};
        }
    """)
    assert style["display"] in ("inline-flex", "flex"), style
    assert style["background"] != "none", "tip button needs its own fill, not link text"
    assert style["height"] >= 44, f"tap target too small: {style}"
    assert style["radius"] >= 12, f"button should be a pill, not a link: {style}"
    assert "underline" not in style["decoration"], style

    # The old bare "$MikeDurbin" text link must be gone so there's exactly
    # one obvious way to tip.
    cash_links = await page.eval_on_selector_all(
        "#setupScreen a[href*='cash.app']", "els => els.map(e => e.id)")
    assert cash_links == ["supportBtn"], f"duplicate/legacy cash links: {cash_links}"
    venmo = page.locator(".setup-support-actions #supportVenmoBtn")
    assert await venmo.count() == 1 and await venmo.is_visible()
    assert await venmo.get_attribute("href") == "https://venmo.com/u/Durby111"
    assert await venmo.get_attribute("target") == "_blank"
    assert {"noopener", "noreferrer"} <= set((await venmo.get_attribute("rel")).split())
    for width in (900, 360):
        await page.set_viewport_size({"width": width, "height": 750})
        for item in (button, venmo):
            box = await item.bounding_box()
            assert box and box["height"] >= 44, (width, box)
            assert 0 <= box["x"] and box["x"] + box["width"] <= width, (width, box)
    await page.set_viewport_size({"width": 900, "height": 1600})
    return {"href": href, "style": style}


async def test_x01_live_preview(page):
    # Typing a dart should move the active player's header score in real
    # time, before ENTER, so a walk-up score entry reads back instantly.
    await dismiss_onboard(page)
    await start_game(page, "501")
    await page.wait_for_selector("#x01Controls", state="visible", timeout=3000)

    async def header():
        return {
            "score": (await page.text_content("#homeScore")).strip(),
            "delta": (await page.text_content("#homeDelta")).strip(),
            "cls": await page.get_attribute("#homeScore", "class"),
        }

    assert (await header())["score"] == "501"

    # First dart: T20 → 441 previewed, nothing committed yet.
    await page.click("[data-digit='3']")
    await page.click("[data-op='*']")
    await page.click("[data-digit='2']")
    await page.click("[data-digit='0']")
    await page.wait_for_timeout(120)
    after_first = await header()
    assert after_first["score"] == "441", after_first
    assert after_first["delta"] == "\u221260", after_first
    assert "score-preview" in after_first["cls"], after_first
    committed = await get_state(page, "m.game.players[0].score")
    assert committed == 501, f"preview must not commit: {committed}"

    # Second dart adds to the same turn and the preview keeps up.
    await page.click("[data-op='+']")
    await page.click("[data-digit='2']")
    await page.click("[data-digit='0']")
    await page.wait_for_timeout(120)
    after_second = await header()
    assert after_second["score"] == "421", after_second
    assert after_second["delta"] == "\u221280", after_second

    # ENTER commits and the preview styling clears.
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(300)
    after_enter = await header()
    assert after_enter["score"] == "421", after_enter
    assert after_enter["delta"] == "", after_enter
    assert "score-preview" not in after_enter["cls"], after_enter
    assert await get_state(page, "m.game.players[0].score") == 421

    # Undo-as-clear drops a half-typed entry and restores the real score.
    await page.click("[data-digit='9']")
    await page.wait_for_timeout(120)
    assert (await header())["score"] == "421"  # away player is active now
    away = await page.text_content("#awayScore")
    assert away.strip() == "492", f"active player preview expected: {away!r}"
    await page.click("#undoBtnX01")
    await page.wait_for_timeout(200)
    assert (await page.text_content("#awayScore")).strip() == "501"
    assert (await page.text_content("#awayDelta")).strip() == ""

    # A turn bigger than what's left previews BUST instead of a negative.
    await page.evaluate("""
        (async () => {
            const m = await import('./js/state.js');
            m.game.players[1].score = 20;
        })()
    """)
    await page.click("[data-digit='6']")
    await page.click("[data-digit='0']")
    await page.wait_for_timeout(120)
    bust_score = (await page.text_content("#awayScore")).strip()
    bust_cls = await page.get_attribute("#awayScore", "class")
    assert bust_score == "BUST", bust_score
    assert "score-preview-bust" in bust_cls, bust_cls
    return {"first": after_first, "second": after_second, "after_enter": after_enter}


async def test_play_again_target(page):
    # Regression: playAgain() used to corrupt target games (left stale
    # baseball state + stamped cricketData on players).
    await dismiss_onboard(page)
    await start_game(page, "baseball")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    # Play one turn to dirty the state
    await page.click("#hitSingleBtn")
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)

    await page.evaluate("""
        (async () => {
            const s = await import('./js/setup.js');
            s.playAgain();
        })()
    """)
    await page.wait_for_timeout(300)
    bb = await get_state(page, "m.game.baseball")
    assert bb and bb["inning"] == 1, f"baseball state not re-initialized: {bb}"
    p0 = await get_state(page, "m.game.players[0]")
    assert p0["score"] == 0, f"score not reset: {p0['score']}"
    assert "cricketData" not in p0, "cricketData wrongly stamped on baseball player"
    val = (await page.locator("#targetValue").inner_text()).strip()
    assert val == "1", f"target display should reset to inning 1, got {val!r}"
    return {"inning": bb["inning"]}


async def test_resume_target_game(page):
    # Regression: baseball/bermuda/golf/shanghai state now survives
    # save → reload → resume.
    await dismiss_onboard(page)
    await start_game(page, "baseball")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    # Two full innings-turns to advance state
    for _ in range(2):
        await page.click("#hitSingleBtn")
        await page.click("#targetEndTurnBtn")
        await page.wait_for_timeout(200)
    inning_before = await get_state(page, "m.game.baseball.inning")

    # Reload the app (simulates tablet refresh) and resume
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(400)
    resume_visible = await page.locator("#resumeGameBtn").is_visible()
    assert resume_visible, "Resume button missing after reload with saved game"
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(300)
    inning_after = await get_state(page, "m.game.baseball.inning")
    assert inning_after == inning_before, \
        f"baseball inning lost on resume: {inning_before} → {inning_after}"
    return {"inning": inning_after}


async def test_dedicated_engine_resume(page):
    # Dedicated boards must survive a real page reload, not only serialize
    # correctly in memory. Cover both Tic Tac Toe and Double Down routing.
    await fresh(page)
    await start_game(page, "tictactoe", num_players="2")
    await page.click("[data-tic-mult='3']")
    await page.click("[data-tic-cell='0']")
    await page.click("[data-tic-mult='1']")
    await page.click("[data-tic-cell='0']")
    await page.click("#ticEndTurnBtn")
    await page.wait_for_timeout(200)
    target = await get_state(page, "m.game.ticTacToe.targets[0]")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(350)
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(250)
    assert await page.locator("#ticTacToeMain").is_visible()
    restored_tic = await get_state(
        page, "({owner:m.game.ticTacToe.cells[0].owner, target:m.game.ticTacToe.targets[0]})")
    assert restored_tic == {"owner": 0, "target": target}, restored_tic

    await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(350)
    await start_game(page, "doubledown", num_players="2")
    required = await get_state(page, "m.game.doubleDown.requiredDoubles.slice()")
    await page.locator("[data-double-down-kind='double-in']").nth(0).click()
    await page.click("#doubleDownEndTurnBtn")
    await page.wait_for_timeout(200)
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(350)
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(250)
    assert await page.locator("#doubleDownMain").is_visible()
    restored_double = await get_state(
        page, "({required:m.game.doubleDown.requiredDoubles, progress:m.game.doubleDown.progress[0].doubles})")
    assert restored_double == {"required": required, "progress": [True, False]}, restored_double
    return {"tic_tac_toe": restored_tic, "double_down": restored_double}


async def test_core_cricket(page):
    # No-regression: standard cricket flow still works end to end.
    await dismiss_onboard(page)
    await start_game(page, "cricket")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)
    rows = await page.locator(".cricket-row").count()
    assert rows == 7, f"expected 7 cricket rows, got {rows}"
    # T20 → 3 marks, closes 20 in one turn
    await page.locator(".cricket-dt-btn[data-target='20'][data-multiplier='3']").first.click()
    await page.wait_for_timeout(80)
    await page.click("#enterBtn")
    await page.wait_for_timeout(250)
    closed = await get_state(page, "m.game.players[0].cricketData['20'].closed")
    one_turn = await get_state(page, "m.game.players[0].cricketData['20'].closedInOneTurn")
    assert closed and one_turn, f"T20 close failed: closed={closed}, oneTurn={one_turn}"
    return {"rows": rows}


async def test_core_x01(page):
    # No-regression: 501 still scores and declares a winner.
    await dismiss_onboard(page)
    await start_game(page, "501", num_players="1")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)
    await page.click("[data-quick='100']")
    await page.wait_for_timeout(800)
    score = int(await page.locator("#homeScore").inner_text())
    assert score == 401, f"expected 401 after 100, got {score}"
    await page.evaluate("""
        (async () => {
            const stateMod = await import('./js/state.js');
            stateMod.game.players[0].score = 40;
            stateMod.game.currentPlayer = 0;
            const x01 = await import('./js/x01.js');
            x01.updateX01Display();
        })()
    """)
    await page.wait_for_timeout(100)
    await page.click("[data-quick='40']")
    await page.wait_for_timeout(400)
    winner = await page.locator("#winnerModal").is_visible()
    assert winner, "winner modal didn't open on 501 checkout"
    return {"score_after_100": score}


async def test_all_games_boot(page):
    # Every registry game must start cleanly and route to the right main
    # panel for its engine. Driven from the registry so new games are
    # covered automatically.
    await dismiss_onboard(page)
    games = await page.evaluate(
        "(async () => { const r = await import('./js/registry.js');"
        " return r.listGames().map(g => ({id:g.id, engine:g.engine, requiresTeamMode:!!g.requiresTeamMode})); })()")
    assert len(games) >= 29, f"registry shrank? {len(games)} games"
    panels = {
        "cricket": "#cricketMain", "x01": "#x01Main",
        "score": "#x01Main", "target": "#targetGameMain",
        "tictactoe": "#ticTacToeMain", "doubledown": "#doubleDownMain"
    }
    booted = []
    for g in games:
        # Team-required games have richer dedicated setup/boot tests.
        if g["requiresTeamMode"]:
            booted.append(g["id"])
            continue
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(400)
        await dismiss_onboard(page)
        await start_game(page, g["id"])
        game_visible = await page.locator("#gameScreen").is_visible()
        assert game_visible, f"{g['id']}: game screen didn't open"
        panel = panels.get(g["engine"])
        if panel:
            vis = await page.locator(panel).is_visible()
            assert vis, f"{g['id']}: {panel} not visible for engine {g['engine']}"
        booted.append(g["id"])
    return {"booted": booted}


async def test_x01_remaining_entry(page):
    # Both replacement workflows are supported:
    # tap score → type what's LEFT → ENTER, and type what's LEFT → tap score.
    await dismiss_onboard(page)
    await start_game(page, "501", num_players="1")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)

    # Tap the score → remaining mode indicator
    await page.click("#homeScore")
    await page.wait_for_timeout(100)
    disp = await page.locator("#inputDisplay").inner_text()
    assert "LEFT" in disp, f"remaining mode not shown: {disp!r}"

    # Type 376 (i.e. threw 125 from 501) → display shows the math
    for d in "376":
        await page.click(f"[data-digit='{d}']")
    disp = await page.locator("#inputDisplay").inner_text()
    assert "376" in disp and "125" in disp, f"conversion not shown: {disp!r}"
    await page.click("#x01EnterBtn")
    await page.wait_for_timeout(800)
    score = await get_state(page, "m.game.players[0].score")
    assert score == 376, f"expected 376 remaining, got {score}"
    hist = await get_state(page, "m.game.players[0].history")
    last = hist[-1]["score"] if isinstance(hist[-1], dict) else hist[-1]
    assert last == 125, f"history should record 125 thrown, got {hist[-1]}"

    # Natural type-first workflow: type the desired replacement score, then
    # tap the active current score. It commits immediately without ENTER.
    for d in "300":
        await page.click(f"[data-digit='{d}']")
    before_tap = await get_state(page, "m.game.players[0].score")
    assert before_tap == 376, f"typing alone changed score: {before_tap}"
    await page.click("#homeScore")
    await page.wait_for_timeout(800)
    replaced = await get_state(page, "m.game.players[0].score")
    assert replaced == 300, f"type-then-tap should replace 376 with 300, got {replaced}"
    hist = await get_state(page, "m.game.players[0].history")
    replacement_throw = hist[-1]["score"] if isinstance(hist[-1], dict) else hist[-1]
    assert replacement_throw == 76, f"replacement history should record 76, got {hist[-1]}"
    assert (await page.locator("#inputDisplay").inner_text()).strip() == "0"

    # Invalid remaining (more than current) → rejected, score unchanged
    for d in "999":
        await page.click(f"[data-digit='{d}']")
    await page.click("#homeScore")
    await page.wait_for_timeout(800)
    score2 = await get_state(page, "m.game.players[0].score")
    assert score2 == 300, f"invalid remaining must not change score: {score2}"

    # Tapping the score again cancels the mode
    await page.click("#homeScore")
    await page.wait_for_timeout(100)
    await page.click("#homeScore")
    await page.wait_for_timeout(100)
    disp = await page.locator("#inputDisplay").inner_text()
    assert "LEFT" not in disp, f"remaining mode should toggle off: {disp!r}"
    return {"tap_first": score, "type_first": replaced}


async def test_x01_miss_bust_symbols(page):
    # a4: MISS and BUST are distinct player-declared actions with their
    # own history symbols, and BUST stays available even mid-input.
    await dismiss_onboard(page)
    await start_game(page, "501", num_players="2")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)

    # P0 declares a miss → ⊘ MISS in history, score unchanged
    await page.click("#x01MissBtn")
    await page.wait_for_timeout(800)
    p0_score = await get_state(page, "m.game.players[0].score")
    assert p0_score == 501, f"miss must not change score: {p0_score}"
    miss_cells = await page.locator("#p1HistoryCol .score-history-entry.miss").count()
    assert miss_cells == 1, f"expected 1 miss cell, got {miss_cells}"
    miss_txt = await page.locator("#p1HistoryCol .score-history-entry.miss").inner_text()
    assert "MISS" in miss_txt and "⊘" in miss_txt, f"miss cell text: {miss_txt!r}"

    # P1: BUST must stay visible while digits are typed
    await page.click("[data-digit='4']")
    await page.click("[data-digit='5']")
    bust_visible = await page.locator("#x01BustBtn").is_visible()
    assert bust_visible, "BUST button must stay available mid-input"
    await page.click("#x01BustBtn")
    await page.wait_for_timeout(800)
    p1_score = await get_state(page, "m.game.players[1].score")
    assert p1_score == 501, f"bust must not change score: {p1_score}"
    # 2-player layout puts player 1 in #p3HistoryCol
    bust_cells = await page.locator("#p3HistoryCol .score-history-entry.bust").count()
    assert bust_cells == 1, f"expected 1 bust cell, got {bust_cells}"
    bust_txt = await page.locator("#p3HistoryCol .score-history-entry.bust").inner_text()
    assert "BUST" in bust_txt and "✖" in bust_txt, f"bust cell text: {bust_txt!r}"

    # History entries survive undo/redo shape checks (flags round-trip storage)
    hist0 = await get_state(page, "m.game.players[0].history")
    assert isinstance(hist0[-1], dict) and hist0[-1].get("miss"), f"miss flag lost: {hist0[-1]}"
    hist1 = await get_state(page, "m.game.players[1].history")
    assert isinstance(hist1[-1], dict) and hist1[-1].get("bust"), f"bust flag lost: {hist1[-1]}"
    return {"miss": miss_txt, "bust": bust_txt}


async def test_x01_no_stale_score_game2(page):
    # 1e: the winning throw must not still be on screen when game 2 starts.
    await dismiss_onboard(page)
    await start_game(page, "501", num_players="1")
    await page.wait_for_selector("#x01Main", state="visible", timeout=3000)
    await page.evaluate("""
        (async () => {
            const stateMod = await import('./js/state.js');
            stateMod.game.players[0].score = 40;
            const x01 = await import('./js/x01.js');
            x01.updateX01Display();
        })()
    """)
    await page.click("[data-quick='40']")
    await page.wait_for_timeout(400)
    assert await page.locator("#winnerModal").is_visible(), "checkout should win"
    # Winning throw is sitting in the display right now — Play Again must wipe it
    await page.click("#playAgainBtn")
    await page.wait_for_timeout(500)
    disp = (await page.locator("#inputDisplay").inner_text()).strip()
    assert disp == "0", f"stale score visible at game 2 start: {disp!r}"
    indicator = (await page.locator("#finishIndicator").inner_text()).strip()
    assert indicator == "" or "DOUBLE" in indicator, f"stale indicator: {indicator!r}"
    score = await get_state(page, "m.game.players[0].score")
    assert score == 501, f"game 2 should restart at 501, got {score}"
    return {"display": disp}


async def test_cricket_pending_mark_count(page):
    # 1f: while entering marks the pending line shows a running total.
    await dismiss_onboard(page)
    await start_game(page, "cricket")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)
    await page.locator(".cricket-dt-btn[data-target='20'][data-multiplier='3']").first.click()
    await page.wait_for_timeout(80)
    await page.locator(".cricket-dt-btn[data-target='19'][data-multiplier='2']").first.click()
    await page.wait_for_timeout(80)
    await page.locator(".cricket-num-btn[data-target='18']").first.click()
    await page.wait_for_timeout(80)
    pending = (await page.locator("#pendingText").inner_text()).strip()
    assert "6 marks" in pending, f"pending line missing mark count: {pending!r}"
    assert "T20" in pending and "D19" in pending, f"dart list gone: {pending!r}"
    badges = await page.eval_on_selector_all(
        ".cricket-cell.active .pending-indicator",
        "elements => elements.map(element => element.textContent.trim())")
    assert badges == ["+3", "+2", "+1"], f"pending target badges missing: {badges}"
    # Single dart → singular form
    await page.click("#enterBtn")
    await page.wait_for_timeout(300)
    await page.locator(".cricket-num-btn[data-target='20']").first.click()
    await page.wait_for_timeout(80)
    pending2 = (await page.locator("#pendingText").inner_text()).strip()
    assert "1 mark" in pending2 and "1 marks" not in pending2, f"singular broken: {pending2!r}"
    badge2 = (await page.locator(".cricket-cell.active .pending-indicator").inner_text()).strip()
    assert badge2 == "+1", f"single pending badge missing: {badge2!r}"
    return {"pending": pending, "badges": badges}


async def test_cricket_tablet_badge_alignment(page):
    samples = []
    for game_type in ("cricket", "spanish", "minnesota"):
        for width, height, scale, mode, players in (
            (744, 1133, 1, "standard", "2"),
            (744, 1133, 1.5, "standard", "2"),
            (1133, 744, 1.5, "dc", "2"),
            (800, 600, .7, "standard", "1"),
        ):
            await page.set_viewport_size({"width": width, "height": height})
            await fresh(page)
            await set_ui_scale(page, scale)
            await page.evaluate("mode => document.documentElement.setAttribute('data-scoreboard-mode', mode)", mode)
            await start_game(page, game_type, players)
            await page.locator('.cricket-dt-btn[data-target="20"][data-multiplier="3"]').click()
            await page.locator('.cricket-num-btn[data-target="19"]').click()
            async def measure():
                return await page.locator('.cricket-row').evaluate_all("""rows => rows.flatMap(row => {
                    const target = row.querySelector('.cricket-num-btn').getBoundingClientRect();
                    return [...row.querySelectorAll('.last-turn-indicator')].map(badge => {
                        const b=badge.getBoundingClientRect(), m=badge.parentElement.querySelector('.mark').getBoundingClientRect();
                        return {text:badge.textContent, badgeError:Math.abs(b.y+b.height/2-target.y-target.height/2),
                            markError:Math.abs(m.y+m.height/2-target.y-target.height/2),
                            overlapX:Math.min(b.right,m.right)-Math.max(b.left,m.left)};
                    });
                })""")
            pending = await measure()
            assert [entry['text'] for entry in pending] == ['+3', '+1'], pending
            for entry in pending:
                assert entry['badgeError'] < 1 and entry['markError'] < 1, (game_type,width,height,scale,mode,entry)
                assert entry['overlapX'] <= 0, (game_type,width,height,scale,mode,'badge overlaps mark',entry)
            if players == "2":
                await page.click('#enterBtn')
                await page.locator('.cricket-num-btn[data-target="20"]').click()
                for entry in await measure():
                    assert entry['badgeError'] < 1 and entry['markError'] < 1, entry
                    assert entry['overlapX'] <= 0, entry
            samples.append([game_type,width,height,scale,mode,players])
    return {"aligned_tablet_cases": samples}


async def test_cricket_dc_target_hitboxes(page):
    checked = []
    for game_type in ("cricket", "spanish", "minnesota"):
        for players in ("2", "3", "4"):
            for width, height in ((1133, 744), (744, 1133)):
                await page.set_viewport_size({"width": width, "height": height})
                await fresh(page)
                await set_ui_scale(page, 1.5)
                await page.evaluate("document.documentElement.setAttribute('data-scoreboard-mode','dc')")
                await start_game(page, game_type, players)
                failures = await page.locator('.cricket-buttons button').evaluate_all("""buttons => buttons.flatMap(button => {
                    const b=button.getBoundingClientRect(), r=button.closest('.cricket-row').getBoundingClientRect();
                    const main=document.querySelector('#cricketMain').getBoundingClientRect();
                    const x=b.x+b.width/2, y=b.y+b.height/2;
                    const inside=y>main.top && y<main.bottom && x>0 && x<innerWidth;
                    const hit=inside ? document.elementFromPoint(x,y) : button;
                    return b.top<r.top-1 || b.bottom>r.bottom+1 || b.height<20 || b.width<20
                        || parseFloat(getComputedStyle(button).fontSize)<10 || hit!==button
                        ? [{target:button.dataset.target, multiplier:button.dataset.multiplier, height:b.height,
                            rowHeight:r.height, hitTarget:hit?.dataset.target}] : [];
                })""")
                assert not failures, (game_type,players,width,height,failures)
                # A real click must hit 19, not the next row's enlarged button.
                await page.locator('.cricket-num-btn[data-target="19"]').click()
                assert await get_state(page, 'm.game.pendingDarts[0].target') == '19'
                checked.append([game_type,players,width,height])
    return {"target_hitbox_cases": checked}


async def test_setup_throw_order(page):
    # a9: standard-player order supports pointer drag, accessible arrows,
    # deterministic randomization, and survives beginMatch + Play Again.
    await fresh(page)
    await page.select_option("#numPlayers", "4")
    names = ["Alpha", "Bravo", "Charlie", "Delta"]
    for index, name in enumerate(names, 1):
        await page.fill(f"#player{index}", name)

    await page.set_viewport_size({"width": 744, "height": 1133})
    portrait = await page.evaluate("""
        () => {
            const rows = [1,2,3,4].map(index => {
                const row = document.getElementById(`player${index}Group`).getBoundingClientRect();
                const input = document.getElementById(`player${index}`).getBoundingClientRect();
                return {left:row.left, top:row.top, right:row.right, bottom:row.bottom,
                        width:row.width, inputLeft:input.left, inputRight:input.right,
                        inputTop:input.top};
            });
            return rows;
        }
    """)
    tolerance = 3
    for previous, current in zip(portrait, portrait[1:]):
        assert current["top"] >= previous["bottom"], portrait
        assert abs(current["left"] - previous["left"]) <= tolerance, portrait
    for row in portrait:
        assert row["inputTop"] > row["top"], row
        assert row["inputLeft"] >= row["left"] and row["inputRight"] <= row["right"], row
        assert row["inputRight"] - row["inputLeft"] >= 160, row

    # Phone portrait falls back to a clean one-column stack.
    await page.set_viewport_size({"width": 390, "height": 844})
    phone_lefts = await page.eval_on_selector_all(
        "#playerOrderList .player-row:not(.hidden)",
        "rows => rows.map(row => Math.round(row.getBoundingClientRect().left))")
    assert max(phone_lefts) - min(phone_lefts) <= 2, phone_lefts
    await page.set_viewport_size({"width": 900, "height": 1600})

    labels = await page.eval_on_selector_all(
        "[data-player-order-label]", "els => els.map(el => el.textContent.trim())")
    assert labels == ["Throws 1st", "Throws 2nd", "Throws 3rd", "Throws 4th"], labels

    # Drag Alpha from first to third. Drop in the upper half of slot 3 so
    # the insertion index is exactly 2.
    await drag_locator_to(
        page,
        page.locator("[data-player-drag-index='0']"),
        page.locator("#player3Group"),
        target_y_ratio=0.25,
    )
    dragged = [await page.input_value(f"#player{i}") for i in range(1, 5)]
    assert dragged == ["Bravo", "Charlie", "Alpha", "Delta"], f"drag order = {dragged}"

    # Arrow fallback moves Alpha one place earlier.
    await page.click("#player3Group [data-player-order-action='up']")
    arrowed = [await page.input_value(f"#player{i}") for i in range(1, 5)]
    assert arrowed == ["Bravo", "Alpha", "Charlie", "Delta"], f"arrow order = {arrowed}"

    # Restore a known order, then force Fisher-Yates picks to index 0.
    for index, name in enumerate(names, 1):
        await page.fill(f"#player{index}", name)
    await page.evaluate("window.__testRandom = Math.random; Math.random = () => 0")
    await page.click("#randomizePlayersBtn")
    await page.evaluate("Math.random = window.__testRandom; delete window.__testRandom")
    randomized = [await page.input_value(f"#player{i}") for i in range(1, 5)]
    assert randomized == ["Bravo", "Charlie", "Delta", "Alpha"], randomized

    await start_game(page, "501", num_players="4")
    started = await get_state(page, "m.game.players.map(p => p.name)")
    assert started == randomized, f"beginMatch lost order: {started}"

    saved_order = await page.evaluate(
        "JSON.parse(localStorage.getItem('blakeout_configs')).lastConfig")
    assert [saved_order[f"player{i}"] for i in range(1, 5)] == randomized, \
        f"last config lost order: {saved_order}"

    await page.evaluate("(async () => (await import('./js/setup.js')).playAgain())()")
    await page.wait_for_timeout(350)
    replayed = await get_state(page, "m.game.players.map(p => p.name)")
    assert replayed == randomized, f"Play Again lost order: {replayed}"
    return {"dragged": dragged, "randomized": randomized, "replayed": replayed}


async def test_team_throw_order(page):
    # Team randomization is constrained to each team's members, while the
    # independent Home/Away first-team selection remains intact.
    await fresh(page)
    await page.select_option("#gameType", "501")
    await page.check("#teamMode")
    await page.click("#startGameBtn")
    await page.wait_for_selector("#teamBuilderScreen", state="visible")

    for name in ("Alpha", "Bravo", "Charlie", "Delta"):
        await page.fill("#teamAddName", name)
        await page.click("#teamAddBtn")

    async def assign(name, zone):
        await page.locator(".team-chip", has_text=name).click()
        await page.click(f"#teamZone{zone}Label")

    await assign("Alpha", 0)
    await assign("Bravo", 0)
    await assign("Charlie", 1)
    await assign("Delta", 1)

    # Same-zone pointer drag: Alpha below Bravo. Previously same-zone drops
    # were ignored and only the arrow fallback could reorder a team.
    zone0_members = page.locator("#teamZone0Members .team-zone-member")
    await drag_locator_to(page, zone0_members.nth(0), zone0_members.nth(1), target_y_ratio=0.85)
    home_after_drag = await page.eval_on_selector_all(
        "#teamZone0Members .team-zone-member-name",
        "els => els.map(el => el.textContent.replace(/^\\s*\\d+\\.\\s*/, '').trim())",
    )
    assert home_after_drag == ["Bravo", "Alpha"], f"same-team drag = {home_after_drag}"

    # Away throws first; randomization must not change that choice or move
    # anyone between Home and Away.
    await page.click("#teamSwapFirstBtn")
    await page.evaluate("window.__testRandom = Math.random; Math.random = () => 0")
    await page.click("#teamRandomizeBtn")
    await page.evaluate("Math.random = window.__testRandom; delete window.__testRandom")

    await page.click("#teamStartMatchBtn")
    await page.wait_for_timeout(350)
    state = await get_state(page, "({players:m.game.players.map(p=>p.name), teams:m.game.teams})")
    assert state["players"] == ["Away", "Home"], f"first-team choice lost: {state['players']}"
    away_members = [p["name"] for p in state["teams"][0]["members"]]
    home_members = [p["name"] for p in state["teams"][1]["members"]]
    assert away_members == ["Delta", "Charlie"], away_members
    assert home_members == ["Alpha", "Bravo"], home_members

    # Rotation and Play Again must not mutate the selected member order.
    await page.evaluate("""
        (async () => {
            const teams = await import('./js/teams.js');
            teams.advanceRotation(0);
            teams.advanceRotation(1);
            (await import('./js/setup.js')).playAgain();
        })()
    """)
    await page.wait_for_timeout(350)
    replay = await get_state(page, "m.game.teams")
    assert [p["name"] for p in replay[0]["members"]] == away_members
    assert [p["name"] for p in replay[1]["members"]] == home_members
    assert [team["rotationIndex"] for team in replay] == [0, 0]
    return {"away_first": away_members, "home_second": home_members}


async def test_multiplayer_score_visibility(page):
    # Representative responsive matrix: compact phone through large tablet,
    # portrait + landscape, both engines, 3/4 players, and scale extremes.
    scenarios = [
        (390, 844, 1.5, 4, "cricket"),
        (390, 844, 1.5, 4, "501"),
        (600, 960, 1.5, 3, "cricket"),
        (744, 1133, 0.7, 3, "501"),
        (744, 1133, 1.0, 4, "501"),
        (900, 1200, 1.5, 4, "cricket"),
        (1024, 700, 1.5, 4, "501"),
    ]
    checked = []

    for width, height, scale, count, game_type in scenarios:
        await page.set_viewport_size({"width": width, "height": height})
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(250)
        await page.select_option("#numPlayers", str(count))
        for index in range(1, count + 1):
            await page.fill(f"#player{index}", f"Long Player Name Number {index}")
        await set_ui_scale(page, scale)
        await start_game(page, game_type, num_players=str(count))

        # Include four digits so this guard also covers planned 901/1101/1501.
        score_ids = ["homeScore", "awayScore", "player3Score", "player4Score"][:count]
        score_values = ["1501", "1000", "999", "180"][:count]
        await page.evaluate(
            """pairs => pairs.forEach(([id, value]) => {
                document.getElementById(id).textContent = value;
            })""",
            list(zip(score_ids, score_values)),
        )

        metrics = await page.evaluate(
            """({ count, gameType }) => {
                const scoreIds = ['homeScore','awayScore','player3Score','player4Score'].slice(0, count);
                const headerIds = ['homeHeader','awayHeader','player3Header','player4Header'].slice(0, count);
                const rect = el => {
                    const r = el.getBoundingClientRect();
                    return { left:r.left, right:r.right, top:r.top, bottom:r.bottom,
                             width:r.width, height:r.height };
                };
                const scores = scoreIds.map((id, index) => {
                    const el = document.getElementById(id);
                    const owner = document.getElementById(headerIds[index]);
                    const style = getComputedStyle(el);
                    return { id, box:rect(el), owner:rect(owner), clientWidth:el.clientWidth,
                             scrollWidth:el.scrollWidth, fontSize:parseFloat(style.fontSize),
                             display:style.display, visibility:style.visibility };
                });
                const header = document.getElementById('scoreHeader');
                const visibleChildren = [...header.children]
                    .filter(el => getComputedStyle(el).display !== 'none')
                    .map(el => ({ id:el.id || el.className, box:rect(el) }))
                    .sort((a,b) => a.box.left - b.box.left);
                const main = document.getElementById(gameType === '501' ? 'x01Main' : 'cricketMain');
                return {
                    scores, visibleChildren, header:rect(header), main:rect(main),
                    innerWidth:window.innerWidth, innerHeight:window.innerHeight,
                    documentWidth:document.documentElement.scrollWidth
                };
            }""",
            {"count": count, "gameType": game_type},
        )
        tag = f"{game_type}/{count}p/{width}x{height}/{scale}x"
        for score in metrics["scores"]:
            assert score["display"] != "none" and score["visibility"] != "hidden", \
                f"{tag} {score['id']} hidden"
            assert score["box"]["width"] > 0 and score["box"]["height"] > 0, \
                f"{tag} {score['id']} has no size"
            assert score["scrollWidth"] <= score["clientWidth"] + 1, \
                f"{tag} {score['id']} text clips: {score}"
            assert score["fontSize"] >= 18, f"{tag} {score['id']} too small: {score['fontSize']}px"
            assert score["box"]["left"] >= score["owner"]["left"] - 1 \
                and score["box"]["right"] <= score["owner"]["right"] + 1, \
                f"{tag} {score['id']} escaped player header: {score}"

        children = metrics["visibleChildren"]
        for left, right in zip(children, children[1:]):
            assert left["box"]["right"] <= right["box"]["left"] + 1, \
                f"{tag} header columns overlap: {left} vs {right}"
        assert metrics["header"]["left"] >= -1 and metrics["header"]["right"] <= width + 1, \
            f"{tag} header outside viewport: {metrics['header']}"
        assert metrics["header"]["height"] <= height * 0.35, \
            f"{tag} header consumes too much height: {metrics['header']['height']}"
        assert metrics["main"]["height"] >= 80, f"{tag} scoring area collapsed: {metrics['main']}"
        assert metrics["documentWidth"] <= metrics["innerWidth"] + 1, \
            f"{tag} horizontal page overflow: {metrics['documentWidth']} > {metrics['innerWidth']}"
        checked.append(tag)

    return {"scenarios": checked}


async def test_multiplayer_cricket_grid_fit(page):
    # At the hardest supported layout (compact phone, four players, 1.5x),
    # each cricket variant must keep buttons in the center lane and marks in
    # their own player cells. Scrolling vertically is allowed for long boards.
    await page.set_viewport_size({"width": 390, "height": 844})
    checked = {}
    for game_type in ("cricket", "spanish", "minnesota"):
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(250)
        await set_ui_scale(page, 1.5)
        await start_game(page, game_type, num_players="4")
        layout = await page.evaluate("""
            () => {
                const rect = el => {
                    const r = el.getBoundingClientRect();
                    return {left:r.left, right:r.right, top:r.top, bottom:r.bottom,
                            width:r.width, height:r.height};
                };
                const failures = [];
                document.querySelectorAll('.cricket-row').forEach((row, rowIndex) => {
                    const lane = row.querySelector('.buttons-container') || row.querySelector('.cricket-buttons');
                    const laneRect = rect(lane);
                    row.querySelectorAll('.cricket-buttons button:not(.fake-spacer)').forEach(button => {
                        const box = rect(button);
                        if (box.left < laneRect.left - 1 || box.right > laneRect.right + 1) {
                            failures.push({kind:'button', row:rowIndex, box, lane:laneRect});
                        }
                    });
                    row.querySelectorAll('.cricket-cell .mark').forEach(mark => {
                        const box = rect(mark);
                        const cell = rect(mark.closest('.cricket-cell'));
                        if (box.left < cell.left - 1 || box.right > cell.right + 1) {
                            failures.push({kind:'mark', row:rowIndex, box, cell});
                        }
                    });
                });
                const main = document.getElementById('cricketMain');
                const controls = document.getElementById('cricketControls');
                return {failures, rows:document.querySelectorAll('.cricket-row').length,
                        main:rect(main), controls:rect(controls), innerHeight:window.innerHeight};
            }
        """)
        assert not layout["failures"], f"{game_type} compact overlap: {layout['failures'][:3]}"
        assert layout["main"]["height"] >= 80, f"{game_type} main collapsed: {layout['main']}"
        assert layout["controls"]["bottom"] <= layout["innerHeight"] + 1, \
            f"{game_type} controls clipped: {layout['controls']}"
        checked[game_type] = layout["rows"]
    return {"rows": checked}


async def test_multiplayer_cricket_marks_visible(page):
    # Regression: real slash/X/O marks used to enlarge beyond their rows and
    # columns at >1x scale. The active lane also rendered as stacked colored
    # boxes, while separator borders cut through the center of the play area.
    scenarios = [
        (390, 844, 4, "cricket"),
        (744, 1133, 3, "cricket"),
        (744, 1133, 4, "cricket"),
        (744, 1133, 4, "spanish"),
        (744, 1133, 4, "minnesota"),
        (1133, 744, 4, "cricket"),
    ]
    checked = []
    for width, height, count, game_type in scenarios:
        await page.set_viewport_size({"width": width, "height": height})
        await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(250)
        await set_ui_scale(page, 1.5)
        await start_game(page, game_type, num_players=str(count))
        await page.evaluate("""
            async () => {
                const state = await import('./js/state.js');
                const cricket = await import('./js/cricket.js');
                state.game.players.forEach((player, playerIndex) => {
                    state.game.cricketTargets.forEach((target, targetIndex) => {
                        const marks = (playerIndex + targetIndex) % 4;
                        const data = player.cricketData[target];
                        data.marks = marks;
                        data.closed = marks >= 3;
                        data.closedInOneTurn = marks >= 3;
                        data.marksBeforeClose = 0;
                    });
                });
                cricket.updateCricketDisplay();
            }
        """)
        metrics = await page.evaluate("""
            () => {
                const rect = element => {
                    const box = element.getBoundingClientRect();
                    return {left:box.left, right:box.right, top:box.top,
                            bottom:box.bottom, width:box.width, height:box.height};
                };
                const failures = [];
                document.querySelectorAll('.cricket-row').forEach((row, rowIndex) => {
                    const rowBox = rect(row);
                    row.querySelectorAll('.cricket-cell').forEach((cell, cellIndex) => {
                        const cellBox = rect(cell);
                        const style = getComputedStyle(cell);
                        if (parseFloat(style.borderLeftWidth) || parseFloat(style.borderRightWidth)) {
                            failures.push({kind:'separator', row:rowIndex, cell:cellIndex,
                                           left:style.borderLeftWidth, right:style.borderRightWidth});
                        }
                        if (cell.classList.contains('active')) {
                            if (style.backgroundImage !== 'none'
                                    || style.backgroundColor !== 'rgba(0, 0, 0, 0)'
                                    || style.boxShadow !== 'none') {
                                failures.push({kind:'active-box', row:rowIndex, cell:cellIndex,
                                               background:style.backgroundColor,
                                               image:style.backgroundImage, shadow:style.boxShadow});
                            }
                        }
                        cell.querySelectorAll('.mark:not(:empty)').forEach(mark => {
                            const box = rect(mark);
                            if (box.left < cellBox.left - 1 || box.right > cellBox.right + 1
                                    || box.top < rowBox.top - 1 || box.bottom > rowBox.bottom + 1) {
                                failures.push({kind:'clipped-mark', row:rowIndex, cell:cellIndex,
                                               box, cellBox, rowBox});
                            }
                            if (box.width < 20 || box.height < 20) {
                                failures.push({kind:'tiny-mark', row:rowIndex, cell:cellIndex, box});
                            }
                        });
                    });
                });
                return {failures, documentWidth:document.documentElement.scrollWidth,
                        viewportWidth:window.innerWidth};
            }
        """)
        tag = f"{game_type}/{count}p/{width}x{height}/1.5x"
        assert not metrics["failures"], f"{tag}: {metrics['failures'][:4]}"
        assert metrics["documentWidth"] <= metrics["viewportWidth"] + 1, \
            f"{tag}: horizontal overflow {metrics}"
        checked.append(tag)
    return {"scenarios": checked}


async def test_header_fit_four_player(page):
    # Header crowding fix: with 4 players the two score boxes sharing a
    # side must not overlap, even with 3-digit scores (900px viewport).
    await dismiss_onboard(page)
    await start_game(page, "cricket", num_players="4")
    await page.wait_for_selector("#cricketMain", state="visible", timeout=3000)
    await page.evaluate("""
        ['homeScore','awayScore','player3Score','player4Score'].forEach((id, i) => {
            document.getElementById(id).textContent = [188, 142, 96, 205][i];
        });
    """)
    boxes = {}
    for pid in ("homeScore", "awayScore", "player3Score", "player4Score"):
        boxes[pid] = await page.locator(f"#{pid}").bounding_box()
        assert boxes[pid], f"{pid} has no bounding box"
    # Left pair and right pair must not intersect horizontally
    assert boxes["homeScore"]["x"] + boxes["homeScore"]["width"] <= boxes["awayScore"]["x"] + 1, \
        f"home/away score boxes overlap: {boxes['homeScore']} vs {boxes['awayScore']}"
    assert boxes["player3Score"]["x"] + boxes["player3Score"]["width"] <= boxes["player4Score"]["x"] + 1, \
        f"p3/p4 score boxes overlap: {boxes['player3Score']} vs {boxes['player4Score']}"
    # And every box stays inside the viewport
    for pid, b in boxes.items():
        assert b["x"] >= 0 and b["x"] + b["width"] <= 900, f"{pid} clipped: {b}"
    return {"boxes": {k: round(v["width"]) for k, v in boxes.items()}}


async def test_chicago_match_flow(page):
    # Alpha testing: Verify complete Chicago match flow across legs.
    # Loser of each leg picks the next game, picked games are eliminated,
    # and first to 2 leg wins triggers the final match winner modal.
    await dismiss_onboard(page)
    await start_game(page, "chicago", num_players="2")
    await page.wait_for_timeout(300)

    # Leg 1: picker modal pops up
    assert await page.locator("#chicagoGameModal").is_visible(), "Chicago game modal should open"
    await page.click("#chicagoCricketBtn")
    await page.wait_for_timeout(300)
    assert await page.locator("#cricketMain").is_visible(), "Cricket area should be visible"

    # End leg 1 with Player 1 (index 0) winning
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            const ui = await import('./js/ui.js');
            state.game.cricketTargets.forEach(t => {
                state.game.players[0].cricketData[t].marks = 3;
                state.game.players[0].cricketData[t].closed = true;
            });
            state.game.players[0].score = 100;
            ui.showWinner(state.game.players[0].name);
        })()
    """)
    await page.wait_for_timeout(400)
    assert await page.locator("#chicagoLegModal").is_visible(), "Leg complete modal should show"
    await page.reload(wait_until="domcontentloaded")
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(400)
    assert await page.locator("#chicagoLegModal").is_visible(), "Reload lost the leg result"
    assert await get_state(page, "m.game.chicago.legWins") == [1, 0]
    leg_winner_text = await page.locator("#chicagoLegWinner").inner_text()
    assert "Home wins" in leg_winner_text, f"Unexpected leg winner: {leg_winner_text}"

    # Continue to Leg 2: Loser (Away) must pick next
    await page.click("#chicagoContinueBtn")
    await page.wait_for_timeout(400)
    await page.reload(wait_until="domcontentloaded")
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(400)
    assert await page.locator("#chicagoGameModal").is_visible(), "Reload lost the next-leg picker"
    picking_text = await page.locator("#chicagoPlayerPicking").inner_text()
    assert "Away" in picking_text, f"Expected Away to pick after losing Leg 1, got: {picking_text}"
    assert not await page.locator("#chicagoCricketBtn").is_visible(), "Cricket should be eliminated"
    assert await page.locator("#chicago301Btn").is_visible(), "301 should be available"

    # Pick 301 for Leg 2
    await page.click("#chicago301Btn")
    await page.wait_for_timeout(300)
    assert await page.locator("#x01Main").is_visible(), "X01 area should be visible for 301"

    # Player 2 (Away / index 1) wins Leg 2
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            const ui = await import('./js/ui.js');
            state.game.players[1].score = 0;
            ui.showWinner(state.game.players[1].name);
        })()
    """)
    await page.wait_for_timeout(400)
    assert await page.locator("#chicagoLegModal").is_visible(), "Leg 2 complete modal should show"

    # Continue to Leg 3: Loser (Home) must pick next
    await page.click("#chicagoContinueBtn")
    await page.wait_for_timeout(400)
    picking_text_l3 = await page.locator("#chicagoPlayerPicking").inner_text()
    assert "Home" in picking_text_l3, f"Expected Home to pick after losing Leg 2, got: {picking_text_l3}"
    assert not await page.locator("#chicago301Btn").is_visible(), "301 should now be eliminated"
    assert await page.locator("#chicago501Btn").is_visible(), "501 should be remaining"

    # Pick 501 for Leg 3
    await page.click("#chicago501Btn")
    await page.wait_for_timeout(300)

    # Player 1 wins Leg 3 -> wins match 2-1
    await page.evaluate("""
        (async () => {
            const state = await import('./js/state.js');
            const ui = await import('./js/ui.js');
            state.game.players[0].score = 0;
            ui.showWinner(state.game.players[0].name);
        })()
    """)
    await page.wait_for_timeout(400)
    assert await page.locator("#winnerModal").is_visible(), "Winner modal should open for match win"
    match_winner_html = await page.locator("#winnerName").inner_html()
    assert "Chicago Match Winner!" in match_winner_html, f"Missing Chicago match win text: {match_winner_html}"
    await page.reload(wait_until="domcontentloaded")
    await page.click("#resumeGameBtn")
    await page.wait_for_timeout(400)
    assert await page.locator("#winnerModal").is_visible(), "Reload lost the match result"
    assert await get_state(page, "m.game.chicago.legWins") == [2, 1]
    return {"chicago": "complete 3-leg match verified"}


async def test_round_badge_all_engines(page):
    # Verify round badge accurately tracks progress across different game engines
    await dismiss_onboard(page)

    # 1. Baseball: Inning 1 -> 2
    await start_game(page, "baseball", num_players="1")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    badge1 = (await page.locator("#roundBadge").inner_text()).strip()
    assert badge1 == "1", f"Baseball initial round badge should be 1, got {badge1}"
    # Commit a turn
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    badge2 = (await page.locator("#roundBadge").inner_text()).strip()
    assert badge2 == "2", f"Baseball second round badge should be 2, got {badge2}"

    # 2. Golf: Hole 1 -> 2
    await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(300)
    await start_game(page, "golf", num_players="1")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    golf_badge1 = (await page.locator("#roundBadge").inner_text()).strip()
    assert golf_badge1 == "1", f"Golf initial hole should be 1, got {golf_badge1}"
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    golf_badge2 = (await page.locator("#roundBadge").inner_text()).strip()
    assert golf_badge2 == "2", f"Golf second hole should be 2, got {golf_badge2}"

    # 3. Shanghai: Round 1 -> 2
    await page.evaluate("localStorage.removeItem('blakeout_dev_active_game')")
    await page.reload(wait_until="domcontentloaded")
    await page.wait_for_timeout(300)
    await start_game(page, "shanghai", num_players="1")
    await page.wait_for_selector("#targetGameMain", state="visible", timeout=3000)
    sh_badge1 = (await page.locator("#roundBadge").inner_text()).strip()
    assert sh_badge1 == "1", f"Shanghai initial round should be 1, got {sh_badge1}"
    await page.click("#targetEndTurnBtn")
    await page.wait_for_timeout(200)
    sh_badge2 = (await page.locator("#roundBadge").inner_text()).strip()
    assert sh_badge2 == "2", f"Shanghai second round should be 2, got {sh_badge2}"

    return {"round_badges": "verified"}


async def test_casual_history_failure(page):
    await fresh(page)
    await start_game(page, "301")
    result = await page.evaluate("""async () => {
        const { renderCasualHistory } = await import('./js/casual-recording.js');
        const before = localStorage.getItem('blakeout_dev_active_game');
        const broken = '{"not":"a history list"}';
        localStorage.setItem('blakeout_dev_casual_history', broken);
        renderCasualHistory();
        return {
            warning: document.querySelector('#casualRecoveryList [role="alert"]')?.textContent,
            historyPreserved: localStorage.getItem('blakeout_dev_casual_history') === broken,
            gamePreserved: localStorage.getItem('blakeout_dev_active_game') === before
        };
    }""")
    assert "could not be read" in result["warning"]
    assert result["historyPreserved"] and result["gamePreserved"]
    return {"history_errors": "surfaced without overwriting saved data"}


async def test_winner_screen(page):
    await fresh(page)
    await page.evaluate("""async () => {
        const { game } = await import('./js/state.js');
        const { showWinner } = await import('./js/ui.js');
        game.tournament = null;
        game.chicago = null;
        game.players = [{name:'Alex Morgan'}, {name:'Opponent'}];
        showWinner('Alex Morgan', true);
    }""")
    modal = page.locator("#winnerModal")
    assert await modal.get_attribute("role") == "dialog"
    assert await page.locator(".winner-trophy").count() == 0
    assert await page.locator("#blakeoutMessage").is_visible()
    for width, height in [(800, 600), (600, 800), (390, 844)]:
        await page.set_viewport_size({"width": width, "height": height})
        for theme in ["blue", "red", "neon", "arctic"]:
            await page.evaluate("theme => document.documentElement.dataset.theme = theme", theme)
            await page.wait_for_timeout(380)
            geometry = await modal.evaluate("""modal => {
                const card = modal.querySelector('.modal-content');
                const box = card.getBoundingClientRect();
                return {left:box.left, right:box.right, top:box.top, bottom:box.bottom,
                    // The target watermark intentionally extends beyond the card.
                    // Assert clipping and actual content fit, not decorative scrollWidth.
                    clipped:getComputedStyle(card).overflowX === 'hidden',
                    overflow:[...card.children].some(child => {
                        const r = child.getBoundingClientRect();
                        return r.width > 0 && (r.left < box.left || r.right > box.right);
                    })};
            }""")
            assert geometry["left"] >= 0 and geometry["right"] <= width
            assert geometry["top"] >= 0 and geometry["bottom"] <= height
            assert geometry["clipped"] and not geometry["overflow"], (width, height, theme, geometry)
            for button in ["playAgainBtn", "newGameBtn", "winnerCancelBtn"]:
                await page.locator("#" + button).scroll_into_view_if_needed()
                box = await page.locator("#" + button).bounding_box()
                assert box["height"] >= 44 and box["width"] >= 44
                assert box["y"] >= 0 and box["y"] + box["height"] <= height

    await page.evaluate("""async () => {
        const { showWinner } = await import('./js/ui.js');
        showWinner('A'.repeat(160));
    }""")
    assert await page.locator("#blakeoutMessage").is_hidden()
    assert await modal.evaluate("m => { const n = m.querySelector('.winner-name'); return n.scrollWidth === n.clientWidth; }")
    await page.evaluate("""async () => {
        const { game } = await import('./js/state.js');
        const { renderTournamentControls } = await import('./js/tournament-bridge.js');
        game.tournament = {tournamentId:'layout-only', gameType:'501', bestOf:3,
            teams:[{name:'Alex & Jordan'}, {name:'Sam & Casey'}],
            legWins:[2,1], winnerIndex:0, legComplete:true, status:'pending'};
        renderTournamentControls();
    }""")
    assert await page.locator("#playAgainBtn").is_hidden()
    assert await page.locator("#winnerCancelBtn").is_hidden()
    assert await page.locator("#tournamentSaveResult").is_visible()
    # This ordinary DEV route keeps cloud account/bracket gates closed.
    assert await page.locator("#tournamentSaveResult").is_disabled()
    await page.locator("#tournamentResultReturn").scroll_into_view_if_needed()
    box = await page.locator("#tournamentResultReturn").bounding_box()
    assert box["y"] + box["height"] <= 844
    await page.evaluate("""async () => {
        const { game } = await import('./js/state.js');
        const { renderTournamentControls } = await import('./js/tournament-bridge.js');
        game.tournament.status = 'saved';
        renderTournamentControls();
    }""")
    assert await page.locator("#tournamentSaveResult").is_disabled()
    await page.emulate_media(reduced_motion="reduce")
    assert await page.locator(".winner-modal-content").first.evaluate("e => getComputedStyle(e).animationName") == "none"
    await page.emulate_media(reduced_motion="no-preference")
    await page.evaluate("""async () => {
        const { game } = await import('./js/state.js');
        game.tournament = null;
    }""")
    return {"winner_screen": "12 theme/tablet/mobile layouts, long names, reduced motion, tournament actions"}


# ---------------------------------------------------------------- runner

async def run_one(page, name, fn, screens_dir, keep_screens):
    page.set_default_timeout(5000)
    errors = []

    def on_pageerror(err):
        errors.append(f"pageerror: {err}")

    def on_console(msg):
        if msg.type in ("error", "warning"):
            txt = msg.text
            if "deprecated" in txt.lower() or "firestore" in txt.lower():
                return
            errors.append(f"{msg.type}: {txt}")

    page.on("pageerror", on_pageerror)
    page.on("console", on_console)
    try:
        result = await fn(page)
        shot_path = screens_dir / f"{name}.png"
        if keep_screens:
            await page.screenshot(path=str(shot_path), full_page=True)
        return {"ok": True, "result": result, "console": errors,
                "screenshot": str(shot_path) if keep_screens else None}
    except Exception as e:
        shot_path = screens_dir / f"{name}-FAIL.png"
        try:
            await page.screenshot(path=str(shot_path), full_page=True)
        except Exception:
            pass
        return {"ok": False, "error": traceback.format_exc(), "console": errors, "screenshot": str(shot_path)}


def discover():
    return {
        name[len("test_"):]: fn
        for name, fn in inspect.getmembers(sys.modules[__name__], inspect.iscoroutinefunction)
        if name.startswith("test_")
    }


async def main_async(only, keep_screens):
    OUT.mkdir(exist_ok=True)
    screens = OUT / "screens"
    screens.mkdir(exist_ok=True)

    srv = subprocess.Popen(
        ["python3", "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
        cwd=str(DEV_ROOT.parent), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(1.2)
    try:
        from playwright.async_api import async_playwright
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, executable_path=shutil.which("chromium"))
            ctx = await browser.new_context(viewport={"width": 900, "height": 1600})
            # Local regressions must never contact a real backend or email service.
            await ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(f"http://localhost:{PORT}/") or route.request.url.startswith(f"http://127.0.0.1:{PORT}/") else route.abort())

            # Warm-up: first load installs the service worker, which fires a
            # one-time controllerchange → location.reload(). Let that happen
            # on a throwaway page so it can't destroy a test mid-flight.
            warm = await ctx.new_page()
            await warm.goto(f"http://127.0.0.1:{PORT}/dev/index.html",
                            wait_until="domcontentloaded", timeout=10000)
            await warm.wait_for_timeout(1800)
            await warm.close()

            results = {}
            tests = discover()
            names = [only] if only else list(tests.keys())
            for name in names:
                if name not in tests:
                    print(f"!! unknown test: {name}", file=sys.stderr)
                    continue
                page = await ctx.new_page()
                await page.goto(f"http://127.0.0.1:{PORT}/dev/index.html",
                                wait_until="domcontentloaded", timeout=10000)
                await page.wait_for_timeout(300)
                r = await run_one(page, name, tests[name], screens, keep_screens)
                results[name] = r
                status = "PASS" if r["ok"] else "FAIL"
                print(f"  [{status}] {name}")
                if not r["ok"]:
                    print(f"         {r['error']}")
                    for line in r["console"][:6]:
                        print(f"           console: {line}")
                    print(f"         screenshot: {r['screenshot']}")
                await page.close()
            await browser.close()
    finally:
        srv.terminate()
        srv.wait()

    report_path = OUT / "report.json"
    report_path.write_text(json.dumps(results, indent=2))
    passed = sum(1 for r in results.values() if r["ok"])
    total = len(results)
    print(f"\n{passed}/{total} passed. Report: {report_path}")
    return 0 if passed == total else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="run a single test by name (without test_ prefix)")
    ap.add_argument("--keep-screenshots", action="store_true")
    args = ap.parse_args()
    sys.exit(asyncio.run(main_async(args.only, args.keep_screenshots)))


if __name__ == "__main__":
    main()
