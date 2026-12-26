// Connects V3's scorer to per-player accounts. Loaded only when the release gate
// in identity/config.mjs is open; see dev/PLAYER_IDENTITY_ROLLOUT.md. V3 already
// keeps a full turn log that undo and redo rewrite, so counters come from it.
import { scorer } from './omni/omni-bridge.js';
import { newIdentity, ensureSeats, addVisit, emptyStats, winningSides } from './identity/ledger.mjs';
import { startIdentity } from './identity/start.mjs';

// cfg keeps one object per person across legs, renames and Home/Away swaps.
function people(g) {
    const teams = g.cfg.teams || (g.game121?.cooperativeTeam ? [{ name: g.players[0].name, members: g.cfg.players }] : null);
    return teams ? teams.flatMap((team, side) => team.members.map((m, member) => ({ ref: m, side, member, name: m.name, team: team.name, bot: !!m.bot })))
        : g.cfg.players.map((p, side) => ({ ref: p, side, member: -1, name: p.name, team: null, bot: !!p.bot }));
}

// The rules stamp marks on Cricket turns and bust on countdown turns; others have neither.
const kindOf = turn => turn.marks !== undefined ? 'cricket' : turn.bust !== undefined ? 'x01' : 'other';

function ledger(g, seats, identity) {
    const table = {};
    // Extra Minnesota places are played after the result is decided.
    const primary = g.minnesotaPlaces?.locked ? g.log.slice(0, identity.finish?.visits ?? g.log.length) : g.log;
    for (const turn of primary) {
        const seat = seats.find(s => s.side === turn.side && (s.member < 0 || s.name === turn.name));
        if (!seat) continue;
        const kind = kindOf(turn);
        addVisit(table[seat.seatId] ||= emptyStats(), { kind, points: turn.points, marks: turn.marks, bust: turn.bust,
            exactDarts: turn.darts, checkout: turn.out === true, omni: turn.omni });
    }
    return table;
}

function finishOf(g) {
    const names = g.players.map(p => p.name);
    let winners;
    if (g.minnesotaPlaces?.locked) winners = [g.minnesotaPlaces.order[0]];
    else if (!g.result || g.result.more) return null;
    else if (g.game121) {
        const wins = g.game121.legsWon, most = Math.max(...wins);
        winners = most > 0 ? wins.flatMap((n, i) => n === most ? [i] : []) : [];
    } else winners = winningSides(g.result.name, names);   // V3 requires different side names
    const g121 = g.game121;
    return { winners, heat: g121?.heatmap || null,
        mode: g121?.cooperativeTeam ? 'coop' : g.players.length === 1 ? 'solo' : g.teamMode ? 'team' : 'versus',
        bySide: g.players.map((p, i) => ({ score: g121 ? 0 : p.score, legsWon: g121 ? g121.legsWon[i] : g.legs[i], legsPlayed: g121 ? g121.legResults.length : g.leg })) };
}

let omniDarts = 0, offered;
const { players, panel } = startIdentity({
    build: 'v3',
    persist: scorer.save,
    match() {
        const session = scorer.onMatch() && scorer.session();
        if (!session) return null;
        const g = session.g, identity = session.identity ||= newIdentity();
        const seats = ensureSeats(identity, people(g));
        return { identity, seats, sideCount: g.players.length, game: g.cfg.type, ledger: ledger(g, seats, identity), finish: finishOf(g),
            blocked: g.event ? 'This tournament match keeps its own results.' : '' };
    }
});

document.addEventListener('blakeoutOmniDart', () => { omniDarts++; });
document.addEventListener('blakeoutTurnEntered', () => {
    const turn = scorer.game()?.log.at(-1);
    if (turn && omniDarts) turn.omni = true;   // saved with the turn, right after this event
    omniDarts = 0;
});
document.addEventListener('scorerRendered', () => {
    players.reconcile();
    const session = scorer.onMatch() && scorer.session();
    if (session && session !== offered) { offered = session; panel.offer(); }
});
players.reconcile();
