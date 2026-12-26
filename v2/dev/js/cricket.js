import { celebrateTurn, celebrateHighlight } from './score-celebrations.mjs';
import { activeBot, recordPracticeTurn } from './botblake-engine.js';
/* ============================================
   Cricket Module
   Standard Cricket, Spanish Cricket, Minnesota Cricket
   ============================================ */

import { game, recordingSession, createCricketTargetState, saveGameState, saveActiveGame, undoWithCooldown } from './state.js';
import { getMarkSymbol, updateUndoRedoButtons, updatePlayerHeaders, updateRoundBadge, showWinner, showModal, hideModal } from './ui.js';
import { currentThrower, advanceRotation } from './teams.js';
import { recordTurn, tournamentScoringLocked, pendingDartCount } from './scoring-records.js';

function activeThrowerName() {
    if (!game.teamMode) return null;
    const t = currentThrower(game.currentPlayer);
    return t ? t.name : null;
}

function finished(index) { return !!game.minnesotaPlaces?.order.includes(index); }
function nextActivePlayer() {
    for (let step = 1; step <= game.players.length; step++) {
        const index = (game.currentPlayer + step) % game.players.length;
        if (!finished(index)) return index;
    }
    return game.currentPlayer;
}

// A remaining player may already be closed when a higher/lower scoring
// finisher leaves the contest. Resolve that earned place on their next turn.
function settlePlaces() {
    const places = game.minnesotaPlaces;
    while (places?.phase === 'playing') {
        const player = game.players[game.currentPlayer];
        if (!game.cricketTargets.every(t => player.cricketData[t].closed) || !hasWinningScore(player)) break;
        if (!places.order.includes(game.currentPlayer)) places.order.push(game.currentPlayer);
        const remaining = game.players.map((_, i) => i).filter(i => !finished(i));
        if (remaining.length === 1) {
            places.order.push(remaining[0]); places.phase = 'complete';
        } else {
            game.currentPlayer = nextActivePlayer();
            game.players[game.currentPlayer].lastTurnMarks = null;
        }
    }
}

function placementText() {
    return game.minnesotaPlaces.order.map((index, i) => `${i + 1}${['st', 'nd', 'rd', 'th'][i]}: ${game.players[index].name}`).join(' · ');
}

function renderPlaces() {
    let panel = document.getElementById('minnesotaPlacesPanel');
    if (!panel && !game.minnesotaPlaces) return;
    if (!panel) {
        panel = document.createElement('section'); panel.id = 'minnesotaPlacesPanel'; panel.style.overflowWrap = 'anywhere';
        document.querySelector('#winnerModal .modal-content').append(panel);
    }
    panel.replaceChildren(); panel.hidden = !game.minnesotaPlaces;
    const primaryUndo = document.getElementById('winnerCancelBtn');
    if (game.minnesotaPlaces?.locked) {
        primaryUndo.style.display = 'none'; primaryUndo.dataset.placementHidden = '1';
    } else if (primaryUndo.dataset.placementHidden) {
        primaryUndo.style.display = ''; delete primaryUndo.dataset.placementHidden;
    }
    if (!game.minnesotaPlaces) return;
    const places = game.minnesotaPlaces;
    const summary = document.createElement('p'); summary.textContent = placementText();
    panel.append(summary);
    if (places.phase === 'offered') {
        const button = document.createElement('button'); button.id = 'playForPlacesBtn';
        button.textContent = 'Play for places'; button.className = 'btn btn--lg btn--primary';
        button.addEventListener('click', () => {
            if (game.minnesotaPlaces?.phase !== 'offered') return;
            places.phase = 'playing'; places.locked = true;
            // Starting the optional continuation establishes an immutable first-place boundary.
            game.undoHistory = []; game.redoHistory = [];
            game.currentPlayer = nextActivePlayer();
            game.players[game.currentPlayer].lastTurnMarks = null;
            settlePlaces(); saveActiveGame(); hideModal('winnerModal'); clearCooldown(); updateCricketDisplay();
        });
        const note = document.createElement('p');
        note.textContent = 'Continue for second and third. First place stays fixed. Placement turns are saved on this device separately from the primary result.';
        panel.append(note, button);
    }
    if (places.phase !== 'playing') {
        document.getElementById('winnerName').textContent = game.players[places.order[0]].name;
        if (places.locked) {
            document.getElementById('blakeoutMessage').style.display = 'none';
            const undo = document.createElement('button'); undo.id = 'undoPlaceBtn';
            undo.textContent = 'Undo last placement'; undo.className = 'btn btn--lg btn--neutral';
            undo.disabled = game.undoHistory.length === 0;
            undo.addEventListener('click', () => undoWithCooldown(() => { hideModal('winnerModal'); updateCricketDisplay(); }));
            panel.append(undo);
        }
        showModal('winnerModal');
    } else hideModal('winnerModal');
}

