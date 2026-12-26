import {isEscalatingShark, sharkVisit, renderSharkTank} from './shark-tank.mjs';
import { record121HeatVisit } from './game121-heatmap.mjs';
import { render121Readout, cooperative121Members, display121ActiveSide, record121MemberVisit } from './game121-modes.mjs';
import { celebrateTurn } from './score-celebrations.mjs';
import { activeBot, recordPracticeTurn } from './botblake-engine.js';
/* ============================================
    X01 Games + round-based total-score entry (Count Up)
   Checkout chart, calculator mode, score history
   ============================================ */

import { game, saveGameState, saveActiveGame, undoWithCooldown, redoWithCooldown, darts121Left, darts121Gone } from './state.js';
import { updateUndoRedoButtons, updatePlayerHeaders, updateRoundBadge, showWinner, show121MatchSummary } from './ui.js';
import { handle121LegEnd, record121Round } from './game121.js';
import { currentThrower, advanceRotation } from './teams.js';
import { playX01Darts } from './omni/omni-x01.js';
import { recordTurn, tournamentScoringLocked, requireActualDarts, clearActualDarts } from './scoring-records.js';

function activeThrowerName() {
    if (!game.teamMode) return null;
    const t = currentThrower(game.currentPlayer);
    return t ? t.name : null;
}

function isCountUpGame() {
    return game.type === 'countup' && !!game.countUp;
}

function isGotchaGame() {
    return game.type === 'gotcha' && !!game.gotcha;
}

function isSharkTankGame() {
    return game.type === 'sharktank' && !!game.sharkTank;
}

function isAdditiveScoreGame() {
    return isCountUpGame() || isGotchaGame() || isSharkTankGame();
}

function makeHistoryEntry(score, bust = false, thrower = null, miss = false) {
    // Keep the legacy number form when no extra data is needed, so existing
    // games and the X01 history renderer's `typeof === 'object'` check both
    // stay correct.
    if (!bust && !thrower && !miss) return score;
    const entry = { score };
    if (bust) entry.bust = true;
    if (miss) entry.miss = true;
    if (thrower) entry.thrower = thrower;
    return entry;
}

// --- Checkout Chart (verbatim) ---
const checkoutChart = {
    170: 'T20 T20 Bull', 167: 'T20 T19 Bull', 164: 'T20 T18 Bull',
    161: 'T20 T17 Bull', 160: 'T20 T20 D20', 158: 'T20 T20 D19',
    157: 'T20 T19 D20', 156: 'T20 T20 D18', 155: 'T20 T19 D19',
    154: 'T20 T18 D20', 153: 'T20 T19 D18', 152: 'T20 T20 D16',
    151: 'T20 T17 D20', 150: 'T20 T18 D18', 149: 'T20 T19 D16',
    148: 'T20 T20 D14', 147: 'T20 T17 D18', 146: 'T20 T18 D16',
    145: 'T20 T19 D14', 144: 'T20 T20 D12', 143: 'T20 T17 D16',
    142: 'T20 T14 D20', 141: 'T20 T19 D12', 140: 'T20 T20 D10',
    139: 'T20 T13 D20', 138: 'T20 T18 D12', 137: 'T20 T19 D10',
    136: 'T20 T20 D8', 135: 'T20 T17 D12', 134: 'T20 T14 D16',
    133: 'T20 T19 D8', 132: 'T20 T16 D12', 131: 'T20 T13 D16',
    130: 'T20 T18 D8', 129: 'T19 T16 D12', 128: 'T18 T14 D16',
    127: 'T20 T17 D8', 126: 'T19 T19 D6', 125: 'T20 T19 D4',
    124: 'T20 T16 D8', 123: 'T19 T16 D9', 122: 'T18 T18 D7',
    121: 'T20 T11 D14', 120: 'T20 20 D20', 119: 'T19 T12 D13',
    118: 'T20 18 D20', 117: 'T20 17 D20', 116: 'T20 16 D20',
    115: 'T20 15 D20', 114: 'T20 14 D20', 113: 'T20 13 D20',
    112: 'T20 12 D20', 111: 'T20 11 D20', 110: 'T20 10 D20',
    109: 'T20 9 D20', 108: 'T20 16 D16', 107: 'T19 10 D20',
    106: 'T20 6 D20', 105: 'T20 5 D20', 104: 'T18 10 D20',
    103: 'T20 3 D20', 102: 'T20 10 D16', 101: 'T20 1 D20',
    100: 'T20 D20', 99: 'T19 10 D16', 98: 'T20 D19',
    97: 'T19 D20', 96: 'T20 D18', 95: 'T19 D19',
    94: 'T18 D20', 93: 'T19 D18', 92: 'T20 D16',
    91: 'T17 D20', 90: 'T18 D18', 89: 'T19 D16',
    88: 'T20 D14', 87: 'T17 D18', 86: 'T18 D16',
    85: 'T15 D20', 84: 'T20 D12', 83: 'T17 D16',
    82: 'T14 D20', 81: 'T19 D12', 80: 'T20 D10',
    79: 'T13 D20', 78: 'T18 D12', 77: 'T19 D10',
    76: 'T20 D8', 75: 'T17 D12', 74: 'T14 D16',
    73: 'T19 D8', 72: 'T16 D12', 71: 'T13 D16',
    70: 'T18 D8', 69: 'T19 D6', 68: 'T20 D4',
    67: 'T17 D8', 66: 'T10 D18', 65: 'T19 D4',
    64: 'T16 D8', 63: 'T13 D12', 62: 'T10 D16',
    61: 'T15 D8', 60: '20 D20', 59: '19 D20',
    58: '18 D20', 57: '17 D20', 56: '16 D20',
    55: '15 D20', 54: '14 D20', 53: '13 D20',
    52: '12 D20', 51: '11 D20', 50: 'Bull',
    49: '9 D20', 48: '16 D16', 47: '15 D16',
    46: '6 D20', 45: '13 D16', 44: '12 D16',
    43: '3 D20', 42: '10 D16', 41: '9 D16',
    40: 'D20', 39: '7 D16', 38: 'D19',
    37: '5 D16', 36: 'D18', 35: '3 D16',
    34: 'D17', 33: '1 D16', 32: 'D16',
    31: '15 D8', 30: 'D15', 29: '13 D8',
    28: 'D14', 27: '11 D8', 26: 'D13',
    25: '9 D8', 24: 'D12', 23: '7 D8',
    22: 'D11', 21: '5 D8', 20: 'D10',
    19: '3 D8', 18: 'D9', 17: '1 D8',
    16: 'D8', 15: '7 D4', 14: 'D7',
    13: '5 D4', 12: 'D6', 11: '3 D4',
    10: 'D5', 9: '1 D4', 8: 'D4',
    7: '3 D2', 6: 'D3', 5: '1 D2',
    4: 'D2', 3: '1 D1', 2: 'D1'
};

