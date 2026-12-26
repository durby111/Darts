/* ============================================
   Tic Tac Toe Darts

   Bull occupies the center; eight unique numbers fill the
   remaining squares. Four marks claims a square (S=1,
   D=2, T=3; outer Bull=1, inner Bull=2). First line wins.
   If all squares are claimed without a line, most squares wins.
   ============================================ */

import {
    game, saveGameState, saveActiveGame,
    undoLastAction
} from './state.js';
import { tallyVisit } from './identity/ledger.mjs';
import {
    updatePlayerHeaders, updateRoundBadge,
    updateUndoRedoButtons, showWinner
} from './ui.js';

const WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
];

let selectedMultiplier = 1;
let controlsInitialized = false;

function randomTargets(variant) {
    if (variant === 'minnesota') {
        const nums = ['15','16','17','18','19','20'];
        const shuffle = a => { for (let i=a.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]; } return a; };
        const outside = shuffle([...shuffle(nums).slice(0,5),'Bull','Doubles','Triples']);
        outside.splice(4,0,'Bed');
        return outside;
    }

    if (variant === 'cricket') {
        const numbers = ['15', '16', '17', '18', '19', '20', 'Bull'];
        const repeats = [...numbers];
        // Pick two distinct repeat values, then shuffle all nine cells.
        for (let i = repeats.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [repeats[i], repeats[j]] = [repeats[j], repeats[i]];
        }
        const targets = [...numbers, ...repeats.slice(0, 2)];
        for (let i = targets.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [targets[i], targets[j]] = [targets[j], targets[i]];
        }
        return targets;
    }
    const numbers = Array.from({ length: 20 }, (_, index) => index + 1);
    for (let i = numbers.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
    }
    const picked = numbers.slice(0, 8).map(String);
    picked.splice(4, 0, 'Bull');
    return picked;
}

export function initTicTacToeState(variant = 'standard') {
    const targets = randomTargets(variant);
    return {
        variant: ['cricket','minnesota'].includes(variant) ? variant : 'standard',
        priority:'number',
        targets,
        cells: targets.map(target => ({ target, marks: [0, 0], owner: null }))
    };
}

function pendingMarksFor(cellIndex, playerIndex) {
    return game.pendingDarts.reduce((total, dart) => {
        if (dart.miss || dart.cellIndex !== cellIndex || dart.playerIndex !== playerIndex) return total;
        return total + dart.multiplier;
    }, 0);
}

function displayMarks(cell, cellIndex, playerIndex) {
    if (cell.owner != null) return cell.marks[playerIndex];
    return Math.min(4, cell.marks[playerIndex] + pendingMarksFor(cellIndex, playerIndex));
}

function eligibleCell(cell, index) {
    return !!cell && cell.owner == null && (!['cricket','minnesota'].includes(game.ticTacToe.variant) ||
        displayMarks(cell, index, game.currentPlayer) < 4);
}
function omniCellIndex(target) {
    const candidates = game.ticTacToe.cells.map((cell, index) => ({ cell, index }))
        .filter(({ cell, index }) => cell.target === target && eligibleCell(cell, index));
    if (game.ticTacToe.variant === 'cricket') candidates.sort((a, b) =>
        displayMarks(b.cell, b.index, game.currentPlayer) -
        displayMarks(a.cell, a.index, game.currentPlayer) || a.index - b.index);
    return candidates[0]?.index ?? -1;
}

