import { game, recordingSession, saveActiveGame, loadActiveGame, restoreActiveGame, saveGameState } from './state.js';
import { launchTournamentScorer, resumeGame } from './setup.js';
import { showModal, hideModal } from './ui.js';
import { updateCricketDisplay } from './cricket.js';
import { newRecordId, finishScoringLeg, scoringResult, tournamentScoringLocked, RECORDING_GAMES, recordingComplete, recordingWinnerIds, pendingDartCount } from './scoring-records.js';
import { registrationLabels } from './brackets/labels.js';
import { isFeatureAvailable } from './feature-availability.js';
import { matchFormat } from './brackets/engine.js';
import { BUILD_STORAGE, LOCAL_TOURNAMENT } from './build-context.js';
import { confirmAction } from './confirm-action.js';
import { notify, ask } from './dialogs.js';

const LAUNCH_KEY = BUILD_STORAGE.matchRecoveryPrefix + 'launch';
const SUPPORTED = RECORDING_GAMES;
const BRACKETS_NOTICE = 'Cloud brackets are coming soon. Your recorded game stays on this device; use Resume to continue local scoring.';
const SAVE_NOTICE = 'Cloud Brackets and Players & Records are coming soon. Cloud saving is unavailable; your recorded game and results stay on this device.';
let saving = false;
let initialized = false;
let lastControlAction = 0;
let controlPending = false;

// Hold the guard across both the asynchronous question and the resulting write.
// A second Save/Return/Next leg must never run behind an open confirmation.
async function exclusiveControl(action) {
    if (controlPending || saving) return;
    controlPending = true;
    try { return await action(); }
    finally { controlPending = false; }
}

async function confirmCurrentMatch(message, options) {
    const session = game.tournament;
    const snapshot = JSON.stringify([session, game.scoringRecords]);
    if (!await confirmAction(message, options)) return false;
    if (game.tournament !== session || snapshot !== JSON.stringify([game.tournament, game.scoringRecords])) {
        renderTournamentControls('The match changed while confirmation was open. Review it before continuing.');
        return false;
    }
    return true;
}

async function platform() {
    if (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts'))) throw new Error(SAVE_NOTICE);
    if (!LOCAL_TOURNAMENT) throw new Error(SAVE_NOTICE);
    const api = await import('../local/platform.js');
    await api.initPlatform();
    await api.requireVerifiedAccount();
    const account = api.getAccount();
    if (!account?.uid) throw new Error('Sign in with a verified account first.');
    return { api, account };
}

export function authoritativeMatch(tournament, matchId, ownerId, allowComplete = false) {
    if (!tournament || tournament.ownerId !== ownerId) throw new Error('Only the tournament owner can launch or save this match.');
    if (tournament.status !== 'live' && !(allowComplete && tournament.status === 'complete')) {
        throw new Error('The tournament is not live. Return to brackets to refresh.');
    }
    const effective = matchFormat(tournament, tournament.matches.find(m => m.id === matchId) || { id: matchId });
    if (!SUPPORTED.has(effective.gameType)) throw new Error('This game is not enabled for tournaments.');
    if (!Number.isSafeInteger(effective.bestOf) || effective.bestOf < 1 || effective.bestOf > 99 || effective.bestOf % 2 !== 1 ||
        (effective.gameType === 'chicago' && effective.bestOf !== 3)) throw new Error('Invalid match format.');
    const match = tournament.matches.find(m => m.id === matchId);
    if (!match || (match.status !== 'ready' && !(allowComplete && match.status === 'complete'))) {
        throw new Error('This match is no longer ready. Return to brackets to refresh.');
    }
    const teams = [match.teamA, match.teamB].map(id => {
        const team = tournament.teams.find(t => t.id === id);
        if (!team || !team.memberIds?.length) throw new Error('The match team roster is incomplete.');
        return {
            id: team.id, name: team.name,
            members: team.memberIds.map(id => {
                const member = tournament.registrations.find(r => r.id === id);
                if (!member || !member.name?.trim() || member.standby) throw new Error('A team member is no longer eligible.');
                return { id: member.id, playerId: member.playerId || null, name: member.name };
            })
        };
    });
    return { match, teams };
}

function note(text) {
    let node = document.getElementById('tournamentBridgeNotice');
    if (!node) {
        node = document.createElement('div');
        node.id = 'tournamentBridgeNotice';
        node.setAttribute('role', 'status');
        document.getElementById('setupScreen').prepend(node);
    }
    node.textContent = text;
}

function recoverMatch(tournamentId, matchId) {
    const active = loadActiveGame();
    if (active?.tournament?.tournamentId === tournamentId && active.tournament.matchId === matchId) return active;
    let latest = null;
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key.startsWith(BUILD_STORAGE.matchRecoveryPrefix) || key === LAUNCH_KEY) continue;
        try {
            const saved = JSON.parse(localStorage.getItem(key));
            if (saved?.tournament?.tournamentId === tournamentId && saved.tournament.matchId === matchId &&
                (!latest || saved.timestamp > latest.timestamp)) latest = saved;
        } catch { /* A malformed unrelated recovery copy is not a launch request. */ }
    }
    return latest;
}

