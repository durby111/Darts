// Two people on one tablet, against real emulated sign-in and the candidate rules.
import assert from 'node:assert/strict';
import { startEmulators, nodeLoad, reporter, PROJECT } from './emulators.mjs';
import { createSessions } from '../../v4/js/identity/sessions.mjs';
import { createPlayers } from '../../v4/js/identity/players.mjs';
import { createOutbox } from '../../v4/js/identity/outbox.mjs';
import { newIdentity, ensureSeats, peopleIn, tallyVisit, emptyStats } from '../../v4/js/identity/ledger.mjs';

const { check, end } = reporter('Accounts and rules');
const lab = await startEmulators();
const PASS = 'synthetic-only-1';
const uids = {
    mike: await lab.person('mike@example.test', PASS, { displayName: 'Mike' }),
    blake: await lab.person('blake@example.test', PASS, { displayName: 'Blake' }),
    keeper: await lab.person('keeper@example.test', PASS, { displayName: 'Keeper' }),
    mike2: await lab.person('mike.two@example.test', PASS, { displayName: 'Mike' }),
    pending: await lab.person('pending@example.test', PASS, { verified: false })
};
const fails = (work, code) => assert.rejects(work, error => { assert.match(String(error.code), code); return true; });

/** One tablet: its own storage, sessions and current game. */
function tablet(config = lab.config, storage = new Map()) {
    const store = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
    const outbox = createOutbox(store);
    const sessions = createSessions({ config, hostname: '127.0.0.1', load: nodeLoad });
    const t = { storage, outbox, sessions, game: null };
    const adapter = {
        build: 'v4', persist() { storage.set('game', JSON.stringify(t.game)); },
        match() {
            if (!t.game) return null;
            const seats = ensureSeats(t.game.identity ||= newIdentity(), peopleIn(t.game));
            return { identity: t.game.identity, seats, sideCount: t.game.players.length, game: t.game.type,
                ledger: t.game.visitLedger?.seats, finish: t.game.visitLedger?.finish || null, blocked: '' };
        }
    };
    t.players = createPlayers({ adapter, sessions, outbox });
    t.start = (names, extra = {}) => { t.game = { type: '501', currentPlayer: 0, players: names.map(name => ({ name })), ...extra }; return t.players.seats().seats; };
    t.visit = visit => { tallyVisit(t.game, { kind: 'x01', ...visit }); t.game.currentPlayer = (t.game.currentPlayer + 1) % t.game.players.length; };
    t.finish = async winners => {
        t.game.visitLedger.finish = { winners, mode: 'versus', heat: null, bySide: t.game.players.map(() => ({ score: 0 })) };
        t.players.reconcile();
        for (const { uid } of sessions.list()) await t.players.flush(uid);
    };
    t.history = async uid => (await sessions.cloud(uid).history()).results;
    return t;
}
async function both() {
    const t = tablet();
    await t.sessions.signIn('mike@example.test', PASS);
    await t.sessions.signIn('blake@example.test', PASS);
    return t;
}