// --- Expression-Based Input ---
// Supports expressions like: 3*19+6+2*7 = 77
let expressionStr = '';

// --- Remaining-Score Entry Mode ---
// Tapping the ACTIVE player's score in the header flips the keypad into
// "remaining" mode: the player types what's LEFT on the board (e.g. 32)
// and the app computes the turn score (157 - 32 = 125) on ENTER. Entering
// digits without tapping the score works exactly like before.
let remainingMode = false;

// --- Omni darts for this turn: [{ n, m }] ---
// They fill the same expression a player would type, so preview, ENTER,
// history and undo are shared. Hand edits always win over detected darts.
let omniDarts = [];

function omniRules() {
    const player = game.players[game.currentPlayer];
    const type = game.chicago ? game.chicago.currentGameType : game.type;
    const mode = isCountUpGame() ? 'countup' : isGotchaGame() ? 'gotcha' : isSharkTankGame() ? 'sharktank' : 'x01';
    return {
        mode,
        score: player.score,
        target: game.gotcha?.target || 301,
        doubleOut: game.finishType === 'double-out' || game.finishType === 'double-in-out',
        needsDoubleIn: mode === 'x01' && !game.game121 && game.finishType === 'double-in-out' && player.score === Number(type)
    };
}

function omniTurn() {
    if (!omniDarts.length) return null;
    const turn = playX01Darts(omniDarts, omniRules());
    return turn.values.join('+') === expressionStr ? turn : null; // null = edited by hand
}

export function omniX01Count() {
    if (omniTurn()) return omniDarts.length;
    return expressionStr ? expressionStr.split('+').filter(Boolean).length : 0;
}

/** Returns 'finish' for a checkout, 'over' once the turn is dead, or a refusal. */
export function omniX01Dart(dart) {
    if (tournamentScoringLocked()) return 'refused';
    if (remainingMode) return 'refused';
    const turn = omniTurn();
    if (turn?.over) return 'over';
    if (expressionStr && !turn) {
        // The player has corrected this turn: just keep adding up.
        omniDarts = [];
        expressionStr = expressionStr.replace(/[+*]+$/, '') + '+' + dart.n * dart.m;
        updateInputDisplay();
        return 'added';
    }
    omniDarts.push({ n: dart.n, m: dart.m, ...(dart.heat ? { heat: dart.heat } : {}) });
    const next = playX01Darts(omniDarts, omniRules());
    expressionStr = next.values.join('+');
    updateInputDisplay();
    return next.won ? 'finish' : next.over ? 'bust' : 'added';
}

export function omniX01Commit() {
    const turn = omniTurn();
    if (turn?.bust) { if (!game.game121) clearInput(); x01Bust(); return; }
    if (turn && omniDarts.every(d => !d.n)) {
        if (game.game121) submitScore({ miss: true, detectedMiss: true });
        else { clearInput(); x01Miss(); }
        return;
    }
    submitScore();
}

function undoOmniDart() {
    if (!omniTurn()) return false;
    omniDarts.pop();
    expressionStr = omniDarts.length ? playX01Darts(omniDarts, omniRules()).values.join('+') : '';
    updateInputDisplay();
    return true;
}

function setRemainingMode(on) {
    if (isAdditiveScoreGame()) return;
    remainingMode = on;
    updateInputDisplay();
}

function toggleRemainingMode() {
    setRemainingMode(!remainingMode);
}

// --- Turn-commit debounce ---
// A MISS burst must not advance another player's turn after the shared
// 700ms lock expires. Keep MISS disabled a little longer without making
// the next player's normal numeric score or BUST wait any longer.
let turnCommitLocked = false;
let missCommitLocked = false;
const TURN_COMMIT_COOLDOWN_MS = 700;
const MISS_REPEAT_COOLDOWN_MS = 1500;

function syncTurnCommitControls() {
    syncCheckoutControls();
    ['x01MissBtn', 'x01BustBtn', 'x01EnterBtn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = turnCommitLocked || (id === 'x01MissBtn' && missCommitLocked);
    });
}

function lockTurnCommit(miss = false) {
    turnCommitLocked = true;
    if (miss) {
        missCommitLocked = true;
        setTimeout(() => {
            missCommitLocked = false;
            syncTurnCommitControls();
        }, MISS_REPEAT_COOLDOWN_MS);
    }
    syncTurnCommitControls();
    setTimeout(() => {
        turnCommitLocked = false;
        syncTurnCommitControls();
    }, TURN_COMMIT_COOLDOWN_MS);
}

function addDigit(digit) {
    expressionStr += digit;
    updateInputDisplay();
}

function addOperator(op) {
    // Only add operator if expression is non-empty and doesn't end with operator
    if (expressionStr.length === 0) return;
    const last = expressionStr[expressionStr.length - 1];
    if (last === '+' || last === '*') return;
    expressionStr += op;
    updateInputDisplay();
}

function evaluateExpression(str) {
    if (!str || str.length === 0) return 0;
    // Clean trailing operators
    str = str.replace(/[+*]+$/, '');
    if (!str) return 0;
    // Split by + then evaluate each term (which may contain *)
    const terms = str.split('+');
    let total = 0;
    for (const term of terms) {
        const factors = term.split('*');
        let product = 1;
        for (const f of factors) {
            const n = parseInt(f);
            if (isNaN(n)) return 0;
            product *= n;
        }
        total += product;
    }
    return total;
}

// --- Live running total ---
// Dart-by-dart entry should feel like the board is already updating: as
// soon as digits land, the ACTIVE player's header score shows where the
// turn would leave them (and a ±delta chip shows the damage). Nothing is
// committed until ENTER — this is purely a preview that any clear/undo
// restores.
const SCORE_EL_IDS = ['homeScore', 'awayScore', 'player3Score', 'player4Score'];
const DELTA_EL_IDS = ['homeDelta', 'awayDelta', 'player3Delta', 'player4Delta'];

