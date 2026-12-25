import { BACKEND_KEY, requireCurrentBackend } from './backend-context.js';
import { game, recordingSession, saveActiveGame, loadActiveGame, restoreActiveGame, saveGameState } from './state.js';
import { launchTournamentScorer, resumeGame } from './setup.js';
import { showModal, hideModal } from './ui.js';
import { updateCricketDisplay } from './cricket.js';
import { newRecordId, finishScoringLeg, scoringResult, tournamentScoringLocked, RECORDING_GAMES, recordingComplete, recordingWinnerIds, pendingDartCount } from './scoring-records.js';
import { saveCasualResult } from './casual-recording.js';
import { registrationLabels } from './brackets/labels.js';
import { isFeatureAvailable } from './feature-availability.js';
import { matchFormat } from './brackets/engine.js';
import { BUILD_STORAGE, LOCAL_TOURNAMENT } from './build-context.js';
import { confirmAction } from './confirm-action.js';

const LAUNCH_KEY = BUILD_STORAGE.matchRecoveryPrefix + 'launch';
const SUPPORTED = RECORDING_GAMES;
const BRACKETS_NOTICE = 'These brackets use sample data. Your recorded game stays on this device; use Resume to continue local scoring.';
const SAVE_NOTICE = 'This version uses sample Brackets and Players & Records. Cloud saving is unavailable; your recorded game and results stay on this device.';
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
    const api = LOCAL_TOURNAMENT ? await import('../local/platform.js') : await import('./platform.js');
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
    if (new URLSearchParams(location.search).get('historyMatch') === '1') {
        try {
            if (!isFeatureAvailable('history')) throw new Error('Shared history is not released.');
            if (game.players.length && !confirm('Replace the current scorer with this shared tournament match?')) return;
            const recording = await (await import('../history-attribution/dev-ui/scorer.mjs')).launchFromScorerURL();
            launchTournamentScorer(recording); renderTournamentControls();
        } catch (error) { note(error.message); }
        return;
    }
    if (!LOCAL_TOURNAMENT && isFeatureAvailable('history')) { note('Launch shared tournaments from the shared result desk.'); return; }
    if (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts'))) {
        note(SAVE_NOTICE + ' Use Resume to continue a saved game.');
        return;
    }
    try {
        const request = JSON.parse(localStorage.getItem(LAUNCH_KEY));
        if (!request?.tournamentId || !request.matchId) throw new Error('Missing tournament launch request. Return to brackets.');
        if (!LOCAL_TOURNAMENT) requireCurrentBackend(request);
        note(LOCAL_TOURNAMENT ? 'Loading the saved local match…' : 'Verifying tournament ownership and current match online…');
        const { api, account } = await platform();
        const tournament = await api.getTournament(request.tournamentId);
        const existing = recoverMatch(request.tournamentId, request.matchId);
        const retrying = existing && ['pending', 'saving', 'saved'].includes(existing.tournament.status);
        const { teams } = authoritativeMatch(tournament, request.matchId, account.uid, retrying);
        const effective = matchFormat(tournament, tournament.matches.find(m => m.id === request.matchId));
        const eventLabels = Object.fromEntries(registrationLabels(tournament.registrations));
        const active = loadActiveGame();
        const replacingOrdinary = active?.players?.length && !active.tournament;
        if (replacingOrdinary && !confirm('Replace your saved ordinary game with this tournament match? Cancel keeps the ordinary game available with Resume.')) {
            note('Tournament launch cancelled. Your ordinary game is unchanged; use Resume to continue.');
            return;
        }
        if (existing) {
            if (!LOCAL_TOURNAMENT) requireCurrentBackend(existing.tournament);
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
            if (!replacingOrdinary && game.players.length && !confirm('Start this tournament match instead of the current game?')) {
                note('Tournament launch cancelled. Your current game is unchanged.');
                return;
            }
            launchTournamentScorer({
                ...(!LOCAL_TOURNAMENT ? { backendKey: BACKEND_KEY } : {}),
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
    node.className = 'btn';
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
    if (game.tournament?.history) {
        if (!await confirmCurrentMatch('Return to the shared desk? Local scoring is retained.', { title: 'Return to shared desk?', confirmLabel: 'Return to desk' }) || !saveActiveGame()) return;
        location.href=new URL('../history-attribution/dev-ui/#view=desk&role='+game.tournament.history.role,import.meta.url).href;return;
    }
    if (!LOCAL_TOURNAMENT && !isFeatureAvailable('brackets')) {
        renderTournamentControls(BRACKETS_NOTICE);
        return;
    }
    if (!await confirmCurrentMatch('Return to brackets? Unsaved scoring stays on this device; no result will be sent.', { title: 'Return to brackets?', confirmLabel: 'Return to brackets' }) || !saveActiveGame()) return;
    const url = new URL(LOCAL_TOURNAMENT ? '../local/brackets/' : '../brackets/', import.meta.url);
    url.searchParams.set('id', game.tournament.tournamentId);
    location.href = url.href;
}

function nextLeg() {
    if (!game.tournament?.legComplete || seriesComplete() || saving || controlPending) return;
    if (!confirm('Confirm this leg and start the next leg? Previous legs will be retained.')) return;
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
    if (game.tournament?.history) {
        if (!seriesComplete() || saving || game.tournament.status === 'saved') return;
        if (!await confirmCurrentMatch('Save this shared-tablet result and advance the bracket?', { title: 'Save match result?', confirmLabel: 'Save result' })) return;
        saving = true;
        try {
            const r = game.tournament;
            await (await import('../history-attribution/dev-ui/scorer.mjs')).saveFromScorer(r, {...scoringResult(), winnerId:r.teams[r.winnerIndex].id, scoreA:r.legWins[0], scoreB:r.legWins[1]}, saveActiveGame);
            renderTournamentControls('Result saved; shared bracket advanced.');
        } catch (error) { renderTournamentControls('Not saved: '+error.message); }
        finally { saving = false; }
        return;
    }
    if (!LOCAL_TOURNAMENT && isFeatureAvailable('history')) { renderTournamentControls('Legacy result retained locally. Use a reviewed migration before entering this event in shared history.'); return; }
    if (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts'))) {
        renderTournamentControls(SAVE_NOTICE);
        return;
    }
    if (!seriesComplete() || saving || game.tournament.status === 'saved') return;
    if (!LOCAL_TOURNAMENT) {
        try { requireCurrentBackend(game.tournament); } catch (error) { renderTournamentControls(error.message); return; }
    }
    if (!await confirmCurrentMatch(LOCAL_TOURNAMENT ? 'Save this match result and its scoring record in this browser? No account statistics or cloud data will be sent.' : 'Save this tournament result and the registered players’ actual dart statistics?', { title: 'Save match result?', confirmLabel: 'Save result' })) return;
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
        renderTournamentControls(`Not saved: ${error.message}. Your result is kept on this device. Reconnect and retry Save tournament result.`);
    } finally {
        saving = false;
        const save = document.getElementById('tournamentSaveResult');
        if (save) save.disabled = (session.history ? !isFeatureAvailable('history') : (!LOCAL_TOURNAMENT && (!isFeatureAvailable('brackets') || !isFeatureAvailable('accounts')))) || session.status === 'saved';
    }
}

const guardedTournamentLinks = new WeakSet();

function syncTournamentNav() {
    if (typeof document.querySelectorAll !== 'function') return;
    const localId = LOCAL_TOURNAMENT && !game.tournament?.history ? game.tournament?.tournamentId : null;
    const localBase = new URL('../local/brackets/', import.meta.url);
    const tournamentTarget = new URL(localBase.href);
    if (localId) tournamentTarget.searchParams.set('id', localId);
    for (const nav of document.querySelectorAll('.dev-app-nav')) {
        const links = [...nav.querySelectorAll('a[href]')];
        const tournaments = links.find(link => {
            try { return new URL(link.href).pathname === localBase.pathname; }
            catch { return false; }
        });
        if (tournaments) {
            tournaments.href = tournamentTarget.href;
            if (!guardedTournamentLinks.has(tournaments)) {
                guardedTournamentLinks.add(tournaments);
                // A click on this shortcut must use the same save/confirm
                // path as Return to tournament. New tabs do not leave scoring.
                tournaments.addEventListener('click', event => {
                    if (!LOCAL_TOURNAMENT || game.tournament?.history || !game.tournament?.tournamentId ||
                        event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    returnToBrackets();
                });
            }
        }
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
        returnButton = button('Return to tournament', 'tournamentReturn', returnToBrackets);
        returnButton.className = 'btn btn--lg btn--block tournament-return-btn';
        document.querySelector('#gameMenuModal h2').after(returnButton);
    }
    returnButton.hidden = !game.tournament;
    returnButton.disabled = session?.history ? !isFeatureAvailable('history') : !LOCAL_TOURNAMENT && !isFeatureAvailable('brackets');
    returnButton.textContent = returnButton.disabled ? 'Return to tournament · Cloud off' : 'Return to tournament';
    returnButton.title = returnButton.disabled ? BRACKETS_NOTICE : '';
    syncTournamentNav();
    if (!session) return;
    if (session.legComplete) {
        const winners = recordingWinnerIds();
        const winnerNameEl = document.getElementById('winnerName');
        const winnerText = `${session.teams.filter(t => winners.includes(t.id)).map(t => t.name).join(' & ')} wins — ${session.legWins.join('\u00a0–\u00a0')}`;
        winnerNameEl.textContent = winnerText;
        if (winnerNameEl?.dataset) {
            const maxWord = winnerText.split(/\s+/).reduce((max, w) => Math.max(max, w.length), 0);
            if (winnerText.length >= 32 || maxWord >= 14) winnerNameEl.dataset.nameLength = 'xlong';
            else if (winnerText.length >= 16 || maxWord >= 9) winnerNameEl.dataset.nameLength = 'long';
            else delete winnerNameEl.dataset.nameLength;
        }
    }
    controls.replaceChildren();
    const effectiveType = game.chicago?.currentGameType || game.type;
    const status = document.createElement('span');
    status.className = 'tournament-series';
    status.textContent = casual ? `Casual stats · ${session.legWins.join(' – ')}` : `Series ${session.legWins.join(' – ')} · best of ${session.bestOf}`;
    if (effectiveType === 'minnesota') status.textContent += (session.minnesotaCutthroat ? ' · Cutthroat' : '') + ' · Scroll targets ↕';
    controls.append(status);
    const label = document.createElement('label');
    label.className = 'tournament-darts-label';
    label.textContent = 'Actual darts';
    label.hidden = !['301', '501'].includes(effectiveType);
    const select = document.createElement('select');
    select.id = 'tournamentActualDarts';
    select.innerHTML = '<option value="">Choose</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>';
    label.append(select);
    const miss = button('Miss dart', 'tournamentMissDart', () => {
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
        content.innerHTML = '<h2 id="tournamentHelpTitle">Recorded scoring</h2>' +
            '<p><strong>301 / 501:</strong> select the actual darts thrown on every turn, including misses and the bust or checkout dart. Follow the selected finish rules.</p>' +
            '<p><strong>Cricket / Spanish / Minnesota:</strong> enter every dart in order, using Miss dart for individual misses. A Minnesota Bed uses all three darts and counts as one row mark; a Triple or Double row entry uses one dart. Enter only that dart’s score when prompted. Press ENTER after three darts or the winning dart. The regular MISS button records a whole three-dart missed turn.</p>' +
            '<p>Progress stays on this device offline. Guests receive no account statistics. Results are sent only with your confirmation. Casual records are declared by a verified scorekeeper, not certified competition results.</p>';
        content.append(button('Back to scoring', 'tournamentHelpClose', () => hideModal('tournamentHelpModal')));
        help.append(content);
        document.body.append(help);
    }
    const text = document.createElement('p');
    text.setAttribute('role', 'status');
    text.textContent = message || `${casual ? 'Scorekeeper-declared casual record.' : 'Series: ' + session.legWins.join(' – ') + '.'} ${session.status === 'saved' ? 'Saved.' : 'Not yet sent.'}`;
    const cloudSaveAvailable = session.history ? isFeatureAvailable('history') : ((!casual && LOCAL_TOURNAMENT) || isFeatureAvailable('accounts') && (casual || isFeatureAvailable('brackets')));
    if (!cloudSaveAvailable && !message) text.textContent += ' ' + (casual
        ? 'This version uses sample Players & Records. Cloud saving is unavailable; your recorded game and results stay on this device.'
        : SAVE_NOTICE);
    if (LOCAL_TOURNAMENT) text.textContent += ' Device-local tournament; no cloud sync.';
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
        const save = casual ? button('Save casual result', 'casualSaveResult', saveCasualResult) :
            button('Save tournament result', 'tournamentSaveResult', saveTournamentResult);
        save.disabled = !cloudSaveAvailable || saving || ['saving', 'saved'].includes(session.status);
        if (!cloudSaveAvailable) {
            save.textContent += ' · Cloud off';
            save.title = text.textContent;
        }
        panel.append(save);
    }
    if (!casual) {
        const returnResult = button('Return to brackets', 'tournamentResultReturn', returnToBrackets);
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
        alert('Local storage is full or unavailable. This recorded game cannot be safely saved. Keep this page open and free storage before continuing.');
    });
    if (new URLSearchParams(location.search).get('tournamentMatch') === '1') launchRequestedMatch();
}
