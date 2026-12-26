// Who threw what in the current match. Pure bookkeeping: no network, no DOM.
//
// game.identity    seats, account links and finish state. Saved, never undone.
// game.visitLedger { seats: counters by seat, finish }. Saved and undone with the score.
//
// With the release gate off game.identity is never set and all of this is inert.

export const STAT_KEYS = Object.freeze(['visits', 'omniVisits', 'darts', 'assumedFinishes', 'busts',
    'x01Points', 'x01Darts', 'highVisit', 'checkouts', 'highCheckout', 'tons', 'ton40s', 'max180s',
    'marks', 'cricketDarts', 'highMarks']);

export const emptyStats = () => Object.fromEntries(STAT_KEYS.map(key => [key, 0]));
const whole = (value, high) => Math.min(high, Math.max(0, Math.round(Number(value) || 0)));

/**
 * Add one finished visit. A visit is three darts by scoring convention; only a
 * checkout or a bust can be shorter, and then only a real count is believed.
 */
export function addVisit(stats, { kind = 'other', points = 0, marks = 0, bust = false, checkout = false, exactDarts, omni = false }) {
    // A count too small for the score was mis-tapped: the server would refuse it too.
    const known = Number.isInteger(exactDarts) && exactDarts >= 1 && exactDarts <= 3 && (bust || points <= exactDarts * 60);
    const darts = (checkout || bust) && known ? exactDarts : 3;
    stats.visits++;
    stats.darts += darts;
    if (omni) stats.omniVisits++;
    if (bust) stats.busts++;
    if (kind === 'x01') {
        const scored = bust ? 0 : whole(points, 180);
        stats.x01Points += scored;
        stats.x01Darts += darts;
        stats.highVisit = Math.max(stats.highVisit, scored);
        if (scored === 180) stats.max180s++;
        else if (scored >= 140) stats.ton40s++;
        else if (scored >= 100) stats.tons++;
        if (checkout && !bust) {
            stats.checkouts++;
            stats.highCheckout = Math.max(stats.highCheckout, scored);
            if (!known) stats.assumedFinishes++;
        }
    } else if (kind === 'cricket') {
        const credited = whole(marks, 9);
        stats.marks += credited;
        stats.cricketDarts += darts;
        stats.highMarks = Math.max(stats.highMarks, credited);
    }
    return stats;
}

const hex = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

export function newIdentity() {
    return { v: 1, matchId: hex(16), seatIds: {}, links: {}, revisions: {}, finish: null, omniPending: 0 };
}

/** Every person in the match, in throwing position. ref is the live object. */
export function peopleIn(game) {
    return game.players.flatMap((player, side) => {
        const members = game.teamMode && game.teams?.[side]?.members;
        return members?.length
            ? members.map((m, member) => ({ ref: m, side, member, name: m.name, team: player.name, bot: !!(m.bot || player.bot) }))
            : [{ ref: player, side, member: -1, name: player.name, team: null, bot: !!player.bot }];
    });
}

export const seatKey = seat => seat.side + ':' + (seat.member < 0 ? 'solo' : seat.member);

/**
 * Seat IDs live on the player and team-member objects, so they follow a person
 * through a Home/Away swap or a rename. Names are never used to match anyone.
 */
export function ensureSeats(identity, people) {
    const used = new Set();
    for (const person of people) {
        const key = seatKey(person);
        let id = person.ref.seatId;
        // An undo copy taken before seats existed gets its original IDs back.
        if (!id || used.has(id)) id = identity.seatIds[key];
        if (!id || used.has(id)) id = hex(8);
        used.add(id);
        person.ref.seatId = id;
        identity.seatIds[key] = id;
    }
    return people.map(({ ref, ...seat }) => ({ ...seat, seatId: ref.seatId }));
}

export function activePerson(game) {
    const side = game.currentPlayer;
    const team = game.teamMode && game.teams?.[side];
    return team?.members?.length ? team.members[(team.rotationIndex || 0) % team.members.length] : game.players[side];
}

