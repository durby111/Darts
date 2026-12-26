/* ============================================
   Target Game UI Controller
   Shared front-end for Baseball + Bermuda Triangle.

   Per turn:
   - Player has up to 3 darts. Each scoring dart taps Single / Double /
     Triple. Misses just aren't recorded; CLEAR resets the in-progress
     turn. UNDO removes the last hit; if no in-progress hits, UNDO
     rolls back the previous turn via the state.js snapshot stack.
   - END TURN commits the score for the active player.

   On Bermuda's Doubles/Triples rings, hits open a number picker modal
   so the player records the actual face value (single dart still counts
   for one hit in the 3-dart budget).
   ============================================ */

import { game, saveGameState, undoLastAction, saveActiveGame } from './state.js';
import { tallyVisit } from './identity/ledger.mjs';
import { updatePlayerHeaders, updateRoundBadge, showModal, hideModal } from './ui.js';
import { currentThrower, advanceRotation } from './teams.js';
import {
    currentTarget as bbTarget,
    describeHitButtons as bbButtons,
    commitTurn as bbCommit
} from './baseball.js';
import {
    currentTarget as bmTarget,
    describeHitButtons as bmButtons,
    commitTurn as bmCommit
} from './bermuda.js';
import {
    currentTarget as golfTarget,
    describeHitButtons as golfButtons,
    pointsForHit as golfPoints,
    missPenalty as golfMissPenalty,
    commitTurn as golfCommit
} from './golf.js';
import {
    currentTarget as shTarget,
    describeHitButtons as shButtons,
    pointsForHit as shPoints,
    commitTurn as shCommit
} from './shanghai.js';
import {
    currentTarget as hammerTarget,
    describeHitButtons as hammerButtons,
    pointsForHit as hammerPoints,
    turnScore as hammerTurnScore,
    commitTurn as hammerCommit
} from './hammer.js';
import {
    currentTarget as robinTarget,
    describeHitButtons as robinButtons,
    pointsForHit as robinPoints,
    commitTurn as robinCommit
} from './robinhood.js';

import { boardSvg } from './board.js';

function hammerDartTile(hit, i, count, hammer) {
    const weight = (hammer.round === 8 || hammer.tiebreaker ? [1, 3, 5] : [1, 2, 3])[i];
    const miss = hit?.kind === 'miss';
    const label = miss ? 'MISS' : `×${weight}`;
    const face = Number(hit?.points || 0) / ({single:1,double:2,triple:3}[hit?.kind] || 1);
    const detail = !hit ? '' : miss ? '0 pts' : `${face===25?(hit.kind==='double'?'Bull 50':'Bull 25'):hit.kind[0].toUpperCase()+face} · ${hit.points * weight} pts`;
    const cls = hit ? (miss ? 'used miss' : 'used') : (i === count ? 'empty next' : 'empty');
    return {label, detail, cls, aria:`Dart ${i+1}: ${label}${detail ? ', '+detail : i === count ? ', next to throw' : ', waiting'}`};
}

const DARTS_PER_TURN = 3;

let onChange = null;
let turnHits = [];            // [{ kind, points }]

function isBaseball() { return game.type === 'baseball' && !!game.baseball; }
function isBermuda() { return game.type === 'bermuda' && !!game.bermuda; }
function isGolf() { return game.type === 'golf' && !!game.golf; }
function isShanghai() { return game.type === 'shanghai' && !!game.shanghai; }
function isHammer() {
    return (game.type === 'hammer' || game.type === 'teamhammer') && !!game.hammer;
}
function isRobinHood() { return game.type === 'robinhood' && !!game.robinHood; }

function currentTarget() {
    if (isBaseball()) return bbTarget();
    if (isBermuda()) return bmTarget();
    if (isGolf()) return golfTarget();
    if (isShanghai()) return shTarget();
    if (isHammer()) return hammerTarget();
    if (isRobinHood()) return robinTarget();
    return null;
}

function describeButtons() {
    if (isBaseball()) return bbButtons();
    if (isBermuda()) return bmButtons();
    if (isGolf()) return golfButtons();
    if (isShanghai()) return shButtons();
    if (isHammer()) return hammerButtons();
    if (isRobinHood()) return robinButtons();
    return { single: 'Single', double: 'Double', triple: 'Triple', tripleEnabled: true };
}

function pointsForBaseball(kind) {
    return kind === 'triple' ? 3 : kind === 'double' ? 2 : 1;
}

