// Links signed-in accounts to seats, and turns finished games into each linked
// player's own result. No DOM and no Firebase calls here; see panel.mjs and cloud.mjs.
import { seatKey, totalVisits, outcomeFor, packHeat, emptyStats } from './ledger.mjs';
import { problem } from './cloud.mjs';

/**
 * adapter.match() describes the game on screen, or null:
 *   identity, game, seats, ledger (stats by seatId), blocked (why linking is off),
 *   finish  null while playing, else { winners, mode, bySide, heat }
 * adapter.persist() saves the game, including identity.
 */
export function createPlayers({ adapter, sessions, outbox, onChange = () => {}, now = Date.now }) {
    const visitsFor = (match, seatId) => match.ledger?.[seatId]?.visits || 0;

    function resultFor(match, seat, state, revision) {
        const stats = { ...emptyStats(), ...match.ledger?.[seat.seatId] };
        const { winners, mode, bySide, heat } = match.identity.finish.detail;
        const side = bySide?.[seat.side] || {};
        return {
            v: 1, matchId: match.identity.matchId, seatId: seat.seatId, revision, state,
            game: match.game, build: adapter.build, mode,
            outcome: outcomeFor(seat.side, match.sideCount, winners),
            score: side.score || 0, legsWon: side.legsWon || 0, legsPlayed: side.legsPlayed || 0,
            playedAt: match.identity.finish.at,
            source: !stats.omniVisits ? 'manual' : stats.omniVisits === stats.visits ? 'omni' : 'mixed',
            stats, heat: packHeat(heat?.[seatKey(seat)])
        };
    }

    // The stored copy of a voided result keeps its last counters; readers skip it.
    function queue(match, seat, state) {
        const link = match.identity.links[seat.seatId];
        if (!link) return;
        const last = match.identity.revisions[seat.seatId];
        if (state === 'void' && !last) return;
        const revision = (last?.n || 0) + 1;
        const result = state === 'void' ? { ...last.result, state, revision } : resultFor(match, seat, state, revision);
        outbox.put(link.uid, link.label, result);
        match.identity.revisions[seat.seatId] = { n: revision, result };
    }

    function queueAll(match, state) {
        let failure;
        for (const seat of match.seats) {
            try { queue(match, seat, state); } catch (error) { failure = error; }
        }
        adapter.persist();
        onChange(failure);
        for (const uid of new Set(Object.values(match.identity.links).map(link => link.uid))) flush(uid).catch(() => {});
    }

    /** Compare the game on screen with what has been queued. Safe to call any time. */
    function reconcile() {
        const match = adapter.match();
        if (!match) return;
        const { identity, finish } = match, visits = totalVisits(match.ledger), known = identity.finish;
        if (finish) {
            if (known && !known.undone && known.visits === visits) return;
            identity.finish = { at: known?.at || now(), visits, undone: false, detail: finish };
            queueAll(match, 'complete');
        } else if (known && !known.undone) {
            identity.finish = { ...known, undone: true };
            queueAll(match, 'void');
        }
    }

    const flushing = new Map();
    /** Deliver one player's waiting results with that player's own session. */
    function flush(uid) {
        if (flushing.has(uid)) return flushing.get(uid);
        const work = (async () => {
            const report = { saved: 0, waiting: 0, refused: 0 };
            for (const { result, refused } of outbox.for(uid)) {
                if (refused) { report.refused++; continue; }
                const cloud = sessions.cloud(uid);
                if (!cloud) { report.waiting++; continue; }
                try {
                    await cloud.save(result);
                    outbox.done(uid, result.matchId, result.revision);
                    report.saved++;
                } catch (error) {
                    if (/permission-denied|invalid-argument/.test(error?.code || '') && sessions.cloud(uid)) {
                        outbox.refuse(uid, result.matchId, result.revision, 'The server did not accept this result.');
                        report.refused++;
                    } else report.waiting++;
                }
            }
            return report;
        })().finally(() => { flushing.delete(uid); onChange(); });
        flushing.set(uid, work);
        return work;
    }

    return {
        reconcile, flush,
        waiting: () => outbox.all(),
        discard(uid, matchId, revision) { outbox.done(uid, matchId, revision); onChange(); },
        seats() {
            const match = adapter.match();
            if (!match) return null;
            return { blocked: match.blocked || '', seats: match.seats.map(seat => ({ ...seat,
                visits: visitsFor(match, seat.seatId), link: match.identity.links[seat.seatId] || null })) };
        },
        /** One person confirms "this seat is me". Never called without that tap. */
        async link(uid, seatId) {
            const match = adapter.match();
            const seat = match?.seats.find(s => s.seatId === seatId);
            const person = sessions.list().find(s => s.uid === uid);
            const cloud = person && sessions.cloud(uid);
            if (!cloud) throw problem('signed-out', 'Sign in again to link this account.');
            if (!seat) throw problem('gone', 'That seat is not in this game any more.');
            if (match.blocked) throw problem('blocked', match.blocked);
            if (seat.bot) throw problem('bot', 'A bot cannot be linked to an account.');
            const { identity } = match, held = identity.links[seatId];
            if (held && held.uid !== uid) throw problem('seat-taken', 'Another account already has this seat.');
            if (Object.entries(identity.links).some(([id, link]) => link.uid === uid && id !== seatId)) {
                throw problem('other-seat', 'This account is already linked to another seat in this game.');
            }
            const visitsBefore = visitsFor(match, seatId);
            await cloud.link({ matchId: identity.matchId, seatId, side: seat.side, member: seat.member,
                game: match.game, build: adapter.build, label: seat.name.slice(0, 40) || 'Player', visitsBefore });
            const current = adapter.match();
            if (current?.identity.matchId !== identity.matchId) throw problem('gone', 'That game was closed before the link finished.');
            current.identity.links[seatId] = { uid, label: person.label, visitsBefore };
            if (current.identity.finish && !current.identity.finish.undone) queueAll({ ...current, seats: current.seats.filter(s => s.seatId === seatId) }, 'complete');
            else { adapter.persist(); onChange(); }
        },
        /** Back to guest. The account itself must be signed in to give the seat up. */
        async unlink(seatId) {
            const match = adapter.match(), link = match?.identity.links[seatId];
            if (!link) return;
            if (match.identity.revisions[seatId]) throw problem('finished', 'This result already belongs to ' + link.label + '.');
            const cloud = sessions.cloud(link.uid);
            if (!cloud) throw problem('signed-out', link.label + ' must sign in to change this.');
            await cloud.unlink({ matchId: match.identity.matchId, seatId });
            const current = adapter.match();
            if (current?.identity.matchId === match.identity.matchId) { delete current.identity.links[seatId]; adapter.persist(); }
            onChange();
        }
    };
}
