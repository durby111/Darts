import { celebrateWinner } from './score-celebrations.mjs';
/* ============================================
   Chicago Mode
   Best of 3 legs, alternating game picker
   ============================================ */

import { game, initCricket, saveActiveGame } from './state.js';
import { showModal, hideModal, showWinner, updateUndoRedoButtons } from './ui.js';
import { resetX01Input } from './x01.js';
import { beginScoringLeg } from './scoring-records.js';

export function initChicagoControls() {
    // Chicago game selection buttons
    document.querySelectorAll('[data-chicago]').forEach(btn => {
        btn.addEventListener('click', () => {
            selectChicagoGame(btn.dataset.chicago);
        });
    });

    // Continue button after leg win
    document.getElementById('chicagoContinueBtn').addEventListener('click', continueChicago);

    // Listen for leg win events from cricket/x01
    document.addEventListener('chicagoLegWin', (e) => {
        handleChicagoLegWin(e.detail.winnerIndex);
    });
}

export function showChicagoGameSelection() {
    const picker = game.chicago.whoPicksNext;
    const playerName = game.players[picker].name;
    const remaining = game.chicago.gamesRemaining;

    document.getElementById('chicagoGameTitle').textContent = `Leg ${game.chicago.currentLeg} - Choose Game`;
    document.getElementById('chicagoPlayerPicking').textContent = `${playerName}'s pick`;
    const starter = document.getElementById('chicagoStarter');
    if (starter) {
        document.getElementById('chicagoStarterField').hidden = game.chicago.currentLeg === 1;
        starter.replaceChildren(...game.players.map((player, index) => new Option(player.name, index)));
    }

    document.getElementById('chicagoCricketBtn').style.display = remaining.includes('cricket') ? 'block' : 'none';
    document.getElementById('chicago301Btn').style.display = remaining.includes('301') ? 'block' : 'none';
    document.getElementById('chicago501Btn').style.display = remaining.includes('501') ? 'block' : 'none';

    showModal('chicagoGameModal');
}

export function resumeChicago() {
    if (game.chicago.lastLegWinnerIndex != null) {
        showChicagoLegResult(game.chicago.lastLegWinnerIndex);
        return true;
    }
    if (!game.chicago.currentGameType) {
        showChicagoGameSelection();
        return true;
    }
    return false;
}

function selectChicagoGame(selectedGame) {
    if (game.chicago.currentGameType || !game.chicago.gamesRemaining.includes(selectedGame)) return;
    hideModal('chicagoGameModal');

    game.chicago.gamesRemaining = game.chicago.gamesRemaining.filter(g => g !== selectedGame);
    game.chicago.gamesPlayed.push(selectedGame);
    game.chicago.currentGameType = selectedGame;

    const starter = Number(document.getElementById('chicagoStarter')?.value);
    game.chicago.starter = game.chicago.currentLeg > 1 && Number.isInteger(starter)
        && starter >= 0 && starter < game.players.length ? starter : 0;
    initChicagoLeg(selectedGame);
}

function initChicagoLeg(gameType) {
    game.players.forEach(player => {
        player.score = 0;
        player.throws = 0;
        player.totalMarks = 0;
        player.history = [];
        player.lastTurnMarks = {};

        if (['301', '501'].includes(gameType)) {
            player.score = parseInt(gameType);
            delete player.cricketData;
        } else if (gameType === 'cricket') {
            player.cricketData = initCricket('cricket');
        }
    });

    game.currentPlayer = game.chicago.starter;
    game.completedRounds = 0;
    game.pendingDarts = [];
    game.currentInput = '';
    game.undoHistory = [];
    game.redoHistory = [];

    // Ensure clean input state for keypad
    resetX01Input();
    game.chicago.lastLegWinnerIndex = null;
    beginScoringLeg(gameType);
    saveActiveGame();

    // Dispatch event so app.js can call updateDisplay
    document.dispatchEvent(new CustomEvent('chicagoLegReady'));
}

function handleChicagoLegWin(winnerIndex) {
    if (game.chicago.lastLegWinnerIndex != null) return;
    game.chicago.legWins[winnerIndex]++;

    // In Chicago rules, the loser of each leg picks the next game.
    // For 2 players, the loser is 1 - winnerIndex. For 3+ players, rotate.
    if (game.players.length === 2) {
        game.chicago.whoPicksNext = 1 - winnerIndex;
    } else {
        game.chicago.whoPicksNext = (game.chicago.whoPicksNext + 1) % game.players.length;
    }

    game.chicago.lastLegWinnerIndex = winnerIndex;
    saveActiveGame();
    showChicagoLegResult(winnerIndex, true);
}

function showChicagoLegResult(winnerIndex, isNew = false) {
    const winner = game.players[winnerIndex];
    // Check if match is won (2 leg wins) — only reachable with 2 players,
    // since with 3+ players a single player rarely gets 2 of 3 legs.
    const maxWins = Math.max(...game.chicago.legWins);
    if (maxWins >= 2) {
        showWinner(winner.name, false, true, winnerIndex, isNew);
        return;
    }

    // If all 3 games are used up without a 2-win leader, the match ends on
    // whoever has the most leg wins. Ties declare a co-winner by name list.
    if (game.chicago.gamesRemaining.length === 0) {
        const leaders = [];
        game.players.forEach((p, i) => {
            if (game.chicago.legWins[i] === maxWins) leaders.push(p.name);
        });
        showWinner(leaders.join(' & '), false, true, winnerIndex, isNew);
        return;
    }

    // Show leg winner modal
    document.getElementById('chicagoLegTitle').textContent = `Leg ${game.chicago.currentLeg} Complete!`;
    document.getElementById('chicagoLegWinner').textContent = `${winner.name} wins!`;

    const scoreDisplay = game.players.map((p, i) => `${p.name}: ${game.chicago.legWins[i]}`).join(' - ');
    document.getElementById('chicagoMatchScore').textContent = scoreDisplay;

    showModal('chicagoLegModal');
    if (isNew) celebrateWinner(winner.name, { leg: true });
}

function continueChicago() {
    if (game.chicago.lastLegWinnerIndex == null) return;
    hideModal('chicagoLegModal');

    game.chicago.currentLeg++;
    game.chicago.currentGameType = null;
    game.chicago.lastLegWinnerIndex = null;
    saveActiveGame();
    showChicagoGameSelection();
}