export async function launchRequestedMatch() {
    if (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts'))) {
        note(SAVE_NOTICE + ' Use Resume to continue a saved game.');
        return;
    }
    try {
        const request = JSON.parse(localStorage.getItem(LAUNCH_KEY));
        if (!request?.tournamentId || !request.matchId) throw new Error('Missing tournament launch request. Return to brackets.');
        note(LOCAL_TOURNAMENT ? 'Opening the match…' : 'Verifying tournament ownership and current match online…');
        const { api, account } = await platform();
        const tournament = await api.getTournament(request.tournamentId);
        const existing = recoverMatch(request.tournamentId, request.matchId);
        const retrying = existing && ['pending', 'saving', 'saved'].includes(existing.tournament.status);
        const { teams } = authoritativeMatch(tournament, request.matchId, account.uid, retrying);
        const effective = matchFormat(tournament, tournament.matches.find(m => m.id === request.matchId));
        const eventLabels = Object.fromEntries(registrationLabels(tournament.registrations));
        const active = loadActiveGame();
        const replacingOrdinary = active?.players?.length && !active.tournament;
        if (replacingOrdinary && !await ask('Your saved game would be lost. Cancel keeps it.', { title: 'Replace your saved game?', confirmLabel: 'Start the match' })) {
            note('The match wasn’t started. Your saved game is unchanged.');
            return;
        }
        if (existing) {
            if (JSON.stringify(existing.tournament.teams) !== JSON.stringify(teams) ||
                existing.tournament.gameType !== effective.gameType || existing.tournament.bestOf !== effective.bestOf ||
                !!existing.tournament.minnesotaCutthroat !== !!effective.minnesotaCutthroat) {
                throw new Error('The team roster or format changed. Your local result is kept, but cannot be applied to this match.');
            }
            existing.tournament.eventLabels = eventLabels;
            restoreActiveGame(existing);
            saveActiveGame();
            resumeGame();
        } else {
            if (tournament.revision !== request.revision) throw new Error('The bracket changed. Refresh brackets and launch again.');
            if (!replacingOrdinary && game.players.length && !await ask('It replaces the game you’re playing.', { title: 'Start the tournament match?', confirmLabel: 'Start the match' })) {
                note('Tournament launch cancelled. Your current game is unchanged.');
                return;
            }
            launchTournamentScorer({
                tournamentId: tournament.id, matchId: request.matchId, revision: tournament.revision,
                ownerId: account.uid, gameType: effective.gameType, bestOf: effective.bestOf, ...(effective.minnesotaCutthroat ? { minnesotaCutthroat: true } : {}), ...(LOCAL_TOURNAMENT ? { localOnly: true } : {}),
                teams, eventLabels, resultId: newRecordId(), legWins: [0, 0], legComplete: false,
                winnerIndex: null, status: 'scoring'
            });
        }
        renderTournamentControls();
        note('');
    } catch (error) {
        note(`Tournament not launched: ${error.message} Saved matches remain available with Resume; scoring can continue offline, but saving requires online verification.`);
    }
}

function seriesComplete() {
    return recordingComplete();
}

