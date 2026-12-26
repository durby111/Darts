import {showWinner} from './ui.js';
import {initSharkTank} from './shark-tank.mjs';
import { initDash } from './dash.mjs';
import { mode121, default121WinIncrement, win121ConfigValue, win121Increment } from './game121-modes.mjs';
/* ============================================
   Setup Screen Logic
   Form handling, config save/load
   ============================================ */

import { game, recordingSession, initCricket, getConfigs, saveConfigs, getCurrentConfig, applyConfig, saveActiveGame, loadActiveGame, clearActiveGame, restoreActiveGame } from './state.js';
import { beginScoringLeg } from './scoring-records.js';
import { prepareCasualRecording } from './casual-recording.js';
import { showChicagoGameSelection, resumeChicago } from './chicago.js';
import {
    initFirebase, onRosterChange, getRosterCache,
    upsertPlayer, deletePlayer, findPlayerByName, getInitState, isRealEmail,
    getRosterShareUrl
} from './firebase.js';
import { showTeamBuilder, setTeamsConfirmedCallback } from './teams.js';
import { initBaseballState } from './baseball.js';
import { initBermudaState } from './bermuda.js';
import { initGolfState } from './golf.js';
import { initShanghaiState } from './shanghai.js';
import { initHammerState } from './hammer.js';
import { initTicTacToeState, resetTicTacToeInput } from './tictactoe.js';
import { initRobinHoodState } from './robinhood.js';
import { initDoubleDownState } from './doubledown.js';
import { initTeamCricketState } from './teamcricket.js';
import { initThemePickerUI } from './theme.js';
import { getGame, isCricketGame, isX01Game, isScoreGame, isTargetGame } from './registry.js';
import { initGamePicker, refreshPicker, recordRecentGame } from './picker.js';
import { supportsBot } from './botblake-engine.js';
import { resetX01Input } from './x01.js';
import { getRecentNames, rememberNames, clearRecentNames, suggestNames, isDefaultPlayerName } from './player-names.js';

let onGameStart = null;
let overlayMode = false;

const PLAYER_ORDER_DRAG_THRESHOLD = 8;
let playerOrderDrag = null;
// Tap-to-move: a tap on a ☰ handle picks that player up; a tap on another
// handle drops them there. Mirrors drag for people who tap instead of drag.
let pickedPlayerIndex = null;
let suppressHandleClick = false;

function playerCount() {
    const raw = parseInt(document.getElementById('numPlayers')?.value || '2');
    return Math.max(1, Math.min(document.getElementById("gameType")?.value==="sharktank"?8:4, raw));
}

function ordinal(value) {
    return value === 1 ? '1st' : value === 2 ? '2nd' : value === 3 ? '3rd' : `${value}th`;
}

function renderPlayerOrderControls() {
    const count = playerCount();
    for (let index = 0; index < 8; index++) {
        const row = document.getElementById(`player${index + 1}Group`);
        const input = document.getElementById(`player${index + 1}`);
        if (!row || !input) continue;

        const label = row.querySelector('[data-player-order-label]');
        if (label) label.textContent = `Throws ${ordinal(index + 1)}`;
        const number = row.querySelector('[data-player-order-number]');
        if (number) number.textContent = ordinal(index + 1);

        const displayName = input.value.trim() || `Player ${index + 1}`;
        const handle = row.querySelector('[data-player-drag-index]');
        if (handle) {
            const picked = pickedPlayerIndex !== null && pickedPlayerIndex < count;
            handle.setAttribute('aria-label', picked
                ? (pickedPlayerIndex === index ? `Cancel moving ${displayName}` : `Move picked player to throw ${ordinal(index + 1)}`)
                : `Drag ${displayName} in throw order, or tap to pick up`);
            handle.setAttribute('aria-pressed', String(pickedPlayerIndex === index));
        }
        row.classList.toggle('player-row--picked', pickedPlayerIndex === index);
        row.classList.toggle('player-row--drop-choice', pickedPlayerIndex !== null && pickedPlayerIndex !== index && index < count);

        const up = row.querySelector('[data-player-order-action="up"]');
        const down = row.querySelector('[data-player-order-action="down"]');
        if (up) {
            up.disabled = index === 0 || index >= count;
            up.setAttribute('aria-label', `Move ${displayName} earlier`);
        }
        if (down) {
            down.disabled = index >= count - 1;
            down.setAttribute('aria-label', `Move ${displayName} later`);
        }
    }

    const randomize = document.getElementById('randomizePlayersBtn');
    if (randomize) randomize.disabled = count < 2;

    const hint = document.querySelector('#playerOrderControls .player-order-hint');
    if (hint) {
        hint.innerHTML = pickedPlayerIndex !== null
            ? '<strong>Throw order</strong> Tap the spot where they should throw'
            : '<strong>Throw order</strong> Drag ☰ or tap ▲ ▼';
    }
}

function setPickedPlayer(index) {
    pickedPlayerIndex = index;
    renderPlayerOrderControls();
}

function onPlayerHandleTap(index) {
    if (playerCount() < 2) return;
    if (pickedPlayerIndex === null) {
        setPickedPlayer(index);
        return;
    }
    const from = pickedPlayerIndex;
    pickedPlayerIndex = null;
    if (from === index) {
        renderPlayerOrderControls();
        return;
    }
    movePlayerInOrder(from, index);
}

function movePlayerInOrder(fromIndex, toIndex) {
    const count = playerCount();
    if (fromIndex < 0 || fromIndex >= count || toIndex < 0 || toIndex >= count) return;
    if (fromIndex === toIndex) {
        renderPlayerOrderControls();
        return;
    }

    const values = Array.from({ length: count }, (_, index) =>
        ({ name: document.getElementById(`player${index + 1}`).value, skill: document.getElementById(`player${index + 1}Skill`).value })
    );
    const [moved] = values.splice(fromIndex, 1);
    values.splice(toIndex, 0, moved);
    values.forEach((value, index) => {
        document.getElementById(`player${index + 1}`).value = value.name;
        document.getElementById(`player${index + 1}Skill`).value = value.skill;
    });
    renderPlayerOrderControls();
}

function shufflePlayerOrder() {
    const count = playerCount();
    if (count < 2) return;
    const values = Array.from({ length: count }, (_, index) =>
        ({ name: document.getElementById(`player${index + 1}`).value, skill: document.getElementById(`player${index + 1}Skill`).value })
    );
    const original = values.slice();
    for (let i = values.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [values[i], values[j]] = [values[j], values[i]];
    }
    // A random button that appears to do nothing feels broken. If the
    // shuffle lands on the original order, rotate once instead.
    if (values.every((value, index) => value === original[index])) {
        values.push(values.shift());
    }
    values.forEach((value, index) => {
        document.getElementById(`player${index + 1}`).value = value.name;
        document.getElementById(`player${index + 1}Skill`).value = value.skill;
    });
    renderPlayerOrderControls();
}