function realHeaderScore(index) {
    return isSharkTankGame()
        ? Math.max(0, (game.sharkTank.strikeLimit||6) - (game.sharkTank.bites[index] || 0))
        : game.players[index].score;
}

function update121Readout() {
    const controls = document.getElementById('x01Controls');
    if (!controls) return;
    let readout = document.getElementById('game121Readout');
    if (!game.game121 || controls.classList.contains('hidden')) {
        if (readout) readout.hidden = true;
        return;
    }
    if (!readout) {
        readout = document.createElement('div');
        readout.id = 'game121Readout';
        readout.className = 'g121-readout';
        readout.setAttribute('aria-live', 'polite');
        document.getElementById('scoreHeader').after(readout);
    }
    readout.hidden = false;
    readout.innerHTML = render121Readout(game, omniTurn() ? omniDarts.length : 0);
}

function updateLivePreview() {
    updateLivePreviewInternal();
    // One real score and budget; the second visual copy is just a mirror.
    if (cooperative121Members(game)) {
        const home=document.getElementById('homeScore'), away=document.getElementById('awayScore');
        away.textContent=home.textContent;
        for(const token of ['score-preview','score-preview-bust']) away.classList.toggle(token,home.classList.contains(token));
        if (display121ActiveSide(game)===1) {
            const hd=document.getElementById('homeDelta'), ad=document.getElementById('awayDelta');
            ad.textContent=hd.textContent;
            ad.classList.toggle('bust',hd.classList.contains('bust'));
            hd.textContent='';
            hd.classList.remove('bust');
        }
    }
}
function updateLivePreviewInternal() {
    update121Readout();
    // Always start from a clean slate so a cleared/undone entry can never
    // leave a projected number sitting in the header.
    SCORE_EL_IDS.forEach((id, index) => {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('score-preview', 'score-preview-bust');
            if (game.game121 && game.players[index]) el.textContent = game.players[index].score;
        }
        const deltaEl = document.getElementById(DELTA_EL_IDS[index]);
        if (deltaEl) {
            deltaEl.textContent = '';
            deltaEl.classList.remove('bust');
        }
    });

    const controls = document.getElementById('x01Controls');
    if (!controls || controls.classList.contains('hidden')) return;

    const index = game.currentPlayer;
    const player = game.players[index];
    const scoreEl = document.getElementById(SCORE_EL_IDS[index]);
    if (!player || !scoreEl) return;

    scoreEl.textContent = realHeaderScore(index);
    // Shark Tank headers show bites left, not points — nothing to project.
    if (!expressionStr || isSharkTankGame()) return;

    const typed = evaluateExpression(expressionStr);
    let projected;
    let scored = typed;
    let bust = false;

    if (remainingMode) {
        // Typed value is what's LEFT on the board.
        projected = typed;
        scored = player.score - typed;
        bust = scored < 0 || scored > 180;
    } else if (isGotchaGame()) {
        const target = game.gotcha.target || 301;
        const attempted = player.score + typed;
        projected = attempted > target ? player.score - (attempted - target) : attempted;
    } else if (isCountUpGame()) {
        projected = player.score + typed;
    } else {
        projected = player.score - typed;
        bust = projected < 0 || !!omniTurn()?.bust;
    }

    scoreEl.textContent = bust ? 'BUST' : projected;
    scoreEl.classList.add('score-preview');
    if (bust) scoreEl.classList.add('score-preview-bust');

    const deltaEl = document.getElementById(DELTA_EL_IDS[index]);
    if (deltaEl) {
        if (bust) {
            deltaEl.textContent = 'BUST';
            deltaEl.classList.add('bust');
        } else if (typed > 0 || expressionStr) {
            const sign = isAdditiveScoreGame() ? '+' : '\u2212';
            deltaEl.textContent = `${sign}${Math.abs(scored)}`;
        }
    }
}

function updateInputDisplay(persist = true) {
    game.x01Input = { expressionStr, remainingMode, ...(omniDarts.length ? { omniDarts } : {}) };
    game.currentInput = expressionStr;
    if (persist && game.players.length) saveActiveGame();
    const display = document.getElementById('inputDisplay');
    if (remainingMode) {
        const player = game.players[game.currentPlayer];
        if (!expressionStr) {
            display.textContent = 'LEFT → ?';
        } else {
            const remaining = evaluateExpression(expressionStr);
            const scored = player.score - remaining;
            display.textContent = `LEFT ${remaining} = ${scored >= 0 ? scored : '?'} scored`;
        }
        display.classList.add('remaining-mode');
        updateMissEnterVisibility();
        updateLivePreview();
        return;
    }
    display.classList.remove('remaining-mode');
    if (!expressionStr) {
        display.textContent = '0';
    } else {
        const total = evaluateExpression(expressionStr);
        // Show expression and result
        const displayExpr = expressionStr.replace(/\*/g, '×');
        if (expressionStr.includes('+') || expressionStr.includes('*')) {
            display.textContent = `${displayExpr} = ${total}`;
        } else {
            display.textContent = displayExpr;
        }
    }
    updateMissEnterVisibility();
    updateLivePreview();
}

function updateMissEnterVisibility() {
    syncCheckoutControls();
    // MISS collapses once digits are typed (ENTER takes its slot), but
    // BUST stays available in every state — busting is player-declared
    // and must never require the MISS button.
    const missBtn = document.getElementById('x01MissBtn');
    const enterBtn = document.getElementById('x01EnterBtn');
    const bustBtn = document.getElementById('x01BustBtn');
    const hasInput = expressionStr.length > 0;
    if (missBtn) missBtn.style.display = hasInput ? 'none' : '';
    if (enterBtn) enterBtn.style.display = hasInput ? '' : 'none';
    if (bustBtn) bustBtn.style.display = isAdditiveScoreGame() ? 'none' : '';
}

