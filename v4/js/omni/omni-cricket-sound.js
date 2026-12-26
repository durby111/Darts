/** True only if the latest detected cricket dart earns a mark or points.
 *  Pure feedback check: never changes the recorded physical dart or score. */
export function cricketDartUseful(game) {
    const { pendingDarts: pending, currentPlayer: side, players } = game;
    const dart = pending.at(-1);
    if (!dart || dart.miss || dart.target === 'MISS' || !(dart.multiplier > 0)) return false;
    const target = dart.target;
    if (game.teamCricket) {
        const tc = game.teamCricket;
        const member = game.teams[side].rotationIndex % game.teams[side].members.length;
        const base = tc.memberMarks[side][member];
        const local = { ...base };
        let pointRoom = Math.max(0, players[1 - side].score + tc.spreadLimit - players[side].score);
        for (const d of pending) {
            if (d.target === 'MISS' || !(d.target in local)) continue;
            const before = local[d.target], after = before + d.multiplier;
            local[d.target] = Math.min(3, after);
            const partnerClosed = tc.memberMarks[side].every((m, i) => i === member || m[d.target] >= 3);
            const opponentOpen = tc.memberMarks[1 - side].some(m => m[d.target] < 3);
            const points = partnerClosed && opponentOpen ? Math.min(pointRoom, Math.max(0, after - 3) * (d.target === 'Bull' ? 25 : Number(d.target))) : 0;
            pointRoom -= points;
            if (d === dart) return local[d.target] > before || points > 0;
        }
        return false;
    }
    const data = players[side].cricketData?.[target];
    if (!data) return false;
    // The third dart can count as a Bed even when its number is shut.
    if (pending.length === 3 && pending[0]?.omni?.bedOffer === 'ask') return true;
    const before = data.marks + pending.slice(0, -1).filter(d => d.target === target).reduce((sum, d) => sum + (d.specialScore !== undefined ? 1 : d.multiplier), 0);
    if (before < data.maxMarks) return true;
    const placed = game.minnesotaPlaces?.order || [];
    const opponentOpen = players.some((p, i) => i !== side && !placed.includes(i) && p.cricketData?.[target] && !p.cricketData[target].closed);
    if (!game.cricketPoints || !opponentOpen) return false;
    // Minnesota special rows score the explicit face-value amount.
    if (dart.specialScore !== undefined) return dart.specialScore > 0;
    return target === 'Bull' || Number(target) > 0;
}
