import { openCork, corkActive } from './omni/omni-cork.js';
import { showSetup } from './setup.js';
/* ============================================
   Chicago Mode
   Best of 3 legs, alternating game picker
   ============================================ */

import { game, initCricket, saveActiveGame, recordingSession } from './state.js';
import { showModal, hideModal, showWinner, updateUndoRedoButtons } from './ui.js';
import { resetX01Input } from './x01.js';
import { beginScoringLeg } from './scoring-records.js';

const CHICAGO_FINISH = { '301': 'double-in-out', '501': 'double-out' };
const FINISH_OPTIONS = ['open', 'double-out', 'double-in-out'];
function legFinish(mode, value) {
    return FINISH_OPTIONS.includes(value) ? value : CHICAGO_FINISH[mode];
}
// Only unrecorded, individual guest matches may edit names or swap sides.
function canEditSides() {
    return game.chicago?.currentLeg === 1 && !game.chicago.currentGameType &&
        !game.chicago.gamesPlayed.length && !recordingSession() && !game.teamMode &&
        game.players.length === 2 && game.players.every(p=>!p.id&&!p.playerId&&!p.rosterEmail&&!p.bot);
}
function syncSideAction() {
    const apply=document.getElementById('chicagoSaveSides');
    const dirty=canEditSides()&&['chicagoHome','chicagoAway'].some((id,i)=>document.getElementById(id).value.trim()!==game.players[i].name);
    apply.disabled=!dirty;
    apply.classList.toggle('chicago-dirty',!!dirty);
}
function pendingStarter() {
    const pick=game.chicago?.pendingStarter;
    return pick?.leg===game.chicago.currentLeg&&Number.isInteger(pick.index)&&pick.index>=0&&pick.index<game.players.length?pick.index:null;
}
function setPickerPending(on) {
    const screen=document.getElementById('gameScreen');
    if(on)screen.dataset.chicagoPending='true';else delete screen.dataset.chicagoPending;
    screen.inert=on;
}
function pausePicker() {
    if(!game.chicago||game.chicago.currentGameType||corkActive())return;
    saveActiveGame();
    hideModal('chicagoGameModal');
    setPickerPending(false);
    showSetup();
    document.getElementById('resumeGameBtn')?.focus({preventScroll:true});
}
function syncPickerActions() {
    const cork=game.chicago.cork?.leg===game.chicago.currentLeg;
    const modal=document.getElementById('chicagoGameModal');
    modal.dataset.corkComplete=String(cork);
    document.getElementById('chicagoNextPrompt').textContent=cork
        ? 'Next: choose a game to begin.'
        : 'Cork is optional. Throw for the starter, or skip cork and choose a game to begin.';
    document.getElementById('chicagoCorkBtn').textContent=cork?'🎯 Cork for starter again':'🎯 Cork for starter (optional)';
}
function syncSides() {
    const sides=document.getElementById('chicagoSides');
    sides.hidden=!canEditSides();
    if(!sides.hidden) {
        document.getElementById('chicagoHome').value=game.players[0].name;
        document.getElementById('chicagoAway').value=game.players[1].name;
        document.getElementById('homeName').textContent=game.players[0].name;
        document.getElementById('awayName').textContent=game.players[1].name;
        document.getElementById('chicagoSideStatus').textContent='';
    }
    syncSideAction();
}
function applySideNames() {
    if(!canEditSides())return true;
    const names=['chicagoHome','chicagoAway'].map(id=>document.getElementById(id).value.trim());
    const status=document.getElementById('chicagoSideStatus');
    if(!names.every(Boolean)||names[0].toLowerCase()===names[1].toLowerCase()){
        status.textContent='Enter two different player names.';return false;
    }
    if(names.every((name,i)=>name===game.players[i].name))return true;
    const hadCork=game.chicago.cork?.leg===1;
    game.players.forEach((p,i)=>p.name=names[i]);
    delete game.chicago.cork;
    delete game.chicago.pendingStarter;
    saveActiveGame();showChicagoGameSelection();
    status.textContent=hadCork?'Names changed. Cork cleared; throw again to decide the starter.':'Player names updated.';
    return true;
}
function swapSides() {
    if(!canEditSides()||!applySideNames())return;
    game.players.reverse();
    game.chicago.legWins.reverse();
    if(game.chicago.cork?.leg===1)game.chicago.cork.winner=1-game.chicago.cork.winner;
    if(pendingStarter()!=null)game.chicago.pendingStarter.index=1-game.chicago.pendingStarter.index;
    saveActiveGame();showChicagoGameSelection();
    document.getElementById('chicagoSideStatus').textContent='Home and Away swapped.';
}
export function initChicagoControls() {
    document.getElementById('chicagoBackBtn').addEventListener('click',pausePicker);
    document.addEventListener('keydown',event=>{
        if(event.key!=='Escape'||document.querySelector('dialog[open]')||document.getElementById('chicagoGameModal').style.display==='none')return;
        event.preventDefault();pausePicker();
    });
    for(const id of ['chicagoHome','chicagoAway'])document.getElementById(id).addEventListener('input',syncSideAction);
    document.getElementById('chicagoStarter').addEventListener('change',event=>{
        if(!game.chicago||game.chicago.currentGameType)return;
        const index=Number(event.target.value);
        if(Number.isInteger(index)&&index>=0&&index<game.players.length){
            game.chicago.pendingStarter={leg:game.chicago.currentLeg,index};saveActiveGame();
        }
    });
    document.getElementById('chicagoSaveSides').addEventListener('click',applySideNames);
    document.getElementById('chicagoSwapSides').addEventListener('click',swapSides);
    for (const mode of ['301', '501']) {
        document.getElementById('chicagoFinish' + mode).addEventListener('change', event => {
            if (!game.chicago || game.chicago.currentGameType) return;
            game.chicago.finishByGame ||= {};
            game.chicago.finishByGame[mode] = legFinish(mode, event.target.value);
            saveActiveGame();
        });
    }
    // Chicago game selection buttons
    document.querySelectorAll('[data-chicago]').forEach(btn => {
        btn.addEventListener('click', () => {
            selectChicagoGame(btn.dataset.chicago);
        });
    });

    document.getElementById('chicagoCorkBtn').addEventListener('click', () => {
        if (!game.chicago || game.chicago.currentGameType || !applySideNames()) return;
        const leg = game.chicago.currentLeg;
        openCork(game.players, winner => {
            if (!game.chicago || game.chicago.currentGameType || game.chicago.currentLeg !== leg) return;
            game.chicago.cork = { leg, winner };
            game.chicago.pendingStarter = { leg, index:winner };
            const field = document.getElementById('chicagoStarterField');
            field.hidden = false;
            document.getElementById('chicagoStarter').value = String(winner);
            document.getElementById('chicagoCorkResult').textContent = game.players[winner].name + ' won the cork.';
            syncPickerActions();saveActiveGame();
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
    setPickerPending(true);
    syncSides();
    syncPickerActions();
    const picker = game.chicago.whoPicksNext;
    const playerName = game.players[picker].name;
    const remaining = game.chicago.gamesRemaining;

    document.getElementById('chicagoGameTitle').textContent = `Leg ${game.chicago.currentLeg}: pick the game`;
    document.getElementById('chicagoMatchRecord').textContent=game.players.map((player,index)=>player.name+' '+game.chicago.legWins[index]).join(' · ');
    document.getElementById('chicagoPlayerPicking').textContent = `${playerName} chooses.`;
    const starter = document.getElementById('chicagoStarter');
    if (starter) {
        const cork = game.chicago.cork?.leg === game.chicago.currentLeg ? game.chicago.cork.winner : null;
        document.getElementById('chicagoStarterField').hidden = game.chicago.currentLeg === 1 && cork == null;
        starter.replaceChildren(...game.players.map((player, index) => new Option(player.name, index)));
        starter.value = String(pendingStarter() ?? cork ?? 0);
        document.getElementById('chicagoCorkResult').textContent = cork != null ? game.players[cork].name + ' won the cork.' : '';
    }

    document.getElementById('chicagoCricketBtn').style.display = remaining.includes('cricket') ? '' : 'none';
    for (const mode of ['301', '501']) {
        document.getElementById('chicagoGame' + mode).hidden = !remaining.includes(mode);
        const select = document.getElementById('chicagoFinish' + mode);
        select.value = legFinish(mode, game.chicago.finishByGame?.[mode]);
    }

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
    if (game.chicago.currentGameType || !game.chicago.gamesRemaining.includes(selectedGame) || !applySideNames()) return;
    hideModal('chicagoGameModal');
    setPickerPending(false);

    game.chicago.gamesRemaining = game.chicago.gamesRemaining.filter(g => g !== selectedGame);
    game.chicago.gamesPlayed.push(selectedGame);
    game.chicago.currentGameType = selectedGame;

    const starter = Number(document.getElementById('chicagoStarter')?.value);
    game.chicago.starter = (game.chicago.currentLeg > 1 || game.chicago.cork?.leg === game.chicago.currentLeg) && Number.isInteger(starter)
        && starter >= 0 && starter < game.players.length ? starter : 0;
    if (selectedGame in CHICAGO_FINISH) {
        game.chicago.finishByGame ||= {};
        game.finishType = game.chicago.finishByGame[selectedGame] = legFinish(selectedGame,
            document.getElementById('chicagoFinish' + selectedGame).value);
    }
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
    showChicagoLegResult(winnerIndex);
}

function showChicagoLegResult(winnerIndex) {
    const winner = game.players[winnerIndex];
    // Check if match is won (2 leg wins) — only reachable with 2 players,
    // since with 3+ players a single player rarely gets 2 of 3 legs.
    const maxWins = Math.max(...game.chicago.legWins);
    if (maxWins >= 2) {
        showWinner(winner.name, false, true);
        return;
    }

    // If all 3 games are used up without a 2-win leader, the match ends on
    // whoever has the most leg wins. Ties declare a co-winner by name list.
    if (game.chicago.gamesRemaining.length === 0) {
        const leaders = [];
        game.players.forEach((p, i) => {
            if (game.chicago.legWins[i] === maxWins) leaders.push(p.name);
        });
        showWinner(leaders.join(' & '), false, true);
        return;
    }

    // Show leg winner modal
    document.getElementById('chicagoLegTitle').textContent = `Leg ${game.chicago.currentLeg}`;
    document.getElementById('chicagoLegWinner').textContent = winner.name;

    const scoreDisplay = game.players.map((p, i) => `${p.name} ${game.chicago.legWins[i]}`).join('   ');
    document.getElementById('chicagoMatchScore').textContent = scoreDisplay;

    document.getElementById('chicagoLegModal').dataset.side = winnerIndex;
    showModal('chicagoLegModal');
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