function playerDropIndexAt(x, y) {
    const rows = Array.from({ length: playerCount() }, (_, index) =>
        document.getElementById(`player${index + 1}Group`)
    ).filter(Boolean);
    const containing = rows.findIndex(row => {
        const rect = row.getBoundingClientRect();
        return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    });
    if (containing >= 0) return containing;

    let nearestIndex = 0;
    let nearestDistance = Infinity;
    rows.forEach((row, index) => {
        const rect = row.getBoundingClientRect();
        const distance = Math.hypot(
            x - (rect.left + rect.width / 2),
            y - (rect.top + rect.height / 2)
        );
        if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestIndex = index;
        }
    });
    return nearestIndex;
}

function clearPlayerOrderDragClasses() {
    document.querySelectorAll('.player-row--dragging, .player-row--drop-target').forEach(row => {
        row.classList.remove('player-row--dragging', 'player-row--drop-target');
    });
}

function onPlayerOrderPointerMove(event) {
    if (!playerOrderDrag || event.pointerId !== playerOrderDrag.pointerId) return;
    const distance = Math.hypot(
        event.clientX - playerOrderDrag.startX,
        event.clientY - playerOrderDrag.startY
    );
    if (!playerOrderDrag.dragging && distance < PLAYER_ORDER_DRAG_THRESHOLD) return;
    event.preventDefault();
    playerOrderDrag.dragging = true;
    playerOrderDrag.toIndex = playerDropIndexAt(event.clientX, event.clientY);
    clearPlayerOrderDragClasses();
    document.getElementById(`player${playerOrderDrag.fromIndex + 1}Group`)
        ?.classList.add('player-row--dragging');
    document.getElementById(`player${playerOrderDrag.toIndex + 1}Group`)
        ?.classList.add('player-row--drop-target');
}

function finishPlayerOrderDrag(event, cancelled = false) {
    if (!playerOrderDrag || event.pointerId !== playerOrderDrag.pointerId) return;
    const finished = playerOrderDrag;
    playerOrderDrag = null;
    document.removeEventListener('pointermove', onPlayerOrderPointerMove);
    document.removeEventListener('pointerup', onPlayerOrderPointerUp);
    document.removeEventListener('pointercancel', onPlayerOrderPointerCancel);
    clearPlayerOrderDragClasses();
    if (!cancelled && finished.dragging) {
        // The pointer-up that ends a drag must not also count as a tap.
        suppressHandleClick = true;
        setTimeout(() => { suppressHandleClick = false; }, 0);
        pickedPlayerIndex = null;
        movePlayerInOrder(finished.fromIndex, finished.toIndex);
    }
}

function onPlayerOrderPointerUp(event) {
    finishPlayerOrderDrag(event);
}

function onPlayerOrderPointerCancel(event) {
    finishPlayerOrderDrag(event, true);
}

function initPlayerOrderControls() {
    document.querySelectorAll('[data-player-drag-index]').forEach(handle => {
        handle.addEventListener('pointerdown', event => {
            if (event.button !== undefined && event.button !== 0) return;
            event.preventDefault();
            playerOrderDrag = {
                pointerId: event.pointerId,
                fromIndex: parseInt(handle.dataset.playerDragIndex),
                toIndex: parseInt(handle.dataset.playerDragIndex),
                startX: event.clientX,
                startY: event.clientY,
                dragging: false
            };
            document.addEventListener('pointermove', onPlayerOrderPointerMove, { passive: false });
            document.addEventListener('pointerup', onPlayerOrderPointerUp);
            document.addEventListener('pointercancel', onPlayerOrderPointerCancel);
        });
    });

    document.querySelectorAll('[data-player-drag-index]').forEach(handle => {
        handle.addEventListener('click', () => {
            if (suppressHandleClick) return;
            onPlayerHandleTap(parseInt(handle.dataset.playerDragIndex));
        });
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && pickedPlayerIndex !== null) setPickedPlayer(null);
    });

    document.querySelectorAll('[data-player-order-action]').forEach(button => {
        button.addEventListener('click', () => {
            const index = parseInt(button.dataset.playerIndex);
            const offset = button.dataset.playerOrderAction === 'up' ? -1 : 1;
            pickedPlayerIndex = null;
            movePlayerInOrder(index, index + offset);
        });
    });
    document.getElementById('randomizePlayersBtn')?.addEventListener('click', () => {
        pickedPlayerIndex = null;
        shufflePlayerOrder();
    });
    for (let index = 1; index <= 8; index++) {
        document.getElementById(`player${index}`)?.addEventListener('input', renderPlayerOrderControls);
    }
    initPlayerNameSuggestions();
    renderPlayerOrderControls();
}

// --- Player name suggestions ---
// Quiet inline chips under the focused name field, never a floating popup.
// Only names entered for classic human games on this device are suggested.
// Existing presets, cloud roster caches and account profiles are not sources.
function suggestionPool() { return getRecentNames(); }

function hidePlayerSuggestions(index) {
    const strip = document.getElementById(`player${index + 1}Suggestions`);
    if (strip) { strip.hidden = true; strip.innerHTML = ''; }
}

function renderPlayerSuggestions(index) {
    const input = document.getElementById(`player${index + 1}`);
    const strip = document.getElementById(`player${index + 1}Suggestions`);
    if (!input || !strip) return;
    const isBot = document.getElementById(`player${index + 1}Skill`)?.value !== 'off';
    const query = isDefaultPlayerName(input.value) ? '' : input.value;
    const exclude = Array.from({ length: playerCount() }, (_, other) => other)
        .filter(other => other !== index)
        .map(other => document.getElementById(`player${other + 1}`)?.value || '');
    const names = isBot ? [] : suggestNames(query, suggestionPool(), { exclude, limit: 4 });
    strip.innerHTML = names.map(name =>
        `<button type="button" class="player-name-chip" data-suggested-name="${escapeHtml(name)}">${escapeHtml(name)}</button>`
    ).join('');
    strip.hidden = names.length === 0;
}

function focusNextDefaultName(index) {
    for (let next = index + 1; next < playerCount(); next++) {
        const input = document.getElementById(`player${next + 1}`);
        if (input && document.getElementById(`player${next + 1}Skill`)?.value === 'off' && isDefaultPlayerName(input.value)) {
            input.focus();
            return;
        }
    }
    document.getElementById(`player${index + 1}`)?.blur();
}

