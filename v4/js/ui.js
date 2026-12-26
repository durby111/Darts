import {label121, render121SideTargets, cooperative121Members, display121ActiveSide} from './game121-modes.mjs';
/* ============================================
   Shared UI Helpers
   Modals, SVG marks, display helpers
   ============================================ */

import { game, recordingSession, canUndo, canRedo } from './state.js';
import { currentThrower } from './teams.js';

// --- Cricket marks ---
// Slash, cross, closed ring. Drawn with plain strokes in the player's colour
// so they read from the oche; a closed ring keeps what was there before it.
const SLASH = '<path d="M20 62 60 18"/>';
const CROSS = SLASH + '<path d="M20 18 60 62"/>';
const RING = '<circle cx="40" cy="40" r="31"/>';
const inside = shape => `<g transform="translate(40 40) scale(.62) translate(-40 -40)">${shape}</g>`;

function markSvg(body) {
    return `<svg viewBox="0 0 80 80" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round">${body}</g></svg>`;
}

export function getMarkSymbol(marks, pendingMarks = 0, closedInOneTurn = true, isCompact = false, target = '', showBoobie = false, playerIndex = -1, marksBeforeClose = 0) {
    const totalMarks = marks + pendingMarks;
    const isPending = pendingMarks > 0;
    const cssClass = isPending ? 'mark pending' : 'mark';
    const compactClass = isCompact ? (game.type === 'minnesota' ? ' minnesota' : ' spanish') : '';

    if (totalMarks === 0) {
        return `<span class="${cssClass}${compactClass}"></span>`;
    }

    if (totalMarks < 3) {
        return `<span class="${cssClass}${compactClass}" role="img" aria-label="${totalMarks} mark${totalMarks > 1 ? 's' : ''}">${markSvg(totalMarks === 1 ? SLASH : CROSS)}</span>`;
    }

    // Brisket's closed mark is tattoo flash. Keep partial marks and pending
    // indicators unchanged, and keep this artwork out of other Cricket games.
    if (game.type === 'brisket') {
        const arrowCount = closedInOneTurn ? 0 : Math.min(2, marksBeforeClose);
        const arrow = `<g class="tattoo-arrow" transform="translate(3 5) rotate(40)">
            <path class="arrow-shaft" d="M0 0H110" fill="none" stroke-width="2"/>
            <path class="arrow-feathers" d="M4 -1C1 -6 5 -9 10 -7L31 -1ZM4 1C1 6 5 9 10 7L31 1Z" fill="#e7e4dc" stroke="#151515" stroke-width="1"/>
            <path d="M8 -1L6 -6M13 -1L11 -6M18 -1L16 -5M23 -1L21 -3M8 1L6 6M13 1L11 6M18 1L16 5M23 1L21 3" fill="none" stroke="#151515" stroke-width="1.2"/>
            <path class="arrow-nock" d="M0 -2V2" fill="none" stroke-width="1.5"/>
            <path class="arrow-point" d="M110 0L95 -6L98 0L95 6Z" fill="#e7e4dc" stroke="#151515" stroke-width="1"/>
        </g>`;
        return `<span class="${cssClass} brisket-closed" data-closure-arrows="${arrowCount}" role="img" aria-label="${isPending ? 'Pending closure' : 'Closed'}: Bert heart, ${arrowCount} earlier marks">
            <svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
                <g stroke="${isPending ? 'var(--ink)' : '#e7e4dc'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    ${arrowCount > 0 ? arrow : ''}
                    ${arrowCount > 1 ? `<g transform="translate(100 0) scale(-1 1)">${arrow}</g>` : ''}
                    <path d="M50 71C39 62 18 47 19 30C20 12 40 10 50 24C60 10 80 12 81 30C82 47 61 62 50 71Z" fill="#151515"/>
                    <path d="M26 29Q29 20 38 23M29 54L40 63M33 53L45 64M38 53L49 62M63 23L71 30M66 23L73 29" fill="none" stroke-width="1.7"/>
                    <path d="M23 60C10 48 6 61 15 63M77 60C90 48 94 61 85 63M37 73Q50 66 63 73" fill="none" stroke-width="2"/>
                </g>
                <path d="M18 33L8 31L12 42L8 51L23 48L23 34M82 33L92 31L88 42L92 51L77 48L77 34" fill="#777" stroke="#151515" stroke-width="2"/>
                <path d="M17 32Q50 27 83 32L81 51Q50 46 19 51Z" fill="#e7e4dc" stroke="#151515" stroke-width="2"/>
                <text x="50" y="45" text-anchor="middle" fill="#151515" font-family="Georgia,serif" font-weight="bold" font-size="21" textLength="56" lengthAdjust="spacingAndGlyphs">BERT</text>
            </svg>
        </span>`;
    }

    // Closed. What was on the cell at the START of the closing turn stays
    // inside the ring: nothing, a slash or a cross. A ring closed in one turn
    // can be tapped to add a centre dot.
    if (!closedInOneTurn && marksBeforeClose > 0) {
        return `<span class="${cssClass}${compactClass} closed" role="img" aria-label="Closed">${markSvg(inside(marksBeforeClose === 1 ? SLASH : CROSS) + RING)}</span>`;
    }
    const dotClass = showBoobie ? ' show-dot' : '';
    return `<span class="${cssClass}${compactClass} closed${dotClass}" role="img" aria-label="Closed" data-boobie="true" data-boobie-player="${playerIndex}" data-boobie-target="${target}">${markSvg(RING + '<circle class="boobie-dot" cx="40" cy="40" r="11" fill="currentColor" stroke="none"/>')}</span>`;
}