function isCutThroat() { return game.type === 'cutthroat' || (game.type === 'minnesota' && game.minnesotaCutthroat === true); }
function hasWinningScore(player) {
    if (isCutThroat() && game.players.length < 2) return false;
    return game.players.every((p, i) => finished(i) || !game.cricketPoints || (isCutThroat() ? player.score <= p.score : player.score >= p.score));
}
function penalizeOpenOpponents(target, points, apply) {
    game.players.forEach((opponent, index) => {
        if (index !== game.currentPlayer && !finished(index) && !opponent.cricketData[target].closed) apply(index, points);
    });
}
function isQuickie() { return game.type === 'quickie'; }
function isWildcard() { return game.type === 'wildcard'; }

// --- Internal Helpers ---

// Cooldown for MISS/ENTER buttons — cleared when a new dart is added
let cooldownTimer = null;
let controlsInitialized = false;

function startCooldown() {
    const enterBtn = document.getElementById('enterBtn');
    const missBtn = document.getElementById('missBtn');
    if (enterBtn) enterBtn.disabled = true;
    if (missBtn) missBtn.disabled = true;
    cooldownTimer = setTimeout(() => clearCooldown(), 1000);
}

function clearCooldown() {
    if (cooldownTimer) { clearTimeout(cooldownTimer); cooldownTimer = null; }
    const enterBtn = document.getElementById('enterBtn');
    const missBtn = document.getElementById('missBtn');
    if (enterBtn) enterBtn.disabled = false;
    if (missBtn) missBtn.disabled = false;
}

// Count only marks that actually close a target or earn points. Keep each
// physical dart in the draft so Omni counts all three and Minnesota can still
// recognize the Bed, even when its individual numbers are shut.
function pendingCricketCredits() {
    const player = game.players[game.currentPlayer];
    const local = Object.fromEntries(game.cricketTargets.map(t => [t, player.cricketData[t].marks]));
    return game.pendingDarts.map(dart => {
        const target = dart.target;
        if (target === 'MISS' || !Object.hasOwn(local, target)) return 0;
        const before = local[target], max = player.cricketData[target].maxMarks;
        const special = dart.specialScore !== undefined;
        const hits = special ? 1 : dart.multiplier;
        const gained = Math.min(hits, Math.max(0, max - before));
        local[target] = Math.min(max, before + hits);
        const opponentOpen = game.players.some((p, i) => i !== game.currentPlayer && !finished(i) && !p.cricketData[target].closed);
        if (special) {
            const scores = dart.specialScore > 0 && (isCutThroat() ? opponentOpen : !recordingSession() || (game.cricketPoints && opponentOpen));
            return gained || (scores ? 1 : 0);
        }
        const value = target === 'Bull' ? 25 : Number(target);
        return gained + (game.cricketPoints && opponentOpen && value > 0 ? hits - gained : 0);
    });
}

function calculatePendingScoreDeltas() {
    const player = game.players[game.currentPlayer];
    const deltas = game.players.map(() => 0);

    // Track marks locally without mutating game state
    const localMarks = {};
    game.cricketTargets.forEach(t => {
        localMarks[t] = player.cricketData[t].marks;
    });

    for (const dart of game.pendingDarts) {
        if (dart.target === 'MISS') continue;
        const target = dart.target;
        const multiplier = dart.multiplier;
        const maxMarks = player.cricketData[target].maxMarks;

        if (dart.specialScore !== undefined) {
            if (isCutThroat()) penalizeOpenOpponents(target, dart.specialScore, (i, points) => { deltas[i] += points; });
            else deltas[game.currentPlayer] += dart.specialScore;
            localMarks[target] = Math.min(localMarks[target] + 1, maxMarks);
            continue;
        }

        const marksBefore = localMarks[target];
        const newMarks = marksBefore + multiplier;
        localMarks[target] = Math.min(newMarks, maxMarks);

        if (game.cricketPoints) {
            const excessBefore = Math.max(0, marksBefore - maxMarks);
            const excessAfter = Math.max(0, newMarks - maxMarks);
            const pointMarks = excessAfter - excessBefore;

            if (pointMarks > 0) {
                const numVal = parseInt(target);
                const pointValue = target === 'Bull' ? 25 : (isNaN(numVal) ? 0 : numVal);
                if (isCutThroat()) {
                    game.players.forEach((opponent, index) => {
                        if (index !== game.currentPlayer && !finished(index) && !opponent.cricketData[target].closed) {
                            deltas[index] += pointMarks * pointValue;
                        }
                    });
                } else {
                    const anyOpponentOpen = game.players.some((opponent, index) =>
                        index !== game.currentPlayer && !finished(index) && !opponent.cricketData[target].closed);
                    if (anyOpponentOpen) {
                        deltas[game.currentPlayer] += pointMarks * pointValue;
                    }
                }
            }
        }
    }

    return deltas;
}