function initPlayerNameSuggestions() {
    for (let index = 0; index < 8; index++) {
        const input = document.getElementById(`player${index + 1}`);
        const strip = document.getElementById(`player${index + 1}Suggestions`);
        if (!input || !strip) continue;
        input.addEventListener('focus', () => {
            // "Home", "Away", "Player 3": typing replaces the placeholder name.
            if (isDefaultPlayerName(input.value)) setTimeout(() => { if (document.activeElement === input && isDefaultPlayerName(input.value)) input.select(); }, 0);
            renderPlayerSuggestions(index);
        });
        input.addEventListener('input', () => renderPlayerSuggestions(index));
        const row = document.getElementById(`player${index + 1}Group`);
        row.addEventListener('focusout', event => {
            if (!row.contains(event.relatedTarget)) hidePlayerSuggestions(index);
        });
        strip.addEventListener('keydown', event => {
            if (event.key === 'Escape') { event.preventDefault(); input.focus(); hidePlayerSuggestions(index); }
        });
        document.getElementById(`player${index + 1}Skill`)?.addEventListener('change', () => hidePlayerSuggestions(index));
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                hidePlayerSuggestions(index);
                focusNextDefaultName(index);
            } else if (event.key === 'Escape') {
                hidePlayerSuggestions(index);
            }
        });
        // Keep focus in the field while a chip is pressed so blur does not
        // remove the chip before its click lands.
        strip.addEventListener('pointerdown', event => {
            if (event.target.closest('[data-suggested-name]')) event.preventDefault();
        });
        strip.addEventListener('click', event => {
            const chip = event.target.closest('[data-suggested-name]');
            if (!chip) return;
            input.value = chip.dataset.suggestedName;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            hidePlayerSuggestions(index);
            focusNextDefaultName(index);
        });
    }

    const clearBtn = document.getElementById('clearRecentNamesBtn');
    clearBtn?.addEventListener('click', () => {
        const cleared = clearRecentNames();
        for (let index = 0; index < 8; index++) hidePlayerSuggestions(index);
        const status = document.getElementById('clearRecentNamesStatus');
        if (status) status.textContent = cleared ? 'Recent names cleared on this device. Saved presets keep their names.' : 'Could not clear recent names. Browser storage is unavailable; please try again.';
    });
}

export function setGameStartCallback(callback) {
    onGameStart = callback;
}