// --- Undo/Redo Button State ---

export function updateUndoRedoButtons() {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');
    const undoBtnX01 = document.getElementById('undoBtnX01');
    const redoBtnX01 = document.getElementById('redoBtnX01');

    const hasUndo = canUndo();
    const hasRedo = canRedo();

    if (undoBtn) undoBtn.disabled = !hasUndo;
    if (redoBtn) {
        redoBtn.disabled = !hasRedo;
        redoBtn.style.display = hasRedo ? 'inline-block' : 'none';
    }
    // X01 undo button doubles as Back (clear input), so never fully disable
    if (undoBtnX01) undoBtnX01.disabled = false;
    if (redoBtnX01) {
        redoBtnX01.disabled = !hasRedo;
        redoBtnX01.style.display = hasRedo ? 'inline-flex' : 'none';
    }
}

// --- Modals ---

// Player names are free text AND arrive from the shared Firestore roster,
// which any signed-in client can write. Anything interpolated into innerHTML
// must go through this. Prefer textContent where the markup allows it.
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

export function showModal(modalId) {
    const el = document.getElementById(modalId);
    if (!el) return;
    el.style.display = 'flex';
    // Brief input-guard: a tap that OPENS a modal can otherwise drive a
    // phantom click on a button inside the modal that happens to sit at the
    // same screen position as the opener (e.g. cricket "T" → keypad Cancel).
    // We block the modal's content for 300ms; the backdrop still catches
    // events so taps don't pass through to the screen below.
    const content = el.querySelector('.modal-content');
    if (content) {
        content.style.pointerEvents = 'none';
        setTimeout(() => { content.style.pointerEvents = ''; }, 300);
    }
}

export function hideModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.style.display = 'none';
}

export function showWinner(name, isBlakeout = false, isChicagoMatchWin = false,
    winnerIndex = recordingSession() ? game.currentPlayer : game.players.findIndex(p => p.name === name)) {
    if (!isChicagoMatchWin) {
        document.dispatchEvent(new CustomEvent('scorerLegWon', { detail: { winnerIndex } }));
    }
    // For Chicago leg wins (not match wins), delegate to chicago module
    if (game.chicago && !isChicagoMatchWin) {
        // This will be handled by chicago.js via the app dispatcher
        const event = new CustomEvent('chicagoLegWin', {
            detail: { winnerIndex }
        });
        document.dispatchEvent(event);
        return;
    }

    document.getElementById('winnerName').textContent = name;
    // The result floods with the winner's colour. Shared wins stay neutral.
    const modal = document.getElementById('winnerModal');
    if (winnerIndex >= 0) modal.dataset.side = winnerIndex;
    else delete modal.dataset.side;
    const line = document.getElementById('winnerScores');
    if (line) line.textContent = game.players.length > 1 && !game.doubleDown && !game.ticTacToe && !game.sharkTank
        ? game.players.map(p => `${p.name} ${p.score}`).join('   ') : '';
    const blakeoutMsg = document.getElementById('blakeoutMessage');
    blakeoutMsg.style.display = isBlakeout ? 'block' : 'none';

    if (isChicagoMatchWin && game.chicago) {
        const scoreText = game.players
            .map((p, i) => `${p.name} ${game.chicago.legWins[i]}`)
            .join(' - ');
        document.getElementById('winnerName').innerHTML =
            `${escapeHtml(name)}<small>Wins the Chicago match</small>`;
        if (line) line.textContent = scoreText.replaceAll(' - ', '   ');
    }

    showModal('winnerModal');
    document.dispatchEvent(new CustomEvent('scorerWinnerShown'));
}

