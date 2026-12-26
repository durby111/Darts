import { addDashDart, decodeDashHit, nextDashTarget } from '../dash.mjs';
/* How Omni darts go into V3's own scoring. Every dart is one undo step, like a tapped one. */
import { playX01Darts } from './omni-x01.js';
import { scorer } from './omni-bridge.js';
import { cricketDartUseful } from './omni-cricket-sound.js';

export { scorer };

const NO_GAME = { type: '', players: [], pendingDarts: [], cricketTargets: [] };
export const currentGame = () => scorer.game() || NO_GAME;
export const dartCount = () => scorer.darts();

const add = dart => scorer.dart(g => g.pendingDarts.push(dart));
const miss = () => add({ target: 'MISS', miss: true, multiplier: 0, label: 'Miss' });
const nameOf = n => (n === 25 ? 'Bull' : String(n));
const short = (target, m) => ['', 'S', 'D', 'T'][m] + target;
const commit = () => scorer.turn('enter');

// --- Turn totals: X01, 121, Count Up, Gotcha and Shark Tank ---

function x01Rules() {
    const g = currentGame();
    const mode = g.countUp ? 'countup' : g.gotcha ? 'gotcha' : g.sharkTank ? 'sharktank' : 'x01';
    const score = g.players[g.currentPlayer].score;
    return {
        mode, score, target: g.gotcha?.target || 301,
        doubleOut: g.finishType !== 'open',
        needsDoubleIn: mode === 'x01' && !g.game121 && g.finishType === 'double-in-out' && score === Number(g.type)
    };
}

/** The turn as detected, or null once a player has changed the total by hand. */
function x01Turn() {
    const g = currentGame();
    if (!g.omniDarts?.length) return null;
    const turn = playX01Darts(g.omniDarts, x01Rules());
    return !g.remaining && turn.values.join('+') === g.input ? turn : null;
}

const x01 = {
    count: () => x01Turn() ? currentGame().omniDarts.length : currentGame().input.split('+').filter(Boolean).length,
    dart({ n, m, heat }) {
        if (currentGame().remaining) return 'refused';
        const turn = x01Turn();
        if (turn?.over) return 'over';
        if (currentGame().input && !turn) {
            scorer.dart(g => { delete g.omniDarts; g.input = g.input.replace(/[+*]+$/, '') + '+' + n * m; });
            return 'added';
        }
        const darts = [...(turn ? currentGame().omniDarts : []), { n, m, ...(heat ? { heat } : {}) }];
        const next = playX01Darts(darts, x01Rules());
        // V3 averages use the darts really thrown when a turn ends early.
        scorer.dart(g => { g.omniDarts = darts; g.input = next.values.join('+'); g.count = next.won || next.bust ? darts.length : 3; });
        return next.won ? 'finish' : next.over ? 'bust' : 'added';
    },
    commit() {
        const turn = x01Turn();
        scorer.turn(turn?.bust ? 'bust' : turn && currentGame().omniDarts.every(d => !d.n) ? 'miss' : 'enter');
    }
};

// --- Games that take one dart at a time ---

let minnesotaDart = null;
const cricket = {
    count: dartCount, commit,
    dart({ n, m }) {
        if (currentGame().type === 'minnesota') return minnesotaDart({ n, m });
        const target = nameOf(n);
        if (currentGame().cricketTargets.includes(target)) add({ target, multiplier: m, label: short(target, m) });
        else miss();
    }
};
/** omni-board.js decides where a Minnesota dart counts. */
export const setMinnesotaDart = fn => { minnesotaDart = fn; };

export function replacePendingDarts(darts) {
    const label = d => d.target === 'MISS' ? 'Miss'
        : ['Triples', 'Doubles', 'Bed'].includes(d.target) ? d.target + (d.specialScore !== undefined ? ' ' + d.specialScore : '')
            : short(d.target, d.multiplier);
    scorer.dart(g => {
        g.pendingDarts = darts.map(d => d.omni ? { ...d, label: label(d), ...(d.target === 'MISS' ? { miss: true } : {}) } : d);
    });
}