function pointsForBermudaNumber(target, kind, faceValue) {
    if (!target) return 0;
    if (target.kind === 'ring') {
        const mult = target.value === 'D' ? 2 : 3;
        return mult * faceValue;
    }
    if (target.kind === 'number') {
        if (kind === 'triple') return target.value * 3;
        if (kind === 'double') return target.value * 2;
        return target.value;
    }
    if (target.kind === 'bull') {
        if (target.value === 25) return kind === 'double' ? 50 : 25;
        if (target.value === 'BULL') return 50;
    }
    return 0;
}

function turnTotal() {
    const hitSum = turnHits.reduce((sum, h) => sum + h.points, 0);
    if (isHammer()) return hammerTurnScore(turnHits);
    if (isGolf()) {
        // Unhit dart slots count as misses in golf — fold them into the
        // displayed and committed total so the player sees the full
        // stroke cost (or stableford yield) before tapping END TURN.
        const misses = DARTS_PER_TURN - turnHits.length;
        return hitSum + misses * golfMissPenalty();
    }
    return hitSum;
}

function clearTurn() {
    turnHits = [];
}

function dartsUsed() { return turnHits.length; }

function recordHit(kind, points) {
    if (dartsUsed() >= DARTS_PER_TURN) return;
    turnHits.push({ kind, points });
    refresh();
}

function applyHit(kind) {
    if (dartsUsed() >= DARTS_PER_TURN) return;
    const buttons = describeButtons();
    if (kind === 'miss') {
        if (isHammer() && buttons.missEnabled) recordHit('miss', 0);
        return;
    }
    if (kind === 'triple' && buttons.tripleEnabled === false) return;
    if (kind === 'double' && buttons.doubleEnabled === false) return;

    if (isBermuda()) {
        const t = currentTarget();
        if (t && t.kind === 'ring') {
            // Open face-value picker. Multiplier is implicit (D=×2, T=×3).
            openBermudaFacePicker(t);
            return;
        }
        const points = pointsForBermudaNumber(t, kind, t && t.kind === 'number' ? t.value : 0);
        recordHit(kind, points);
        return;
    }

    if (isBaseball()) {
        recordHit(kind, pointsForBaseball(kind));
        return;
    }

    if (isGolf()) {
        recordHit(kind, golfPoints(kind));
        return;
    }

    if (isShanghai()) {
        recordHit(kind, shPoints(kind));
        return;
    }

    if (isHammer()) {
        recordHit(kind, hammerPoints(kind));
        return;
    }

    if (isRobinHood()) {
        recordHit(kind, robinPoints(kind));
    }
}

/** One detected dart. A miss uses up a dart, which hand entry leaves implied. */
export function omniTargetDart({ n, m }) {
    const target = currentTarget();
    if (!target || dartsUsed() >= DARTS_PER_TURN) return;
    const miss = () => recordHit('miss', isGolf() ? golfMissPenalty() : 0);
    if (!n) return miss();
    if (target.kind === 'ring') {
        const ring = target.value === 'D' ? 2 : 3;
        return m === ring ? recordHit(ring === 2 ? 'double' : 'triple', n * m) : miss();
    }
    if (target.value === 'BULL') return n === 25 && m === 2 ? applyHit('single') : miss();
    const wanted = target.value === 'Bull' ? 25 : Number(target.value);
    return n === wanted ? applyHit(['single', 'double', 'triple'][m - 1]) : miss();
}

export function omniTargetCount() { return turnHits.length; }
export function omniTargetMissed() { return turnHits.at(-1)?.kind === 'miss'; }

function undoBtnAction() {
    if (turnHits.length > 0) {
        turnHits.pop();
        refresh();
        return;
    }
    // No in-turn hits — try rolling back the previous committed turn.
    undoLastAction(() => {
        refresh();
    });
}

export function endTurn() {
    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));
    saveGameState();   // snapshot for cross-turn UNDO
    tallyVisit(game, {});
    const total = turnTotal();
    const anyHit = turnHits.some(hit => hit.kind !== 'miss');
    const hits = turnHits.slice();
    const throwingSide = game.currentPlayer;
    const thrower = game.teamMode ? currentThrower(throwingSide) : null;
    let result = { matchOver: false };
    if (isBaseball()) {
        result = bbCommit(total);
    } else if (isBermuda()) {
        result = bmCommit(total, anyHit);
    } else if (isGolf()) {
        result = golfCommit(total);
    } else if (isShanghai()) {
        result = shCommit(total, hits);
    } else if (isHammer()) {
        result = hammerCommit(total, hits);
    } else if (isRobinHood()) {
        result = robinCommit(total, hits);
    }

    // All target engines share team semantics: one human throws a full turn,
    // then that side's member rotation advances. Stamp the actual thrower on
    // the engine's just-created history entry for future per-player stats.
    if (thrower) {
        const history = game.players[throwingSide]?.history;
        const entry = history?.[history.length - 1];
        if (entry && typeof entry === 'object') entry.thrower = thrower.name;
        advanceRotation(throwingSide);
    }
    clearTurn();
    saveActiveGame();
    if (result.matchOver) return;
    if (onChange) onChange();
}