function updateCricketGrid() {
    const grid = document.getElementById('cricketGrid');
    const numPlayers = game.players.length;
    const isSpanish = game.type === 'spanish' || game.type === 'bullshit';
    const isMinnesota = game.type === 'minnesota';
    const isCompact = isSpanish || isMinnesota;
    const specialTargets = ['Triples', 'Doubles', 'Bed'];

    let html = '';
    const credits = pendingCricketCredits();

    // Display Brisket numbers high-to-low, with Bull last. Saved target order
    // and target-keyed scoring data remain untouched for existing games.
    const displayTargets = game.type === 'brisket'
        ? [...game.cricketTargets.filter(t => t !== 'Bull')].sort((a, b) => Number(b) - Number(a))
            .concat(game.cricketTargets.includes('Bull') ? ['Bull'] : [])
        : game.cricketTargets;
    displayTargets.forEach((target, targetIndex) => {
        const isSpecial = specialTargets.includes(target);

        // Check if all players have closed this target
        const allClosed = game.players.every(p => p.cricketData[target].closed);

        // Build buttons
        let buttonsHtml = '';
        const compactBtnClass = isCompact ? (isMinnesota ? ' minnesota' : ' spanish') : '';
        if (isSpecial) {
            const btnLabel = target === 'Triples' ? 'T' : target === 'Doubles' ? 'D' : 'BED';
            // Add invisible spacers so special rows match the D/num/T 3-button layout
            buttonsHtml = `<span class="cricket-dt-btn${compactBtnClass} fake-spacer" aria-hidden="true"></span>`;
            buttonsHtml += `<button class="cricket-num-btn${compactBtnClass}${allClosed ? ' dimmed' : ''}" data-target="${target}" data-multiplier="1">${btnLabel}</button>`;
            buttonsHtml += `<span class="cricket-dt-btn${compactBtnClass} fake-spacer" aria-hidden="true"></span>`;
        } else {
            const displayNum = target === 'Bull' ? 'B' : target;
            buttonsHtml = `<button class="cricket-dt-btn${compactBtnClass}${allClosed ? ' dimmed' : ''}" data-target="${target}" data-multiplier="2">D</button>`;
            buttonsHtml += `<button class="cricket-num-btn${compactBtnClass}${allClosed ? ' dimmed' : ''}" data-target="${target}" data-multiplier="1">${displayNum}</button>`;
            if (target !== 'Bull') {
                buttonsHtml += `<button class="cricket-dt-btn${compactBtnClass}${allClosed ? ' dimmed' : ''}" data-target="${target}" data-multiplier="3">T</button>`;
            } else {
                buttonsHtml += `<span class="cricket-dt-btn${compactBtnClass} fake-spacer" aria-hidden="true"></span>`;
            }
        }

        // Build player mark cells
        const playerCells = [];
        for (let i = 0; i < numPlayers; i++) {
            const p = game.players[i];
            const cricketData = p.cricketData[target];
            const marks = cricketData.marks;
            const closedInOneTurn = cricketData.closedInOneTurn;
            const marksBeforeClose = cricketData.marksBeforeClose || 0;

            let cellHtml;

            if (i === game.currentPlayer) {
                // Calculate pending marks for this target
                const pendingMarks = game.pendingDarts.reduce((sum, dart, i) =>
                    sum + (dart.target === target ? credits[i] : 0), 0);
                // Show marks with pending in green using getMarkSymbol's pending feature
                cellHtml = getMarkSymbol(marks, pendingMarks, closedInOneTurn, isCompact, target, cricketData.showBoobie, i, marksBeforeClose);
                if (pendingMarks > 0) {
                    cellHtml += `<span class="last-turn-indicator pending-indicator">+${pendingMarks}</span>`;
                }
            } else {
                cellHtml = getMarkSymbol(marks, 0, closedInOneTurn, isCompact, target, cricketData.showBoobie, i, marksBeforeClose);

                // Grey previous turn indicators
                if (p.lastTurnMarks && p.lastTurnMarks[target] !== undefined) {
                    if (targetIndex === 0 && p.lastTurnMarks['MISS'] !== undefined) {
                        cellHtml += `<span class="last-turn-indicator prev-turn-indicator">MISS</span>`;
                    } else if (p.lastTurnMarks[target] > 0) {
                        cellHtml += `<span class="last-turn-indicator prev-turn-indicator">+${p.lastTurnMarks[target]}</span>`;
                    }
                } else if (targetIndex === 0 && p.lastTurnMarks && p.lastTurnMarks['MISS'] !== undefined) {
                    cellHtml += `<span class="last-turn-indicator prev-turn-indicator">MISS</span>`;
                }
            }

            const activeClass = i === game.currentPlayer ? ' active' : '';
            playerCells.push(`<div class="cricket-cell${activeClass}">${cellHtml}</div>`);
        }

        // Layout class
        let rowClass = 'cricket-row';
        if (numPlayers === 1) rowClass += ' one-player';
        else if (numPlayers === 2) rowClass += ' two-player';
        else if (numPlayers === 3) rowClass += ' three-player';
        else if (numPlayers === 4) rowClass += ' four-player';
        if (isSpanish) rowClass += ' spanish';
        if (isMinnesota) rowClass += ' minnesota';

        // Build row based on player count
        if (numPlayers === 1) {
            html += `<div class="${rowClass}">`;
            html += playerCells[0];
            html += `<div class="cricket-buttons">${buttonsHtml}</div>`;
            html += `<div class="cricket-cell"></div>`;
            html += `</div>`;
        } else if (numPlayers === 2) {
            html += `<div class="${rowClass}">`;
            html += playerCells[0];
            html += `<div class="cricket-buttons">${buttonsHtml}</div>`;
            html += playerCells[1];
            html += `</div>`;
        } else if (numPlayers === 3) {
            // Layout: P1 | P2 | Buttons | P3 (matches header: 1 | 2 | center | 3)
            html += `<div class="${rowClass}">`;
            html += playerCells[0];
            html += playerCells[1];
            html += `<div class="buttons-container"><div class="cricket-buttons">${buttonsHtml}</div></div>`;
            html += playerCells[2];
            html += `</div>`;
        } else if (numPlayers === 4) {
            html += `<div class="${rowClass}">`;
            html += playerCells[0];
            html += playerCells[1];
            html += `<div class="buttons-container"><div class="cricket-buttons">${buttonsHtml}</div></div>`;
            html += playerCells[2];
            html += playerCells[3];
            html += `</div>`;
        }
    });

    grid.innerHTML = html;
}