function button(label, id, handler) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'btn btn--quiet';
    node.id = id;
    node.textContent = label;
    node.addEventListener('click', event => {
        // Saving can rebuild and shift this panel under a second tap. Guard the
        // whole control group so a repeated Save cannot become Return/Next leg.
        if (['tournamentSaveResult', 'tournamentNextLeg', 'tournamentReturn', 'tournamentResultReturn'].includes(id)) {
            if (Date.now() - lastControlAction < 450) return;
            lastControlAction = Date.now();
        }
        handler(event);
    });
    return node;
}

function returnToBrackets() { return exclusiveControl(returnToBracketsConfirmed); }

async function returnToBracketsConfirmed() {
    if (!LOCAL_TOURNAMENT && !isFeatureAvailable('brackets')) {
        renderTournamentControls(BRACKETS_NOTICE);
        return;
    }
    if (!await confirmCurrentMatch('You can come back and finish this match later.', { title: 'Leave this match?', confirmLabel: 'Back to the bracket' }) || !saveActiveGame()) return;
    const url = new URL(LOCAL_TOURNAMENT ? '../local/brackets/index.html' : '../brackets/', import.meta.url);
    url.searchParams.set('id', game.tournament.tournamentId);
    location.href = url.href;
}

let startingLeg = false;
async function nextLeg() {
    if (!game.tournament?.legComplete || seriesComplete() || saving || controlPending || startingLeg) return;
    startingLeg = true;
    const session = game.tournament;
    const agreed = await ask('This leg’s result is locked in.', { title: 'Start the next leg?', confirmLabel: 'Next leg' });
    startingLeg = false;
    if (!agreed || game.tournament !== session || !session.legComplete) return;
    if (!saveActiveGame()) return;
    const tournament = game.tournament;
    const records = game.scoringRecords;
    tournament.legComplete = false;
    tournament.winnerIndex = null;
    hideModal('winnerModal');
    launchTournamentScorer(tournament, records);
    game.currentPlayer = (records.legs.length - 1) % 2;
    saveActiveGame();
    document.dispatchEvent(new CustomEvent('chicagoLegReady'));
    renderTournamentControls();
}

export async function saveTournamentResult() {
    return exclusiveControl(saveTournamentResultConfirmed);
}

