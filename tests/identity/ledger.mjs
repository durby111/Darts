// Counters, seats, outcomes, map packing and the outbox. No network or browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as L from '../../v4/js/identity/ledger.mjs';
import { createOutbox } from '../../v4/js/identity/outbox.mjs';

test('a visit is three darts unless a checkout or bust has a real count', () => {
    const s = L.emptyStats();
    L.addVisit(s, { kind: 'x01', points: 60, exactDarts: 2 });              // Omni missed a bounce-out: still three
    L.addVisit(s, { kind: 'x01', points: 40, checkout: true, exactDarts: 1 });
    L.addVisit(s, { kind: 'x01', points: 99, bust: true, exactDarts: 2 });
    assert.equal(s.x01Darts, 6); assert.equal(s.x01Points, 100); assert.equal(s.busts, 1); assert.equal(s.highVisit, 60); assert.equal(s.highCheckout, 40);
    L.addVisit(s, { kind: 'x01', points: 100, checkout: true });
    assert.equal(s.assumedFinishes, 1);
    L.addVisit(s, { kind: 'x01', points: 170, checkout: true, exactDarts: 1 });   // impossible count
    assert.equal(s.assumedFinishes, 2); assert.equal(s.x01Darts, 12);
});
test('cricket marks and countdown points stay apart', () => {
    const s = L.emptyStats();
    L.addVisit(s, { kind: 'cricket', points: 120, marks: 9 });
    assert.equal(s.x01Points, 0); assert.equal(s.marks, 9); assert.equal(L.averages(s).marksPerRound, 9); assert.equal(L.averages(s).threeDart, null);
});
test('seat IDs follow people through a swap, a rename and an old undo copy', () => {
    const identity = L.newIdentity(), game = { players: [{ name: 'Mike' }, { name: 'Mike' }] };
    const [a, b] = L.ensureSeats(identity, L.peopleIn(game)).map(s => s.seatId);
    game.players.reverse(); game.players[0].name = 'Blake';
    assert.deepEqual(L.ensureSeats(identity, L.peopleIn(game)).map(s => s.seatId), [b, a]);
    game.players = [{ name: 'Blake' }, { name: 'Mike' }];
    assert.deepEqual(L.ensureSeats(identity, L.peopleIn(game)).map(s => s.seatId), [b, a]);
});
test('co-op: visits go to the member who threw', () => {
    const game = { currentPlayer: 0, teamMode: true, players: [{ name: 'M & B' }], teams: [{ rotationIndex: 0, members: [{ name: 'Mike' }, { name: 'Blake' }] }], identity: L.newIdentity() };
    const [m, b] = L.ensureSeats(game.identity, L.peopleIn(game));
    L.tallyVisit(game, { kind: 'x01', points: 81 }); game.teams[0].rotationIndex++;
    L.tallyVisit(game, { kind: 'x01', points: 40, checkout: true });
    assert.equal(game.visitLedger.seats[m.seatId].checkouts, 0); assert.equal(game.visitLedger.seats[b.seatId].highCheckout, 40);
});
test('without identity nothing is recorded', () => {
    const game = { currentPlayer: 0, players: [{ name: 'Mike', seatId: 'x' }] };
    L.tallyVisit(game, { kind: 'x01', points: 60 });
    assert.equal(game.visitLedger, undefined);
});
test('winners: shared, awkward and duplicate names', () => {
    assert.deepEqual(L.winningSides('A & B', ['A', 'B', 'C']), [0, 1]);
    assert.deepEqual(L.winningSides('A & B', ['A & B', 'C']), [0]);
    assert.equal(L.winningSides('Mike', ['Mike', 'Mike']), null);
    assert.deepEqual(L.winningSides('Mike', ['Mike', 'Mike'], { finisher: 1 }), [1]);
    assert.deepEqual(L.winningSides('Mike: Shanghai on 5s!', ['Al', 'Mike'], { fallback: 1 }), [1]);
    assert.equal(L.outcomeFor(0, 2, null), 'unknown'); assert.equal(L.outcomeFor(0, 2, [0, 1]), 'tie'); assert.equal(L.outcomeFor(0, 1, [0]), 'complete'); assert.equal(L.outcomeFor(1, 2, []), 'tie');
});
test('dart map survives packing; junk does not', () => {
    const entry = { cells: { '-3,12': 2, '0,0': 1, 'x,<b>': 4 }, mapped: 3, detected: 4, misses: 1, bounce: 1, offboard: 0, unknown: 0, manualVisits: 2, manualDarts: 0 };
    assert.deepEqual(L.unpackHeat(L.packHeat(entry)), { ...entry, cells: { '-3,12': 2, '0,0': 1 } });
    assert.equal(L.packHeat(undefined), ''); assert.equal(L.unpackHeat('nope'), null);
});
test('lifetime figures come from raw totals and skip withdrawn results', () => {
    const r = (points, darts, more) => ({ state: 'complete', outcome: 'win', stats: { ...L.emptyStats(), x01Points: points, x01Darts: darts, highCheckout: points }, ...more });
    const life = L.lifetime([r(501, 15), r(100, 30, { outcome: 'loss' }), r(999, 3, { state: 'void' })]);
    assert.equal(life.games, 2); assert.equal(life.wins, 1); assert.equal(life.threeDart, 601 / 45 * 3); assert.equal(life.highCheckout, 501);
});
test('outbox keeps the newest revision and removes only what was delivered', () => {
    const m = new Map(), box = createOutbox({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
    const r = revision => ({ matchId: 'm', revision });
    assert.ok(box.put('u', 'Mike', r(1))); assert.ok(!box.put('u', 'Mike', r(1))); assert.ok(box.put('u', 'Mike', r(2)));
    box.done('u', 'm', 1); assert.equal(box.all().length, 1);
    box.done('other', 'm', 2); assert.equal(box.all().length, 1);
    box.done('u', 'm', 2); assert.equal(box.all().length, 0);
    m.set('blakeout_player_outbox', '{broken'); assert.deepEqual(box.all(), []);
});