function updateScoreDiffIndicator() {
    const player = game.players[game.currentPlayer];
    const pendingDeltas = calculatePendingScoreDeltas();
    if (isCutThroat()) {
        const pointsGiven = pendingDeltas.reduce((sum, delta, index) =>
            sum + (index === game.currentPlayer ? 0 : delta), 0);
        const indicator = document.getElementById('scoreDiffIndicator');
        if (indicator) {
            indicator.textContent = pointsGiven ? `+${pointsGiven} to opponents` : '';
            indicator.style.color = 'var(--color-warning)';
        }
        return;
    }
    const pendingScore = pendingDeltas[game.currentPlayer];
    const currentScore = player.score + pendingScore;

    let maxOpponentScore = 0;
    game.players.forEach((p, i) => {
        if (i !== game.currentPlayer && p.score > maxOpponentScore) {
            maxOpponentScore = p.score;
        }
    });

    const diff = currentScore - maxOpponentScore;
    const indicator = document.getElementById('scoreDiffIndicator');
    if (!indicator) return;

    if (diff === 0) {
        indicator.textContent = '';
        return;
    }

    // Check if only Bull is open
    const openTargets = game.cricketTargets.filter(t => {
        return !game.players.every(p => p.cricketData[t].closed);
    });

    if (openTargets.length === 1 && openTargets[0] === 'Bull' && diff !== 0) {
        const bullsNeeded = Math.ceil(Math.abs(diff) / 25);
        if (diff < 0) {
            indicator.textContent = `${diff} (${bullsNeeded} bull${bullsNeeded !== 1 ? 's' : ''} needed to win)`;
            indicator.style.color = '#ff6666';
        } else {
            indicator.textContent = `+${diff}`;
            indicator.style.color = 'green';
        }
    } else if (diff > 0) {
        indicator.textContent = `+${diff}`;
        indicator.style.color = 'green';
    } else {
        indicator.textContent = `${diff}`;
        indicator.style.color = '#ff6666';
    }
}