const target = {
    count: dartCount, commit,
    dart({ n, m }) {
        const { R } = scorer, t = R.target().currentTarget();
        const hit = (kind, face) => scorer.dart(() => R.hit(kind, face));
        const kind = ['single', 'double', 'triple'][m - 1];
        if (!n) return hit('miss');
        if (t.kind === 'ring') return m === (t.value === 'D' ? 2 : 3) ? hit(kind, n) : hit('miss');
        if (t.value === 'BULL') return n === 25 && m === 2 ? hit('single') : hit('miss');
        return n === (t.value === 'Bull' ? 25 : Number(t.value)) ? hit(kind) : hit('miss');
    }
};

const tictactoe = {
    count: dartCount, commit,
    dart({ n, m }) {
        const g = currentGame();
        if(scorer.R.tictactoe.minnesotaMode()) return scorer.dart(g=>{g.pendingDarts.push(scorer.R.tictactoe.minnesotaOmniEntry(n,m));if(scorer.R.tictactoe.canCountBed()&&g.pendingDarts.every(d=>d.miss))scorer.R.tictactoe.chooseBed();});
        const cellIndex = scorer.R.tictactoe.omniCellIndex(nameOf(n));
        if (cellIndex < 0 || ![1,2,3].includes(m) || (n === 25 && m === 3)) return miss();
        add({ cellIndex, multiplier: m, playerIndex: g.currentPlayer, label: `${m}×${nameOf(n)}` });
    }
};

const doubledown = {
    count: dartCount, commit,
    dart({ n, m }) {
        const g = currentGame(), { effectiveProgress, phaseFor } = scorer.R.doubledown;
        const progress = effectiveProgress(g.currentPlayer), phase = phaseFor(progress);
        const index = g.doubleDown.requiredDoubles.indexOf(n);
        if (phase === 'double-in' && m === 2 && index >= 0 && !progress.doubles[index]) add({ kind: phase, index, label: `D${n}` });
        else if (phase === 'cricket' && progress.cricket[n] < 3) add({ kind: phase, marks: m, target: String(n), label: `${m}×${n}` });
        else if (phase === 'double-one' && n === 1 && m === 2) add({ kind: phase, label: 'D1' });
        else miss();
    }
};

const teamcricket = {
    count: dartCount, commit,
    dart({ n, m }) {
        const name = nameOf(n);
        if (currentGame().teamCricket.targets.includes(name)) add({ target: name, multiplier: m, label: short(name, m) });
        else miss();
    }
};

const dash = {count:dartCount,commit,dart({n,m,dashRaw}) {if(!nextDashTarget(currentGame()))return "over";scorer.dart(g=>addDashDart(g,decodeDashHit({n,m},dashRaw)));return nextDashTarget(currentGame())?"added":"finish";}};
const ENGINES = { dash,x01, score: x01, cricket, target, tictactoe, doubledown, teamcricket };

export function engine() {
    const g = scorer.game();
    if (!g) return null;
    return g.game121 ? x01 : ENGINES[scorer.R.def(g.type)?.engine] || null;
}

export function gameLive() {
    const g = scorer.game();
    return scorer.onMatch() && g.players.length > 0 && !!engine() && !g.result && !g.event;
}

export function blockedReason(paused) {
    if (!gameLive()) return 'no game in play.';
    if (scorer.Bot.activeBot(scorer.game())) return 'it is BotBlake\'s turn.';
    return paused ? 'auto-scoring is paused.' : '';
}

/** Whether the dart just entered was worth nothing in this game. */
export function lastDartMissed({ n }) {
    if (!n) return true;
    if (engine() === x01) return /(^|\+)0$/.test(currentGame().input);
    if (engine() === cricket || engine() === teamcricket) return !cricketDartUseful(currentGame());
    const last = currentGame().pendingDarts.at(-1);
    return !last || last.miss === true;
}
