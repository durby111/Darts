import {showWinner} from './ui.js';
import {initSharkTank} from './shark-tank.mjs';
import { initDash } from './dash.mjs';
import { mode121, default121WinIncrement, win121ConfigValue, win121Increment } from './game121-modes.mjs';
import { LOCAL_TOURNAMENT } from './build-context.js';
/* ============================================
   Setup Screen Logic
   Form handling, config save/load
   ============================================ */

import { game, recordingSession, initCricket, getConfigs, saveConfigs, getCurrentConfig, applyConfig, saveActiveGame, loadActiveGame, clearActiveGame, restoreActiveGame } from './state.js';
import { beginScoringLeg } from './scoring-records.js';
import { showChicagoGameSelection, resumeChicago } from './chicago.js';
import { initFirebase, onRosterChange, getRosterCache, upsertPlayer, deletePlayer, findPlayerByName } from './firebase.js';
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
import { notify, ask, askText } from './dialogs.js';
import { syncSegments } from './segments.js';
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
        if (number) number.textContent = String(index + 1);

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
            ? 'Tap the spot where they should throw'
            : 'Top of the list throws first';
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
function suggestionPool() {
    const recent = getRecentNames(), seen = new Set(recent.map(n => n.toLowerCase()));
    return [...recent, ...getRosterCache().map(p => p.name).filter(n => !seen.has(n.toLowerCase()))];
}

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
        if (status) status.textContent = cleared ? 'Recent names cleared. Presets keep theirs.' : 'Couldn’t clear them. This browser isn’t letting the app save.';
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
        document.querySelector('#spanishBullsOption span').textContent = 'Add the bull';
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
                ? 'Points go to open opponents'
                : 'Play with points';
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
        standard: 'Nine innings, three darts each at the inning’s number. Single 1 run, double 2, triple 3. Most runs wins.',
        extras: 'Nine innings. If it’s tied, extra innings go 15, 16, 17, 18, 19, 20, bull until someone leads.',
        stretch: 'Nine innings, but the 7th is thrown at the bull. Outer bull 1 run, inner bull 2.'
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
        classic: '13 targets: 12 to 20 with Double, Triple, 25 and Bullseye mixed in. Miss all three on Double, Triple, 25 or Bullseye and your score halves.',
        simple: '9 targets, 12 to 20. A miss just scores nothing.',
        halveit: '13 targets. Miss any one of them with all three darts and your score halves.'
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
        '18hole': '18 holes, three darts each. Triple 1 stroke, double 2, single 3, miss 5. Fewest strokes wins.',
        '9hole': '9 holes, same strokes: triple 1, double 2, single 3, miss 5. Fewest strokes wins.',
        stableford: '18 holes for points. Triple 4, double 3, single 1, miss 0. Most points wins.'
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
        rounds17: 'Seven rounds, at 1 to 7. Hit a single, double and triple in one turn to win on the spot.',
        rounds120: 'Twenty rounds, at 1 to 20. Hit a single, double and triple in one turn to win on the spot.'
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
            if (uiScaleLabel) uiScaleLabel.textContent = `${Math.round(val * 100)}%`;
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
    syncSegments();

    // Show resume button if there's a saved game
    updateResumeButton();

    // Roster (Firestore) — non-blocking. App still works if Firebase fails.
    initRosterUI();
    if (!LOCAL_TOURNAMENT) initFirebase().catch(err => {
        const status = document.getElementById('rosterStatus');
        if (status) status.textContent = 'Saved players could not be read.';
        console.warn('[Setup] roster error:', err);
    });
    onRosterChange(renderRoster);
}

// --- Roster UI ---

function initRosterUI() {
    const addBtn = document.getElementById('rosterAddBtn');
    const nameInput = document.getElementById('rosterAddName');
    const submit = async () => {
        try {
            await upsertPlayer({ name: nameInput.value });
            nameInput.value = '';
            nameInput.focus();
        } catch (error) { notify(error.message, 'Player not added'); }
    };
    addBtn?.addEventListener('click', submit);
    nameInput?.addEventListener('keydown', event => { if (event.key === 'Enter') submit(); });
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
        list.innerHTML = roster.length === 0 ? '<p class="empty">No saved players yet.</p>' : roster.map(p => `
            <div class="roster-row">
                <b>${escapeHtml(p.name)}</b>
                <button type="button" class="btn btn--quiet btn--sm" data-roster-delete="${escapeHtml(p.email)}" aria-label="Remove ${escapeHtml(p.name)}">Remove</button>
            </div>`).join('');
        list.querySelectorAll('[data-roster-delete]').forEach(btn => btn.addEventListener('click', async () => {
            const player = roster.find(p => p.email === btn.dataset.rosterDelete);
            if (await ask('Games already played keep their name.', { title: `Remove ${player.name}?`, confirmLabel: 'Remove' })) await deletePlayer(player.email);
        }));
    }
    const status = document.getElementById('rosterStatus');
    if (status) status.textContent = roster.length ? String(roster.length) : '';
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function updateResumeButton() {
    const resumeBtn = document.getElementById('resumeGameBtn');
    if (!resumeBtn) return;
    const saved = loadActiveGame();
    if (saved && saved.players && saved.players.length > 0) {
        const gameLabel = (getGame(saved.type)?.label || saved.type) + (saved.minnesotaCutthroat ? ' Cutthroat' : '');
        const players = saved.players.map(p => p.name).join(' vs ');
        resumeBtn.innerHTML = `<b>Resume ${escapeHtml(gameLabel)}</b><span>${escapeHtml(players)}</span>`;
        resumeBtn.classList.remove('hidden');
    } else {
        resumeBtn.classList.add('hidden');
    }
}

