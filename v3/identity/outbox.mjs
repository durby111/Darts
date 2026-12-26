// Finished results waiting for their owner. Holds an account ID, a display label
// and game counters. Never an email address, password or token.
const KEY = 'blakeout_player_outbox';
const LIMIT = 300;

export function createOutbox(storage) {
    const read = () => {
        try {
            const saved = JSON.parse(storage.getItem(KEY) || '[]');
            return Array.isArray(saved) ? saved.filter(item => item?.uid && item.result?.matchId) : [];
        } catch { return []; }
    };
    const write = items => storage.setItem(KEY, JSON.stringify(items));
    const same = (a, uid, matchId) => a.uid === uid && a.result.matchId === matchId;
    return {
        all: read,
        for: uid => read().filter(item => item.uid === uid),
        /** Only the newest revision of a match is kept; older ones are superseded. */
        put(uid, label, result) {
            const items = read();
            const index = items.findIndex(item => same(item, uid, result.matchId));
            if (index >= 0) {
                if (items[index].result.revision >= result.revision) return false;
                items.splice(index, 1);
            }
            if (items.length >= LIMIT) throw new Error('Too many results are waiting on this device. Sign in and save them first.');
            write([...items, { uid, label, result }]);
            return true;
        },
        /** Remove exactly what was delivered, not a newer revision queued meanwhile. */
        done(uid, matchId, revision) {
            write(read().filter(item => !(same(item, uid, matchId) && item.result.revision <= revision)));
        },
        refuse(uid, matchId, revision, reason) {
            write(read().map(item => same(item, uid, matchId) && item.result.revision === revision ? { ...item, refused: reason } : item));
        }
    };
}