function minnesotaMode() { return game.ticTacToe.variant === 'minnesota'; }
function cricketHit(n,m) { return (n>=15 && n<=20 || n===25) && [1,2,3].includes(m) && !(n===25&&m===3); }
function manualCellEligible(cell,index,m) {
    if (!eligibleCell(cell,index)) return false;
    if (cell.target === 'Bull' && m === 3) return false;
    if (minnesotaMode() && cell.target === 'Bed') return game.pendingDarts.length === 0;
    if (minnesotaMode() && cell.target === 'Doubles') return m === 2;
    if (minnesotaMode() && cell.target === 'Triples') return m === 3;
    return true;
}
function minnesotaOmniEntry(n,m) {
    const playerIndex=game.currentPlayer, omni={n,m};
    const number=cricketHit(n,m)?omniCellIndex(n===25?'Bull':String(n)):-1;
    const special=cricketHit(n,m)?omniCellIndex(m===3?'Triples':m===2?'Doubles':''):-1;
    const cellIndex=special>=0&&(number<0||game.ticTacToe.priority==='special')?special:number;
    if (cellIndex<0) return {miss:true,playerIndex,omni,label:'Miss'};
    const target=game.ticTacToe.cells[cellIndex].target, multiplier=cellIndex===special?1:m;
    return {cellIndex,multiplier,playerIndex,omni,label:target==='Triples'||target==='Doubles'?target+' +1':m+'×'+target};
}
export function canCountBed() {
    if (!minnesotaMode() || game.pendingDarts.length!==3 || game.pendingDarts.some(d=>d.bedPart||d.bedDeclined)) return false;
    const first=game.pendingDarts[0].omni;
    return !!first && cricketHit(first.n,first.m) && game.pendingDarts.every(d=>d.omni?.n===first.n&&d.omni?.m===first.m) && omniCellIndex('Bed')>=0;
}
function bedDarts(cellIndex) {
    return Array.from({length:3},(_,i)=>({
        ...(i===2?{cellIndex,multiplier:1,label:'Bed +1'}:{miss:true,label:'Bed dart'}),
        playerIndex:game.currentPlayer, bedPart:true,
        ...(game.pendingDarts[i]?.omni?{omni:game.pendingDarts[i].omni}:{})
    }));
}
function keepBedDarts() {
    if (!canCountBed()) return false;
    game.pendingDarts[0].bedDeclined=true;
    return true;
}
function chooseBed() {
    if (!canCountBed()) return false;
    game.pendingDarts=bedDarts(omniCellIndex('Bed'));
    return true;
}
function cellHtml(cell, index) {
    const ownerClass = cell.owner == null ? '' : ` owner-${cell.owner}`;
    const targetLabel = cell.target === 'Bull' ? 'Bull' : cell.target;
    const ownerMark = cell.owner === 0 ? '✕' : cell.owner === 1 ? '○' : '';
    return `
        <button type="button" class="tic-cell${ownerClass}" data-tic-cell="${index}"
                ${!manualCellEligible(cell,index,selectedMultiplier) ? 'disabled' : ''} aria-label="${targetLabel} square. ${game.players.map((p, k) => `${escapeHtml(p.name)} ${displayMarks(cell, index, k)} of 4`).join(', ')}">
            <span class="tic-owner">${ownerMark}</span>
            <span class="tic-target">${targetLabel}</span>
            <span class="tic-marks">${[0, 1].map(p => `<span class="tic-pips" data-side="${p}">${
                Array.from({ length: 4 }, (_, k) => `<i${k < displayMarks(cell, index, p) ? ' class="on"' : ''}></i>`).join('')}</span>`).join('')}
            </span>
        </button>`;
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function updatePendingText(message = '') {
    const pending = document.getElementById('ticPendingText');
    if (!pending) return;
    if (message) {
        pending.textContent = message;
        return;
    }
    const used = game.pendingDarts.length;
    const names = game.pendingDarts.map(dart => {
        if (dart.bedPart) return dart.miss ? 'BED DART' : 'BED +1';
        if (dart.miss) return 'MISS';
        const target=game.ticTacToe.cells[dart.cellIndex].target;
        if(minnesotaMode()&&['Doubles','Triples'].includes(target)) return target+' +1';
        const prefix = dart.multiplier === 3 ? 'T' : dart.multiplier === 2 ? 'D' : 'S';
        return prefix + game.ticTacToe.cells[dart.cellIndex].target;
    });
    pending.textContent = names.length
        ? `${names.join(', ')}: ${3 - used} dart${3 - used === 1 ? '' : 's'} left`
        : 'Pick single, double or triple, then tap the square you hit.';
}

export function updateTicTacToeDisplay() {
    const grid = document.getElementById('ticTacToeGrid');
    if (grid) grid.innerHTML = game.ticTacToe.cells.map(cellHtml).join('');

    const scoreIds = ['homeScore', 'awayScore'];
    scoreIds.forEach((id, playerIndex) => {
        const claimed = game.ticTacToe.cells.filter(cell => cell.owner === playerIndex).length;
        const el = document.getElementById(id);
        if (el) el.textContent = String(claimed);
    });
    ['homeMPR', 'homeMPR2', 'awayMPR', 'awayMPR2'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    document.querySelectorAll('[data-tic-mult]').forEach(button => {
        button.classList.toggle('active', Number(button.dataset.ticMult) === selectedMultiplier);
    });
    const panel=document.getElementById('ticMinnesotaControls');
    if(panel) panel.classList.toggle('hidden',!minnesotaMode());
    document.getElementById('ticPriority').value=game.ticTacToe.priority||'number';
    document.getElementById('ticCountBed').classList.toggle('hidden',!canCountBed());
    document.getElementById('ticKeepBedDarts').classList.toggle('hidden',!canCountBed());
    const noDartsLeft = game.pendingDarts.length >= 3;
    document.querySelectorAll('[data-tic-mult], [data-tic-cell], #ticMissBtn').forEach(control => {
        if (control.matches('[data-tic-cell]') && !manualCellEligible(game.ticTacToe.cells[Number(control.dataset.ticCell)],Number(control.dataset.ticCell),selectedMultiplier)) return;
        control.disabled = noDartsLeft;
    });
    const undo = document.getElementById('ticUndoBtn');
    if (undo) undo.disabled = !game.undoHistory.length;
    updatePendingText();
    updatePlayerHeaders();
    updateRoundBadge();
    updateUndoRedoButtons();
}

function recordDart(cellIndex, miss = false) {
    if (game.pendingDarts.length >= 3) return;
    const cell = miss ? null : game.ticTacToe.cells[cellIndex];
    if (!miss && (!cell || !eligibleCell(cell, cellIndex))) return;
    if (!miss && cell.target === 'Bull' && selectedMultiplier === 3) {
        updatePendingText('Bull has no triple. Pick single or double.');
        return;
    }
    if (!miss && !manualCellEligible(cell,cellIndex,selectedMultiplier)) return;
    saveGameState();
    if (!miss && minnesotaMode() && cell.target==='Bed') game.pendingDarts=bedDarts(cellIndex);
    else game.pendingDarts.push(miss
        ? { miss: true, playerIndex: game.currentPlayer }
        : { cellIndex, multiplier: minnesotaMode() && ['Doubles','Triples'].includes(cell.target)?1:selectedMultiplier, playerIndex: game.currentPlayer });
    saveActiveGame();
    updateTicTacToeDisplay();
}

export function omniTicTacToeDart({ n, m }) {
    if (minnesotaMode()) {
        if(game.pendingDarts.length>=3) return;
        saveGameState();
        game.pendingDarts.push(minnesotaOmniEntry(n,m));
        if(canCountBed()&&game.pendingDarts.every(d=>d.miss)) chooseBed();
        saveActiveGame();updateTicTacToeDisplay();return;
    }
    const target = n === 25 ? 'Bull' : String(n);
    const index = omniCellIndex(target);
    if (index < 0 || ![1,2,3].includes(m) || (n === 25 && m === 3)) return recordDart(null, true);
    selectedMultiplier = m;
    recordDart(index);
    selectedMultiplier = 1;
    updateTicTacToeDisplay();
}

function winningPlayer() {
    for (const line of WIN_LINES) {
        const owner = game.ticTacToe.cells[line[0]].owner;
        if (owner != null && line.every(index => game.ticTacToe.cells[index].owner === owner)) {
            return owner;
        }
    }
    return null;
}

function catsWinner() {
    if (!game.ticTacToe.cells.every(cell => cell.owner != null)) return null;
    const counts = [0, 1].map(playerIndex =>
        game.ticTacToe.cells.filter(cell => cell.owner === playerIndex).length);
    if (counts[0] === counts[1]) return [0, 1];
    return [counts[0] > counts[1] ? 0 : 1];
}

export function commitTurn() {
    document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));
    saveGameState();
    tallyVisit(game, {});
    const playerIndex = game.currentPlayer;
    const claimed = [];
    game.pendingDarts.forEach(dart => {
        if (dart.miss) return;
        const cell = game.ticTacToe.cells[dart.cellIndex];
        if (cell.owner != null) return;
        cell.marks[playerIndex] = Math.min(4, cell.marks[playerIndex] + dart.multiplier);
        if (cell.marks[playerIndex] >= 4) {
            cell.owner = playerIndex;
            claimed.push(dart.cellIndex);
        }
    });
    game.players[playerIndex].throws++;
    game.players[playerIndex].history.push({
        round: game.completedRounds + 1,
        darts: game.pendingDarts.map(dart => ({ ...dart })),
        claimed
    });
    game.pendingDarts = [];

    const lineWinner = winningPlayer();
    if (lineWinner != null) {
        saveActiveGame();
        updateTicTacToeDisplay();
        showWinner(game.players[lineWinner].name, false, true);
        return;
    }
    const catWinners = catsWinner();
    if (catWinners) {
        saveActiveGame();
        updateTicTacToeDisplay();
        showWinner(catWinners.map(index => game.players[index].name).join(' & '), false, true);
        return;
    }

    game.currentPlayer = 1 - game.currentPlayer;
    if (game.currentPlayer === 0) game.completedRounds++;
    selectedMultiplier = 1;
    saveActiveGame();
    updateTicTacToeDisplay();
}