function quickScore(score) {
    // If the user is mid-expression, don't silently drop their typed value.
    // Require them to clear or submit first.
    if (expressionStr.length > 0) {
        const indicator = document.getElementById('finishIndicator');
        if (indicator) {
            indicator.textContent = 'Clear input first (UNDO) or press ENTER';
            indicator.style.color = 'var(--color-warning)';
            setTimeout(() => { indicator.textContent = ''; updateX01Display(); }, 2000);
        }
        return;
    }
    game.currentInput = String(score);
    document.getElementById('inputDisplay').textContent = game.currentInput;
    submitScore();
}

function clearInput() {
    game.x01Input = null;
    clearActualDarts();
    game.currentInput = '';
    expressionStr = '';
    omniDarts = [];
    remainingMode = false;
    const display = document.getElementById('inputDisplay');
    display.textContent = '0';
    display.classList.remove('remaining-mode');
    updateMissEnterVisibility();
    updateLivePreview();
}

// Reset ALL input-side state between matches. The win path returns early
// without clearInput(), so the winning throw would otherwise still be on
// screen (and module state like remainingMode would leak) when the next
// game starts. Called from beginMatch().
function resetX01Input() {
    game.x01Input = null;
    clearActualDarts();
    game.currentInput = '';
    expressionStr = '';
    omniDarts = [];
    remainingMode = false;
    const display = document.getElementById('inputDisplay');
    if (display) {
        display.textContent = '0';
        display.classList.remove('remaining-mode');
    }
    const indicator = document.getElementById('finishIndicator');
    if (indicator) indicator.textContent = '';
    updateMissEnterVisibility();
    updateLivePreview();
}

function finish121Leg(won, score = 0) {
    // Clear the completed visit before changing either side's start.
    clearInput();
    handle121LegEnd(won, score);
    update121Readout();
    updatePlayerHeaders();
    saveActiveGame();
    updateUndoRedoButtons();
}
function x01Miss() {
    submitScore({ miss: true });
}

function x01Bust() {
    if (tournamentScoringLocked()) return;
    if (isAdditiveScoreGame()) return;
    if (turnCommitLocked) return;
    const actualDarts = requireActualDarts();
    if (actualDarts === null) return;
    lockTurnCommit();
    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));
    saveGameState();
    if (game.game121) {
        record121HeatVisit(game, !remainingMode && omniTurn() ? omniDarts : null, actualDarts);
        record121MemberVisit(game,0,actualDarts ?? (omniTurn() && omniDarts.length || 3));
    }
    recordTurn({ points: 0, darts: actualDarts, bust: true });
    const thrower = activeThrowerName();
    const player = game.players[game.currentPlayer];
    remainingMode = false;
    player.history.push(makeHistoryEntry(0, true, thrower));
    recordPracticeTurn(game, 0);

    // 121 mode: a busted turn still consumes 3 darts from the player's allotment.
    if (game.game121) {
        game.game121.dartsThrown += 3;
        if (darts121Gone()) {
            finish121Leg(false);
            return;
        }
    }

    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === (game.chicago?.starter ?? 0)) {
        game.completedRounds++;
    }
    clearInput();
    saveActiveGame();
    updateX01Display();
    updateUndoRedoButtons();
}

function submitCountUpScore(score, opts, player, thrower) {
    celebrateTurn(score, { numeric: true, dartCount: opts.dartCount, miss: opts.miss });
    player.score += score;
    player.history.push(makeHistoryEntry(score, false, thrower, !!opts.miss));

    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    const totalRounds = game.countUp.totalRounds || 8;
    if (isLastPlayer && game.completedRounds + 1 >= totalRounds) {
        game.completedRounds = totalRounds;
        clearInput();
        saveActiveGame();
        updateX01Display();
        updateUndoRedoButtons();
        const high = Math.max(...game.players.map(p => p.score));
        const winners = game.players.filter(p => p.score === high).map(p => p.name);
        showWinner(winners.join(' & '), false, true);
        return;
    }

    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === 0) game.completedRounds++;
    clearInput();
    saveActiveGame();
    updateX01Display();
    updateUndoRedoButtons();
}

function submitGotchaScore(score, opts, player, thrower) {
    const startingScore = player.score;
    const attemptedScore = startingScore + score;
    const target = game.gotcha.target || 301;
    let finalScore = attemptedScore;
    let overshoot = 0;
    const bombed = [];

    if (attemptedScore > target) {
        overshoot = attemptedScore - target;
        finalScore = Math.max(0, startingScore - overshoot);
    } else if (score > 0 && !opts.miss && attemptedScore < target) {
        game.players.forEach((opponent, index) => {
            if (index !== game.currentPlayer && opponent.score === attemptedScore) {
                opponent.score = 0;
                bombed.push(opponent.name);
            }
        });
    }

    player.score = finalScore;
    player.history.push({
        score,
        gotchaScore: finalScore,
        ...(opts.miss ? { miss: true } : {}),
        ...(thrower ? { thrower } : {}),
        ...(overshoot ? { overshoot } : {}),
        ...(bombed.length ? { bombed } : {})
    });

    if (!overshoot && finalScore !== target) {
        celebrateTurn(score, { numeric: true, dartCount: opts.dartCount, miss: opts.miss,
            highlight: bombed.length ? 'reset' : undefined });
    }

    if (finalScore === target) {
        clearInput();
        saveActiveGame();
        updateX01Display();
        updateUndoRedoButtons();
        showWinner(player.name);
        return;
    }

    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === 0) game.completedRounds++;
    clearInput();
    saveActiveGame();
    updateX01Display();
    updateUndoRedoButtons();
}