export function show121MatchSummary() {
    const g121 = game.game121;
    let maxWins = 0;
    let winnerIndex = 0;
    g121.legsWon.forEach((wins, i) => {
        if (wins > maxWins) {
            maxWins = wins;
            winnerIndex = i;
        }
    });

    const winner = game.players[winnerIndex];
    let summaryHtml = `<small>121 complete</small>`;
    summaryHtml += '<small>';
    game.players.forEach((p, i) => {
        summaryHtml += `${escapeHtml(p.name)}: ${g121.legsWon[i]} leg${g121.legsWon[i] !== 1 ? 's' : ''}<br>`;
    });

    const checkouts = g121.legResults.filter(r => r.winner >= 0);
    if (checkouts.length > 0) {
        const highestCheckout = Math.max(...checkouts.map(r => r.checkout));
        summaryHtml += `Highest checkout: ${highestCheckout}`;
    }
    summaryHtml += '</small>';

    document.getElementById('winnerName').innerHTML = `${escapeHtml(winner.name)}<br>${summaryHtml}`;
    document.getElementById('blakeoutMessage').style.display = 'none';
    showModal('winnerModal');
}

// --- Player Headers ---

export function updatePlayerHeaders() {
    const members = cooperative121Members(game);
    const displayPlayers = members || game.players;
    const visualActive = display121ActiveSide(game);
    const numPlayers = displayPlayers.length;
    const scoreHeader = document.getElementById('scoreHeader');

    // Set header layout class (include game type for Minnesota auto-sizing)
    let headerClass = numPlayers === 4 ? 'score-header four-player' :
                      numPlayers === 3 ? 'score-header three-player' :
                      numPlayers === 2 ? 'score-header two-player' : 'score-header one-player';
    if (game.type === 'minnesota') headerClass += ' minnesota';
    scoreHeader.className = headerClass;
    const screen = document.getElementById('gameScreen');
    screen.toggleAttribute('data-121-layout', !!game.game121);
    if(game.sharkTank?.rulesVersion!==2){screen.removeAttribute('data-shark-layout');const board=document.getElementById('sharkBoard');if(board)board.hidden=true;}
    screen.toggleAttribute('data-121-coop', !!members);
    const readout = document.getElementById('game121Readout');
    if (readout && !game.game121) readout.hidden = true;
    ['homeHeader','awayHeader','player3Header','player4Header'].forEach((id,i)=>{
        const header=document.getElementById(id);
        header.querySelector('.g121-side-meta')?.remove();
        if (game.game121 && i<numPlayers) {
            header.setAttribute('data-121-player',String(i));
            header.insertAdjacentHTML('beforeend',render121SideTargets(game.game121,i,i===visualActive,members));
        } else header.removeAttribute('data-121-player');
    });

    // Show/hide player headers based on count
    document.getElementById('awayHeader').style.display = numPlayers >= 2 ? '' : 'none';
    document.getElementById('player3Header').style.display = numPlayers >= 3 ? '' : 'none';
    document.getElementById('player4Header').style.display = numPlayers >= 4 ? '' : 'none';

    // Update names
    document.getElementById('homeName').textContent = displayPlayers[0].name;
    if (numPlayers >= 2) document.getElementById('awayName').textContent = displayPlayers[1].name;
    if (numPlayers >= 3) document.getElementById('player3Name').textContent = displayPlayers[2].name;
    if (numPlayers >= 4) document.getElementById('player4Name').textContent = displayPlayers[3].name;

    // Active/inactive states
    document.getElementById('homeHeader').className = 'player-header home ' +
        (visualActive === 0 ? 'active' : 'inactive');

    if (numPlayers >= 2) {
        document.getElementById('awayHeader').className = 'player-header away ' +
            (visualActive === 1 ? 'active' : 'inactive');
    }

    if (numPlayers >= 3) {
        document.getElementById('player3Header').className = 'player-header player3 ' +
            (visualActive === 2 ? 'active' : 'inactive');
    }
    if (numPlayers >= 4) {
        document.getElementById('player4Header').className = 'player-header player4 ' +
            (visualActive === 3 ? 'active' : 'inactive');
    }

    document.getElementById('gameScreen').dataset.turn = visualActive;
    document.getElementById('gameScreen').dataset.players = numPlayers;
    updateThrowerLines();
}

