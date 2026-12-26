/* Connects the scorer to per-player accounts. Loaded only when the release gate
   in identity/config.mjs is open; see dev/PLAYER_IDENTITY_ROLLOUT.md. */
import { game, saveActiveGame, recordingSession } from './state.js';
import { newIdentity, ensureSeats, peopleIn, winningSides } from './identity/ledger.mjs';
import { startIdentity } from './identity/start.mjs';

const build = location.pathname.startsWith('/v2/') ? 'v2' : 'v4';

function seats() {
    game.identity ||= newIdentity();
    return ensureSeats(game.identity, peopleIn(game));
}

const { players, panel } = startIdentity({
    build,
    persist: saveActiveGame,
    match() {
        if (!game.players?.length) return null;
        return {
            identity: game.identity || (seats(), game.identity), seats: seats(), sideCount: game.players.length,
            game: game.type, ledger: game.visitLedger?.seats, finish: game.visitLedger?.finish || null,
            blocked: recordingSession() ? 'This tournament or recorded match keeps its own results.' : ''
        };
    }
});

function mode() {
    if (game.game121?.cooperativeTeam) return 'coop';
    return game.players.length === 1 ? 'solo' : game.teamMode ? 'team' : 'versus';
}

function finished(winners) {
    if (!game.identity) return;
    const g121 = game.game121;
    const legs = i => g121 ? { legsWon: g121.legsWon[i], legsPlayed: g121.legResults.length }
        : game.chicago ? { legsWon: game.chicago.legWins[i], legsPlayed: game.chicago.gamesPlayed.length } : {};
    game.visitLedger ||= { seats: {}, finish: null };
    game.visitLedger.finish = { winners, mode: mode(), heat: g121?.heatmap || null,
        bySide: game.players.map((p, i) => ({ score: g121 ? 0 : p.score, ...legs(i) })) };
    players.reconcile();
}

document.addEventListener('botMatchStarted', () => { seats(); });
document.addEventListener('blakeoutGameStarted', () => { seats(); panel.offer(); });
document.addEventListener('scorerRestored', () => players.reconcile());
document.addEventListener('blakeoutOmniDart', () => { if (game.identity) game.identity.omniPending++; });
document.addEventListener('scorerWinnerShown', ({ detail }) => {
    const legs = game.chicago?.legWins, most = legs && Math.max(...legs);
    finished(legs ? legs.flatMap((n, i) => n === most ? [i] : [])
        : winningSides(detail.name, game.players.map(p => p.name), { finisher: detail.finisher ? game.currentPlayer : null, fallback: detail.winnerIndex }));
});
document.addEventListener('blakeout121Finished', () => {
    const wins = game.game121.legsWon, most = Math.max(...wins);
    finished(most > 0 ? wins.flatMap((n, i) => n === most ? [i] : []) : []);
});
if (game.players?.length) { seats(); panel.offer(); }