function submitSharkTankScore(score, opts, player, thrower) {
    celebrateTurn(score, { numeric: true, dartCount: opts.dartCount, miss: opts.miss });
    const shark = game.sharkTank;
    const playerIndex = game.currentPlayer;
    if(isEscalatingShark(shark)){
        const result=sharkVisit(shark,playerIndex,score);
        player.history.push({score,sharkRound:shark.round-(result.failed?1:0),bites:result.failed?1:0,...(opts.miss?{miss:true}:{}),...(thrower?{thrower}:{})});
        if(game.teamMode)advanceRotation(playerIndex);
        game.completedRounds=shark.round-1;
        game.currentPlayer=result.winner===null?result.next:result.winner;
        clearInput();saveActiveGame();updateX01Display();updateUndoRedoButtons();
        if(result.winner!==null)showWinner(game.players[result.winner].name,false,true);
        return;
    }

    shark.roundScores[playerIndex] = score;
    player.history.push({
        score,
        sharkRound: shark.round,
        ...(opts.miss ? { miss: true } : {}),
        ...(thrower ? { thrower } : {})
    });
    if (game.teamMode) advanceRotation(playerIndex);

    const active = game.players
        .map((_, index) => index)
        .filter(index => !shark.eliminated[index]);
    const pending = active.find(index => shark.roundScores[index] == null);
    if (pending !== undefined) {
        game.currentPlayer = pending;
        clearInput();
        saveActiveGame();
        updateX01Display();
        updateUndoRedoButtons();
        return;
    }

    const high = Math.max(...active.map(index => shark.roundScores[index]));
    const leaders = active.filter(index => shark.roundScores[index] === high);
    const biteDeltas = game.players.map(() => 0);
    if (leaders.length > 1) {
        active.forEach(index => { biteDeltas[index] = 1; });
    } else {
        const leader = leaders[0];
        active.forEach(index => {
            if (index === leader) return;
            biteDeltas[index] = high >= shark.roundScores[index] * 2 ? 2 : 1;
        });
    }

    active.forEach(index => {
        shark.bites[index] += biteDeltas[index];
        if (shark.bites[index] >= 6) shark.eliminated[index] = true;
        const entry = game.players[index].history.at(-1);
        if (entry && typeof entry === 'object') entry.bites = biteDeltas[index];
    });

    const survivors = active.filter(index => !shark.eliminated[index]);
    shark.roundScores = game.players.map(() => null);
    game.completedRounds = shark.round;
    shark.round++;
    clearInput();

    if (survivors.length <= 1) {
        saveActiveGame();
        updateX01Display();
        updateUndoRedoButtons();
        const winnerNames = survivors.length
            ? [game.players[survivors[0]].name]
            : active.map(index => game.players[index].name);
        showWinner(winnerNames.join(' & '), false, true);
        return;
    }

    game.currentPlayer = survivors[0];
    saveActiveGame();
    updateX01Display();
    updateUndoRedoButtons();
}

// --- Core Score Submission (with bug fixes) ---

function submitScore(opts = {}) {
    if(isEscalatingShark(game.sharkTank)&&game.sharkTank.winner!=null)return;
    if (tournamentScoringLocked()) return;
    // Block repeated MISS before touching input. MISS is hidden while
    // a number is being entered, so a stale event must not clear that entry.
    const heatDraft = game.game121 && !remainingMode && omniTurn() ? omniDarts.slice() : null;
    const detectedMiss = opts.detectedMiss === true && heatDraft?.every(d => !d.n);
    if (turnCommitLocked || (opts.miss && (missCommitLocked || (expressionStr && !detectedMiss)))) return;
    const actualDarts = opts.checkoutDarts ?? requireActualDarts();
    if (actualDarts === null) return;
    lockTurnCommit(!!opts.miss);

    // Calculate total from expression or direct input; MISS explicitly scores 0.
    let score;
    if (opts.checkoutScore !== undefined) {
        score = opts.checkoutScore;
    } else if (opts.miss) {
        score = 0;
    } else if (expressionStr) {
        score = evaluateExpression(expressionStr);
    } else {
        score = game.currentInput ? parseInt(game.currentInput) : 0;
    }

    // Remaining mode: the typed value is what's LEFT on the board, not
    // what was thrown. Convert to a turn score before the normal flow so
    // history/undo/stats look identical to typing the turn score.
    if (remainingMode && expressionStr) {
        const remaining = score;
        const current = game.players[game.currentPlayer].score;
        score = current - remaining;
        if (remaining < 0 || remaining > current || score > 180) {
            const indicator = document.getElementById('finishIndicator');
            indicator.textContent = `Invalid: ${remaining} left of ${current} isn't possible`;
            indicator.style.color = 'var(--color-danger)';
            setTimeout(() => { indicator.textContent = ''; updateX01Display(); }, 2000);
            expressionStr = '';
            clearInput();
            return;
        }
    }
    expressionStr = '';
    omniDarts = [];
    remainingMode = false;
    game.x01Input = null;
    // Drop the live preview immediately — paths that end the leg return
    // early, so the projected number must not outlive the entry.
    updateLivePreview();

    if (score < 0 || score > 180) {
        const indicator = document.getElementById('finishIndicator');
        indicator.textContent = 'Invalid score (max 180)';
        indicator.style.color = 'var(--color-danger)';
        setTimeout(() => { indicator.textContent = ''; }, 2000);
        clearInput();
        return;
    }

    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));
    saveGameState();
    if (game.game121) {
        record121HeatVisit(game, heatDraft, actualDarts);
        const before=game.players[game.currentPlayer].score;
        // Normal visits consume three darts, including unregistered misses.
        // A checkout or bust may finish early; honor its detected/confirmed count.
        record121MemberVisit(game,score>before?0:score,actualDarts ?? (score>=before && heatDraft?.length || 3));
    }

    const thrower = activeThrowerName();
    const player = game.players[game.currentPlayer];

    opts = { ...opts, dartCount: actualDarts ?? 3 };
    if (isCountUpGame()) {
        submitCountUpScore(score, opts, player, thrower);
        return;
    }
    if (isGotchaGame()) {
        submitGotchaScore(score, opts, player, thrower);
        return;
    }
    if (isSharkTankGame()) {
        submitSharkTankScore(score, opts, player, thrower);
        return;
    }

    const newScore = player.score - score;

    // X01 rules at the dart-segment level (Double-In / Double-Out / what
    // counts as a finish) can't be enforced from a turn total — the app
    // sees a single number, not which segments were hit. The player is
    // responsible for following the rules. The only check we still apply
    // is the one that's purely arithmetic: you can't subtract more than
    // you have left (newScore would go negative). That's a mathematical
    // bust, not a rules call.
    if (newScore < 0) {
        recordTurn({ points: 0, darts: actualDarts, bust: true });
        player.history.push(makeHistoryEntry(score, true, thrower));
        recordPracticeTurn(game, 0);

        const indicator = document.getElementById('finishIndicator');
        indicator.textContent = `BUST! ${score} > ${player.score} remaining`;
        indicator.style.color = 'var(--color-danger)';
        setTimeout(() => { indicator.textContent = ''; updateX01Display(); }, 2500);

        // 121: a bust still consumes 3 darts from the player's allotment.
        if (game.game121) {
            game.game121.dartsThrown += 3;
            if (darts121Gone()) {
                finish121Leg(false);
                return;
            }
        }

        clearInput();
        if (game.teamMode) advanceRotation(game.currentPlayer);
        game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
        if (game.currentPlayer === (game.chicago?.starter ?? 0)) game.completedRounds++;
        saveActiveGame();
        updateX01Display();
        updateUndoRedoButtons();
        return;
    }

    // BUG FIX: newScore === 0 is ALWAYS a win. Trust the player.
    // Apply score
    recordPracticeTurn(game, score);
    player.score = newScore;
    recordTurn({ points: score, darts: actualDarts });
    clearActualDarts();
    game.x01Input = null;
    player.history.push(makeHistoryEntry(score, false, thrower, !!opts.miss));

    // Handle 121 game dart counting + round tallies (180s, 100+, etc.)
    if (game.game121) {
        game.game121.dartsThrown += 3;
        record121Round(score);
    }

    // Win check
    if (player.score === 0) {
        if (game.game121) {
            finish121Leg(true, score);
            return;
        }
        saveActiveGame();
        showWinner(player.name, false, false, game.currentPlayer, true, score);
        return;
    }

    celebrateTurn(score, { numeric: true, dartCount: actualDarts ?? 3, miss: opts.miss });

    // 121 game: check if darts ran out
    if (game.game121 && darts121Gone()) {
        finish121Leg(false);
        return;
    }

    clearInput();
    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === (game.chicago?.starter ?? 0)) game.completedRounds++;

    saveActiveGame();
    updateX01Display();
    updateUndoRedoButtons();
}