/** Called by each engine once per entered turn, before the thrower rotates. */
export function tallyVisit(game, visit) {
    const identity = game.identity;
    if (!identity || game.minnesotaPlaces?.phase === 'playing') return;
    const seatId = activePerson(game)?.seatId;
    const omni = identity.omniPending > 0;
    identity.omniPending = 0;
    if (!seatId) return;
    const ledger = game.visitLedger ||= { seats: {}, finish: null };
    ledger.finish = null;
    addVisit(ledger.seats[seatId] ||= emptyStats(), { ...visit, omni });
}

export const totalVisits = seats => Object.values(seats || {}).reduce((n, stats) => n + stats.visits, 0);

/**
 * Winning sides from the scorer's own winner text ("A" or "A & B"). finisher is
 * the side whose turn ended the game, when that alone decides it. Returns null
 * when two sides share a name and the text cannot tell them apart.
 */
export function winningSides(text, names, { finisher = null, fallback = -1 } = {}) {
    const matches = [];
    for (let mask = 1; mask < 2 ** names.length; mask++) {
        const sides = names.map((_, i) => i).filter(i => mask & (1 << i));
        if (sides.map(i => names[i]).join(' & ') === text) matches.push(sides);
    }
    if (finisher != null && matches.some(sides => sides.length === 1 && sides[0] === finisher)) return [finisher];
    if (!matches.length) return names[fallback] == null ? null : [fallback];
    return matches.length === 1 ? matches[0] : null;
}

export function outcomeFor(side, sideCount, winners) {
    if (sideCount === 1) return 'complete';
    if (!winners) return 'unknown';
    if (!winners.includes(side)) return winners.length ? 'loss' : 'tie';
    return winners.length > 1 ? 'tie' : 'win';
}

/** One player's 121 dart map as a short plain string, or '' when there is none. */
export function packHeat(entry) {
    if (!entry) return '';
    const counts = ['mapped', 'detected', 'misses', 'bounce', 'offboard', 'unknown', 'manualVisits', 'manualDarts']
        .map(key => whole(entry[key], 99999)).join(',');
    const cells = Object.entries(entry.cells || {}).filter(([key, n]) => /^-?\d{1,2},-?\d{1,2}$/.test(key) && n > 0)
        .map(([key, n]) => key + ',' + whole(n, 99999)).join(';');
    const text = counts + '|' + cells;
    return text.length <= 12000 ? text : counts + '|';
}

export function unpackHeat(text) {
    if (!/^\d+(,\d+){7}\|/.test(text || '')) return null;
    const [counts, cells] = text.split('|');
    const [mapped, detected, misses, bounce, offboard, unknown, manualVisits, manualDarts] = counts.split(',').map(Number);
    return { mapped, detected, misses, bounce, offboard, unknown, manualVisits, manualDarts,
        cells: Object.fromEntries((cells ? cells.split(';') : []).map(cell => {
            const [x, y, n] = cell.split(',');
            return [x + ',' + y, Number(n)];
        })) };
}

/** Lifetime figures from summed raw counters, never an average of averages. */
export function lifetime(results) {
    const totals = { ...emptyStats(), games: 0, wins: 0, losses: 0, checkoutGame: null };
    const highs = new Set(['highVisit', 'highCheckout', 'highMarks']);
    for (const result of results) {
        if (result.state !== 'complete') continue;
        totals.games++;
        if (result.outcome === 'win') totals.wins++;
        if (result.outcome === 'loss') totals.losses++;
        for (const key of STAT_KEYS) {
            const value = result.stats?.[key] || 0;
            totals[key] = highs.has(key) ? Math.max(totals[key], value) : totals[key] + value;
        }
    }
    return { ...totals, ...averages(totals) };
}

export function averages(stats) {
    return {
        threeDart: stats.x01Darts ? stats.x01Points / stats.x01Darts * 3 : null,
        marksPerRound: stats.cricketDarts ? stats.marks / stats.cricketDarts * 3 : null
    };
}