function updatePending() {
    const pendingText = document.getElementById('pendingText');
    const enterBtn = document.getElementById('enterBtn');
    const missBtn = document.getElementById('missBtn');
    const hasPending = game.pendingDarts.length > 0;

    // Swap MISS/ENTER — only one visible at a time
    if (missBtn) missBtn.style.display = hasPending ? 'none' : '';
    if (enterBtn) enterBtn.style.display = hasPending ? '' : 'none';

    if (!hasPending) {
        if (pendingText) pendingText.textContent = '';
        if (game.cricketPoints) updateScoreDiffIndicator();
        return;
    }

    const parts = game.pendingDarts.map(dart => {
        if (dart.specialScore !== undefined) {
            return dart.target;
        }
        const prefix = dart.multiplier === 3 ? 'T' : dart.multiplier === 2 ? 'D' : '';
        const label = dart.target === 'Bull' ? 'B' : dart.target;
        return prefix + label;
    });

    // Physical hits remain listed, but only useful marks count toward the total.
    const totalMarks = pendingCricketCredits().reduce((sum, marks) => sum + marks, 0);

    if (pendingText) {
        pendingText.textContent =
            `${parts.join(' \u2022 ')} \u2014 ${totalMarks} mark${totalMarks !== 1 ? 's' : ''}`;
    }

    if (game.cricketPoints) updateScoreDiffIndicator();
}

function rerollWildcardTargets() {
    if (!isWildcard()) return;
    const currentNumbers = game.cricketTargets.filter(target => target !== 'Bull');
    const changing = currentNumbers.filter(target =>
        !game.players.some(player => player.cricketData[target].marks > 0));
    if (!changing.length) return;

    // Exclude every current value, not only locked ones. This guarantees
    // each still-wild row visibly changes while leaving eight candidates
    // available for at most six replacements.
    const blocked = new Set(currentNumbers.map(Number));
    const pool = [];
    for (let value = 7; value <= 20; value++) {
        if (!blocked.has(value)) pool.push(value);
    }
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const replacements = new Map();
    changing.forEach((oldTarget, index) => {
        replacements.set(oldTarget, String(pool[index]));
    });

    game.players.forEach(player => {
        replacements.forEach((newTarget, oldTarget) => {
            delete player.cricketData[oldTarget];
            player.cricketData[newTarget] = createCricketTargetState();
        });
    });
    game.cricketTargets = game.cricketTargets.map(target => replacements.get(target) || target);
}

function cricketBoardMarks(player) {
    return game.cricketTargets.reduce((total, target) =>
        total + Math.min(player.cricketData[target].marks, 3), 0);
}

function finishQuickieAtLimit() {
    if (!isQuickie() || game.completedRounds < 10) return false;
    const mostMarks = Math.max(...game.players.map(cricketBoardMarks));
    let leaders = game.players.filter(player => cricketBoardMarks(player) === mostMarks);
    if (game.cricketPoints && leaders.length > 1) {
        const highScore = Math.max(...leaders.map(player => player.score));
        leaders = leaders.filter(player => player.score === highScore);
    }
    saveActiveGame();
    updateCricketDisplay();
    updateUndoRedoButtons();
    showWinner(leaders.map(player => player.name).join(' & '), false, true);
    return true;
}

// --- Exported Functions ---

export function updateCricketDisplay() {
    let mode = document.getElementById('minnesotaModeNotice');
    if (!mode) {
        mode = document.createElement('p'); mode.id = 'minnesotaModeNotice'; mode.style.overflowWrap = 'anywhere';
        mode.setAttribute('role', 'status');
        document.getElementById('cricketMain').prepend(mode);
    }
    mode.hidden = game.type !== 'minnesota';
    mode.textContent = game.minnesotaCutthroat ? 'Minnesota Cutthroat · points to open opponents · lowest score wins' : 'Minnesota · normal scoring';
    if (game.minnesotaPlaces) mode.textContent += ' · ' + placementText() + (game.minnesotaPlaces.phase === 'playing' ? ' · Playing for places' : '');
    renderPlaces();
    const pendingDeltas = calculatePendingScoreDeltas();
    const numPlayers = game.players.length;

    // Score element IDs mapped by player index
    const scoreIds = ['homeScore', 'awayScore', 'player3Score', 'player4Score'];
    const mprIds = [['homeMPR', 'homeMPR2'], ['awayMPR', 'awayMPR2'], ['player3MPR', 'player3MPR2'], ['player4MPR', 'player4MPR2']];

    game.players.forEach((player, i) => {
        // Update score
        const scoreEl = document.getElementById(scoreIds[i]);
        if (scoreEl) {
            const displayScore = player.score + pendingDeltas[i];
            scoreEl.textContent = displayScore;
        }

        // Hide MPR displays (not needed)
        mprIds[i].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    });

    updateCricketGrid();
    updatePending();
    updateRoundBadge();
    updatePlayerHeaders();
    updateUndoRedoButtons();
}