// --- Score History Rendering ---

function renderX01ScoreHistory() {
    const numPlayers = game.players.length;
    const x01Main = document.getElementById('x01Main');
    const scoreMatchOver = isCountUpGame()
        && game.completedRounds >= (game.countUp.totalRounds || 8);

    x01Main.classList.remove('three-player', 'four-player');
    if (numPlayers === 3) x01Main.classList.add('three-player');
    else if (numPlayers === 4) x01Main.classList.add('four-player');

    const p1Col = document.getElementById('p1HistoryCol');
    const p2Col = document.getElementById('p2HistoryCol');
    const roundCol = document.getElementById('roundNumCol');
    const p3Col = document.getElementById('p3HistoryCol');
    const p4Col = document.getElementById('p4HistoryCol');

    // In Co-op there is one score ledger but two visible thrower columns.
    // Place each committed visit under its actual named member, never invent
    // an owner for an ambiguous old history entry.
    const members=cooperative121Members(game);
    if(members){
        const active=display121ActiveSide(game), player=game.players[0], history=player.history||[];
        const owners=history.map(e=>{const matches=members.map((m,i)=>m.name===e?.thrower?i:-1).filter(i=>i>=0);return matches.length===1?matches[0]:-1;});
        p2Col.style.display=p4Col.style.display='none';p1Col.style.display=p3Col.style.display='flex';
        roundCol.innerHTML=Array.from({length:history.length+1},(_,i)=>`<div class="round-number${i===history.length?' current':''}">${i+1}</div>`).join('');
        [p1Col,p3Col].forEach((col,side)=>{
            col.dataset.side=side;col.classList.toggle('active',side===active);
            col.innerHTML=Array.from({length:history.length+1},(_,i)=>{
                if(i===history.length)return `<div class="score-history-entry${side===active?' current':''}">${side===active?'<b aria-label="Throwing now">…</b>':''}</div>`;
                if(owners[i]!==side)return '<div class="score-history-entry"></div>';
                const e=history[i],bust=!!e?.bust,miss=!!e?.miss,score=typeof e==='object'?e.score:e;
                return `<div class="score-history-entry${bust?' bust':miss?' miss':''}"><b>${bust?'BUST':miss?'MISS':score}</b></div>`;
            }).join('');
        });
        setTimeout(()=>{[p1Col,p3Col,roundCol,x01Main].forEach(c=>c.scrollTop=c.scrollHeight);},10);
        return;
    }

    // Column visibility based on player count
    // Layout: 1 | Round | 2  (2-player)
    //          1 | 2 | Round | 3  (3-player)
    //          1 | 2 | Round | 3 | 4  (4-player)
    if (numPlayers === 1) {
        p2Col.style.display = 'none';
        p3Col.style.display = 'none';
        p4Col.style.display = 'none';
    } else if (numPlayers === 2) {
        p2Col.style.display = 'none';
        p3Col.style.display = 'flex';
        p4Col.style.display = 'none';
    } else if (numPlayers === 3) {
        p2Col.style.display = 'flex';
        p3Col.style.display = 'flex';
        p4Col.style.display = 'none';
    } else if (numPlayers === 4) {
        p2Col.style.display = 'flex';
        p3Col.style.display = 'flex';
        p4Col.style.display = 'flex';
    }

    // Find max rounds
    let maxRounds = 0;
    game.players.forEach(p => {
        if (p.history.length > maxRounds) maxRounds = p.history.length;
    });
    maxRounds = Math.max(maxRounds, 1);

    // Build round numbers
    let roundHtml = '';
    for (let r = 1; r <= maxRounds; r++) {
        const isCurrent = !scoreMatchOver
            && r === maxRounds
            && game.players[game.currentPlayer].history.length < maxRounds;
        roundHtml += `<div class="round-number${isCurrent ? ' current' : ''}">${r}</div>`;
    }
    if (!scoreMatchOver && game.players[game.currentPlayer].history.length === maxRounds) {
        roundHtml += `<div class="round-number current">${maxRounds + 1}</div>`;
    }
    roundCol.innerHTML = roundHtml;

    // Build player columns
    const buildPlayerColumn = (playerIndex, isLeft) => {
        const player = game.players[playerIndex];
        if (!player) return '';

        let html = '';
        const totalRounds = !scoreMatchOver
            && game.players[game.currentPlayer].history.length === maxRounds
            ? maxRounds + 1
            : maxRounds;

        for (let r = 0; r < totalRounds; r++) {
            const entry = player.history[r];
            const isCurrent = !scoreMatchOver
                && r === player.history.length
                && game.currentPlayer === playerIndex;
            const arrow = isCurrent && isLeft ? ' ◄' : (isCurrent && !isLeft ? '► ' : '');

            if (entry !== undefined) {
                const scoreVal = typeof entry === 'object' ? entry.score : entry;
                const isBust = typeof entry === 'object' && entry.bust;
                const isMiss = typeof entry === 'object' && entry.miss;
                // Distinct symbols: miss = ⊘ (circle-slash), bust = ✖
                let cellText = scoreVal;
                let cellClass = '';
                if (isBust) { cellText = '✖ BUST'; cellClass = ' bust'; }
                else if (isMiss) { cellText = '⊘ MISS'; cellClass = ' miss'; }
                html += `<div class="score-history-entry${cellClass}">${isLeft ? '' : arrow}${cellText}${isLeft ? arrow : ''}</div>`;
            } else if (isCurrent) {
                html += `<div class="score-history-entry current">${isLeft ? '' : arrow}--${isLeft ? arrow : ''}</div>`;
            } else {
                html += `<div class="score-history-entry"></div>`;
            }
        }
        return html;
    };

    // Assign columns based on player count
    // Layout matches header: 1 | [2] | Round | 3 | [4]
    p1Col.innerHTML = buildPlayerColumn(0, true);
    if (numPlayers === 2) {
        p3Col.innerHTML = buildPlayerColumn(1, false);
    } else if (numPlayers === 3) {
        p2Col.innerHTML = buildPlayerColumn(1, true);
        p3Col.innerHTML = buildPlayerColumn(2, false);
    } else if (numPlayers === 4) {
        p2Col.innerHTML = buildPlayerColumn(1, true);
        p3Col.innerHTML = buildPlayerColumn(2, false);
        p4Col.innerHTML = buildPlayerColumn(3, false);
    }

    // Auto-scroll all columns to show latest scores
    setTimeout(() => {
        [p1Col, p2Col, p3Col, p4Col, roundCol].forEach(col => {
            if (col && col.style.display !== 'none') {
                col.scrollTop = col.scrollHeight;
            }
        });
    }, 10);
}