function undoAction() {
    undoLastAction(() => updateTicTacToeDisplay());
}

export function initTicTacToeControls() {
    if (controlsInitialized) return;
    controlsInitialized = true;

    document.getElementById('ticPriority').addEventListener('change',e=>{
        if(!minnesotaMode())return;
        saveGameState();game.ticTacToe.priority=e.target.value==='special'?'special':'number';saveActiveGame();
    });
    document.getElementById('ticCountBed').addEventListener('click',()=>{
        if(!canCountBed())return;
        saveGameState();chooseBed();saveActiveGame();updateTicTacToeDisplay();document.dispatchEvent(new CustomEvent('blakeoutTicBedChoice'));
    });
    document.getElementById('ticKeepBedDarts').addEventListener('click',()=>{
        if(!canCountBed())return;
        saveGameState();keepBedDarts();saveActiveGame();updateTicTacToeDisplay();document.dispatchEvent(new CustomEvent('blakeoutTicBedChoice'));
    });
    const grid = document.getElementById('ticTacToeGrid');
    grid?.addEventListener('pointerdown', event => {
        const cell = event.target.closest('[data-tic-cell]');
        if (!cell) return;
        event.preventDefault();
        recordDart(Number(cell.dataset.ticCell));
    });
    document.querySelectorAll('[data-tic-mult]').forEach(button => {
        button.addEventListener('pointerdown', event => {
            event.preventDefault();
            selectedMultiplier = Number(button.dataset.ticMult);
            updateTicTacToeDisplay();
        });
    });
    document.getElementById('ticMissBtn')?.addEventListener('pointerdown', event => {
        event.preventDefault();
        recordDart(null, true);
    });
    document.getElementById('ticUndoBtn')?.addEventListener('pointerdown', event => {
        event.preventDefault();
        undoAction();
    });
    document.getElementById('ticEndTurnBtn')?.addEventListener('pointerdown', event => {
        event.preventDefault();
        commitTurn();
    });
}

export function resetTicTacToeInput() {
    selectedMultiplier = 1;
}