async function saveTournamentResultConfirmed() {
    if (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts'))) {
        renderTournamentControls(SAVE_NOTICE);
        return;
    }
    if (!seriesComplete() || saving || game.tournament.status === 'saved') return;
    if (!await confirmCurrentMatch(LOCAL_TOURNAMENT ? 'The winner moves on in the bracket.' : 'Save this tournament result and the registered players’ actual dart statistics?', { title: 'Save this result?', confirmLabel: 'Save result' })) return;
    const session = game.tournament;
    const winnerId = session.teams[session.winnerIndex].id;
    session.pendingResult ||= {
        ...scoringResult(),
        matchId: session.matchId, gameType: session.gameType, winnerId,
        scoreA: session.legWins[0], scoreB: session.legWins[1]
    };
    session.status = 'pending';
    if (!saveActiveGame()) return;
    saving = true;
    session.status = 'saving';
    renderTournamentControls(LOCAL_TOURNAMENT ? 'Saving on this device…' : 'Verifying and saving…');
    try {
        const { api, account } = await platform();
        const tournament = await api.getTournament(session.tournamentId);
        const { teams } = authoritativeMatch(tournament, session.matchId, account.uid, true);
        const effective = matchFormat(tournament, tournament.matches.find(m => m.id === session.matchId));
        if (account.uid !== session.ownerId || JSON.stringify(teams) !== JSON.stringify(session.teams) ||
            effective.gameType !== session.gameType || effective.bestOf !== session.bestOf || !!effective.minnesotaCutthroat !== !!session.minnesotaCutthroat) {
            throw new Error('The owner, teams, or format changed. Local result retained for review.');
        }
        const { recordResult } = await import('./brackets/engine.js');
        await api.saveMatchResult(session.tournamentId, tournament.revision, session.resultId,
            session.pendingResult, current => {
                authoritativeMatch(current, session.matchId, account.uid);
                return recordResult(current, session.matchId, { winnerId, scoreA: session.legWins[0], scoreB: session.legWins[1] });
            }, session);
        session.status = 'saved';
        game.undoHistory = [];
        game.redoHistory = [];
        saveActiveGame();
        renderTournamentControls('Result saved. You can return to brackets.');
    } catch (error) {
        lastControlAction = 0; // A failed save may be retried immediately after recovery.
        session.status = 'pending';
        saveActiveGame();
        renderTournamentControls(`Not saved: ${error.message}. Your result is kept on this device. Try Save result again.`);
    } finally {
        saving = false;
        const save = document.getElementById('tournamentSaveResult');
        if (save) save.disabled = (session.history ? !isFeatureAvailable('history') : (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts')))) || session.status === 'saved';
    }
}

export function renderTournamentControls(message = '') {
    const session = recordingSession();
    const casual = session?.source === 'casual';
    const screen = document.getElementById('gameScreen');
    screen.toggleAttribute('data-tournament', !!session);
    let controls = document.getElementById('tournamentScoringControls');
    if (!controls) {
        controls = document.createElement('section');
        controls.id = 'tournamentScoringControls';
        controls.setAttribute('aria-label', 'Recorded game scoring');
        screen.prepend(controls);
    }
    controls.hidden = !session;
    for (const id of ['playAgainBtn', 'newGameBtn']) {
        document.getElementById(id).hidden = !!session && !casual;
        document.getElementById(id).disabled = session?.status === 'saving';
    }
    document.getElementById('winnerCancelBtn').hidden = !!session && ['pending', 'saving', 'saved'].includes(session.status);
    let panel = document.getElementById('tournamentResultPanel');
    if (!panel) {
        panel = document.createElement('section');
        panel.id = 'tournamentResultPanel';
        document.querySelector('#winnerModal .modal-content').append(panel);
    }
    panel.replaceChildren();
    panel.hidden = !session;
    let returnButton = document.getElementById('tournamentReturn');
    if (!returnButton) {
        returnButton = button('Back to the bracket', 'tournamentReturn', returnToBrackets);
        document.querySelector('#gameMenuModal h2').after(returnButton);
    }
    returnButton.hidden = !game.tournament;
    returnButton.disabled = session?.history ? !isFeatureAvailable('history') : !LOCAL_TOURNAMENT && !isFeatureAvailable('brackets');
    returnButton.textContent = returnButton.disabled ? 'Return to tournament brackets · Cloud off' : 'Back to the bracket';
    returnButton.title = returnButton.disabled ? BRACKETS_NOTICE : '';
    if (!session) return;
    if (session.legComplete) {
        const winners = recordingWinnerIds();
        document.getElementById('winnerName').textContent = session.teams.filter(t => winners.includes(t.id)).map(t => t.name).join(' & ');
        document.getElementById('winnerScores').textContent = `Legs ${session.legWins.join('–')}`;
    }
    controls.replaceChildren();
    const effectiveType = game.chicago?.currentGameType || game.type;
    const status = document.createElement('span');
    status.className = 'tournament-series';
    status.textContent = casual ? `Casual stats · ${session.legWins.join(' – ')}` : `Legs ${session.legWins.join('–')}, best of ${session.bestOf}`;
    if (effectiveType === 'minnesota') status.textContent += (session.minnesotaCutthroat ? ' · Cutthroat' : '') + '';
    controls.append(status);
    const label = document.createElement('label');
    label.className = 'tournament-darts-label';
    label.textContent = 'Darts thrown';
    label.hidden = !['301', '501'].includes(effectiveType);
    const select = document.createElement('select');
    select.id = 'tournamentActualDarts';
    select.innerHTML = '<option value="">Choose</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>';
    label.append(select);
    const miss = button('Add a miss', 'tournamentMissDart', () => {
        const type = game.chicago?.currentGameType || game.type;
        if (!['cricket', 'spanish', 'minnesota'].includes(type) || tournamentScoringLocked() || pendingDartCount() >= 3) return;
        saveGameState();
        game.pendingDarts.push({ target: 'MISS', multiplier: 0 });
        saveActiveGame();
        updateCricketDisplay();
    });
    miss.hidden = !['cricket', 'spanish', 'minnesota'].includes(effectiveType);
    controls.append(label, miss, button('Help', 'tournamentHelp', () => showModal('tournamentHelpModal')));
    if (!document.getElementById('tournamentHelpModal')) {
        const help = document.createElement('div');
        help.id = 'tournamentHelpModal';
        help.className = 'modal';
        help.style.display = 'none';
        help.setAttribute('role', 'dialog');
        help.setAttribute('aria-modal', 'true');
        help.setAttribute('aria-labelledby', 'tournamentHelpTitle');
        const content = document.createElement('div');
        content.className = 'modal-content';
        content.innerHTML = '<h2 id="tournamentHelpTitle">Scoring a tournament match</h2>' +
            '<p><b>301 and 501.</b> Choose how many darts were thrown each turn, counting misses and the bust or checkout dart.</p>' +
            '<p><b>Cricket games.</b> Enter every dart in order. Use “Add a miss” for a single miss, then Enter after three darts or the winning dart. The big Miss button records a whole missed turn.</p>' +
            '<p><b>Minnesota.</b> A Bed uses all three darts. A Triple or Double row uses one.</p>' +
            '<p>The match is saved on this device as you go.</p>';
        content.append(button('Back to scoring', 'tournamentHelpClose', () => hideModal('tournamentHelpModal')));
        help.append(content);
        document.body.append(help);
    }
    const text = document.createElement('p');
    text.setAttribute('role', 'status');
    text.textContent = message || `${casual ? 'Scorekeeper-declared casual record.' : 'Series: ' + session.legWins.join(' – ') + '.'} ${session.status === 'saved' ? 'Saved.' : 'Not yet sent.'}`;
    const cloudSaveAvailable = session.history ? isFeatureAvailable('history') : ((!casual && LOCAL_TOURNAMENT) || isFeatureAvailable('accounts') && (casual || isFeatureAvailable('brackets')));
    if (!cloudSaveAvailable && !message) text.textContent += ' ' + (casual
        ? 'Players & Records are coming soon. Cloud saving is unavailable; your recorded game and results stay on this device.'
        : SAVE_NOTICE);
    if (LOCAL_TOURNAMENT) text.textContent = message || (session.status === 'saved' ? 'Saved on this device.' : seriesComplete() ? 'Save the result to move the bracket on.' : session.legComplete ? 'Leg finished.' : '');
    panel.append(text);
    if (!cloudSaveAvailable) {
        // A completed pending/saved match hides the normal winner actions.
        // Always leave a local exit while the cloud areas are unavailable;
        // hiding the dialog does not discard or alter the retained result.
        panel.append(button('Back to scoring', 'recordingGateClose', () => hideModal('winnerModal')));
    }
    if (!casual && session.legComplete && !seriesComplete() && !game.chicago) {
        panel.append(button('Next leg', 'tournamentNextLeg', nextLeg));
    }
    if (seriesComplete()) {
        const save = button('Save result', 'tournamentSaveResult', saveTournamentResult);
        save.disabled = !cloudSaveAvailable || saving || ['saving', 'saved'].includes(session.status);
        if (!cloudSaveAvailable) {
            save.textContent += ' · Cloud off';
            save.title = text.textContent;
        }
        panel.append(save);
    }
    if (!casual) {
        const returnResult = button('Back to the bracket', 'tournamentResultReturn', returnToBrackets);
        returnResult.disabled = session.history ? !isFeatureAvailable('history') : !LOCAL_TOURNAMENT && !isFeatureAvailable('brackets');
        if (returnResult.disabled) {
            returnResult.textContent += ' · Cloud off';
            returnResult.title = BRACKETS_NOTICE;
        }
        panel.append(returnResult);
    }
}

export function initTournamentBridge() {
    if (initialized) return;
    initialized = true;
    document.addEventListener('scorerLegWon', event => {
        finishScoringLeg(event.detail.winnerIndex);
        if (recordingSession()) saveActiveGame();
    });
    document.addEventListener('scorerWinnerShown', () => renderTournamentControls());
    document.addEventListener('casualRecordingChanged', event => renderTournamentControls(event.detail?.message || ''));
    document.addEventListener('chicagoLegReady', () => renderTournamentControls());
    document.addEventListener('scorerRestored', () => {
        renderTournamentControls();
        if (recordingSession()?.legComplete && (!game.chicago || seriesComplete())) showModal('winnerModal');
        else hideModal('winnerModal');
    });
    document.addEventListener('tournamentStorageError', () => {
        notify('This browser is out of storage, so the match can’t be saved. Keep this page open and free some space.', 'Match not saved');
    });
    if (new URLSearchParams(location.search).get('tournamentMatch') === '1') launchRequestedMatch();
}