// Raw requests, as an attacker with their own valid sign-in would send them.
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
async function token(email) {
    const r = await fetch(`${lab.authUrl}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASS, returnSecureToken: true }) });
    return (await r.json()).idToken;
}
const reclaim = (jwt, change) => {
    const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url'));
    change(claims);
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
};
const base = `projects/${PROJECT}/databases/(default)/documents`;
const wire = v => v === null ? { nullValue: null } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v }
    : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wire(x)])) } };
const set = (path, data, times = []) => ({ update: { name: `${base}/${path}`, fields: wire(data).mapValue.fields },
    updateTransforms: times.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) });
const request = (jwt, path, body) => fetch(`http://127.0.0.1:${lab.storePort}/v1/${path}`,
    { method: body ? 'POST' : 'GET', headers: { ...(jwt && { Authorization: 'Bearer ' + jwt }), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(r => r.status);
const commit = (jwt, ...writes) => request(jwt, `${base}:commit`, { writes });
const id = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex');
const seatDoc = (uid, matchId, seatId, more) => ({ v: 1, uid, matchId, seatId, side: 0, member: -1, game: '501', build: 'v4', label: 'Mike', visitsBefore: 0, ...more });
const resultDoc = (uid, matchId, seatId, more) => ({ v: 1, uid, matchId, seatId, revision: 1, state: 'complete', game: '501', build: 'v4', mode: 'versus',
    outcome: 'win', score: 0, legsWon: 0, legsPlayed: 0, playedAt: Date.now(), source: 'manual', heat: '',
    stats: { ...emptyStats(), visits: 1, darts: 3, x01Points: 60, x01Darts: 3, highVisit: 60 }, ...more });
const linkWrites = (uid, matchId, seatId, more) => [set(`blakeoutSeatClaims/${matchId}_${seatId}`, { uid, matchId, seatId }),
    set(`blakeoutPlayerHistory/${uid}/seats/${matchId}`, seatDoc(uid, matchId, seatId, more), ['linkedAt'])];
const resultWrite = (uid, matchId, seatId, more, times = ['recordedAt', 'firstRecordedAt']) => set(`blakeoutPlayerHistory/${uid}/results/${matchId}`, resultDoc(uid, matchId, seatId, more), times);

await check('two accounts stay signed in side by side, in memory only', async () => {
    const t = await both();
    assert.deepEqual(t.sessions.list(), [{ uid: uids.mike, label: 'Mike' }, { uid: uids.blake, label: 'Blake' }]);
    assert.equal(t.storage.size, 0);
    await t.sessions.signOut(uids.mike);
    assert.deepEqual(t.sessions.list().map(p => p.label), ['Blake']);
    assert.equal(t.sessions.cloud(uids.mike), null);
    assert.deepEqual(await t.history(uids.blake), []);
});
await check('each linked player gets only their own result; the guest gets none', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake', 'Guest']);
    await t.players.link(uids.mike, seats[0].seatId);
    await t.players.link(uids.blake, seats[1].seatId);
    t.visit({ points: 180 }); t.visit({ points: 60 }); t.visit({ points: 45 });
    t.visit({ points: 107, checkout: true, exactDarts: 2 });
    await t.finish([0]);
    const [mike] = await t.history(uids.mike), [blake] = await t.history(uids.blake);
    assert.equal(mike.outcome, 'win'); assert.equal(mike.stats.highCheckout, 107); assert.equal(mike.stats.x01Darts, 5); assert.equal(mike.stats.x01Points, 287);
    assert.equal(blake.outcome, 'loss'); assert.equal(blake.stats.x01Points, 60); assert.equal(blake.stats.checkouts, 0);
    const saved = [...t.storage.values()].join();
    assert.ok(!/example\.test|synthetic-only|eyJ/.test(saved), 'no email, password or token on the device');
    assert.equal(t.outbox.all().length, 0);
});
await check('duplicate names: each account holds the seat it confirmed', async () => {
    const t = tablet(), seats = t.start(['Mike', 'Mike']);
    await t.sessions.signIn('mike@example.test', PASS);
    await t.sessions.signIn('mike.two@example.test', PASS);
    await t.players.link(uids.mike2, seats[0].seatId);
    await t.players.link(uids.mike, seats[1].seatId);
    t.visit({ points: 100 }); t.visit({ points: 26 });
    await t.finish([0]);
    assert.equal((await t.history(uids.mike2))[0].stats.x01Points, 100);
    assert.equal((await t.history(uids.mike))[0].stats.x01Points, 26);
});
await check('a scorekeeper who is not playing signs in and gets no record', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.sessions.signIn('keeper@example.test', PASS);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 60 });
    await t.finish([0]);
    assert.deepEqual(await t.history(uids.keeper), []);
    assert.equal(await lab.stored(`blakeoutPlayerHistory/${uids.keeper}/seats/${t.game.identity.matchId}`), null);
});
await check('signing in alone links nobody, even when the names match', async () => {
    const t = await both(); t.start(['Mike', 'Blake']); t.visit({ points: 60 });
    await t.finish([0]);
    assert.equal(t.outbox.all().length, 0);
});
await check('one account per seat and one seat per account', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    await fails(t.players.link(uids.blake, seats[0].seatId), /seat-taken/);
    await fails(t.players.link(uids.mike, seats[1].seatId), /other-seat/);
    // The same two limits hold on the server when this device forgets its links.
    t.game.identity.links = {};
    await fails(t.players.link(uids.blake, seats[0].seatId), /seat-taken/);
    await fails(t.players.link(uids.mike, seats[1].seatId), /other-seat/);
    await t.players.link(uids.mike, seats[0].seatId);
});
await check('a link can be undone before the game ends, then used by someone else', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[1].seatId);
    await t.players.unlink(seats[1].seatId);
    await t.players.link(uids.blake, seats[1].seatId);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 60 });
    await t.finish([0]);
    await fails(t.players.unlink(seats[0].seatId), /finished/);
});
await check('bots cannot be linked', async () => {
    const t = await both(), seats = t.start(['Mike', 'BotBlake'], { players: [{ name: 'Mike' }, { name: 'BotBlake', bot: { skill: 'easy' } }] });
    await fails(t.players.link(uids.mike, seats[1].seatId), /bot/);
});
await check('result waits after sign-out and only its owner can release it', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    await t.sessions.signOut(uids.mike);
    t.visit({ points: 85 });
    await t.finish([0]);
    assert.equal(t.outbox.for(uids.mike).length, 1);
    await t.players.flush(uids.blake);
    assert.equal(t.outbox.for(uids.mike).length, 1);
    await t.sessions.signIn('mike@example.test', PASS);
    assert.equal((await t.players.flush(uids.mike)).saved, 1);
    assert.equal((await t.history(uids.mike)).find(r => r.matchId === t.game.identity.matchId).stats.x01Points, 85);
});
await check('reload: saved game keeps its links, and the owner signs in again', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 40 });
    const again = tablet(lab.config, t.storage);
    again.game = JSON.parse(t.storage.get('game'));
    again.game.visitLedger = structuredClone(t.game.visitLedger);
    assert.deepEqual(again.sessions.list(), []);
    again.visit({ points: 20 }); again.visit({ points: 30 });
    await again.finish([0]);
    assert.equal(again.outbox.all().length, 1);
    await again.sessions.signIn('mike@example.test', PASS);
    await again.players.flush(uids.mike);
    assert.equal((await again.history(uids.mike)).find(r => r.matchId === t.game.identity.matchId).stats.x01Points, 60);
});
await check('offline: result is kept and delivered later', async () => {
    let offline = false;
    const t = tablet();
    const real = t.sessions.cloud;
    t.sessions.cloud = uid => { const cloud = real(uid); return cloud && offline ? { ...cloud, save: async () => { throw Object.assign(new Error('offline'), { code: 'unavailable' }); } } : cloud; };
    await t.sessions.signIn('mike@example.test', PASS);
    const seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    offline = true; t.visit({ points: 60 }); await t.finish([0]);
    assert.equal(t.outbox.all().length, 1);
    offline = false;
    assert.deepEqual(await t.players.flush(uids.mike), { saved: 1, waiting: 0, refused: 0 });
});
await check('replay is harmless: same revision never counts twice', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 60 }); await t.finish([0]);
    const before = (await t.history(uids.mike)).length, result = Object.values(t.game.identity.revisions)[0].result;
    assert.equal(await t.sessions.cloud(uids.mike).save(result), 'already');
    assert.equal(await t.sessions.cloud(uids.mike).save({ ...result, stats: { ...result.stats, x01Points: 180, highVisit: 180 } }), 'already');
    t.players.reconcile(); t.players.reconcile(); await t.players.flush(uids.mike);
    assert.equal((await t.history(uids.mike)).length, before);
    assert.equal((await t.history(uids.mike))[0].stats.x01Points, 60);
});
await check('undo after the finish withdraws the result; finishing again corrects it', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 60 }); const undo = structuredClone(t.game.visitLedger); t.visit({ points: 40, checkout: true });
    await t.finish([1]);
    t.game.visitLedger = undo; t.game.currentPlayer = 1;
    t.players.reconcile(); await t.players.flush(uids.mike);
    const mine = async () => (await t.history(uids.mike)).find(r => r.matchId === t.game.identity.matchId);
    assert.equal((await mine()).state, 'void');
    t.visit({ points: 20 }); t.visit({ points: 100, checkout: true });
    await t.finish([0]);
    const fixed = await mine();
    assert.equal(fixed.state, 'complete'); assert.equal(fixed.revision, 3); assert.equal(fixed.outcome, 'win'); assert.equal(fixed.stats.highCheckout, 100);
});
await check('unconfirmed email cannot sign in', () => fails(tablet().sessions.signIn('pending@example.test', PASS), /unverified/));
await check('wrong password and unknown address give the same answer', async () => {
    const answers = [];
    for (const [email, pass] of [['mike@example.test', 'nope-nope-nope'], ['nobody@example.test', PASS]]) await tablet().sessions.signIn(email, pass).catch(e => answers.push(e.message));
    assert.equal(answers.length, 2); assert.equal(answers[0], answers[1]);
});
await check('sign-up is refused while its switch is off', () => fails(tablet().sessions.signUp('new@example.test', 'long-enough-pass'), /closed/));
await check('sign-up (test switch on): nobody is signed in until the email is confirmed', async () => {
    const t = tablet({ ...lab.config, selfServiceSignup: true });
    await fails(t.sessions.signUp('new@example.test', 'short'), /weak/);
    await t.sessions.signUp('new@example.test', 'long-enough-pass');
    assert.deepEqual(t.sessions.list(), []);
    await fails(t.sessions.signIn('new@example.test', 'long-enough-pass'), /unverified/);
    const mail = (await lab.emails()).find(m => m.email === 'new@example.test' && m.requestType === 'VERIFY_EMAIL');
    await fetch(mail.oobLink);
    assert.equal((await t.sessions.signIn('new@example.test', 'long-enough-pass')).label, 'new');
    await t.sessions.signUp('mike@example.test', 'long-enough-pass');   // existing address: same quiet answer
});
await check('gate, wrong project and non-local emulators are refused before any SDK loads', async () => {
    let loads = 0; const load = () => { loads++; throw new Error('loaded'); };
    const { PLAYER_IDENTITY } = await import('../../v4/js/identity/config.mjs');
    assert.equal(PLAYER_IDENTITY.enabled, false); assert.equal(PLAYER_IDENTITY.selfServiceSignup, false); assert.equal(PLAYER_IDENTITY.project, null);
    for (const [config, hostname] of [[PLAYER_IDENTITY, 'blakeoutdarts.com'], [{ ...lab.config, project: null }, '127.0.0.1'], [lab.config, 'blakeoutdarts.com'],
        [{ ...lab.config, project: { ...lab.config.project, projectId: 'blakeout' } }, '127.0.0.1'], [{ ...lab.config, emulator: null }, '127.0.0.1']]) {
        await assert.rejects(createSessions({ config, hostname, load }).signIn('a@example.test', 'x'));
    }
    assert.equal(loads, 0);
});