export function resumeGame() {
    const saved = loadActiveGame();
    if (!saved) return;

    restoreActiveGame(saved);
    if (recordingSession()?.status === 'saving') recordingSession().status = 'pending';

    // Apply game-type scale override
    applyGameTypeScale(saved.type);

    // Switch screens
    document.getElementById('setupScreen').style.display = 'none';
    document.getElementById('gameScreen').style.display = 'flex';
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
    syncSegments();
    const section = document.getElementById('gameOptionsSection');
    if (!section) return;
    const hasVisibleOptions = Array.from(section.children).some(child =>
        child.classList.contains('form-group') && !child.classList.contains('hidden'));
    section.classList.toggle('hidden', !hasVisibleOptions);
    section.setAttribute('aria-hidden', String(!hasVisibleOptions));
}

async function startGame() {
    if (recordingSession()?.status === 'saving') {
        notify('Wait for the current result to finish saving.');
        return;
    }
    if (recordingSession() && recordingSession().status !== 'saved' &&
        !await ask('A copy stays on this device. No result is sent.', { title: 'Leave this recorded game?', confirmLabel: 'Leave it' })) return;
    // Warn if there's an active game being overlaid
    if (overlayMode) {
        if (!await ask('Starting a new game ends the one you’re playing.', { title: 'End the current game?', confirmLabel: 'Start new game', cancelLabel: 'Keep playing' })) return;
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
            notify('Co-op 121 needs two human players.','Co-op 121');
            return;
        }
        const members = players.map(p => ({ ...p, name: p.name.trim(), id: crypto.randomUUID() }));
        if (members.some(p => !p.name) || members[0].name.toLowerCase() === members[1].name.toLowerCase()) {
            notify('Enter two distinct player names for Co-op 121.','Co-op 121');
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
            if (!supportsBot(document.getElementById('gameType').value)) { notify('BotBlake plays X01, Cricket, Spanish, Bullshit and Cut-Throat. Pick one of those, or play without it.', 'BotBlake can’t play this one'); document.getElementById('setupScreen').style.display = 'flex'; return; }
            if (!members.some(p => !p.bot)) { notify('Add at least one person to play against BotBlake.', 'Bots only'); document.getElementById('setupScreen').style.display = 'flex'; return; }
            if (members.some(p => p.bot?.skill === 'auto')) {
                if (teams) {
                    teams.forEach(t => { const i = t.members.findIndex(p => !p.bot); if (i > 0) t.members.unshift(t.members.splice(i, 1)[0]); });
                    if (teams[0].members[0].bot) { teams.reverse(); playerSeeds.reverse(); }
                } else { const i = playerSeeds.findIndex(p => !p.bot); if (i > 0) playerSeeds.unshift(playerSeeds.splice(i, 1)[0]); }
            }
            beginMatch(playerSeeds, teams); return;
        }
        beginMatch(playerSeeds, teams);
    } catch (error) {
        notify(`${error.message} Your previous game is unchanged.`, 'The game didn’t start');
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

    document.getElementById('setupScreen').style.display = 'none';
    document.getElementById('gameScreen').style.display = 'flex';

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
    document.getElementById('gameScreen').style.display = 'none';
    document.getElementById('setupScreen').style.display = 'flex';
    updateSavedConfigsList();
    updateResumeButton();
}

export function showSetupAsOverlay() {
    overlayMode = true;
    const backBtn = document.getElementById('backToGameBtn');
    if (backBtn) backBtn.classList.remove('hidden');
    document.getElementById('setupScreen').style.display = 'flex';
    updateResumeButton();
}

export async function playAgain() {
    if (recordingSession()?.status === 'saving') return;
    if (game.tournament) {
        notify('Use Next leg or Save result. The match is kept.', 'This is a tournament match');
        return;
    }
    if (game.recording && game.recording.status !== 'saved' &&
        !await ask('This one stays on the device without sending a result.', { title: 'Start another game?', confirmLabel: 'Start another' })) return;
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

async function saveCurrentConfig() {
    const config = getCurrentConfig();
    const configName = await askText('Save this setup', { label: 'Preset name', value: `${getGame(config.gameType)?.label || 'Game'} ${new Date().toLocaleDateString()}` });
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
    syncSegments();
}

function loadSavedConfig(index) {
    const configs = getConfigs();
    if (configs.savedConfigs[index]) {
        applyConfig(configs.savedConfigs[index]);
        syncSegments();
        configs.lastConfig = configs.savedConfigs[index];
        saveConfigs(configs);
    }
}

async function deleteSavedConfig(index) {
    const configs = getConfigs();
    const configName = configs.savedConfigs[index]?.name || 'this config';
    if (await ask(`“${configName}” will be gone for good.`, { title: 'Delete this preset?', confirmLabel: 'Delete' })) {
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

    container.innerHTML = configs.savedConfigs.map((config, index) => `<div class="config-item">
        <button type="button" class="config-load" data-load-config="${index}"><b>${escapeHtml(config.name)}</b><span>${escapeHtml(getGame(config.gameType)?.label || config.gameType)}</span></button>
        <button type="button" class="btn btn--quiet btn--sm" data-delete-config="${index}" aria-label="Delete ${escapeHtml(config.name)}">Delete</button>
    </div>`).join('');

    // Add event listeners
    container.querySelectorAll('[data-load-config]').forEach(btn => {
        btn.addEventListener('click', () => loadSavedConfig(parseInt(btn.dataset.loadConfig)));
    });
    container.querySelectorAll('[data-delete-config]').forEach(btn => {
        btn.addEventListener('click', () => deleteSavedConfig(parseInt(btn.dataset.deleteConfig)));
    });
}