export function hitTarget(target, multiplier) {
    if (tournamentScoringLocked()) return;
    // Max 3 pending darts
    if (pendingDartCount() >= 3) return;

    const specialTargets = ['Triples', 'Doubles', 'Bed'];
    const isSpecial = specialTargets.includes(target);

    // Minnesota Beds rule: Bed uses all 3 darts
    if (target === 'Bed' && game.pendingDarts.length > 0) {
        return; // Can't add Bed if other darts pending
    }
    if (target !== 'Bed' && game.pendingDarts.length > 0 && game.pendingDarts.some(d => d.target === 'Bed')) {
        return; // Can't add non-Bed if Bed is pending
    }

    // Save state before each dart for individual undo
    saveGameState();

    const player = game.players[game.currentPlayer];

    if (isSpecial) {
        const cricketData = player.cricketData[target];
        const maxMarks = cricketData.maxMarks;

        // Count pending darts already placed on this target *this turn*,
        // so a dart that closes the target in-turn correctly triggers the
        // keypad on subsequent taps (matches how numbers/bulls behave).
        let pendingOnTarget = 0;
        for (const d of game.pendingDarts) {
            if (d.target === target) pendingOnTarget++;
        }
        const effectiveMarks = cricketData.marks + pendingOnTarget;

        const playerClosed = effectiveMarks >= maxMarks;
        const allOpponentsClosed = game.players.every((p, i) => {
            if (i === game.currentPlayer || finished(i)) return true;
            return p.cricketData[target].closed;
        });

        if (playerClosed && !allOpponentsClosed && (!recordingSession() || game.cricketPoints)) {
            // Dispatch custom event to show score keypad
            const event = new CustomEvent('showScoreKeypad', {
                detail: { target, multiplier }
            });
            document.dispatchEvent(event);
        } else {
            game.pendingDarts.push({ target, multiplier: 1, thrower: activeThrowerName() });
        }
    } else {
        game.pendingDarts.push({ target, multiplier, thrower: activeThrowerName() });
    }

    // Clear any active cooldown so ENTER is immediately available
    clearCooldown();

    updateCricketDisplay();
    updateUndoRedoButtons();
    saveActiveGame();
}

// One physical dart that marks nothing (bounce-out, off the board, or a
// number not in play). Same MISS dart the tournament bridge already uses.
export function missDart() {
    if (tournamentScoringLocked() || pendingDartCount() >= 3) return;
    saveGameState();
    game.pendingDarts.push({ target: 'MISS', multiplier: 0, thrower: activeThrowerName() });
    clearCooldown();
    updateCricketDisplay();
    saveActiveGame();
}

// Omni Minnesota: swap in this turn's darts after a scoring choice changes.
export function replacePendingDarts(darts) {
    if (tournamentScoringLocked()) return;
    saveGameState();
    game.pendingDarts = darts;
    clearCooldown();
    updateCricketDisplay();
    saveActiveGame();
}