// --- Checkout Suggestion ---

// A checkout count must be possible with real board segments. Misses may
// precede the final dart; a double-out must end on a double (including bull).
const checkoutSegments = [
    ...Array.from({length:20},(_,i)=>({v:3*(20-i),label:'T'+(20-i),double:false})),
    {v:50,label:'Bull',double:true},
    ...Array.from({length:20},(_,i)=>({v:2*(20-i),label:'D'+(20-i),double:true})),
    {v:25,label:'25',double:false},
    ...Array.from({length:20},(_,i)=>({v:20-i,label:'S'+(20-i),double:false})),
    {v:0,label:'Miss',double:false}
];
function checkoutOptions(score, openOut) {
    if (!Number.isInteger(score) || score < 1 || score > (openOut ? 180 : 170)) return [];
    const memo=new Map();
    function route(left, count) {
        if (left < 1 || left > 60*count) return null;
        const key=left+'/'+count;
        if (memo.has(key)) return memo.get(key);
        let result=null;
        if (count===1) {
            const hit=checkoutSegments.find(d=>d.v===left&&(openOut||d.double));
            result=hit ? [hit.label] : null;
        } else {
            for (const hit of checkoutSegments) {
                if (hit.v>=left) continue;
                const rest=route(left-hit.v,count-1);
                if (rest) {result=[hit.label,...rest];break;}
            }
        }
        memo.set(key,result); return result;
    }
    return [1,2,3].map(count=>({count,route:route(score,count)})).filter(out=>out.route);
}
function quickCheckoutOptions() {
    const player=game.players[game.currentPlayer];
    if (!player || isAdditiveScoreGame() || activeBot(game) || omniRules().needsDoubleIn ||
        game.players.some(p=>p.score===0)) return [];
    return checkoutOptions(player.score, game.finishType === 'open' || !game.finishType)
        .filter(out=>!game.game121 || out.count<=darts121Left());
}
function quickCheckoutBlocked() {
    return tournamentScoringLocked() || turnCommitLocked || !!expressionStr || !!omniDarts.length;
}
function syncCheckoutControls() {
    document.querySelectorAll('[data-quick-checkout]').forEach(btn=>{btn.disabled=quickCheckoutBlocked();});
}
function quickCheckout(score, player, count) {
    if (game.players[game.currentPlayer]!==player || player.score!==score || quickCheckoutBlocked() ||
        !quickCheckoutOptions().some(out=>out.count===count)) return;
    // The player confirms actual darts, not a simulated route. Submit through
    // the existing scoring/undo/recording/leg-win path, without a fake draft.
    submitScore({checkoutScore:score,checkoutDarts:count});
}
function updateCheckoutSuggestion() {
    const el=document.getElementById('checkoutSuggestion');
    if (!el) return;
    el.replaceChildren();
    const options=quickCheckoutOptions();
    if (!options.length) {el.style.display='none';return;}
    const player=game.players[game.currentPlayer],score=player.score;
    const hint=document.createElement('span');
    hint.textContent='Checkout '+score+': '+options[0].route.join(' ');
    const row=document.createElement('div');
    row.className='checkout-quick-row';
    row.setAttribute('aria-label','Record an actual checkout');
    for (const out of options) {
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='checkout-quick-btn';
        btn.dataset.quickCheckout=String(out.count);
        btn.textContent='Out · '+out.count+' dart'+(out.count===1?'':'s');
        btn.title='Record checkout after hitting the finish in '+out.count+' dart(s)';
        btn.addEventListener('click',()=>quickCheckout(score,player,out.count));
        row.append(btn);
    }
    el.append(hint,row);
    el.style.display='';
    syncCheckoutControls();
}

// --- Master Display Update ---