function cooperative121Selected() {
    return document.getElementById('gameType').value === '121' && document.getElementById('game121Mode').value === 'coop';
}
function sync121Format() {
    const mode = mode121(document.getElementById('game121Mode').value);
    const solo = document.getElementById('game121SoloMode');
    const penalty = document.getElementById('legLossPenalty121');
    const coop = cooperative121Selected();
    solo.disabled = mode !== 'vs' || coop;
    penalty.disabled = mode === 'highscore' || coop;
    const count = document.getElementById('numPlayers');
    const team = document.getElementById('teamMode');
    if (count) count.disabled = coop;
    if (team && coop) {
        team.checked = false;
        team.disabled = true;
        team.dataset.forcedByCoop = 'true';
        team.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (team?.dataset.forcedByCoop === 'true') {
        delete team.dataset.forcedByCoop;
        if (team.dataset.forcedByGame !== 'true') team.disabled = false;
    }
    if (coop && count) {
        count.value = '2';
        count.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const dartsLabel = document.querySelector('label[for="dartsPerLeg"]');
    if (dartsLabel) dartsLabel.textContent = coop ? 'Total darts shared by both players each leg' : 'Darts per player, each leg';
    sync121WinHint();
}
function sync121WinHint() {
    const mode = mode121(document.getElementById('game121Mode').value);
    const increment = document.getElementById('legWinIncrement121');
    const def = default121WinIncrement(mode);
    increment.querySelector('option[value="default"]').textContent = `Default (+${def})`;
    const up = win121Increment({ mode, legWinIncrement: increment.value });
    document.getElementById('game121ModeHint').textContent = cooperative121Selected() ? `Two named players alternate visits on one team. Share the dart limit and score; checkout raises the next start by ${up}; misses do not lower it.` : mode === 'split'
        ? `Separate targets: winner +${up}, other players lose the selected penalty (floor 121).`
        : mode === 'highscore' ? `Separate targets: winner +${up}, losers −4 (minimum 2).`
        : `Duel: shared next-leg starting score; checkout raises it by ${up}.`;
}
export function initSetupControls() {
    document.getElementById('game121Mode').addEventListener('change', () => {
        document.getElementById('legWinIncrement121').value = 'default';
        sync121Format();
    });
    document.getElementById('legWinIncrement121').addEventListener('change', sync121WinHint);
    document.addEventListener('blakeout121ConfigRestored', sync121Format);
    sync121Format();
    initThemePickerUI();
    initGamePicker(quickStartLastGame);
    initPlayerOrderControls();

    // Player count change
    document.getElementById('numPlayers').addEventListener('change', function () {
        const count = parseInt(this.value);
        document.getElementById('player2Group').classList.toggle('hidden', count < 2);
        document.getElementById('player3Group').classList.toggle('hidden', count < 3);
        document.getElementById('player4Group').classList.toggle('hidden', count < 4);
        for(let i=5;i<=8;i++)document.getElementById('player'+i+'Group').classList.toggle('hidden',count<i);
        pickedPlayerIndex = null;
        renderPlayerOrderControls();
    });

    // Team Mode toggle — hides per-player inputs and the count selector;
    // Start Game then routes through the team builder.
    const teamModeCb = document.getElementById('teamMode');
    if (teamModeCb) {
        teamModeCb.addEventListener('change', applyTeamModeVisibility);
        applyTeamModeVisibility();
    }

    // When the team builder confirms a roster, finish the match start.
    setTeamsConfirmedCallback((teams) => {
        document.getElementById('teamBuilderScreen').style.display = 'none';
        beginMatchFromTeams(teams);
    });

    document.getElementById('minnesotaCutthroat')?.addEventListener('change', () => {
        document.getElementById('gameType').dispatchEvent(new Event('change'));
    });

    // Game type change — option-panel visibility is registry-driven.
    let previousGameType = document.getElementById('gameType').value;
    document.getElementById('gameType').addEventListener('change', function (event) {
        const brisketCredit = document.getElementById('brisketSetupCredit');
        if (brisketCredit) brisketCredit.hidden = this.value !== 'brisket';
        document.getElementById('brisketOptions')?.classList.toggle('hidden', this.value !== 'brisket');
        if (this.value === 'brisket' && previousGameType !== 'brisket' && !event.detail?.restoringConfig) document.getElementById('cricketPoints').checked = true;
        previousGameType = this.value;
        const isCricket = isCricketGame(this.value);
        const isX01 = isX01Game(this.value);
        const isChicago = this.value === 'chicago';
        const isSpanish = this.value === 'spanish' || this.value === 'bullshit';
        const is121 = this.value === '121';
        const isBaseball = this.value === 'baseball';
        const isBermuda = this.value === 'bermuda';
        const isGolf = this.value === 'golf';
        const isShanghai = this.value === 'shanghai';
        const isChaos = this.value === 'chaos';
        const isCutThroat = this.value === 'cutthroat' || (this.value === 'minnesota' && document.getElementById('minnesotaCutthroat')?.checked);
        document.getElementById('minnesotaCutthroatOption')?.classList.toggle('hidden', this.value !== 'minnesota');
        const isTeamCricket = this.value === 'teamcricket';
        document.getElementById('cricketOptions').classList.toggle('hidden', !isCricket);
        document.getElementById('spanishBullsOption').classList.toggle('hidden', !isSpanish);
        document.querySelector('#spanishBullsOption span').textContent = this.value === 'bullshit'
            ? 'Include Bulls (10-1 + Bull)' : 'Include Bulls (20-10 + Bull)';
        document.getElementById('chaosOptions')?.classList.toggle('hidden', !isChaos);
        document.getElementById('game121Options').classList.toggle('hidden', !is121);
        document.getElementById('sharkTankOptions').classList.toggle('hidden',this.value!=='sharktank');
        document.getElementById('dashOptions').classList.toggle('hidden',this.value!=='100dash');
        document.getElementById('ticTacToeOptions').classList.toggle('hidden', this.value !== 'tictactoe');
        document.getElementById('baseballOptions').classList.toggle('hidden', !isBaseball);
        document.getElementById('bermudaOptions').classList.toggle('hidden', !isBermuda);
        document.getElementById('golfOptions').classList.toggle('hidden', !isGolf);
        document.getElementById('shanghaiOptions')?.classList.toggle('hidden', !isShanghai);
        document.getElementById('finishTypeOptions').classList.toggle('hidden', !isX01 && !is121);
        document.getElementById('teamCricketOptions')?.classList.toggle('hidden', !isTeamCricket);

        // Cut-Throat always sends points to open opponents and requires at
        // least two sides. Restore the normal configurable control when the
        // user switches to another Cricket variant.
        const points = document.getElementById('cricketPoints');
        const pointsLabel = document.getElementById('cricketPointsLabel');
        if (points) {
            points.disabled = isCutThroat;
            if (isCutThroat) points.checked = true;
        }
        if (pointsLabel) {
            pointsLabel.textContent = isCutThroat
                ? 'Points go to open opponents (required)'
                : 'Enable Points';
        }
        const count = document.getElementById('numPlayers');
        const gameDef = getGame(this.value);
        const minPlayers = Math.max(gameDef?.minPlayers || 1, isCutThroat ? 2 : 1);
        const maxPlayers = gameDef?.maxPlayers || 4;
        count?.querySelectorAll('option').forEach(option => {
            const value = parseInt(option.value);
            option.disabled = value < minPlayers || value > maxPlayers;
            if(value>4)option.hidden=this.value!=='sharktank';
        });
        if (count && parseInt(count.value) < minPlayers) {
            count.value = String(minPlayers);
            count.dispatchEvent(new Event('change'));
        } else if (count && parseInt(count.value) > maxPlayers) {
            count.value = String(maxPlayers);
            count.dispatchEvent(new Event('change'));
        }

        if (teamModeCb) {
            if (gameDef?.requiresTeamMode) {
                teamModeCb.checked = true;
                teamModeCb.disabled = true;
                teamModeCb.dataset.forcedByGame = 'true';
                teamModeCb.dispatchEvent(new Event('change'));
            } else if (teamModeCb.dataset.forcedByGame === 'true') {
                teamModeCb.checked = false;
                teamModeCb.disabled = false;
                delete teamModeCb.dataset.forcedByGame;
                teamModeCb.dispatchEvent(new Event('change'));
            }
        }
        sync121Format();
        updateGameOptionsSection();
    });
    updateGameOptionsSection();

    // Baseball variant hint updater
    const baseballHints = {
        standard: 'Standard 9 innings: each player throws 3 darts per inning at the inning\'s number (1–9). Single = 1 run, Double = 2 runs, Triple = 3 runs. Highest total runs after 9 innings wins.',
        extras: 'Same as standard, but if players are tied after 9 innings the game enters extra innings (15, 16, 17, 18, 19, 20, 25, repeating) until one player leads after a full inning.',
        stretch: 'Standard 1–9, except inning 7 targets the bullseye instead of the 7. Outer bull = +1 run, inner bull (50) = +2 runs. Triple disabled for inning 7.'
    };
    const baseballVariantEl = document.getElementById('baseballVariant');
    const baseballHintEl = document.getElementById('baseballVariantHint');
    if (baseballVariantEl && baseballHintEl) {
        baseballVariantEl.addEventListener('change', () => {
            baseballHintEl.textContent = baseballHints[baseballVariantEl.value] || '';
        });
    }

    // Bermuda variant hint updater
    const bermudaHints = {
        classic: 'Classic: 12, 13, 14, 15, Double, 16, 17, 18, Triple, 19, 20, 25 (bull), Bullseye. Each turn = 3 darts at that target; score = sum × multiplier. If all 3 darts miss on the Double/Triple/25/Bullseye stages, your score halves. Highest score at the end wins.',
        simple: 'Simple: 9 targets only (12 → 20). No halving on a miss — just no points scored that turn. Faster and more forgiving for casual play.',
        halveit: 'Halve-It: same target list as Classic, but if you miss on ANY target with all 3 darts your score halves. Most competitive version.'
    };
    const bermudaVariantEl = document.getElementById('bermudaVariant');
    const bermudaHintEl = document.getElementById('bermudaVariantHint');
    if (bermudaVariantEl && bermudaHintEl) {
        bermudaVariantEl.addEventListener('change', () => {
            bermudaHintEl.textContent = bermudaHints[bermudaVariantEl.value] || '';
        });
    }

    // Golf variant hint updater
    const golfHints = {
        '18hole': '18 holes (1 → 18). Each player throws 3 darts per hole at the hole\'s number. Triple = 1 stroke (eagle), Double = 2 (birdie), Single = 3 (par), miss = 5. Lowest total strokes wins.',
        '9hole': '9 holes (1 → 9). Quicker round. Same stroke values as standard: Triple = 1, Double = 2, Single = 3, miss = 5. Lowest total strokes wins.',
        stableford: '18 holes, Stableford scoring (higher is better). Triple = 4 pts (eagle), Double = 3 (birdie), Single = 1 (par), miss = 0. Highest total points wins.'
    };
    const golfVariantEl = document.getElementById('golfVariant');
    const golfHintEl = document.getElementById('golfVariantHint');
    if (golfVariantEl && golfHintEl) {
        golfVariantEl.addEventListener('change', () => {
            golfHintEl.textContent = golfHints[golfVariantEl.value] || '';
        });
    }

    // Shanghai variant hint updater
    const shanghaiHints = {
        rounds17: 'Standard: rounds 1→7, 3 darts per round at the round\'s number. Score = face × multiplier. Single + Double + Triple in one turn = SHANGHAI — instant win. Otherwise highest total after round 7 wins.',
        rounds120: 'Marathon: rounds 1→20. Same rules — face × multiplier, and a Single + Double + Triple turn is an instant Shanghai win. Highest total after round 20 wins.'
    };
    const shanghaiVariantEl = document.getElementById('shanghaiVariant');
    const shanghaiHintEl = document.getElementById('shanghaiVariantHint');
    if (shanghaiVariantEl && shanghaiHintEl) {
        shanghaiVariantEl.addEventListener('change', () => {
            shanghaiHintEl.textContent = shanghaiHints[shanghaiVariantEl.value] || '';
        });
    }

    // Start game
    document.getElementById('startGameBtn').addEventListener('click', startGame);

    // Config buttons
    document.getElementById('saveConfigBtn').addEventListener('click', saveCurrentConfig);
    document.getElementById('loadLastBtn').addEventListener('click', loadLastConfig);

    // UI Scale slider
    const uiScaleSlider = document.getElementById('uiScale');
    const uiScaleLabel = document.getElementById('uiScaleValue');
    if (uiScaleSlider) {
        uiScaleSlider.addEventListener('input', function () {
            const val = parseFloat(this.value);
            if (uiScaleLabel) uiScaleLabel.textContent = val.toFixed(1) + 'x';
            document.documentElement.style.setProperty('--ui-scale', val);
        });
    }

    // Resume game button
    const resumeBtn = document.getElementById('resumeGameBtn');
    if (resumeBtn) {
        resumeBtn.addEventListener('click', resumeGame);
    }

    // Back to Game button (shown when settings opened from active game)
    const backToGameBtn = document.getElementById('backToGameBtn');
    if (backToGameBtn) {
        backToGameBtn.addEventListener('click', () => {
            overlayMode = false;
            backToGameBtn.classList.add('hidden');
            // Apply any scale changes the user made
            applyGameTypeScale();
            resumeGame();
        });
    }

    // Load saved configs on init
    updateSavedConfigsList();
    const configs = getConfigs();
    if (configs.lastConfig) {
        applyConfig(configs.lastConfig);
    }

    // Show resume button if there's a saved game
    updateResumeButton();

    // Roster (Firestore) — non-blocking. App still works if Firebase fails.
    initRosterUI();
    initFirebase().catch(err => {
        const status = document.getElementById('rosterStatus');
        if (status) status.textContent = '(offline — check Firebase setup)';
        console.warn('[Setup] Firebase init error:', err);
    });
    onRosterChange(renderRoster);
}

// --- Roster UI ---

function initRosterUI() {
    for (const id of ['rosterAddBtn', 'rosterShareBtn']) {
        const control = document.getElementById(id);
        if (control) { control.disabled = true; control.title = 'Cloud roster sync is disabled. Local scoring remains available.'; }
    }
    const addBtn = document.getElementById('rosterAddBtn');
    const nameInput = document.getElementById('rosterAddName');
    const emailInput = document.getElementById('rosterAddEmail');

    const submit = async () => {
        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        if (!name) {
            alert('Name is required. Email is optional but enables cross-device stats.');
            return;
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            alert('That email looks invalid. Leave it blank or fix the format.');
            return;
        }
        addBtn.disabled = true;
        try {
            await upsertPlayer({ name, email });
            nameInput.value = '';
            emailInput.value = '';
        } catch (err) {
            alert('Failed to save: ' + (err.message || err));
        } finally {
            addBtn.disabled = false;
        }
    };
    if (addBtn) addBtn.addEventListener('click', submit);
    [nameInput, emailInput].forEach(el => {
        if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    });

    // Share roster: hands out the capability link for THIS roster. Anyone
    // with it can view and edit the list, so the copy says so plainly.
    const shareBtn = document.getElementById('rosterShareBtn');
    const shareStatus = document.getElementById('rosterShareStatus');
    if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
            const url = getRosterShareUrl();
            let copied = false;
            try {
                await navigator.clipboard.writeText(url);
                copied = true;
            } catch { /* clipboard blocked — fall back to showing the link */ }
            if (shareStatus) {
                shareStatus.textContent = copied
                    ? 'Link copied — anyone with it can edit this roster.'
                    : url;
            }
        });
    }
}