const mike = await token('mike@example.test'), blake = await token('blake@example.test');
await check('server: a genuine link and result are accepted (control for the refusals below)', async () => {
    const m = id(), s = id().slice(16);
    assert.equal(await commit(mike, ...linkWrites(uids.mike, m, s)), 200);
    assert.equal(await commit(mike, resultWrite(uids.mike, m, s)), 200);
    assert.equal(await request(mike, `${base}/blakeoutPlayerHistory/${uids.mike}/results/${m}`), 200);
    for (const [who, jwt] of [['Blake', blake], ['nobody', null]]) {
        assert.equal(await request(jwt, `${base}/blakeoutPlayerHistory/${uids.mike}/results/${m}`), 403, who + ' reads one');
        assert.equal(await request(jwt, `${base}/blakeoutPlayerHistory/${uids.mike}/results?pageSize=10`), 403, who + ' lists');
        assert.equal(await request(jwt, `${base}/blakeoutPlayerHistory/${uids.mike}/seats/${m}`), 403, who + ' reads the seat');
        assert.equal(await request(jwt, `${base}/blakeoutSeatClaims/${m}_${s}`), 403, who + ' reads the claim');
        assert.equal(await commit(jwt, resultWrite(uids.mike, m, s, { revision: 2 }, ['recordedAt'])), 403, who + ' overwrites');
        assert.equal(await commit(jwt, { delete: `${base}/blakeoutPlayerHistory/${uids.mike}/results/${m}` }), 403, who + ' deletes');
    }
    assert.equal(await commit(mike, { delete: `${base}/blakeoutPlayerHistory/${uids.mike}/results/${m}` }), 403, 'owner deletes');
    const group = { structuredQuery: { from: [{ collectionId: 'results', allDescendants: true }], limit: 5 } };
    assert.equal(await request(mike, `${base}:runQuery`, group), 403, 'query across everyone');
});
await check('server: stale, unverified, anonymous and mismatched sign-ins are refused', async () => {
    const jwts = {
        'sign-in older than 12 hours': reclaim(mike, c => { c.auth_time -= 43300; }),
        'unverified email': reclaim(mike, c => { c.email_verified = false; }),
        'anonymous': reclaim(mike, c => { c.firebase.sign_in_provider = 'anonymous'; }),
        'someone else': blake, 'nobody': null
    };
    for (const [why, jwt] of Object.entries(jwts)) assert.equal(await commit(jwt, ...linkWrites(uids.mike, id(), id().slice(16))), 403, why);
    assert.equal(await commit(reclaim(mike, c => { c.auth_time -= 42000; }), ...linkWrites(uids.mike, id(), id().slice(16))), 200, 'control: 11.7 hours');
});
await check('server: no result without consent, and none for the wrong seat or game', async () => {
    const m = id(), s = id().slice(16);
    assert.equal(await commit(mike, resultWrite(uids.mike, m, s)), 403, 'never linked');
    assert.equal(await commit(mike, linkWrites(uids.mike, m, s)[1]), 403, 'seat without claim');
    assert.equal(await commit(mike, linkWrites(uids.mike, m, s)[0]), 403, 'claim without seat');
    assert.equal(await commit(mike, ...linkWrites(uids.mike, m, s, { uid: uids.blake })), 403, 'seat naming someone else');
    assert.equal(await commit(mike, set(`blakeoutSeatClaims/${m}_${s}`, { uid: uids.mike, matchId: m, seatId: s }),
        set(`blakeoutPlayerHistory/${uids.mike}/seats/${m}`, { ...seatDoc(uids.mike, m, s) })), 403, 'no server consent time');
    assert.equal(await commit(mike, ...linkWrites(uids.mike, m, s)), 200);
    assert.equal(await commit(blake, ...linkWrites(uids.blake, m, s)), 403, 'taking the seat');
    assert.equal(await commit(mike, resultWrite(uids.mike, m, id().slice(16))), 403, 'other seat');
    assert.equal(await commit(mike, resultWrite(uids.mike, m, s, { game: 'cricket' })), 403, 'other game');
});
await check('server: malformed or impossible results are refused', async () => {
    const m = id(), s = id().slice(16), good = resultDoc(uids.mike, m, s).stats;
    assert.equal(await commit(mike, ...linkWrites(uids.mike, m, s)), 200);
    for (const [why, more] of Object.entries({
        'extra field': { note: 'x' }, 'other owner': { uid: uids.blake }, 'revision 0': { revision: 0 }, 'first save is void': { state: 'void' },
        'unknown mode': { mode: 'boss' }, 'future': { playedAt: Date.now() + 9e6 }, 'script in map': { heat: '<script>' },
        'long map': { heat: '1,1,1,1,1,1,1,1|' + '1,1,1;'.repeat(2100) + '1,1,1' },
        'average over 180': { stats: { ...good, x01Points: 181 } }, 'checkout over best visit': { stats: { ...good, checkouts: 1, highCheckout: 61 } },
        'missing counter': { stats: (({ marks, ...rest }) => rest)(good) }, 'text counter': { stats: { ...good, marks: '1' } },
        'more Omni turns than turns': { stats: { ...good, omniVisits: 2 } }
    })) assert.equal(await commit(mike, resultWrite(uids.mike, m, s, more)), 403, why);
    assert.equal(await commit(mike, resultWrite(uids.mike, m, s, {}, ['recordedAt'])), 403, 'no first-saved time');
    const m2 = id(), s2 = id().slice(16);
    assert.equal(await commit(mike, ...linkWrites(uids.mike, m2, s2)), 200);
    assert.equal(await commit(mike, resultWrite(uids.mike, m2, s2, { heat: '9,9,0,0,0,0,0,0|' + '-12,-12,99;'.repeat(1080) + '1,1,1' })), 200, 'control: near the largest allowed map');
    assert.equal(await commit(mike, resultWrite(uids.mike, m, s, { heat: '3,3,0,0,0,0,0,0|-3,12,2;4,-5,1' })), 200, 'control');
});
await check('server: an old revision cannot replace a newer one, nor can identity fields change', async () => {
    const t = await both(), seats = t.start(['Mike', 'Blake']);
    await t.players.link(uids.mike, seats[0].seatId);
    t.visit({ points: 60 }); await t.finish([0]);
    const m = t.game.identity.matchId, path = `blakeoutPlayerHistory/${uids.mike}/results/${m}`;
    const stored = await lab.stored(path);
    const put = more => { const fields = { ...stored.fields, ...wire(more).mapValue.fields }; delete fields.recordedAt;
        return commit(mike, { update: { name: `${base}/${path}`, fields }, updateTransforms: [{ fieldPath: 'recordedAt', setToServerValue: 'REQUEST_TIME' }] }); };
    assert.equal(await put({ revision: 1, outcome: 'loss' }), 403, 'same revision');
    assert.equal(await put({ revision: 2, seatId: id().slice(16) }), 403, 'moved seat');
    assert.equal(await put({ revision: 2, game: 'cricket' }), 403, 'moved game');
    assert.equal(await put({ revision: 2, outcome: 'loss' }), 200, 'control: next revision');
    assert.equal(await commit(mike, { delete: `${base}/blakeoutPlayerHistory/${uids.mike}/seats/${m}` }, { delete: `${base}/blakeoutSeatClaims/${m}_${seats[0].seatId}` }), 403, 'unlink after result');
});
await check('a tampered device cannot send a result for a game its account never confirmed', async () => {
    const t = await both(); const seats = t.start(['Mike', 'Blake']);
    t.game.identity.links[seats[0].seatId] = { uid: uids.mike, label: 'Mike', visitsBefore: 0 };
    t.visit({ points: 180 }); await t.finish([0]);
    assert.match(t.outbox.for(uids.mike)[0].refused, /did not accept/);
    assert.equal(await lab.stored(`blakeoutPlayerHistory/${uids.mike}/results/${t.game.identity.matchId}`), null);
});
await check('existing rules are unchanged: retired roster stays closed, unknown paths denied', async () => {
    assert.equal(await request(mike, `${base}/roster/x`), 403);
    assert.equal(await request(mike, `${base}/blakeoutPlayers/x`), 403);
});
await lab.stop();
end();
setTimeout(() => process.exit(), 500).unref();