function updateX01Display() {
    expressionStr = game.x01Input?.expressionStr || '';
    omniDarts = (game.x01Input?.omniDarts || []).slice();
    remainingMode = game.x01Input?.remainingMode || false;
    const numPlayers = game.players.length;
    const displayScore = index => isSharkTankGame()
        ? Math.max(0, (game.sharkTank.strikeLimit||6) - (game.sharkTank.bites[index] || 0))
        : game.players[index].score;

    // Update scores in header
    document.getElementById('homeScore').textContent = displayScore(0);
    document.getElementById('awayScore').textContent = numPlayers >= 2 ? displayScore(1) : 0;
    if (numPlayers >= 3) document.getElementById('player3Score').textContent = displayScore(2);
    if (numPlayers >= 4) document.getElementById('player4Score').textContent = displayScore(3);

    // Hide MPR displays in X01 (not relevant)
    const mprIds = ['homeMPR', 'homeMPR2', 'awayMPR', 'awayMPR2', 'player3MPR', 'player3MPR2', 'player4MPR', 'player4MPR2'];
    mprIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    // Update round badge
    updateRoundBadge();

    // Update finish indicator
    const finishIndicator = document.getElementById('finishIndicator');
    const currentPlayer = game.players[game.currentPlayer];
    const finishType = game.finishType || 'open';

    if (isCountUpGame()) {
        const totalRounds = game.countUp.totalRounds || 8;
        const round = Math.min(game.completedRounds + 1, totalRounds);
        finishIndicator.textContent = `ROUND ${round} OF ${totalRounds} — ENTER 3-DART TOTAL`;
        finishIndicator.style.color = 'var(--color-primary-light)';
    } else if (isGotchaGame()) {
        const needed = (game.gotcha.target || 301) - currentPlayer.score;
        finishIndicator.textContent = `${needed} TO 301 — MATCH A RIVAL TO BOMB THEM`;
        finishIndicator.style.color = 'var(--color-warning)';
    } else if (isSharkTankGame()) {
        const bites = game.sharkTank.bites[game.currentPlayer] || 0;
        finishIndicator.textContent = `LEGACY ROUND ${game.sharkTank.round} — ${6 - bites} BITES LEFT — BULLS SCORE 0`;
        finishIndicator.style.color = bites >= 4 ? 'var(--color-danger)' : 'var(--color-primary-light)';
    } else if (game.game121) {
        // The dedicated large live readout replaces the old tiny text.
        finishIndicator.textContent = '';
    } else if (finishType === 'double-in-out' && currentPlayer.history.length === 0) {
        finishIndicator.textContent = 'DOUBLE IN REQUIRED';
        finishIndicator.style.color = 'var(--color-warning)';
    } else if ((finishType === 'double-out' || finishType === 'double-in-out') && currentPlayer.score <= 170) {
        // BUG FIX: was <= 40, now <= 170
        finishIndicator.textContent = 'DOUBLE OUT TO FINISH';
        finishIndicator.style.color = 'var(--color-pending)';
    } else {
        finishIndicator.textContent = '';
    }

    const screen=document.getElementById('gameScreen'), sharkActive=isEscalatingShark(game.sharkTank);
    screen.toggleAttribute('data-shark-layout',sharkActive);
    let sharkBoard=document.getElementById('sharkBoard');
    if(sharkActive&&!sharkBoard){sharkBoard=document.createElement('div');sharkBoard.id='sharkBoard';sharkBoard.className='shark-board';document.getElementById('scoreHeader').after(sharkBoard);}
    if(sharkBoard){sharkBoard.hidden=!sharkActive;if(sharkActive)sharkBoard.innerHTML=renderSharkTank(game);}
    if(sharkActive)finishIndicator.textContent='';
    else renderX01ScoreHistory();
    updateCheckoutSuggestion();
    updatePlayerHeaders();
    updateInputDisplay(false);
}

// --- Event Listener Setup ---

// Safe element event binding
function onEl(id, event, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
}

function initX01Controls() {
    // Scoring buttons use pointerdown so they fire the instant the finger
    // lands — bypasses click's scroll-disambiguation delay.
    const bindDown = (btn, fn) => {
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
    };

    // Digit buttons
    document.querySelectorAll('[data-digit]').forEach(btn => {
        bindDown(btn, () => addDigit(btn.dataset.digit));
    });

    // Operator buttons (× and +)
    document.querySelectorAll('[data-op]').forEach(btn => {
        bindDown(btn, () => addOperator(btn.dataset.op));
    });

    // Quick score buttons
    document.querySelectorAll('[data-quick]').forEach(btn => {
        bindDown(btn, () => quickScore(parseInt(btn.dataset.quick)));
    });

    // Control buttons
    const enterEl = document.getElementById('x01EnterBtn');
    if (enterEl) bindDown(enterEl, submitScore);
    const missEl = document.getElementById('x01MissBtn');
    if (missEl) bindDown(missEl, x01Miss);
    const bustEl = document.getElementById('x01BustBtn');
    if (bustEl) bindDown(bustEl, x01Bust);

    // Active-score replacement supports both natural workflows:
    //   1. Type what's LEFT, then tap the current score to replace it now.
    //   2. Tap the current score first, type what's LEFT, then press ENTER.
    // Non-active headers and additive score games are ignored.
    ['homeScore', 'awayScore', 'player3Score', 'player4Score'].forEach((id, idx) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', (e) => {
            const controls = document.getElementById('x01Controls');
            if (!controls || controls.classList.contains('hidden')) return;
            if (isAdditiveScoreGame()) return;
            if (idx !== display121ActiveSide(game)) return;
            e.preventDefault();
            if (omniTurn()) return; // detected darts are what was thrown, not what is left
            if (expressionStr.length > 0) {
                remainingMode = true;
                submitScore();
            } else {
                toggleRemainingMode();
            }
        });
    });

    // Undo/Redo (Undo also acts as Back — clears input first, then undoes last action)
    onEl('undoBtnX01', 'click', () => {
        if (undoOmniDart()) return;
        if (expressionStr.length > 0) {
            clearInput();
        } else {
            undoWithCooldown(() => {
                updateX01Display();
                updateUndoRedoButtons();
                clearInput();
            });
        }
    });

    onEl('redoBtnX01', 'click', () => {
        redoWithCooldown(() => {
            updateX01Display();
            updateUndoRedoButtons();
            clearInput();
        });
    });

    // Initialize Miss/Enter visibility
    updateMissEnterVisibility();
}

export { updateX01Display, initX01Controls, submitScore, clearInput, resetX01Input };

// Bot turns have already been simulated dart by dart under the selected rules.
export function submitBotX01(turn) {
    if (turnCommitLocked) return false;
    const player = game.players[game.currentPlayer];
    clearInput();
    if (turn.bust) x01Bust();
    else { game.currentInput = String(turn.score); submitScore(); }

    saveActiveGame();
    return true;
}