function renderRoster(roster) {
    // Refresh the autocomplete datalist used by the player slots.
    const datalist = document.getElementById('rosterDatalist');
    if (datalist) {
        datalist.innerHTML = roster
            .map(p => `<option value="${escapeHtml(p.name)}">`)
            .join('');
    }

    // Refresh the manage-players list.
    const list = document.getElementById('rosterList');
    if (list) {
        if (roster.length === 0) {
            list.innerHTML = '<div class="roster-empty">No players yet. Add one below.</div>';
        } else {
            list.innerHTML = roster.map(p => {
                const emailLabel = isRealEmail(p.email) ? p.email : '(no email — shared roster)';
                return `
                <div class="roster-row" data-email="${escapeHtml(p.email)}">
                    <div class="roster-row-info">
                        <span class="roster-row-name">${escapeHtml(p.name)}</span>
                        <span class="roster-row-email">${escapeHtml(emailLabel)}</span>
                    </div>
                    <button class="btn btn--sm btn--danger" data-roster-delete="${escapeHtml(p.email)}">X</button>
                </div>`;
            }).join('');
            list.querySelectorAll('[data-roster-delete]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const email = btn.dataset.rosterDelete;
                    if (!confirm(`Remove ${email}? (lifetime stats stay in the cloud and return if re-added.)`)) return;
                    try { await deletePlayer(email); }
                    catch (err) { alert('Delete failed: ' + (err.message || err)); }
                });
            });
        }
    }

    const status = document.getElementById('rosterStatus');
    if (status) {
        const init = getInitState();
        if (init.state === 'error') status.textContent = '(Cloud roster off — local scoring available)';
        else status.textContent = roster.length ? `(${roster.length})` : '';
    }
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function formatGameSummary(saved) {
    if (!saved?.players?.length) return '';
    const gameLabel = saved.type.toUpperCase() + (saved.minnesotaCutthroat ? ' CUTTHROAT' : '');
    const players = saved.players.map(p => p.name).join(' vs ');
    return `${saved.tournament ? 'Tournament ' : ''}${gameLabel} (${players})`;
}

function updateResumeButton() {
    const resumeBtn = document.getElementById('resumeGameBtn');
    if (!resumeBtn) return;
    const saved = loadActiveGame();
    if (saved && saved.players && saved.players.length > 0) {
        resumeBtn.textContent = `Resume ${formatGameSummary(saved)}`;
        resumeBtn.classList.remove('hidden');
    } else {
        resumeBtn.classList.add('hidden');
    }
}

export function resumeGame() {
    const saved = loadActiveGame();
    if (!saved) return;

    overlayMode = false;
    document.getElementById('backToGameBtn')?.classList.add('hidden');

    restoreActiveGame(saved);
    if (recordingSession()?.status === 'saving') recordingSession().status = 'pending';

    // Apply game-type scale override
    applyGameTypeScale(saved.type);

    // Switch screens
    const gameScreen = document.getElementById('gameScreen');
    if (gameScreen) gameScreen.inert = false;
    document.getElementById('setupScreen').style.display = 'none';
    gameScreen.style.display = 'flex';
    document.dispatchEvent(new CustomEvent('scorerRestored'));

    if (saved.chicago && resumeChicago()) return;
    if (onGameStart) {
        onGameStart();
    }
    if(game.sharkTank?.rulesVersion===2&&game.sharkTank.winner!=null)showWinner(game.players[game.sharkTank.winner].name,false,true,game.sharkTank.winner,false);
}

function applyGameTypeScale() {
    // Apply user's scale setting — game-type sizes are baked into CSS
    const userScale = parseFloat(document.getElementById('uiScale')?.value || '1.0');
    document.documentElement.style.setProperty('--ui-scale', userScale);
}