export function cricketConfirm() {
    if (tournamentScoringLocked()) return;
    if (game.pendingDarts.length === 0) return;
    const originalPlayers = recordingSession() ? JSON.parse(JSON.stringify(game.players)) : null;
    if (recordingSession()) saveGameState();
    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));

    startCooldown();

    const player = game.players[game.currentPlayer];
    const lastTurnMarks = {};
    let isBlakeout = false;
    let actualDarts = 0;
    let scoringMarks = 0;
    const usefulDarts = [];
    const pointsBefore = player.score;
    const opponentPointsBefore = game.players.reduce((sum, p, i) => sum + (i === game.currentPlayer ? 0 : p.score), 0);
    const turnPoints = () => isCutThroat() ? game.players.reduce((sum, p, i) => sum + (i === game.currentPlayer ? 0 : p.score), 0) - opponentPointsBefore : player.score - pointsBefore;

    // Snapshot marks BEFORE this turn, per target — needed so the
    // closed-in-one-turn flag reflects turn start, not per-dart state.
    const preTurnMarks = {};
    for (const dart of game.pendingDarts) {
        if (dart.target === 'MISS') continue;
        if (preTurnMarks[dart.target] === undefined) {
            preTurnMarks[dart.target] = player.cricketData[dart.target].marks;
        }
    }

    // Process all pending darts
    for (const dart of game.pendingDarts) {
        actualDarts += dart.target === 'Bed' ? 3 : 1;
        if (dart.target === 'MISS') continue;
        const target = dart.target;
        const multiplier = dart.multiplier;
        const cricketData = player.cricketData[target];
        const maxMarks = cricketData.maxMarks;
        const marksBefore = cricketData.marks;
        const scoreBefore = player.score;
        const opponentScores = game.players.map(p => p.score);

        if (dart.specialScore !== undefined) {
            // Special score from Minnesota keypad
            if (isCutThroat()) penalizeOpenOpponents(target, dart.specialScore, (i, points) => { game.players[i].score += points; });
            else if (!recordingSession() || (game.cricketPoints && game.players.some((p, i) =>
                i !== game.currentPlayer && !finished(i) && !p.cricketData[target].closed))) player.score += dart.specialScore;
            cricketData.marks = Math.min(cricketData.marks + 1, maxMarks);
        } else {
            const newMarks = marksBefore + multiplier;

            // Points for marks beyond maxMarks
            if (game.cricketPoints && newMarks > maxMarks) {
                const excessBefore = Math.max(0, marksBefore - maxMarks);
                const excessAfter = Math.max(0, newMarks - maxMarks);
                const pointMarks = excessAfter - excessBefore;

                if (pointMarks > 0) {
                    const numVal = parseInt(target);
                    const pointValue = target === 'Bull' ? 25 : (isNaN(numVal) ? 0 : numVal);
                    if (isCutThroat()) {
                        game.players.forEach((opponent, index) => {
                            if (index !== game.currentPlayer && !finished(index) && !opponent.cricketData[target].closed) {
                                opponent.score += pointMarks * pointValue;
                            }
                        });
                    } else {
                        const anyOpponentOpen = game.players.some((opponent, index) =>
                            index !== game.currentPlayer && !finished(index) && !opponent.cricketData[target].closed);
                        if (anyOpponentOpen) {
                            player.score += pointMarks * pointValue;
                        }
                    }
                }
            }

            cricketData.marks = Math.min(newMarks, maxMarks);
        }

        // Track closure
        if (cricketData.marks >= maxMarks && !cricketData.closed) {
            cricketData.closed = true;
            // Snapshot of marks at the START of the closing turn (preTurnMarks),
            // not just before this individual dart. Drives the rendering of
            // closed cells: 0 → empty O, 1 → O with slash, 2 → O with X.
            cricketData.marksBeforeClose = preTurnMarks[target] || 0;
            cricketData.closedInOneTurn = cricketData.marksBeforeClose === 0;
        }
        const faceValue = target === 'Bull' ? 25 : Number(target);
        // Count a scoring dart once, even when it penalizes multiple opponents.
        const scored = isCutThroat() ? Math.max(0, ...game.players.map((p, i) => i === game.currentPlayer ? 0 : p.score - opponentScores[i])) : Math.max(0, player.score - scoreBefore);
        const gained = Math.max(0, cricketData.marks - marksBefore);
        const earned = gained + (faceValue > 0 ? scored / faceValue : (dart.specialScore > 0 && scored > 0 ? 1 : 0));
        scoringMarks += earned;
        const credited = dart.specialScore !== undefined ? Math.min(1, earned) : earned;

        // Track marks for grey indicators
        if (credited > 0) {
            lastTurnMarks[target] = (lastTurnMarks[target] || 0) + credited;
            usefulDarts.push(dart);
        }

        // Check for BlakeOut: last dart was double Bull
        if (dart === game.pendingDarts[game.pendingDarts.length - 1]) {
            if (target === 'Bull' && multiplier === 2) {
                isBlakeout = true;
            }
        }
        if ((recordingSession() || game.minnesotaPlaces || activeBot(game)) && game.cricketTargets.every(t => player.cricketData[t].closed) &&
            hasWinningScore(player)) {
            isBlakeout = target === 'Bull' && multiplier === 2;
            break;
        }
    }

    // Update throws (1 per turn, not per dart) and total marks
    player.throws++;
    let turnMarks = 0;
    Object.values(lastTurnMarks).forEach(v => { turnMarks += v; });
    player.totalMarks += recordingSession() ? scoringMarks : turnMarks;
    recordPracticeTurn(game, turnPoints(), turnMarks);

    // Check win: all targets closed AND score >= all opponents' scores (if cricketPoints)
    const allTargetsClosed = game.cricketTargets.every(t => player.cricketData[t].closed);
    if (allTargetsClosed) {
        const hasWon = hasWinningScore(player);
        if (hasWon) {
            recordTurn({ points: turnPoints(), darts: actualDarts, marks: scoringMarks });
            player.lastTurnMarks = lastTurnMarks;
            game.pendingDarts = [];
            saveActiveGame();
            updateCricketDisplay();
            if (game.minnesotaPlaces?.phase === 'playing') {
                settlePlaces();
                const rank = game.minnesotaPlaces.order.indexOf(game.players.indexOf(player)) + 1;
                if (rank > 1) celebrateHighlight(rank === 2 ? 'SECOND PLACE' : 'THIRD PLACE', player.name);
                saveActiveGame(); clearCooldown(); updateCricketDisplay();
            } else {
                showWinner(player.name, isBlakeout);
                if (game.type === 'minnesota' && game.players.length >= 3) {
                    game.minnesotaPlaces = { id: crypto.randomUUID(), phase: 'offered', locked: false, order: [game.currentPlayer], turns: [] };
                    saveActiveGame(); renderPlaces();
                }
            }
            return;
        }
    }
    if (recordingSession() && actualDarts < 3) {
        game.players = originalPlayers;
        game.undoHistory.pop();
        alert('Recorded Cricket counts every dart. Add remaining hits or use Miss dart before ENTER (unless this dart wins). A Bed uses three darts.');
        clearCooldown();
        updateCricketDisplay();
        return;
    }
    recordTurn({ points: turnPoints(), darts: actualDarts, marks: scoringMarks });
    const committedDarts = usefulDarts;

    // Save lastTurnMarks for the grey indicators
    player.lastTurnMarks = lastTurnMarks;

    // Team mode: advance this team's thrower before swapping to the next team.
    if (game.teamMode) advanceRotation(game.currentPlayer);

    // Move to next player
    const nextPlayer = nextActivePlayer();

    // Clear next player's lastTurnMarks
    game.players[nextPlayer].lastTurnMarks = null;

    // In Chicago, a full round ends when its chosen starter is up again.
    if (game.chicago ? nextPlayer === (game.chicago.starter ?? 0) : nextPlayer <= game.currentPlayer) {
        game.completedRounds++;
    }

    game.currentPlayer = nextPlayer;
    game.pendingDarts = [];

    settlePlaces();
    rerollWildcardTargets();
    if (finishQuickieAtLimit()) return;

    celebrateTurn(0, { darts: committedDarts });
    saveActiveGame();
    updateCricketDisplay();
    updateUndoRedoButtons();
}