function updateThrowerLines() {
    // Team mode renders a "Throwing: Name" / "Next: Name" sub-line under each
    // team name. Headers are reused across matches, so we also have to remove
    // the lines when team mode is off.
    const slots = [
        { headerId: 'homeHeader', lineId: 'homeThrower', teamIdx: 0 },
        { headerId: 'awayHeader', lineId: 'awayThrower', teamIdx: 1 }
    ];
    const on = game.teamMode && game.teams && (game.teams.length === 2 || game.game121?.cooperativeTeam);
    slots.forEach(({ headerId, lineId, teamIdx }) => {
        const header = document.getElementById(headerId);
        if (!header) return;
        let line = document.getElementById(lineId);
        if (!on) {
            if (line) line.remove();
            return;
        }
        const thrower = currentThrower(teamIdx);
        if (!thrower) {
            if (line) line.remove();
            return;
        }
        if (!line) {
            line = document.createElement('div');
            line.id = lineId;
            line.className = 'thrower-name';
            const nameEl = header.querySelector('.player-name');
            if (nameEl && nameEl.nextSibling) {
                header.insertBefore(line, nameEl.nextSibling);
            } else {
                header.appendChild(line);
            }
        }
        const isActive = game.currentPlayer === teamIdx;
        const labels = game.tournament?.eventLabels;
        const name = labels && Object.hasOwn(labels, thrower.id) ? labels[thrower.id] : thrower.name;
        line.textContent = (isActive ? 'Throwing: ' : 'Next: ') + name;
        line.classList.toggle('active', isActive);
    });
}

// --- Round Badge ---

export function updateRoundBadge() {
    const badge = document.getElementById('roundBadge');
    badge.hidden = !!game.game121 || !!game.hammer;
    if (game.chicago) {
        badge.textContent = `Leg ${game.chicago.currentLeg}`;
    } else if (game.game121) {
        // The big live counter below the score cards owns leg/dart counts.
        badge.textContent = '';
    } else if (game.countUp) {
        badge.textContent = `Round ${Math.min(game.completedRounds + 1, game.countUp.totalRounds || 8)}`;
    } else if (game.type === 'quickie') {
        badge.textContent = `Round ${Math.min(game.completedRounds + 1, 10)}`;
    } else if (game.hammer) {
        badge.textContent = game.hammer.tiebreaker ? 'Tiebreak' : `Round ${game.hammer.round}`;
    } else if (game.sharkTank) {
        badge.textContent = `Round ${game.sharkTank.round}`;
    } else if (game.robinHood) {
        badge.textContent = `Round ${game.robinHood.round}`;
    } else if (game.baseball) {
        badge.textContent = game.baseball.inExtras ? `Extra ${game.baseball.extraInning + 1}` : `Inning ${game.baseball.inning}`;
    } else if (game.golf) {
        badge.textContent = `Hole ${game.golf.currentHole}`;
    } else if (game.shanghai) {
        badge.textContent = `Round ${game.shanghai.round}`;
    } else if (game.bermuda) {
        badge.textContent = `Target ${game.bermuda.targetIndex + 1}`;
    } else {
        badge.textContent = `Round ${game.completedRounds + 1}`;
    }
}