function applyTeamModeVisibility() {
    pickedPlayerIndex = null;
    for (let index = 0; index < 8; index++) hidePlayerSuggestions(index);
    const on = document.getElementById('teamMode')?.checked;
    document.getElementById('numPlayersGroup').classList.toggle('hidden', !!on);
    document.getElementById('playerOrderControls')?.classList.toggle('hidden', !!on);
    document.getElementById('player1Group').classList.toggle('hidden', !!on);
    document.getElementById('player2Group').classList.toggle('hidden', !!on);
    document.getElementById('player3Group').classList.toggle('hidden', !!on);
    document.getElementById('player4Group').classList.toggle('hidden', !!on);
    for(let i=5;i<=8;i++)document.getElementById('player'+i+'Group').classList.toggle('hidden',!!on);

    // When toggling team mode off, restore the player count-based visibility.
    if (!on) {
        const count = parseInt(document.getElementById('numPlayers').value);
        document.getElementById('player2Group').classList.toggle('hidden', count < 2);
        document.getElementById('player3Group').classList.toggle('hidden', count < 3);
        document.getElementById('player4Group').classList.toggle('hidden', count < 4);
        for(let i=5;i<=8;i++)document.getElementById('player'+i+'Group').classList.toggle('hidden',count<i);
    }
    renderPlayerOrderControls();
}

function updateGameOptionsSection() {
    const section = document.getElementById('gameOptionsSection');
    if (!section) return;
    const hasVisibleOptions = Array.from(section.children).some(child =>
        child.classList.contains('form-group') && !child.classList.contains('hidden'));
    section.classList.toggle('hidden', !hasVisibleOptions);
    section.setAttribute('aria-hidden', String(!hasVisibleOptions));
}

async function startGame() {
    if (recordingSession()?.status === 'saving') {
        alert('Wait for the current result save to finish before starting another game.');
        return;
    }
    if (recordingSession() && recordingSession().status !== 'saved' &&
        !confirm('Leave this recorded game? Its local recovery copy will be kept; no result will be sent.')) return;
    // Warn if there's an active game being overlaid
    if (overlayMode) {
        if (!confirm('Starting a new game will end your current game. Continue?')) return;
        overlayMode = false;
        const backBtn = document.getElementById('backToGameBtn');
        if (backBtn) backBtn.classList.add('hidden');
    }

    const url = new URL(location.href);
    url.searchParams.delete('tournamentMatch');
    history.replaceState(null, '', url);

    sync121Format();
    // Auto-save config so it survives the team-builder detour too.
    const configs = getConfigs();
    configs.lastConfig = getCurrentConfig();
    saveConfigs(configs);

    if (document.getElementById('teamMode')?.checked) {
        showTeamBuilder();
        return;
    }

    // Classic flow: gather names from the per-player inputs and start now.
    const numPlayers = parseInt(document.getElementById('numPlayers').value);
    const players = [];
    for (let i = 1; i <= numPlayers; i++) {
        const name = document.getElementById(`player${i}`).value || `Player ${i}`;
        const rosterMatch = findPlayerByName(name);
        const skill = document.getElementById(`player${i}Skill`).value;
        players.push(skill === 'off' ? { name, rosterEmail: rosterMatch ? rosterMatch.email : null } : { id: crypto.randomUUID(), name: `BotBlake ${i}`, bot: { skill } });
    }
    rememberNames(players.filter(player => !player.bot).map(player => player.name));
    if (cooperative121Selected()) {
        if (players.length !== 2 || players.some(p => p.bot)) {
            alert('Co-op 121 needs two human players.');
            return;
        }
        const members = players.map(p => ({ ...p, name: p.name.trim(), id: crypto.randomUUID() }));
        if (members.some(p => !p.name) || members[0].name.toLowerCase() === members[1].name.toLowerCase()) {
            alert('Enter two distinct player names for Co-op 121.');
            return;
        }
        const team = { id: crypto.randomUUID(), name: members.map(p => p.name).join(' & '), members, rotationIndex: 0 };
        await beginOptionalMatch([{ id: team.id, name: team.name, rosterEmail: null }], [team]);
        return;
    }
    await beginOptionalMatch(players, null);
}

async function beginMatchFromTeams(teams) {
    // In team mode, game.players represents the two TEAMS. Members live in
    // game.teams[i].members and rotate per-turn (see teams.js).
    const players = teams.map(t => ({ name: t.name, rosterEmail: null }));
    await beginOptionalMatch(players, teams);
}

async function beginOptionalMatch(playerSeeds, teams, force = false) {
    try {
        const members = teams ? teams.flatMap(t => t.members) : playerSeeds;
        if (members.some(p => p.bot)) {
            if (!supportsBot(document.getElementById('gameType').value)) { alert('BotBlake supports X01, Cricket, Spanish, Bullshit, and Cutthroat. Choose a supported game or human players.'); document.getElementById('setupScreen').style.display = 'flex'; return; }
            if (!members.some(p => !p.bot)) { alert('Add at least one human player for BotBlake practice.'); document.getElementById('setupScreen').style.display = 'flex'; return; }
            if (members.some(p => p.bot?.skill === 'auto')) {
                if (teams) {
                    teams.forEach(t => { const i = t.members.findIndex(p => !p.bot); if (i > 0) t.members.unshift(t.members.splice(i, 1)[0]); });
                    if (teams[0].members[0].bot) { teams.reverse(); playerSeeds.reverse(); }
                } else { const i = playerSeeds.findIndex(p => !p.bot); if (i > 0) playerSeeds.unshift(playerSeeds.splice(i, 1)[0]); }
            }
            beginMatch(playerSeeds, teams); return;
        }
        const prepared = await prepareCasualRecording(playerSeeds, teams, force);
        if (prepared) beginMatch(prepared.playerSeeds, prepared.teams, null, null, prepared.recording);
        else document.getElementById('setupScreen').style.display = 'flex';
    } catch (error) {
        alert(`Unable to prepare recording: ${error.message}. Your previous game is unchanged.`);
        document.getElementById('setupScreen').style.display = 'flex';
    }
}

