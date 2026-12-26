// One signed-in player's own records. Every path is under that player's account
// ID, so this session cannot read or write anyone else's history.
//
// blakeoutPlayerHistory/{uid}/seats/{matchId}    consent: "this seat is me"
// blakeoutPlayerHistory/{uid}/results/{matchId}  that player's result
// blakeoutSeatClaims/{matchId}_{seatId}          one account per seat

export const problem = (code, message) => Object.assign(new Error(message), { code });
const denied = error => /permission-denied/.test(error?.code || '');

export function createCloud({ sdk, db, uid }) {
    const seatRef = matchId => sdk.doc(db, 'blakeoutPlayerHistory', uid, 'seats', matchId);
    const resultRef = matchId => sdk.doc(db, 'blakeoutPlayerHistory', uid, 'results', matchId);
    const claimRef = (matchId, seatId) => sdk.doc(db, 'blakeoutSeatClaims', matchId + '_' + seatId);
    return {
        async link({ matchId, seatId, side, member, game, build, label, visitsBefore }) {
            return sdk.runTransaction(db, async tx => {
                const seat = await tx.get(seatRef(matchId));
                if (seat.exists()) {
                    if (seat.data().seatId === seatId) return 'already';
                    throw problem('other-seat', 'This account is already linked to another seat in this game.');
                }
                try { await tx.get(claimRef(matchId, seatId)); }
                catch (error) {
                    throw denied(error) ? problem('seat-taken', 'Another account already has this seat.') : error;
                }
                tx.set(claimRef(matchId, seatId), { uid, matchId, seatId });
                tx.set(seatRef(matchId), { v: 1, uid, matchId, seatId, side, member, game, build, label, visitsBefore, linkedAt: sdk.serverTimestamp() });
                return 'linked';
            });
        },
        async unlink({ matchId, seatId }) {
            await sdk.runTransaction(db, async tx => {
                const seat = await tx.get(seatRef(matchId));
                if (!seat.exists()) return;
                if (seat.data().seatId !== seatId) throw problem('other-seat', 'This account is linked to another seat in this game.');
                tx.delete(seatRef(matchId));
                tx.delete(claimRef(matchId, seatId));
            });
        },
        /** Safe to repeat: a revision already stored is acknowledged, not rewritten. */
        async save(result) {
            return sdk.runTransaction(db, async tx => {
                const ref = resultRef(result.matchId);
                const current = await tx.get(ref);
                if (current.exists() && current.data().revision >= result.revision) return 'already';
                if (!current.exists() && result.state === 'void') return 'nothing-to-undo';
                tx.set(ref, { ...result, uid, recordedAt: sdk.serverTimestamp(),
                    firstRecordedAt: current.exists() ? current.data().firstRecordedAt : sdk.serverTimestamp() });
                return 'saved';
            });
        },
        async history(after = null, size = 50) {
            const page = await sdk.getDocs(sdk.query(sdk.collection(db, 'blakeoutPlayerHistory', uid, 'results'),
                sdk.orderBy('firstRecordedAt', 'desc'), ...(after ? [sdk.startAfter(after)] : []), sdk.limit(size)));
            return { results: page.docs.map(doc => doc.data()), next: page.docs.length === size ? page.docs.at(-1) : null };
        }
    };
}