// --- Bermuda face-value picker ---

let pendingFaceTarget = null;

function openBermudaFacePicker(target) {
    pendingFaceTarget = target;
    const grid = document.getElementById('bermudaFacePickerGrid');
    if (grid) {
        const numbers = [];
        for (let i = 1; i <= 20; i++) numbers.push(i);
        grid.innerHTML = numbers.map(n => `<button data-face="${n}">${n}</button>`).join('');
    }
    const title = document.getElementById('bermudaFacePickerTitle');
    if (title) {
        title.textContent = target.value === 'D'
            ? 'Pick the number you doubled'
            : 'Pick the number you tripled';
    }
    showModal('bermudaFacePickerModal');
}

function chooseFaceValue(face) {
    if (!pendingFaceTarget) {
        hideModal('bermudaFacePickerModal');
        return;
    }
    const points = pointsForBermudaNumber(pendingFaceTarget, 'single', face);
    const kindLabel = pendingFaceTarget.value === 'D' ? 'double' : 'triple';
    recordHit(kindLabel, points);
    pendingFaceTarget = null;
    hideModal('bermudaFacePickerModal');
}

// --- Init / refresh ---

export function initTargetGameControls(updateDisplay) {
    onChange = updateDisplay;
    document.querySelectorAll('[data-hit]').forEach(btn => {
        btn.addEventListener('pointerdown', e => {
            e.preventDefault();
            applyHit(btn.dataset.hit);
        });
    });
    const undoBtn = document.getElementById('targetUndoBtn');
    if (undoBtn) undoBtn.addEventListener('pointerdown', e => { e.preventDefault(); undoBtnAction(); });
    const clearBtn = document.getElementById('targetClearBtn');
    if (clearBtn) clearBtn.addEventListener('pointerdown', e => { e.preventDefault(); clearTurn(); refresh(); });
    const endBtn = document.getElementById('targetEndTurnBtn');
    if (endBtn) endBtn.addEventListener('pointerdown', e => { e.preventDefault(); endTurn(); });

    // Bermuda face picker
    const grid = document.getElementById('bermudaFacePickerGrid');
    if (grid) {
        grid.addEventListener('click', e => {
            const btn = e.target.closest('[data-face]');
            if (!btn) return;
            chooseFaceValue(parseInt(btn.dataset.face, 10));
        });
    }
    const cancelFace = document.getElementById('bermudaFacePickerCancelBtn');
    if (cancelFace) cancelFace.addEventListener('click', () => {
        pendingFaceTarget = null;
        hideModal('bermudaFacePickerModal');
    });
}

// Light the bed this turn is played on.
function drawBoard(target) {
    const host = document.getElementById('targetBoard');
    if (!host) return;
    const value = target?.value;
    const n = Number(value);
    const every = Array.from({ length: 20 }, (_, i) => i + 1);
    const lit = value === 'D' ? { numbers: every, ring: 'D' }
        : value === 'T' ? { numbers: every, ring: 'T' }
        : value === 'BULL' ? { bull: 'inner' }
        : n === 25 || /bull/i.test(String(value)) ? { bull: true }
        : n >= 1 && n <= 20 ? { numbers: [n] }
        : { numbers: every, bull: true };
    const key = JSON.stringify(lit);
    if (host.dataset.key === key) return;
    host.dataset.key = key;
    host.innerHTML = boardSvg(lit);
}

function drawDarts() {
    const host = document.getElementById('targetDarts');
    if (!host) return;
    host.classList.toggle('hammer-readout', isHammer());
    host.innerHTML = Array.from({ length: DARTS_PER_TURN }, (_, i) => {
        const hit = turnHits[i];
        if (isHammer()) {
            const display = hammerDartTile(hit, i, turnHits.length, game.hammer);
            return `<i class="${display.cls}" aria-label="${display.aria}"><span class="hammer-primary">${display.label}</span>${display.detail ? `<small>${display.detail}</small>` : ''}</i>`;
        }
        const text = !hit ? '' : hit.kind === 'miss' ? '–' : hit.kind === 'triple' ? 'T' : hit.kind === 'double' ? 'D' : 'S';
        return `<i class="${hit ? 'used' : ''}">${text}</i>`;
    }).join('');
    host.setAttribute('aria-label', `${turnHits.length} of ${DARTS_PER_TURN} darts entered`);
}

function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