function beginMatch(playerSeeds, teams, tournament = null, scoringRecords = null, recording = null) {
    const gameType = document.getElementById('gameType').value;
    const minnesotaCutthroat = gameType === 'minnesota' && document.getElementById('minnesotaCutthroat')?.checked === true;
    if ((gameType === 'cutthroat' || minnesotaCutthroat) && playerSeeds.length < 2) throw new Error('Cutthroat requires at least two players or teams.');
    const cricketPoints = gameType === 'cutthroat' || minnesotaCutthroat
        ? true
        : document.getElementById('cricketPoints').checked;
    const finishType = document.getElementById('finishType').value;
    const includeBulls = document.getElementById('spanishBulls').checked;
    const brisketOptions = { start: Number(document.getElementById('brisketStart')?.value || 1), bull: document.getElementById('brisketBulls')?.checked !== false };

    const isChicago = gameType === 'chicago';
    const is121 = gameType === '121';
    const isBaseball = gameType === 'baseball';
    const isBermuda = gameType === 'bermuda';
    const isGolf = gameType === 'golf';
    const isShanghai = gameType === 'shanghai';
    const isCountUp = gameType === 'countup';
    const isGotcha = gameType === 'gotcha';
    const isHammer = gameType === 'hammer' || gameType === 'teamhammer';
    const isSharkTank = gameType === 'sharktank';
    const isTicTacToe = gameType === 'tictactoe';
    const isRobinHood = gameType === 'robinhood';
    const isDoubleDown = gameType === 'doubledown';
    const isTeamCricket = gameType === 'teamcricket';

    Object.assign(game, {
        type: gameType,
        tournament,
        recording,
        scoringRecords,
        x01Input: null,
        minnesotaInput: null,
        minnesotaPlaces: null,
        players: [],
        currentPlayer: 0,
        currentInput: '',
        cricketPoints: cricketPoints,
        minnesotaCutthroat,
        finishType: is121 ? 'double-out' : finishType,
        pendingDarts: [],
        completedRounds: 0,
        undoHistory: [],
        redoHistory: [],
        cricketTargets: [],
        chicago: isChicago ? {
            currentLeg: 1,
            legWins: [],
            gamesPlayed: [],
            gamesRemaining: ['cricket', '301', '501'],
            currentGameType: null,
            whoPicksNext: 0
        } : null,
        game121: is121 ? (() => {
            const rawLegs = document.getElementById('totalLegs121').value;
            const totalLegs = rawLegs === 'infinite' ? 'infinite' : parseInt(rawLegs);
            const mode = mode121(document.getElementById('game121Mode').value);
            const cooperativeTeam = !!(teams?.length === 1 && teams[0].members.length === 2);
            const solo = cooperativeTeam || (mode === 'vs' && document.getElementById('game121SoloMode').checked);
            return {
                mode,
                currentLeg: 1,
                totalLegs,
                dartsPerLeg: parseInt(document.getElementById('dartsPerLeg').value),
                dartsThrown: 0,
                startingScore: 121,
                highestStart: 121,
                legLossPenalty: parseInt(document.getElementById('legLossPenalty121').value) || 1,
                legWinIncrement: win121Increment({ mode, legWinIncrement: document.getElementById('legWinIncrement121').value }),
                soloMode: solo,
                cooperativeTeam,
                legResults: [],
                legsWon: [],
                roundsByPlayer: {}
            };
        })() : null,
        baseball: isBaseball ? initBaseballState(document.getElementById('baseballVariant').value) : null,
        bermuda: isBermuda ? initBermudaState(document.getElementById('bermudaVariant').value) : null,
        golf: isGolf ? initGolfState(document.getElementById('golfVariant').value) : null,
        shanghai: isShanghai ? initShanghaiState(document.getElementById('shanghaiVariant')?.value) : null,
        countUp: isCountUp ? { totalRounds: 8 } : null,
        gotcha: isGotcha ? { target: 301 } : null,
        hammer: isHammer ? initHammerState() : null,
        sharkTank: isSharkTank ? initSharkTank(playerSeeds.length,document.getElementById('sharkStrikeLimit').value) : null,
        dash: gameType==='100dash' ? initDash(document.getElementById('dashMode').value,document.getElementById('dashStart').value) : null,
        ticTacToe: isTicTacToe ? initTicTacToeState(document.getElementById('ticTacToeVariant').value) : null,
        robinHood: isRobinHood ? initRobinHoodState() : null,
        doubleDown: isDoubleDown ? initDoubleDownState(playerSeeds.length) : null,
        teamCricket: isTeamCricket && teams
            ? initTeamCricketState(teams, document.getElementById('teamCricketRules')?.value)
            : null,
        teamMode: !!teams,
        teams: teams ? teams.map(t => ({
            id: t.id || null,
            name: t.name,
            members: t.members.map(m => ({
                id: m.id || null, playerId: m.playerId || null,
                name: m.name, rosterEmail: m.rosterEmail || null,
                ...(m.bot ? { bot: { skill: m.bot.skill } } : {})
            })),
            rotationIndex: 0
        })) : null
    });

    playerSeeds.forEach(seed => {
        const player = {
            name: seed.name,
            ...(seed.bot ? { bot: { skill: seed.bot.skill } } : {}),
            id: seed.id || null,
            playerId: seed.playerId || null,
            rosterEmail: seed.rosterEmail || null,
            score: 0,
            throws: 0,
            totalMarks: 0,
            history: [],
            lastTurnMarks: {}
        };

        if (isChicago) {
            game.chicago.legWins.push(0);
        } else if (is121) {
            player.score = 121;
            game.game121.legsWon.push(0);
        } else if (isX01Game(gameType)) {
            player.score = parseInt(gameType);
        } else if (isScoreGame(gameType)) {
            // Score-entry games such as Count Up accumulate from zero.
        } else if (isTargetGame(gameType) || gameType==='100dash' || isTicTacToe || isDoubleDown || isTeamCricket) {
            // score stays at 0; target games accumulate runs/points/strokes
        } else {
            player.cricketData = initCricket(gameType, includeBulls, brisketOptions);
        }

        game.players.push(player);
    });

    // Random-board Cricket variants: every player must share the SAME board.
    // initCricket() randomizes per call, so generate one final board and
    // stamp every player with their own copy of it.
    if (gameType === 'chaos' || gameType === 'wildcard') {
        const shared = initCricket(gameType);   // also sets game.cricketTargets
        game.players.forEach(p => {
            p.cricketData = JSON.parse(JSON.stringify(shared));
        });
    }

    document.dispatchEvent(new CustomEvent('botMatchStarted'));
    recordRecentGame(gameType);
    refreshPicker();

    // 1e: the previous game's winning throw would otherwise still be in
    // the X01 input display (win path skips clearInput) — wipe all input
    // state at every match start.
    resetX01Input();
    resetTicTacToeInput();

    clearActiveGame();
    if (recordingSession() && !isChicago) beginScoringLeg(gameType);
    saveActiveGame();
    const scaleSlider = document.getElementById('uiScale');
    const scale = parseFloat(scaleSlider?.value || '1.0');
    document.documentElement.style.setProperty('--ui-scale', scale);

    const gameScreen = document.getElementById('gameScreen');
    if (gameScreen) gameScreen.inert = false;
    document.getElementById('setupScreen').style.display = 'none';
    gameScreen.style.display = 'flex';

    if (isChicago) {
        showChicagoGameSelection();
    } else if (onGameStart) {
        onGameStart();
    }

}

export function launchTournamentScorer(tournament, scoringRecords = null) {
    document.getElementById('gameType').value = tournament.gameType;
    document.getElementById('minnesotaCutthroat').checked = tournament.gameType === 'minnesota' && tournament.minnesotaCutthroat === true;
    document.getElementById('cricketPoints').checked = true;
    document.getElementById('finishType').value = 'double-out';
    document.getElementById('spanishBulls').checked = false;
    beginMatch(tournament.teams.map(t => ({ name: t.name })), tournament.teams, tournament, scoringRecords);
}