export function cricketMiss() {
    if (tournamentScoringLocked()) return;
    if (recordingSession() && game.pendingDarts.length) return;
    const missBtn = document.getElementById('missBtn');
    if (missBtn && missBtn.disabled) return;
    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));

    startCooldown();
    saveGameState();

    const player = game.players[game.currentPlayer];
    recordTurn({ points: 0, darts: 3, marks: 0 });

    // Clear pending darts
    game.pendingDarts = [];

    // Increment throws (1 per turn)
    player.throws++;
    recordPracticeTurn(game, 0, 0);

    // Set lastTurnMarks for miss indicator
    player.lastTurnMarks = { 'MISS': 0 };

    // Team mode: a missed turn still consumes the thrower's slot.
    if (game.teamMode) advanceRotation(game.currentPlayer);

    // Move to next player
    const nextPlayer = nextActivePlayer();

    // Clear next player's lastTurnMarks
    game.players[nextPlayer].lastTurnMarks = null;

    // In Chicago, a full round ends when its chosen starter is up again.
    if (game.chicago ? nextPlayer === (game.chicago.starter ?? 0) : nextPlayer <= game.currentPlayer) {
        game.completedRounds++;
    }

    game.currentPlayer = nextPlayer;
    game.pendingDarts = [];

    settlePlaces();
    rerollWildcardTargets();
    if (finishQuickieAtLimit()) return;

    saveActiveGame();
    updateCricketDisplay();
    updateUndoRedoButtons();
}

export function initCricketControls() {
    if (controlsInitialized) return;
    controlsInitialized = true;
    document.addEventListener('scorerWinnerShown', renderPlaces);
    document.addEventListener('scorerRestored', () => {
        // Run after bridge listeners so restoring a primary result cannot mask continuation.
        if (game.type === 'minnesota') queueMicrotask(() => { renderPlaces(); });
    });

    // Miss button — pointerdown fires on finger-press, bypassing the
    // scroll-disambiguation delay that click incurs over a scrollable ancestor.
    const missBtn = document.getElementById('missBtn');
    if (missBtn) {
        missBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            cricketMiss();
        });
    }

    // Enter/Confirm button
    const enterBtn = document.getElementById('enterBtn');
    if (enterBtn) {
        enterBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            cricketConfirm();
        });
    }

    // Event delegation for cricket grid buttons
    const cricketGrid = document.getElementById('cricketGrid');
    if (cricketGrid) {
        cricketGrid.addEventListener('pointerdown', (e) => {
            // Handle boobie dot toggle
            const boobieEl = e.target.closest('[data-boobie="true"]');
            if (boobieEl) {
                const playerIdx = parseInt(boobieEl.getAttribute('data-boobie-player'));
                const target = boobieEl.getAttribute('data-boobie-target');
                if (!isNaN(playerIdx) && target && game.players[playerIdx]) {
                    const cd = game.players[playerIdx].cricketData[target];
                    cd.showBoobie = !cd.showBoobie;
                    boobieEl.classList.toggle('show-dot', cd.showBoobie);
                }
                return;
            }

            const btn = e.target.closest('.cricket-num-btn, .cricket-dt-btn');
            if (!btn) return;
            e.preventDefault();

            const target = btn.getAttribute('data-target');
            const multiplier = parseInt(btn.getAttribute('data-multiplier'));
            if (target && !isNaN(multiplier)) {
                hitTarget(target, multiplier);
            }
        });
    }
}