function setLabel(id, text, enabled) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.style.display = text === '—' ? 'none' : ''; // this stage has no such bed
    el.disabled = enabled === false;
}

function refresh() {
    document.getElementById('targetGameMain')?.classList.toggle('golf-target-layout', isGolf());
    const target = currentTarget();
    const buttons = describeButtons();
    drawBoard(target);
    drawDarts();
    document.getElementById('targetGameMain')?.classList.toggle('hammer-target', isHammer());
    setText('targetStage', isHammer() ? (game.hammer.tiebreaker ? 'Tiebreak' : `Round ${game.hammer.round}`) : (!target ? '' : isBermuda() ? `Target ${game.bermuda.targetIndex + 1}` : isHammer() || isRobinHood() ? target.label : target.label.split(' ')[0]));
    setText('targetValue', target ? String(target.value).replace(/^BULL$/, 'Bull').replace(/^D$/, 'Doubles').replace(/^T$/, 'Triples') : '');
    const value = document.getElementById('targetValue');
    if (value) value.dataset.size = value.textContent.length > 4 ? 'long' : 'short';

    const hint = document.getElementById('targetHint');
    if (hint) {
        hint.hidden = isHammer();
        if (isBaseball()) {
            const ctxLine = target && target.value === 'Bull'
                ? 'Seventh-inning stretch: hit the bull. Outer is 1 run, inner is 2.'
                : 'Single 1 run, double 2, triple 3.';
            hint.textContent = ctxLine;
        } else if (isBermuda()) {
            let ctxLine = '';
            if (target && target.kind === 'ring') {
                ctxLine = target.value === 'D'
                    ? 'Doubles ring. Tap the button for each dart that lands in one, then pick its number.'
                    : 'Triples ring. Tap the button for each dart that lands in one, then pick its number.';
            } else if (target && target.kind === 'bull') {
                ctxLine = 'Outer bull 25, inner 50. Miss all 3 and your score halves.';
            } else if (target && target.kind === 'number') {
                ctxLine = `Hit ${target.label}. Single ${target.value}, double ${target.value * 2}, triple ${target.value * 3}.`;
            }
            hint.textContent = ctxLine;
        } else if (isGolf()) {
            const stableford = game.golf && game.golf.variant === 'stableford';
            const ctxLine = stableford
                ? `Triple 4 points, double 3, single 1, miss 0. Highest wins.`
                : `Triple 1 stroke, double 2, single 3, miss 5. Lowest wins.`;
            hint.textContent = ctxLine;
        } else if (isShanghai()) {
            const n = target ? target.value : '—';
            hint.textContent = `Hit a single, double and triple this turn and you win on the spot.`;
        } else if (isHammer()) {
            hint.textContent = '';
        } else if (isRobinHood()) {
            hint.textContent = `Bulls only. Outer 100, inner 200. Highest after 10 rounds wins.`;
        }
    }

    const noDartsLeft = dartsUsed() >= DARTS_PER_TURN;
    setLabel('hitSingleBtn', buttons.single, buttons.singleEnabled !== false && !noDartsLeft);
    setLabel('hitDoubleBtn', buttons.double, buttons.doubleEnabled !== false && !noDartsLeft);
    setLabel('hitTripleBtn', buttons.triple, buttons.tripleEnabled !== false && !noDartsLeft);

    const missDartBtn = document.getElementById('targetMissDartBtn');
    const hitGrid = document.querySelector('.target-hit-buttons');
    const showMiss = buttons.missEnabled === true;
    if (missDartBtn) {
        missDartBtn.textContent = buttons.miss || 'Miss Dart';
        missDartBtn.style.display = showMiss ? '' : 'none';
        missDartBtn.disabled = !showMiss || noDartsLeft;
    }
    if (hitGrid) hitGrid.classList.toggle('has-miss', showMiss);

    setText('targetTurnScore', String(turnTotal()));

    const undoBtn = document.getElementById('targetUndoBtn');
    if (undoBtn) {
        const canCrossTurnUndo = turnHits.length === 0 && game.undoHistory && game.undoHistory.length > 0;
        undoBtn.disabled = !turnHits.length && !canCrossTurnUndo;
    }

    updatePlayerHeaders();
    updateRoundBadge();

    const numPlayers = game.players.length;
    setText('homeScore', String(game.players[0].score));
    if (numPlayers >= 2) setText('awayScore', String(game.players[1].score));
    if (numPlayers >= 3) setText('player3Score', String(game.players[2].score));
    if (numPlayers >= 4) setText('player4Score', String(game.players[3].score));
}

export function updateTargetGameDisplay() {
    clearTurn();          // entering a fresh turn — wipe any stale local state
    refresh();
}