function focusSetupControl(target) {
    const apply = () => {
        const setupScreen = document.getElementById('setupScreen');
        if (!setupScreen || setupScreen.style.display === 'none' || document.querySelector('dialog[open], .platform-confirm-host')) return;
        if (target?.isConnected && target.offsetParent !== null && !target.closest('[inert]') && typeof target.focus === 'function') {
            target.focus({ preventScroll: true });
        }
    };
    apply();
    if (document.activeElement !== target && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(apply);
    }
}

export function showSetup() {
    // Reset overlay mode
    overlayMode = false;
    const backBtn = document.getElementById('backToGameBtn');
    if (backBtn) backBtn.classList.add('hidden');

    // Save active game before leaving
    if (game.players.length > 0) {
        saveActiveGame();
    }
    document.getElementById('winnerModal').style.display = 'none';
    document.getElementById('gameMenuModal').style.display = 'none';
    const gameScreen = document.getElementById('gameScreen');
    gameScreen.inert = false;
    gameScreen.style.display = 'none';
    const setupScreen = document.getElementById('setupScreen');
    setupScreen.style.display = 'flex';
    setupScreen.scrollTop = 0;
    updateSavedConfigsList();
    updateResumeButton();
    document.dispatchEvent(new CustomEvent('casualRecordingChanged'));
    const landing = setupScreen.querySelector('#gameTypeGrid .game-card.active')
        || document.getElementById('startGameBtn');
    focusSetupControl(landing);
}

export function showSetupAsOverlay() {
    overlayMode = true;
    const gameScreen = document.getElementById('gameScreen');
    if (gameScreen) gameScreen.inert = true;
    const backBtn = document.getElementById('backToGameBtn');
    if (backBtn) {
        const summary = formatGameSummary(loadActiveGame() || game);
        backBtn.textContent = summary ? `Back to ${summary}` : 'Back to Game';
        backBtn.classList.remove('hidden');
    }
    const setupScreen = document.getElementById('setupScreen');
    setupScreen.style.display = 'flex';
    setupScreen.scrollTop = 0;
    updateResumeButton();
    focusSetupControl(backBtn);
}

export async function playAgain() {
    if (recordingSession()?.status === 'saving') return;
    if (game.tournament) {
        alert('Use Next leg or Save tournament result. The tournament match has been kept.');
        return;
    }
    if (game.recording && game.recording.status !== 'saved' &&
        !confirm('Start another game? This recorded game will be kept locally without sending a result.')) return;
    const recordAgain = !!game.recording;

    // Rebuild the match through beginMatch() so every engine (cricket,
    // x01, chicago, 121, target games, chaos) re-initializes correctly.
    // The hidden select still holds the current setup; force it to the
    // active game's type in case the user browsed the picker mid-game.
    const select = document.getElementById('gameType');
    if (select && select.value !== game.type) {
        select.value = game.type;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if(game.sharkTank?.rulesVersion===2)document.getElementById('sharkStrikeLimit').value=String(game.sharkTank.strikeLimit);
    if (game.game121) {
        const previous121 = game.game121;
        document.getElementById('game121Mode').value = previous121.cooperativeTeam ? 'coop' : mode121(previous121);
        document.getElementById('legWinIncrement121').value = win121ConfigValue(previous121.legWinIncrement);
        document.getElementById('legLossPenalty121').value = String(previous121.legLossPenalty || 1);
        document.getElementById('game121SoloMode').checked = !!previous121.soloMode;
        document.getElementById('dartsPerLeg').value = String(previous121.dartsPerLeg);
        document.getElementById('totalLegs121').value = String(previous121.totalLegs);
        sync121Format();
    }
    document.getElementById('minnesotaCutthroat').checked = game.type === 'minnesota' && game.minnesotaCutthroat === true;
    const seeds = game.players.map(p => ({ id: p.id, playerId: p.playerId, name: p.name, rosterEmail: p.rosterEmail || null, bot: p.bot }));

    // Preserve team mode + reset rotation so "Play Again" starts each team
    // from member 0.
    const preservedTeams = game.teamMode && game.teams
        ? game.teams.map(t => ({ id: t.id, name: t.name, members: t.members.slice(), rotationIndex: 0 }))
        : null;

    document.getElementById('winnerModal').style.display = 'none';
    await beginOptionalMatch(seeds, preservedTeams, recordAgain);
}

// Quick Start — one tap from the picker: re-apply the last-used config
// (game, players, options) and start immediately.
function quickStartLastGame() {
    const configs = getConfigs();
    if (!configs.lastConfig) return;
    applyConfig(configs.lastConfig);
    startGame();
}

// --- Config Management ---

function saveCurrentConfig() {
    const config = getCurrentConfig();
    const configName = prompt('Enter a name for this configuration:', `Game ${new Date().toLocaleDateString()}`);
    if (!configName) return;

    config.name = configName;
    const configs = getConfigs();
    configs.savedConfigs.push(config);
    configs.lastConfig = config;
    saveConfigs(configs);
    updateSavedConfigsList();
}

function loadLastConfig() {
    const configs = getConfigs();
    if (!configs.lastConfig) return;
    applyConfig(configs.lastConfig);
}

function loadSavedConfig(index) {
    const configs = getConfigs();
    if (configs.savedConfigs[index]) {
        applyConfig(configs.savedConfigs[index]);
        configs.lastConfig = configs.savedConfigs[index];
        saveConfigs(configs);
    }
}

function deleteSavedConfig(index) {
    const configs = getConfigs();
    const configName = configs.savedConfigs[index]?.name || 'this config';
    if (confirm(`Delete "${configName}"?`)) {
        configs.savedConfigs.splice(index, 1);
        saveConfigs(configs);
        updateSavedConfigsList();
    }
}

function updateSavedConfigsList() {
    const configs = getConfigs();
    const container = document.getElementById('savedConfigsList');

    document.getElementById('loadLastBtn').disabled = !configs.lastConfig;

    if (configs.savedConfigs.length === 0) {
        container.innerHTML = '';
        return;
    }

    let html = '<div style="color:var(--color-text-muted);font-size:var(--font-sm);margin-bottom:var(--space-sm);">Saved Configurations:</div>';
    configs.savedConfigs.forEach((config, index) => {
        html += `<div class="config-item">
            <span>${config.name}</span>
            <button class="btn btn--sm btn--primary" data-load-config="${index}">Load</button>
            <button class="btn btn--sm btn--danger" data-delete-config="${index}">X</button>
        </div>`;
    });
    container.innerHTML = html;

    // Add event listeners
    container.querySelectorAll('[data-load-config]').forEach(btn => {
        btn.addEventListener('click', () => loadSavedConfig(parseInt(btn.dataset.loadConfig)));
    });
    container.querySelectorAll('[data-delete-config]').forEach(btn => {
        btn.addEventListener('click', () => deleteSavedConfig(parseInt(btn.dataset.deleteConfig)));
    });
}
