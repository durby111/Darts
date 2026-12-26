import {initSharkTank,isEscalatingShark,sharkVisit} from './shark-tank.mjs';
import { initDash, finishDashVisit } from './dash.mjs';
import { record121HeatVisit } from './game121-heatmap.mjs?v=20261226-shark-dash';
import { record121MemberVisit, mode121, start121For, win121Increment, apply121Outcome } from './game121-modes.mjs?v=20261226-shark-dash';

import {activeBot,recordPracticeTurn} from './bot.mjs'
import {games} from './games.mjs?v=20261226-shark-dash'
let game;
export const use=g=>(game=g);
export const def=id=>games.find(x=>x.id===id)
export const currentThrower=(i=game.currentPlayer)=>game.teamMode?game.teams[i].members[game.teams[i].rotationIndex]:game.players[i]
function advanceRotation(i){let t=game.teams[i]; t.rotationIndex=(t.rotationIndex+1)%t.members.length}
function showWinner(name,blake=false){game.result={name,blake}}
function recordTurn(data){game.stat=data}
const recordingSession=()=>!!game.event
export function generateChaosTargets() {
    const pool = [];
    for (let n = 1; n <= 20; n++) pool.push(n);
    for (let i = pool.length - 1; i > pool.length - 1 - 6; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const picked = pool.slice(-6).sort((a, b) => b - a).map(String);
    picked.push('Bull');
    return picked;
}
export function generateWildcardTargets() {
    const pool = [];
    for (let n = 7; n <= 20; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 6).map(String).concat('Bull');
}
export function createCricketTargetState() {
    return {
        marks: 0,
        closed: false,
        closedInOneTurn: false,
        marksBeforeClose: 0,
        showBoobie: false,
        maxMarks: 3
    };
}
export function brisketTargets(start = 1, bull = true) {
    if (!Number.isInteger(start) || start < 1 || start > 15) throw new RangeError('Brisket starts from 1 to 15: six targets within 1–20.');
    const targets = Array.from({ length: 6 }, (_, index) => String(start + index));
    return bull ? [...targets, 'Bull'] : targets;
}
export function initCricket(type, includeBulls = false, brisketOptions = {}) {
    let targets;
    if (type === 'cricket' || type === 'quickie' || type === 'cutthroat') {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull'];
    } else if (type === 'brisket') {
        targets = brisketTargets(brisketOptions.start ?? 1, brisketOptions.bull !== false);
    } else if (type === 'spanish') {
        targets = includeBulls
            ? ['20', '19', '18', '17', '16', '15', '14', '13', '12', '11', '10', 'Bull']
            : ['20', '19', '18', '17', '16', '15', '14', '13', '12', '11', '10'];
    } else if (type === 'bullshit') {
        targets = Array.from({ length: 10 }, (_, i) => String(10 - i));
        if (includeBulls) targets.push('Bull');
    } else if (type === 'chaos') {
        targets = generateChaosTargets();
    } else if (type === 'wildcard') {
        targets = generateWildcardTargets();
    } else if (type === 'minnesota') {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull', 'Triples', 'Doubles', 'Bed'];
    } else {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull'];
    }
    game.cricketTargets = targets;
    const data = {};
    targets.forEach(t => {
        data[t] = createCricketTargetState();
    });
    return data;
}
export const checkoutChart = {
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
const ROUND_BUCKETS = [180, 160, 140, 120, 100, 60];
// 121: the dart limit is per player; dartsThrown counts everyone's darts this leg.
const sides=()=>Math.max(1,game.players.length)
export const darts121Left=()=>Math.max(0,game.game121.dartsPerLeg-3*Math.floor(game.game121.dartsThrown/3/sides()))
const darts121PerPlayer=()=>3*Math.ceil(game.game121.dartsThrown/3/sides())
const darts121Gone=()=>game.game121.dartsThrown>=game.game121.dartsPerLeg*sides()
export function record121Round(score) {
    const g121 = game.game121;
    if (!g121) return;
    g121.roundsByPlayer = g121.roundsByPlayer || {};
    const pi = game.currentPlayer;
    if (!g121.roundsByPlayer[pi]) {
        g121.roundsByPlayer[pi] = { 180: 0, 160: 0, 140: 0, 120: 0, 100: 0, 60: 0 };
    }
    const buckets = g121.roundsByPlayer[pi];
    if (score >= 180) buckets[180]++;
    else if (score >= 160) buckets[160]++;
    else if (score >= 140) buckets[140]++;
    else if (score >= 120) buckets[120]++;
    else if (score >= 100) buckets[100]++;
    else if (score >= 60) buckets[60]++;
}
export function handle121LegEnd(won, checkoutScore = 0) {
    const g121 = game.game121;
    const playerIndex = game.currentPlayer;
    const starts = game.players.map((_, i) => start121For(g121, i));
    g121.legResults.push({
        winner: won ? playerIndex : -1,
        ...(won && g121.cooperativeTeam ? { checkoutThrowerId: currentThrower(playerIndex)?.id, checkoutThrower: currentThrower(playerIndex)?.name } : {}),
        checkout: checkoutScore,
        startingScore: starts[playerIndex],
        dartsUsed: darts121PerPlayer(),
        ...(mode121(g121) !== 'vs' ? { startingScores: starts } : {})
    });
    if (won) g121.legsWon[playerIndex]++;
    const nextStarts = apply121Outcome(g121, game.players.length, won ? playerIndex : -1);
    const totalLegs = g121.totalLegs;
    const isInfinite = totalLegs === 'infinite' || totalLegs === Infinity;
    if (!isInfinite && g121.currentLeg >= totalLegs) {
        showWinner(Math.max(...g121.legsWon)>0?game.players.filter((p,i)=>g121.legsWon[i]===Math.max(...g121.legsWon)).map(p=>p.name).join(" & "):"No checkouts");
        return;
    }
    if (g121.cooperativeTeam) advanceRotation(playerIndex);
    g121.currentLeg++;
    g121.dartsThrown = 0;
    game.players.forEach((p,i) => {
        p.score = nextStarts[i];
        p.history = [];
    });
game.completedRounds=0;
}
function finished(index) { return !!game.minnesotaPlaces?.order.includes(index); }
function nextActivePlayer() {
    for (let step = 1; step <= game.players.length; step++) {
        const index = (game.currentPlayer + step) % game.players.length;
        if (!finished(index)) return index;
    }
    return game.currentPlayer;
}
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
function rerollWildcardTargets() {
    if (!isWildcard()) return;
    const currentNumbers = game.cricketTargets.filter(target => target !== 'Bull');
    const changing = currentNumbers.filter(target =>
        !game.players.some(player => player.cricketData[target].marks > 0));
    if (!changing.length) return;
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
    showWinner(leaders.map(player => player.name).join(' & '), false, true);
    return true;
}
export function cricketConfirm() {
    if (game.pendingDarts.length === 0) return;
    const originalPlayers = recordingSession() ? JSON.parse(JSON.stringify(game.players)) : null;
    const player = game.players[game.currentPlayer];
    const lastTurnMarks = {};
    let isBlakeout = false;
    let actualDarts = 0;
    let scoringMarks = 0;
    const pointsBefore = player.score;
    const opponentPointsBefore = game.players.reduce((sum, p, i) => sum + (i === game.currentPlayer ? 0 : p.score), 0);
    const turnPoints = () => isCutThroat() ? game.players.reduce((sum, p, i) => sum + (i === game.currentPlayer ? 0 : p.score), 0) - opponentPointsBefore : player.score - pointsBefore;
    const preTurnMarks = {};
    for (const dart of game.pendingDarts) {
        if (dart.target === 'MISS') continue;
        if (preTurnMarks[dart.target] === undefined) {
            preTurnMarks[dart.target] = player.cricketData[dart.target].marks;
        }
    }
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
            if (isCutThroat()) penalizeOpenOpponents(target, dart.specialScore, (i, points) => { game.players[i].score += points; });
            else if (!recordingSession() || (game.cricketPoints && game.players.some((p, i) =>
                i !== game.currentPlayer && !finished(i) && !p.cricketData[target].closed))) player.score += dart.specialScore;
            cricketData.marks = Math.min(cricketData.marks + 1, maxMarks);
        } else {
            const newMarks = marksBefore + multiplier;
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
        if (cricketData.marks >= maxMarks && !cricketData.closed) {
            cricketData.closed = true;
            cricketData.marksBeforeClose = preTurnMarks[target] || 0;
            cricketData.closedInOneTurn = cricketData.marksBeforeClose === 0;
        }
        const faceValue = target === 'Bull' ? 25 : Number(target);
        const scored = isCutThroat() ? Math.max(0, ...game.players.map((p, i) => i === game.currentPlayer ? 0 : p.score - opponentScores[i])) : Math.max(0, player.score - scoreBefore);
        const gained = Math.max(0, cricketData.marks - marksBefore);
        const earned = gained + (faceValue > 0 ? scored / faceValue : (dart.specialScore > 0 && scored > 0 ? 1 : 0));
        scoringMarks += earned;
        const credited = dart.specialScore !== undefined ? Math.min(1, earned) : earned;
        if (credited > 0) lastTurnMarks[target] = (lastTurnMarks[target] || 0) + credited;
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
    player.throws++;
    let turnMarks = 0;
    Object.values(lastTurnMarks).forEach(v => { turnMarks += v; });
    player.totalMarks += recordingSession() ? scoringMarks : turnMarks;
    recordPracticeTurn(game, turnPoints(), turnMarks);
    const allTargetsClosed = game.cricketTargets.every(t => player.cricketData[t].closed);
    if (allTargetsClosed) {
        const hasWon = hasWinningScore(player);
        if (hasWon) {
            recordTurn({ points: turnPoints(), darts: actualDarts, marks: scoringMarks });
            player.lastTurnMarks = lastTurnMarks;
            game.pendingDarts = [];
            if (game.minnesotaPlaces?.phase === 'playing') {
                settlePlaces();
            } else {
                showWinner(player.name, isBlakeout);
                if (game.type === 'minnesota' && game.players.length >= 3) {
                    game.minnesotaPlaces = { id: crypto.randomUUID(), phase: 'offered', locked: false, order: [game.currentPlayer], turns: [] };
                }
            }
            return;
        }
    }
    if (recordingSession() && actualDarts < 3) {
        game.players = originalPlayers;
        throw Error('Record all three darts, including misses, unless checking out.')
    }
    recordTurn({ points: turnPoints(), darts: actualDarts, marks: scoringMarks });
    player.lastTurnMarks = lastTurnMarks;
    if (game.teamMode) advanceRotation(game.currentPlayer);
    const nextPlayer = nextActivePlayer();
    game.players[nextPlayer].lastTurnMarks = null;
    if (game.chicago ? nextPlayer === (game.chicago.starter ?? 0) : nextPlayer <= game.currentPlayer) {
        game.completedRounds++;
    }
    game.currentPlayer = nextPlayer;
    game.pendingDarts = [];
    settlePlaces();
    rerollWildcardTargets();
    if (finishQuickieAtLimit()) return;
}
function makeHistoryEntry(score, bust = false, thrower = null, miss = false) {
    if (!bust && !thrower && !miss) return score;
    const entry = { score };
    if (bust) entry.bust = true;
    if (miss) entry.miss = true;
    if (thrower) entry.thrower = thrower;
    return entry;
}
function submitCountUpScore(score, opts, player, thrower) {
    player.score += score;
    player.history.push(makeHistoryEntry(score, false, thrower, !!opts.miss));
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    const totalRounds = game.countUp.totalRounds || 8;
    if (isLastPlayer && game.completedRounds + 1 >= totalRounds) {
        game.completedRounds = totalRounds;
        const high = Math.max(...game.players.map(p => p.score));
        const winners = game.players.filter(p => p.score === high).map(p => p.name);
        showWinner(winners.join(' & '), false, true);
        return;
    }
    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === 0) game.completedRounds++;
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
    if (finalScore === target) {
        showWinner(player.name);
        return;
    }
    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === 0) game.completedRounds++;
}
function submitSharkTankScore(score, opts, player, thrower) {
    const shark = game.sharkTank;
    const playerIndex = game.currentPlayer;
    if(isEscalatingShark(shark)){
        const result=sharkVisit(shark,playerIndex,score);
        player.history.push({score,sharkRound:shark.round-(result.failed?1:0),bites:result.failed?1:0,...(opts.miss?{miss:true}:{}),...(thrower?{thrower}:{})});
        if(game.teamMode)advanceRotation(playerIndex);
        game.completedRounds=shark.round-1;
        game.currentPlayer=result.winner===null?result.next:result.winner;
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
    if (survivors.length <= 1) {
        const winnerNames = survivors.length
            ? [game.players[survivors[0]].name]
            : active.map(index => game.players[index].name);
        showWinner(winnerNames.join(' & '), false, true);
        return;
    }
    game.currentPlayer = survivors[0];
}
export const baseball=(()=>{
const TOTAL_INNINGS = 9;
function initBaseballState(variant) {
    return {
        variant: variant || 'standard',
        inning: 1,
        inExtras: false,
        extraInning: 0,
        turnHits: 0
    };
}
function currentTarget() {
    const bb = game.baseball;
    if (!bb) return null;
    if (bb.inExtras) {
        const extras = [15, 16, 17, 18, 19, 20, 25];
        return { label: 'Extra ' + (bb.extraInning + 1), value: extras[bb.extraInning % extras.length] };
    }
    if (bb.variant === 'stretch' && bb.inning === 7) {
        return { label: 'Stretch (Bull)', value: 'Bull' };
    }
    return { label: 'Inning ' + bb.inning, value: bb.inning };
}
function describeHitButtons() {
    const bb = game.baseball;
    if (!bb) return { single: 'Single (+1)', double: 'Double (+2)', triple: 'Triple (+3)', tripleEnabled: true };
    if (bb.variant === 'stretch' && bb.inning === 7 && !bb.inExtras) {
        return {
            single: 'Outer Bull (+1)',
            double: 'Inner Bull (+2)',
            triple: '—',
            tripleEnabled: false
        };
    }
    return { single: 'Single (+1)', double: 'Double (+2)', triple: 'Triple (+3)', tripleEnabled: true };
}
function commitTurn(runs) {
    const bb = game.baseball;
    const player = game.players[game.currentPlayer];
    player.score += runs;
    player.history.push({
        inning: bb.inExtras ? ('X' + (bb.extraInning + 1)) : bb.inning,
        runs
    });
    bb.turnHits = 0;
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    if (bb.inExtras) {
        bb.extraInning++;
        if (isResolved()) return finishMatch();
        return { matchOver: false };
    }
    if (bb.inning < TOTAL_INNINGS) {
        bb.inning++;
        return { matchOver: false };
    }
    if (bb.variant === 'extras' && !isResolved()) {
        bb.inExtras = true;
        bb.extraInning = 0;
        return { matchOver: false };
    }
    return finishMatch();
}
function isResolved() {
    const scores = game.players.map(p => p.score);
    const max = Math.max(...scores);
    return scores.filter(s => s === max).length === 1;
}
function finishMatch() {
    const scores = game.players.map(p => p.score);
    const max = Math.max(...scores);
    const winners = game.players.filter(p => p.score === max).map(p => p.name);
    showWinner(winners.join(' & '), false, true);
    return { matchOver: true };
}
return {initBaseballState,currentTarget,describeHitButtons,commitTurn,init:initBaseballState}
})();
export const bermuda=(()=>{
const CLASSIC_TARGETS = [
    { value: 12, label: '12', kind: 'number' },
    { value: 13, label: '13', kind: 'number' },
    { value: 14, label: '14', kind: 'number' },
    { value: 15, label: '15', kind: 'number' },
    { value: 'D', label: 'Doubles', kind: 'ring', halves: true },
    { value: 16, label: '16', kind: 'number' },
    { value: 17, label: '17', kind: 'number' },
    { value: 18, label: '18', kind: 'number' },
    { value: 'T', label: 'Triples', kind: 'ring', halves: true },
    { value: 19, label: '19', kind: 'number' },
    { value: 20, label: '20', kind: 'number' },
    { value: 25, label: '25 (Outer Bull)', kind: 'bull', halves: true },
    { value: 'BULL', label: 'Bullseye (50)', kind: 'bull', halves: true }
];
const SIMPLE_TARGETS = [12, 13, 14, 15, 16, 17, 18, 19, 20]
    .map(n => ({ value: n, label: String(n), kind: 'number' }));
function targetsFor(variant) {
    if (variant === 'simple') return SIMPLE_TARGETS;
    return CLASSIC_TARGETS;
}
function initBermudaState(variant) {
    return {
        variant: variant || 'halveit',
        targetIndex: 0,
        turnScore: 0
    };
}
function currentTarget() {
    const bm = game.bermuda;
    if (!bm) return null;
    const targets = targetsFor(bm.variant);
    return targets[bm.targetIndex];
}
function describeHitButtons() {
    const bm = game.bermuda;
    if (!bm) return { single: 'Single', double: 'Double', triple: 'Triple', tripleEnabled: true };
    const t = currentTarget();
    if (!t) return { single: 'Single', double: 'Double', triple: 'Triple', tripleEnabled: true };
    if (t.kind === 'ring') {
        if (t.value === 'D') return { single: 'Any Double (+2×N)', double: '—', triple: '—', tripleEnabled: false, doubleEnabled: false };
        if (t.value === 'T') return { single: 'Any Triple (+3×N)', double: '—', triple: '—', tripleEnabled: false, doubleEnabled: false };
    }
    if (t.kind === 'bull') {
        if (t.value === 25) return { single: 'Outer (+25)', double: 'Inner (+50)', triple: '—', tripleEnabled: false };
        if (t.value === 'BULL') return { single: 'Inner Bull (+50)', double: '—', triple: '—', tripleEnabled: false, doubleEnabled: false };
    }
    return { single: 'Single (+N)', double: 'Double (+2N)', triple: 'Triple (+3N)', tripleEnabled: true };
}
function pointsForHit(kind) {
    const t = currentTarget();
    if (!t) return 0;
    if (t.kind === 'number') {
        if (kind === 'single') return t.value;
        if (kind === 'double') return t.value * 2;
        if (kind === 'triple') return t.value * 3;
    }
    if (t.kind === 'ring') {
        const mult = t.value === 'D' ? 2 : 3;
        return mult * 20;
    }
    if (t.kind === 'bull') {
        if (t.value === 25) return kind === 'double' ? 50 : 25;
        if (t.value === 'BULL') return 50;
    }
    return 0;
}
function commitTurn(turnScore, anyHit) {
    const bm = game.bermuda;
    const player = game.players[game.currentPlayer];
    const t = currentTarget();
    const halves = bm.variant === 'halveit' || (bm.variant === 'classic' && t && t.halves);
    if (turnScore === 0 && halves && anyHit === false) {
        player.score = Math.floor(player.score / 2);
        player.history.push({ target: t ? t.label : '?', scored: 0, halved: true });
    } else {
        player.score += turnScore;
        player.history.push({ target: t ? t.label : '?', scored: turnScore, halved: false });
    }
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    const targets = targetsFor(bm.variant);
    bm.targetIndex++;
    if (bm.targetIndex >= targets.length) {
        return finishMatch();
    }
    return { matchOver: false };
}
function finishMatch() {
    const max = Math.max(...game.players.map(p => p.score));
    const winners = game.players.filter(p => p.score === max).map(p => p.name);
    showWinner(winners.join(' & '), false, true);
    return { matchOver: true };
}
return {initBermudaState,currentTarget,describeHitButtons,pointsForHit,commitTurn,init:initBermudaState}
})();
export const golf=(()=>{
const STROKE_PLAY = { single: 3, double: 2, triple: 1, miss: 5 };
const STABLEFORD = { single: 1, double: 3, triple: 4, miss: 0 };
function initGolfState(variant) {
    return {
        variant: variant || '18hole',
        currentHole: 1
    };
}
function totalHoles(variant) {
    return variant === '9hole' ? 9 : 18;
}
function scoringTable() {
    const g = game.golf;
    if (!g || g.variant !== 'stableford') return STROKE_PLAY;
    return STABLEFORD;
}
function currentTarget() {
    const g = game.golf;
    if (!g) return null;
    return { label: 'Hole', value: g.currentHole, kind: 'number' };
}
function describeHitButtons() {
    const g = game.golf;
    const isStableford = g && g.variant === 'stableford';
    if (isStableford) {
        return {
            single: 'Single (+1pt)',
            double: 'Double (+3pt)',
            triple: 'Triple (+4pt)',
            tripleEnabled: true
        };
    }
    return {
        single: 'Single (3)',
        double: 'Double (2)',
        triple: 'Triple (1)',
        tripleEnabled: true
    };
}
function pointsForHit(kind) {
    return scoringTable()[kind] || 0;
}
function missPenalty() {
    return scoringTable().miss;
}
function isLowerBetter() {
    const g = game.golf;
    return !(g && g.variant === 'stableford');
}
function commitTurn(score) {
    const g = game.golf;
    const player = game.players[game.currentPlayer];
    player.score += score;
    player.history.push({ hole: g.currentHole, score });
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    g.currentHole++;
    if (g.currentHole > totalHoles(g.variant)) {
        return finishMatch();
    }
    return { matchOver: false };
}
function finishMatch() {
    const scores = game.players.map(p => p.score);
    const target = isLowerBetter() ? Math.min(...scores) : Math.max(...scores);
    const winners = game.players.filter(p => p.score === target).map(p => p.name);
    showWinner(winners.join(' & '), false, true);
    return { matchOver: true };
}
return {initGolfState,currentTarget,describeHitButtons,pointsForHit,missPenalty,isLowerBetter,commitTurn,init:initGolfState}
})();
export const shanghai=(()=>{
function initShanghaiState(variant) {
    return {
        variant: variant || 'rounds17',
        round: 1
    };
}
function totalRounds(variant) {
    return variant === 'rounds120' ? 20 : 7;
}
function currentTarget() {
    const sh = game.shanghai;
    if (!sh) return null;
    return { label: 'Round ' + sh.round, value: sh.round, kind: 'number' };
}
function describeHitButtons() {
    const sh = game.shanghai;
    if (!sh) return { single: 'Single', double: 'Double', triple: 'Triple', tripleEnabled: true };
    const n = sh.round;
    return {
        single: `Single (+${n})`,
        double: `Double (+${n * 2})`,
        triple: `Triple (+${n * 3})`,
        tripleEnabled: true
    };
}
function pointsForHit(kind) {
    const sh = game.shanghai;
    if (!sh) return 0;
    const mult = kind === 'triple' ? 3 : kind === 'double' ? 2 : 1;
    return sh.round * mult;
}
function isShanghaiTurn(hits) {
    if (!hits || hits.length < 3) return false;
    const kinds = new Set(hits.map(h => h.kind));
    return kinds.has('single') && kinds.has('double') && kinds.has('triple');
}
function commitTurn(turnScore, hits) {
    const sh = game.shanghai;
    const player = game.players[game.currentPlayer];
    player.score += turnScore;
    player.history.push({ round: sh.round, scored: turnScore, shanghai: isShanghaiTurn(hits) });
    if (isShanghaiTurn(hits)) {
        showWinner(`${player.name} — SHANGHAI on ${sh.round}s!`, false, true);
        return { matchOver: true };
    }
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    sh.round++;
    if (sh.round > totalRounds(sh.variant)) {
        return finishMatch();
    }
    return { matchOver: false };
}
function finishMatch() {
    const max = Math.max(...game.players.map(p => p.score));
    const winners = game.players.filter(p => p.score === max).map(p => p.name);
    showWinner(winners.join(' & '), false, true);
    return { matchOver: true };
}
return {initShanghaiState,totalRounds,currentTarget,describeHitButtons,pointsForHit,isShanghaiTurn,commitTurn,init:initShanghaiState}
})();
export const hammer=(()=>{
const BASE_TARGETS = [20, 19, 18, null, 17, 16, 15, null];
function randomWildTarget() {
    const choices = [12, 13, 14, 15, 16, 17, 18, 19, 20, 'Bull'];
    return choices[Math.floor(Math.random() * choices.length)];
}
function initHammerState() {
    return {
        round: 1,
        targets: BASE_TARGETS.map(target => target == null ? randomWildTarget() : target),
        tiebreaker: false,
        tiebreakerTarget: null
    };
}
function currentTarget() {
    const hammer = game.hammer;
    if (!hammer) return null;
    const value = hammer.tiebreaker
        ? hammer.tiebreakerTarget
        : hammer.targets[hammer.round - 1];
    return {
        label: hammer.tiebreaker ? 'Tie Breaker' : `Round ${hammer.round} of 8`,
        value,
        kind: value === 'Bull' ? 'bull' : 'number'
    };
}
function faceValue() {
    const target = currentTarget();
    return target?.value === 'Bull' ? 25 : Number(target?.value || 0);
}
function describeHitButtons() {
    const target = currentTarget();
    const value = faceValue();
    const isBull = target?.value === 'Bull';
    return {
        single: isBull ? 'Outer Bull' : `Single ${target?.value}`,
        double: isBull ? 'Inner Bull' : `Double ${target?.value}`,
        triple: isBull ? '—' : `Triple ${target?.value}`,
        tripleEnabled: !isBull,
        miss: 'Miss Dart',
        missEnabled: true,
        baseSingle: value
    };
}
function pointsForHit(kind) {
    const value = faceValue();
    if (kind === 'triple') return value * 3;
    if (kind === 'double') return value * 2;
    if (kind === 'single') return value;
    return 0;
}
function turnScore(hits) {
    const finalRound = game.hammer && (game.hammer.round === 8 || game.hammer.tiebreaker);
    const positionMultipliers = finalRound ? [1, 3, 5] : [1, 2, 3];
    return (hits || []).reduce((total, hit, index) =>
        total + (hit.kind === 'miss' ? 0 : hit.points * positionMultipliers[index]), 0);
}
function hitMarks(hits) {
    return (hits || []).reduce((marks, hit) => {
        if (hit.kind === 'triple') return marks + 3;
        if (hit.kind === 'double') return marks + 2;
        if (hit.kind === 'single') return marks + 1;
        return marks;
    }, 0);
}
function highestMprPlayers(players) {
    const mprs = players.map(player => player.throws
        ? player.totalMarks / player.throws
        : 0);
    const high = Math.max(...mprs);
    return players.filter((player, index) => mprs[index] === high);
}
function finishMatch(afterTiebreaker = false) {
    const high = Math.max(...game.players.map(player => player.score));
    let leaders = game.players.filter(player => player.score === high);
    if (leaders.length > 1 && !afterTiebreaker) {
        game.hammer.tiebreaker = true;
        game.hammer.tiebreakerTarget = randomWildTarget();
        return { matchOver: false };
    }
    if (leaders.length > 1 && afterTiebreaker) {
        leaders = highestMprPlayers(leaders);
    }
    showWinner(leaders.map(player => player.name).join(' & '), false, true);
    return { matchOver: true };
}
function commitTurn(_displayTotal, hits) {
    const hammer = game.hammer;
    const player = game.players[game.currentPlayer];
    const scoringHits = (hits || []).filter(hit => hit.kind !== 'miss');
    const dropped = scoringHits.length === 0;
    const score = dropped ? -(faceValue() * 3) : turnScore(hits);
    player.score += score;
    player.throws++;
    player.totalMarks += hitMarks(hits);
    player.history.push({
        round: hammer.tiebreaker ? 'TB' : hammer.round,
        target: currentTarget()?.value,
        score,
        dropped,
        hits: (hits || []).map(hit => hit.kind)
    });
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    if (hammer.tiebreaker) {
        return finishMatch(true);
    }
    if (hammer.round < 8) {
        hammer.round++;
        return { matchOver: false };
    }
    return finishMatch(false);
}
return {initHammerState,currentTarget,describeHitButtons,pointsForHit,turnScore,commitTurn,init:initHammerState}
})();
export const robinhood=(()=>{
function initRobinHoodState() {
    return { round: 1, totalRounds: 10 };
}
function currentTarget() {
    const robin = game.robinHood;
    if (!robin) return null;
    return { label: `Round ${robin.round} of ${robin.totalRounds}`, value: 'Bull', kind: 'bull' };
}
function describeHitButtons() {
    return {
        single: 'Outer Bull (+100)',
        double: 'Inner Bull (+200)',
        triple: '—',
        tripleEnabled: false
    };
}
function pointsForHit(kind) {
    if (kind === 'double') return 200;
    if (kind === 'single') return 100;
    return 0;
}
function commitTurn(turnScore, hits) {
    const robin = game.robinHood;
    const player = game.players[game.currentPlayer];
    player.score += turnScore;
    player.throws++;
    player.history.push({
        round: robin.round,
        score: turnScore,
        outerBulls: hits.filter(hit => hit.kind === 'single').length,
        innerBulls: hits.filter(hit => hit.kind === 'double').length
    });
    const isLastPlayer = game.currentPlayer === game.players.length - 1;
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (!isLastPlayer) return { matchOver: false };
    game.completedRounds++;
    if (robin.round < robin.totalRounds) {
        robin.round++;
        return { matchOver: false };
    }
    const high = Math.max(...game.players.map(candidate => candidate.score));
    const winners = game.players.filter(candidate => candidate.score === high).map(candidate => candidate.name);
    showWinner(winners.join(' & '), false, true);
    return { matchOver: true };
}
return {initRobinHoodState,currentTarget,describeHitButtons,pointsForHit,commitTurn,init:initRobinHoodState}
})();
export const doubledown=(()=>{
const CRICKET_TARGETS = ['20', '19', '18', '17', '16', '15'];
let controlsInitialized = false;
function randomRequiredDoubles() {
    const values = Array.from({ length: 13 }, (_, index) => index + 2);
    for (let i = values.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [values[i], values[j]] = [values[j], values[i]];
    }
    return values.slice(0, 2);
}
function blankProgress() {
    return {
        doubles: [false, false],
        cricket: Object.fromEntries(CRICKET_TARGETS.map(target => [target, 0])),
        doubleOne: false
    };
}
function initDoubleDownState(playerCount) {
    return {
        requiredDoubles: randomRequiredDoubles(),
        progress: Array.from({ length: playerCount }, blankProgress)
    };
}
function effectiveProgress(playerIndex) {
    const base = game.doubleDown.progress[playerIndex];
    const progress = {
        doubles: base.doubles.slice(),
        cricket: { ...base.cricket },
        doubleOne: base.doubleOne
    };
    game.pendingDarts.forEach(dart => {
        if (dart.miss) return;
        if (dart.kind === 'double-in') progress.doubles[dart.index] = true;
        if (dart.kind === 'cricket') {
            progress.cricket[dart.target] = Math.min(3, progress.cricket[dart.target] + dart.marks);
        }
        if (dart.kind === 'double-one') progress.doubleOne = true;
    });
    return progress;
}
function phaseFor(progress) {
    if (!progress.doubles.every(Boolean)) return 'double-in';
    if (!CRICKET_TARGETS.every(target => progress.cricket[target] >= 3)) return 'cricket';
    return 'double-one';
}
function completedChallenges(progress) {
    return progress.doubles.filter(Boolean).length
        + CRICKET_TARGETS.filter(target => progress.cricket[target] >= 3).length
        + (progress.doubleOne ? 1 : 0);
}
function commitTurn() {
    const progress = game.doubleDown.progress[game.currentPlayer];
    let won = false;
    game.pendingDarts.forEach(dart => {
        if (dart.miss) return;
        if (dart.kind === 'double-in') progress.doubles[dart.index] = true;
        if (dart.kind === 'cricket') {
            progress.cricket[dart.target] = Math.min(3, progress.cricket[dart.target] + dart.marks);
        }
        if (dart.kind === 'double-one') {
            progress.doubleOne = true;
            won = true;
        }
    });
    game.players[game.currentPlayer].throws++;
    game.players[game.currentPlayer].history.push({
        round: game.completedRounds + 1,
        darts: game.pendingDarts.map(dart => ({ ...dart }))
    });
    game.pendingDarts = [];
    if (won) {
        showWinner(game.players[game.currentPlayer].name, false, true);
        return;
    }
    if (game.teamMode) advanceRotation(game.currentPlayer);
    game.currentPlayer = (game.currentPlayer + 1) % game.players.length;
    if (game.currentPlayer === 0) game.completedRounds++;
}
return {initDoubleDownState,effectiveProgress,phaseFor,completedChallenges,commitTurn}
})();
export const teamcricket=(()=>{
const TARGETS = ['20', '19', '18', '17', '16', '15', 'Bull'];
const SPREAD_LIMIT = 400;
let controlsInitialized = false;
function blankMarks() {
    return Object.fromEntries(TARGETS.map(target => [target, 0]));
}
function initTeamCricketState(teams, rules) {
    return {
        rules: rules === 'new' ? 'new' : 'traditional',
        targets: TARGETS.slice(),
        memberMarks: teams.map(team => team.members.map(blankMarks)),
        spreadLimit: SPREAD_LIMIT
    };
}
function activeMemberIndex(teamIndex = game.currentPlayer) {
    const team = game.teams[teamIndex];
    return team.rotationIndex % team.members.length;
}
function pendingMarksFor(target) {
    return game.pendingDarts.reduce((total, dart) =>
        total + (dart.target === target ? dart.multiplier : 0), 0);
}
function effectiveMarks(teamIndex, memberIndex, target) {
    const base = game.teamCricket.memberMarks[teamIndex][memberIndex][target];
    if (teamIndex !== game.currentPlayer || memberIndex !== activeMemberIndex()) return base;
    return Math.min(3, base + pendingMarksFor(target));
}
function teamClosedTarget(teamIndex, target, pending = true) {
    return game.teamCricket.memberMarks[teamIndex].every((marks, memberIndex) => {
        const value = pending ? effectiveMarks(teamIndex, memberIndex, target) : marks[target];
        return value >= 3;
    });
}
function opponentClosedTarget(teamIndex, target) {
    return teamClosedTarget(1 - teamIndex, target, false);
}
function rawPendingPoints() {
    const teamIndex = game.currentPlayer;
    const memberIndex = activeMemberIndex();
    const local = { ...game.teamCricket.memberMarks[teamIndex][memberIndex] };
    let points = 0;
    game.pendingDarts.forEach(dart => {
        const before = local[dart.target];
        const after = before + dart.multiplier;
        local[dart.target] = Math.min(3, after);
        const excess = Math.max(0, after - 3) - Math.max(0, before - 3);
        if (!excess) return;
        const partnerIndex = memberIndex === 0 ? 1 : 0;
        const partnerClosed = game.teamCricket.memberMarks[teamIndex][partnerIndex][dart.target] >= 3;
        const activeClosed = local[dart.target] >= 3;
        if (partnerClosed && activeClosed && !opponentClosedTarget(teamIndex, dart.target)) {
            points += excess * (dart.target === 'Bull' ? 25 : Number(dart.target));
        }
    });
    return points;
}
function pendingPoints() {
    const raw = rawPendingPoints();
    const teamIndex = game.currentPlayer;
    const room = game.players[1 - teamIndex].score + SPREAD_LIMIT - game.players[teamIndex].score;
    return Math.max(0, Math.min(raw, room));
}
function memberClosedBoard(teamIndex, memberIndex) {
    return TARGETS.every(target =>
        game.teamCricket.memberMarks[teamIndex][memberIndex][target] >= 3);
}
function teamMeetsClosureRule(teamIndex) {
    if (game.teamCricket.rules === 'new') {
        return game.teamCricket.memberMarks[teamIndex].some((_, memberIndex) =>
            memberClosedBoard(teamIndex, memberIndex));
    }
    return game.teamCricket.memberMarks[teamIndex].every((_, memberIndex) =>
        memberClosedBoard(teamIndex, memberIndex));
}
function teamHasWon(teamIndex) {
    return teamMeetsClosureRule(teamIndex)
        && game.players[teamIndex].score >= game.players[1 - teamIndex].score;
}
function commitTurn() {
    const teamIndex = game.currentPlayer;
    const memberIndex = activeMemberIndex();
    const marks = game.teamCricket.memberMarks[teamIndex][memberIndex];
    const points = pendingPoints();
    game.pendingDarts.forEach(dart => {
        marks[dart.target] = Math.min(3, marks[dart.target] + dart.multiplier);
    });
    game.players[teamIndex].score += points;
    game.players[teamIndex].throws++;
    game.players[teamIndex].history.push({
        round: game.completedRounds + 1,
        thrower: currentThrower(teamIndex)?.name || null,
        hits: game.pendingDarts.map(dart => ({ ...dart })),
        points
    });
    game.pendingDarts = [];
    if (teamHasWon(teamIndex)) {
        showWinner(game.players[teamIndex].name, false, true);
        return;
    }
    advanceRotation(teamIndex);
    game.currentPlayer = 1 - teamIndex;
    if (game.currentPlayer === 0) game.completedRounds++;
}
return {initTeamCricketState,effectiveMarks,pendingPoints,commitTurn}
})();
export const tictactoe=(()=>{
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

function initTicTacToeState(variant = 'standard') {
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
function canCountBed() {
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
function commitTurn() {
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
        showWinner(game.players[lineWinner].name, false, true);
        return;
    }
    const catWinners = catsWinner();
    if (catWinners) {
        showWinner(catWinners.map(index => game.players[index].name).join(' & '), false, true);
        return;
    }
    game.currentPlayer = 1 - game.currentPlayer;
    if (game.currentPlayer === 0) game.completedRounds++;
    selectedMultiplier = 1;
}
return {initTicTacToeState,displayMarks,eligibleCell,omniCellIndex,commitTurn,minnesotaMode,manualCellEligible,minnesotaOmniEntry,canCountBed,bedDarts,chooseBed,keepBedDarts}
})();

// Count only marks that actually close a target or earn points. Keep each
// physical dart in the draft so Omni counts all three and Minnesota can still
// recognize the Bed, even when its individual numbers are shut.
export function pendingCricketCredits() {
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

export function calculatePendingScoreDeltas() {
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

const engines={baseball,bermuda,golf,shanghai,hammer,teamhammer:hammer,robinhood}
const target=()=>engines[game.type]
const engine=()=>def(game.type).engine
function start(cfg,prev){
 const {type,players}=cfg,cooperativeTeam=type==='121'&&cfg.game121Mode==='coop'
 const teams=cooperativeTeam?[{id:crypto.randomUUID(),name:players.map(p=>p.name).join(' & '),rotationIndex:0,members:players.map(p=>({...p,id:p.id||crypto.randomUUID()}))}]:cfg.teams
 const sides=teams||players,zeros=sides.map(()=>0)
 const root=use({type,cfg,teams:teams?structuredClone(prev?.teams||teams):null,teamMode:!!teams,players:sides.map(({name,bot})=>({name,bot,score:0,throws:0,history:[],totalMarks:0})),cricketPoints:cfg.points||cfg.cut||type==='cutthroat',minnesotaCutthroat:cfg.cut,finishType:type==='121'?'double-out':cfg.finish,currentPlayer:0,pendingDarts:[],completedRounds:0,leg:1,legs:[...zeros],sets:[...zeros],event:cfg.event,log:[],input:'',count:3,mult:1})
 if(prev)Object.assign(root,{leg:prev.leg+1,legs:prev.result.newSet?[...zeros]:prev.legs,sets:prev.sets,log:prev.log,currentPlayer:prev.leg%sides.length,chicago:prev.chicago})
 if(type==='chicago'){root.chicago||={picker:0,left:['cricket','301','501']};root.currentPlayer=0;return root}
 if(type==='121')root.game121={mode:mode121(cfg.game121Mode),currentLeg:1,totalLegs:cfg.length,dartsPerLeg:cfg.darts,dartsThrown:0,startingScore:121,highestStart:121,legLossPenalty:cfg.penalty,legWinIncrement:win121Increment({mode:cfg.game121Mode,legWinIncrement:cfg.legWinIncrement}),soloMode:cooperativeTeam||mode121(cfg.game121Mode)==='vs'&&cfg.coop,cooperativeTeam,legResults:[],legsWon:zeros,roundsByPlayer:{}}
 if(type==='countup')root.countUp={totalRounds:8}
 if(type==='gotcha')root.gotcha={target:301}
 if(type==='sharktank')root.sharkTank=initSharkTank(sides.length,cfg.sharkStrikeLimit)
 if(type==='100dash')root.dash=initDash(cfg.dashMode,cfg.dashStart)
 if(type==='tictactoe')root.ticTacToe=tictactoe.initTicTacToeState(cfg.variant)
 if(type==='doubledown')root.doubleDown=doubledown.initDoubleDownState(sides.length)
 if(type==='teamcricket')root.teamCricket=teamcricket.initTeamCricketState(teams,cfg.variant)
 if(target())root[({teamhammer:'hammer',robinhood:'robinHood'})[type]||type]=target().init(cfg.variant)
 begin(type)
 return root
}
const CHICAGO_FINISH = {'301':'double-in-out','501':'double-out'}
export function chicagoFinish(type,value){return ['open','double-in-out','double-out'].includes(value)?value:CHICAGO_FINISH[type]}
function begin(type,starter=0,finish){
 if(game.chicago){
 if(game.type!=='chicago'||!game.chicago.left.includes(type))return
 game.chicago.left=game.chicago.left.filter(k=>k!==type)
 game.chicago.starter=Number.isInteger(starter)&&starter>=0&&starter<game.players.length?starter:0
 game.currentPlayer=game.chicago.starter
 if(type in CHICAGO_FINISH){
  game.chicago.finishByGame||={}
  game.finishType=game.chicago.finishByGame[type]=chicagoFinish(type,finish??game.chicago.finishByGame[type])
 }
 }
 game.type=type
 if(engine()==='cricket'){
 const data=initCricket(type,game.cfg.bull,{start:game.cfg.start,bull:game.cfg.bull})
 game.players.forEach(p=>p.cricketData=structuredClone(data))
 }
 if(engine()==='x01'||type==='121')game.players.forEach(p=>p.score=+type)
}
function places(){
 game.minnesotaPlaces.phase='playing'
 game.minnesotaPlaces.locked=true
 delete game.result
 game.currentPlayer=nextActivePlayer()
 settlePlaces()
 placesResult()
}
function placesResult(){
 if(game.minnesotaPlaces?.phase==='complete')showWinner(game.players[game.minnesotaPlaces.order[0]].name)
}
function hit(kind,face){
 const t=target().currentTarget()
 const points=kind==='miss'?(game.golf?golf.missPenalty():0):game.baseball?pointsForBaseball(kind):game.bermuda?pointsForBermudaNumber(t,kind,+face):target().pointsForHit(kind)
 game.pendingDarts.push({kind,points,miss:kind==='miss',label:kind==='miss'?'Miss':kind[0].toUpperCase()+(face||t.value)})
}
function targetTotal(){
 let hits=game.pendingDarts
 return game.hammer?hammer.turnScore(hits):hits.reduce((s,h)=>s+h.points,0)+(game.golf?(3-hits.length)*golf.missPenalty():0)
}
function numeric(score,bust,miss){
 let g=game,i=g.currentPlayer,p=g.players[i],name=currentThrower().name
 if(g.countUp)return submitCountUpScore(score,{miss},p,name)
 if(g.gotcha)return submitGotchaScore(score,{miss},p,name)
 if(g.sharkTank)return submitSharkTankScore(score,{miss},p,name)
 bust=bust||score>p.score
 g.stat={bust,points:bust?0:score,darts:g.count}
 recordPracticeTurn(g,bust?0:score)
 p.history.push(makeHistoryEntry(score,bust,name,miss))
 if(!bust)p.score-=score
 if(g.game121){
  record121HeatVisit(g, g.omniDarts);
  record121MemberVisit(g,bust?0:score,(bust||!p.score)&&g.omniDarts?.length||g.count||3);
  g.game121.dartsThrown+=3
  if(!bust)record121Round(score)
  if(!p.score||darts121Gone())return handle121LegEnd(!p.score,p.score?0:score)
 }
 if(!p.score)return showWinner(p.name)
 if(g.teamMode)advanceRotation(i)
 g.currentPlayer=(i+1)%g.players.length
 if(g.currentPlayer===(g.chicago?.starter??0))g.completedRounds++
}
function submit({score=0,bust=false,miss=false}={}){
 const g=game,i=g.currentPlayer,p=g.players[i],before=p.score,name=currentThrower().name,d=g.pendingDarts,kind=engine(),leg=g.game121?.currentLeg||g.leg
 const numericMode=['x01','score'].includes(kind)||g.game121
 g.stat=null
 if(numericMode)numeric(score,bust,miss)
 else if(kind==='cricket'){
 if(!d.length)d.push({target:'MISS',miss:true})
 cricketConfirm();placesResult()
 }else if(g.teamCricket){
 g.pendingDarts=d.filter(x=>!x.miss)
 teamcricket.commitTurn()
 }else if(g.doubleDown)doubledown.commitTurn()
 else if(g.dash){let winner=finishDashVisit(g);g.stat={darts:d.length,points:d.filter(x=>!x.miss).length};if(winner!=null)showWinner(g.players[winner].name)}
 else if(g.ticTacToe){tictactoe.commitTurn();if(g.teamMode)advanceRotation(i)}
 else if(target()){
 target().commitTurn(targetTotal(),g.bermuda?d.some(x=>!x.miss):d)
 if(g.teamMode)advanceRotation(i)
 g.pendingDarts=[]
 }
 const text=numericMode?(g.stat?.bust?'Bust':miss?'Miss':String(score)):d.map(x=>x.label||(x.target==='MISS'||x.miss?'Miss':`${x.multiplier}×${x.target}`)).join(' · ')||'Miss'
 const last=p.history.at(-1)
 g.log.push({leg,side:i,name,team:p.name,mode:g.type,text,darts:3,points:numericMode?score:p.score-before,score:p.score,...g.stat,note:last?.bombed?'Reset '+last.bombed.join(', '):last?.overshoot?'Over by '+last.overshoot:last?.halved?'Halved':last?.bites?'Bites +'+last.bites:''})
 g.input='';g.remaining=false;g.count=3;g.mult=1;delete g.omniDarts
 if(g.result&&(g.chicago||g.cfg.best>1||g.cfg.sets>1)){
 const w=g.players.findIndex(p=>p.name===g.result.name)
 if(w<0)return
 g.legs[w]++
 if(g.chicago){
 g.chicago.picker=g.players.length===2?1-w:(g.chicago.picker+1)%g.players.length
 if(!g.chicago.left.length&&g.legs[w]<2)g.result.name=g.players.filter((p,j)=>g.legs[j]===Math.max(...g.legs)).map(p=>p.name).join(' & ')
 else g.result.more=g.legs[w]<2
 }else{
 if(g.legs[w]>g.cfg.best/2){
 g.sets[w]++
 if(g.sets[w]<=g.cfg.sets/2){g.result.more=true;g.result.newSet=true}
 }else g.result.more=true
 }
 }
}

export {start,begin,places,target,engine,hit,targetTotal,submit}

