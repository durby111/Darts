import { normalizeThrow } from './omni-protocol.js';

/** Raw board throw -> { n, m }: n 0 = miss, 25 = bull. Null = unreadable. */
export function toDart(raw) {
    const dart = normalizeThrow(raw);
    // Off the scoring area arrives as fieldHit 0 with every flag clean.
    if (!dart.valid || dart.fieldHit === 0) return { n: 0, m: 0 };
    const n = dart.fieldHit;
    const isBull = n === 25;
    // 50 can only be the inner bull, whatever multiplier comes with it.
    const m = Number(raw.fieldHit) === 50 ? 2 : dart.multiplier;
    if (!Number.isInteger(n) || n < 1 || (n > 20 && !isBull)) return null;
    if (![1, 2, 3].includes(m) || (isBull && m === 3)) return null;
    return { n, m };
}

/**
 * Tracks one physical visit to the board so each dart scores once and each
 * turn ends once, whether the player taps ENTER or just pulls the darts.
 * It holds no game score; the hooks call BlakeOut's own input functions.
 *
 * applyDart may return 'finish' or 'bust' (turn is over early), 'over' (it
 * already was) or 'refused'. needsChoice is true while the player still has
 * to say where a dart counts; pulling the darts then waits for the answer.
 */
export function createVisits({ blocked, pendingCount, applyDart, commitTurn, needsChoice = () => false, strictChoice = () => false, holdPlace = () => false, send, notify }) {
    let seen = [];          // darts detected this visit: { index, signature }
    let committed = false;  // turn already ended in BlakeOut, darts not yet pulled
    let pulled = false;     // darts pulled, turn waiting for the player's choice
    let restarted = false;  // detection restarted mid-visit; indexes may start over
    let told = false;       // board already told that no more darts are coming
    let committing = false;

    function reset() { seen = []; committed = pulled = restarted = told = false; }

    function commit() {
        committing = true;
        try { commitTurn(); } finally { committing = false; }
        reset();
    }

    function noMoreDarts() {
        if (seen.length < 3 && !told) { told = true; send('AllThrown'); }
    }

    function onThrow(raw) {
        const index = raw.dartIndex;
        const signature = JSON.stringify([index, raw.fieldHit, raw.multiplier,
            raw.coordinate_rho, raw.coordinate_theta, !!raw.isBounceout, !!raw.has_exception]);
        if (seen.some(d => d.signature === signature)) return 'duplicate';

        const refuse = () => {
            const reason = blocked();
            if (reason) notify(`Dart not scored: ${reason}`);
            return !!reason;
        };
        if (refuse()) return 'blocked';

        const last = seen.at(-1);
        const indexRepeats = index != null && seen.some(d => d.index === index);
        if (committed) {
            // A lower or repeated index means the board has moved to a new visit.
            if (!restarted && !indexRepeats && !(last && index < last.index)) {
                notify('Turn already entered. Pull the darts before the next throw.');
                return 'late';
            }
            reset();
        } else if (pulled) {
            if(strictChoice()) { notify('Choose Count Bed or Keep the darts before the next throw.');return 'waiting'; }
            // Next player is throwing: enter the last turn as it is shown.
            if (pendingCount() > 0) {
                commit();
                notify('Last turn entered as shown. UNDO to change it.');
            } else reset();
            if (refuse()) return 'blocked';
        } else if (indexRepeats && !restarted) {
            if (seen.length < 3 && pendingCount() < 3) {
                notify('The board re-read a dart. Check the score before ENTER.');
                return 'conflict';
            }
            // Full visit, and the board is counting from the start again.
            if (pendingCount() > 0) commit(); else reset();
            if (refuse()) return 'blocked';
        }

        const dart = toDart(raw);
        if (!dart) {
            seen.push({ index, signature });
            notify(pendingCount() < 3 && holdPlace()
                ? 'Dart not readable. Held as a miss: UNDO and tap it in if it hit.'
                : 'Dart not readable. Tap it in by hand.');
            return 'unreadable';
        }
        if (pendingCount() >= 3) { notify('Three darts are already entered.'); return 'full'; }
        seen.push({ index, signature });
        const result = applyDart(dart, raw) || 'scored';
        if (result === 'finish' || result === 'bust') noMoreDarts();
        if (result === 'over') notify('Turn is already over. Pull the darts.');
        if (result === 'refused') notify('Dart not scored: finish the score you are typing.');
        return result;
    }

    function onPlayerChange() {
        if (committed) { reset(); return 'already-committed'; }
        if (pulled) return 'waiting';
        if (!seen.length) return 'nothing-thrown';
        if (blocked()) { reset(); return 'blocked'; }
        if (pendingCount() === 0) {
            reset();
            notify('No darts entered. Enter the turn by hand.');
            return 'empty';
        }
        if (needsChoice()) { pulled = true; return 'waiting'; }
        commit();
        return 'committed';
    }

    return {
        reset, onThrow, onPlayerChange,
        onBoardEmpty(isEmpty) { if (isEmpty && committed) reset(); },
        // The player answered. If the darts are already out, end the turn.
        onChoice() { if (pulled && !needsChoice() && !blocked()) commit(); },
        // ENTER or MISS was tapped. Tell the board not to wait for more darts.
        onTurnCommitted() {
            if (committing || committed || !seen.length) return;
            if (pulled) { reset(); return; }
            committed = true;
            noMoreDarts();
        },
        // Undo that brings back entered darts reopens the turn.
        onRestored() { if (committed && pendingCount() > 0) committed = false; },
        onDetectionRestart() { if (seen.length) restarted = true; }
    };
}
