import { activeScorerMatch } from './scorer-status.js';
import {isFeatureAvailable} from '../feature-availability.js';
import * as platform from '../../local/platform.js';
import * as engine from './engine.js';
import { renderDiagram, teamLabel } from './diagram.js';
import { registrationLabels } from './labels.js';
import { diagramViewport } from './viewport.js';
import { confirmDialog } from '../confirm-dialog.js';

const $ = id => document.getElementById(id);
const formatLabel = format => GAMES[format.gameType] + (format.minnesotaCutthroat ? ' Cutthroat' : '');
const GAMES = { chicago: 'Chicago', '301': '301', '501': '501', cricket: 'Cricket', spanish: 'Spanish Cricket', minnesota: 'Minnesota Cricket' };
const STATUS = { registration: 'not started', live: 'under way', complete: 'finished' };
const BRACKETS = { winners: 'Winners bracket', losers: 'Losers bracket', final: 'Grand final', reset: 'Final reset' };
const dayLabel = date => {
    const day = new Date(`${date}T12:00:00`);
    return Number.isNaN(day.valueOf()) ? date : day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
function scopeLabel(scope, key) {
    if (scope === 'matches') return `Match ${current?.matches.find(m => m.id === key)?.code || key}`;
    const [bracket, round] = String(key).split(':');
    return (BRACKETS[bracket] || bracket) + (round ? `, round ${round}` : '');
}
let current = null, draft = [], profiles = [], rosterDirty = false, resultDirty = false;
let selectedMatch = null, busy = false, refreshing = false, previewTimer;
let list = [], diagramState = null;
let renderedAccount = null, renderedUser = null;
let needsAccountReload = false;
let ownProfile = null, ownProfileState = 'loading', ownProfileError = '';
let latestCloud = null;
let profileRequest = 0;
const guestReceipts = new Map();
let contextVersion = 0, pendingConfirmation = null;

const verified = () => {
    const user = platform.getAccount();
    return user && user.emailVerified && !user.isAnonymous;
};
const owner = () => verified() && current?.ownerId === platform.getAccount().uid;
const dirty = () => rosterDirty || resultDirty;
const id = prefix => `${prefix}-${crypto.randomUUID()}`;

// Approval applies only to the account, event, match and exact draft shown
// when requested. Cloud polling continues while a confirmation is open.
function contextSnapshot() {
    const user = platform.getAccount();
    const fields = ['title', 'date', 'gameType', 'bestOf', 'winner', 'scoreA', 'scoreB'];
    return JSON.stringify([
        contextVersion, user?.uid, !!user?.emailVerified, !!user?.isAnonymous,
        current?.id, current?.ownerId, current?.revision, current?.status,
        latestCloud?.id, latestCloud?.revision, selectedMatch, rosterDirty, resultDirty,
        needsAccountReload, draft, fields.map(field => $(field).value), $('forfeit').checked,
        [...document.querySelectorAll('#rosterRows [data-field]')].map(input => [input.dataset.field, input.value, input.checked]),
    ]);
}

function captureContext({ requireOwner = false } = {}) {
    const snapshot = contextSnapshot();
    const user = platform.getAccount();
    return () => platform.getAccount() === user && !needsAccountReload && (!requireOwner || owner()) && contextSnapshot() === snapshot;
}

function invalidateConfirmation() {
    contextVersion++;
    pendingConfirmation?.controller.abort();
}

async function confirmCurrent(message, { requireOwner = false, confirmLabel = 'Continue', title = 'Are you sure?' } = {}) {
    if (busy || pendingConfirmation || needsAccountReload || (requireOwner && !owner())) return null;
    contextVersion++;
    const isCurrent = captureContext({ requireOwner });
    const request = { controller: new AbortController() };
    pendingConfirmation = request;
    try {
        const answer = await confirmDialog(message, { title, confirmLabel, signal: request.controller.signal });
        // Even direct/programmatic form changes without an input event invalidate
        // approval. Never read a newer draft and save it under an older approval.
        return isCurrent() && !busy ? { answer, isCurrent } : null;
    } finally {
        if (pendingConfirmation === request) pendingConfirmation = null;
    }
}

function textElement(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

function localText(text) {
    return platform.LOCAL_ONLY ? text.replace(/cloud/gi, 'browser storage').replace('Verified account', 'Device organizer').replace('organizer sign-in', 'browser storage availability') : text;
}

function notice(text, error = false) {
    $('message').textContent = localText(text);
    $('message').classList.toggle('platform-error', error);
    $('message').hidden = !text;
}

function clearStartFeedback() {
    $('startFeedback').hidden = true;
    $('startFeedbackTitle').textContent = '';
    $('startFeedbackReasons').replaceChildren();
}

function startFeedback(title, messages, error = false) {
    const panel = $('startFeedback');
    $('startFeedbackTitle').textContent = title;
    $('startFeedbackReasons').replaceChildren(...messages.map(message => textElement('li', localText(message))));
    panel.classList.toggle('platform-error', error);
    panel.hidden = false;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
}

function startBlockers() {
    const blockers = [];
    if (resultDirty) blockers.push('Save or discard the unsaved match result before starting.');
    try {
        const candidate = rosterDirty ? engine.saveRoster(current, validRoster()) : current;
        blockers.push(...engine.readiness(candidate));
    } catch (error) { blockers.push(error.message); }
    return [...new Set(blockers)];
}

function publicLabel(value, label, limit = 40, allowEmpty = false) {
    const text = value.trim();
    if ((!text && !allowEmpty) || text.length > limit || /[@\u0000-\u001f]/.test(text)) {
        throw new Error(`${label}: use ${limit} characters at most, and no @ sign.`);
    }
    return text;
}

function validRoster() {
    return draft.map(entry => ({
        ...entry, name: publicLabel(entry.name, 'Player name'),
        tag: publicLabel(entry.tag, 'Team number', 100, true),
    }));
}

function accountUI() {
    $('createPanel').hidden = !verified();
    $('accountNotice').textContent = platform.LOCAL_ONLY ? '' : verified()
        ? 'Verified account connected. You can organize tournaments and add verified profiles or tournament-only guests.'
        : 'Spectators welcome. Sign in at Players & Records to organize a tournament or create your player profile.';
}

function controls() {
    for (const input of document.querySelectorAll('#paymentRows input')) input.disabled = busy || pendingConfirmation || needsAccountReload || resultDirty || !owner();
    $('createControls').disabled = busy || !verified();
    $('rosterControls').disabled = busy || needsAccountReload || !owner();
    $('resultControls').disabled = busy || needsAccountReload || !owner();
    $('launchScorer').disabled = busy || needsAccountReload;
    $('discard').hidden = !dirty();
    $('refresh').disabled = busy;
    // Let organizers ask to start so incomplete drafts can explain every blocker.
    const canAttemptStart = current && owner() && current.status === 'registration';
    $('startTournament').disabled = busy || needsAccountReload || !canAttemptStart;
    $('drawPartners').disabled = busy || pendingConfirmation || needsAccountReload || !canAttemptStart;
    $('saveFormat').disabled = busy || pendingConfirmation || needsAccountReload;
    $('saveRoster').disabled = busy || needsAccountReload || !rosterDirty;
    for (const input of document.querySelectorAll('[data-bulk-field]')) {
        const rows = owner() && current.status === 'registration' ? draft : [];
        const count = rows.filter(entry => entry[input.dataset.bulkField]).length;
        input.checked = rows.length > 0 && count === rows.length;
        input.indeterminate = count > 0 && count < rows.length;
        input.disabled = busy || needsAccountReload || !rows.length;
    }
    joinUI();
}

function joinUI() {
    if (!current) return;
    const tournament = latestCloud?.id === current.id ? latestCloud : current;
    const joined = verified() && tournament.registrations.some(entry => entry.playerId === platform.getAccount().uid);
    const closed = tournament.status !== 'registration';
    $('joinTournament').textContent = joined ? 'Already registered' : closed ? 'Registration closed' : 'Join tournament';
    $('joinTournament').disabled = busy || needsAccountReload || !verified() || joined || closed || ownProfileState !== 'ready';
    $('joinProfileLink').hidden = !!joined || closed || (!!verified() && ownProfileState === 'ready');
    $('refreshJoinProfile').hidden = !verified() || !!joined || closed || !['missing', 'error'].includes(ownProfileState);
    $('refreshJoinProfile').disabled = busy;
    const guestId = guestReceipts.get(tournament.id);
    const guest = guestId && tournament.registrations.find(entry => entry.id === guestId && entry.playerId === null);
    $('guestJoinControls').disabled = platform.GUEST_SIGNUP_AVAILABLE === false || busy || needsAccountReload || closed || !!guest;
    $('joinGuest').textContent = guest ? 'Guest already registered' : closed ? 'Registration closed' : 'Join as tournament-only guest';
    $('guestJoinHelp').textContent = platform.GUEST_SIGNUP_AVAILABLE === false
        ? 'Online guest signup is disabled. Ask the organizer to add you, or use device-local brackets.'
        : guest
        ? `${guest.name} is confirmed in the cloud as a tournament-only guest. No lifetime statistics will be linked to this entry.`
        : closed ? 'Guest registration is closed.'
            : 'Your guest name appears in the public roster immediately after the server confirms registration. Repeating a request on this device does not create another entry.';
    $('joinHelp').textContent = joined
        ? (closed ? 'You are registered. Registration is now closed.' : 'Your registration is confirmed in the cloud. The organizer will assign your team.')
        : closed ? 'New registrations are closed because the tournament has started or finished.'
            : !verified() ? 'Sign in and verify your account at Players & Records to join with your own player identity.'
                : ownProfileState === 'loading' ? 'Checking your public player profile…'
                    : ownProfileState === 'missing' ? 'Create your public player profile at Players & Records, then refresh your profile here.'
                        : ownProfileState === 'error' ? `Your profile could not be loaded: ${ownProfileError}. Retry before joining.`
                            : `Join immediately as ${ownProfile.name}. No organizer approval is required. Use the guest form instead only if you do not want this entry linked to your verified player profile.`;
}

async function loadOwnProfile() {
    const request = ++profileRequest;
    const userId = verified() ? platform.getAccount().uid : null;
    ownProfile = null;
    ownProfileError = '';
    ownProfileState = userId ? 'loading' : 'missing';
    joinUI();
    if (!userId) return;
    try {
        const profile = await platform.getProfile();
        if (request !== profileRequest || !verified() || platform.getAccount().uid !== userId) return;
        ownProfile = profile;
        ownProfileState = profile ? 'ready' : 'missing';
    } catch (error) {
        if (request !== profileRequest || !verified() || platform.getAccount().uid !== userId) return;
        ownProfileState = 'error';
        ownProfileError = error.message;
    }
    joinUI();
}

function publicRoster(tournament) {
    const labels = registrationLabels(tournament.registrations);
    $('publicRosterHeading').textContent = `${tournament.registrations.length} player${tournament.registrations.length === 1 ? '' : 's'}`;
    $('publicRoster').replaceChildren();
    for (const entry of tournament.registrations) $('publicRoster').append(textElement('li', labels.get(entry.id)));
    $('publicTeams').replaceChildren();
    for (const team of tournament.teams) $('publicTeams').append(textElement('span', teamLabel(tournament, team.id, labels)));
}

function updateEventLabels() {
    const labels = registrationLabels(draft);
    for (const row of $('rosterRows').rows) {
        const entry = draft.find(item => item.id === row.dataset.registration);
        const label = labels.get(entry.id);
        const hint = row.querySelector('.event-name-label');
        hint.hidden = label === entry.name;
        hint.textContent = hint.hidden ? '' : `Shown as ${label}`;
        for (const input of row.querySelectorAll('[data-field]')) {
            input.setAttribute('aria-label', `${{ name: 'Display name', tag: 'Team number', paid: 'Paid', checkedIn: 'Checked in', standby: 'Standby' }[input.dataset.field]} for ${label}`);
        }
        row.querySelector('button:not([data-move])').setAttribute('aria-label', `Remove ${label}`);
    }
}

function observeCloud(tournament) {
    if (latestCloud?.id !== tournament.id || latestCloud?.revision !== tournament.revision) invalidateConfirmation();
    latestCloud = tournament;
    publicRoster(tournament);
    joinUI();
}

async function action(operation, onError, isCurrent = () => true) {
    if (busy || pendingConfirmation || !isCurrent()) return;
    busy = true;
    controls();
    try { await operation(); }
    catch (error) {
        if (!isCurrent()) return;
        if (onError) onError(error);
        else notice(`${error.message} Nothing was saved. Your edits are still here.`, true);
    }
    finally { busy = false; controls(); }
}

let zoomedFor = null;
function draw() {
    if (!diagramState) return;
    if (!owner() && current.status === 'registration' && !current.matches.length) {
        diagramViewport($('diagram')).clear();
        $('diagram').replaceChildren(textElement('p', 'The bracket appears when play starts.', 'diagram-empty'));
        return;
    }
    renderDiagram($('diagram'), diagramState, {
        preview: current.status === 'registration',
        inProgressMatchId: activeScorerMatch(current, platform.LOCAL_ONLY, localStorage),
        canScore: !!owner(), canCorrect: platform.LOCAL_ONLY ? match => engine.canCorrect(current, match) : null, onSelect: openResult,
    });
    // The whole bracket is unreadable on a phone: open at full size, at the first match.
    if (current.status !== 'registration' && diagramState.matches.length && zoomedFor !== current.id && window.innerWidth < 720) {
        zoomedFor = current.id;
        const view = diagramViewport($('diagram'));
        setTimeout(() => view.reveal(document.querySelector('.match-card.ready') || document.querySelector('.match-card')), 250);
        setTimeout(() => view.reveal(document.querySelector('.match-card.ready') || document.querySelector('.match-card')), 550);
    }
}

function updatePreview() {
    if (!current) return;
    $('draftStatus').textContent = rosterDirty ? 'Unsaved changes. Starting saves them too.' : 'Saved on this device.';
    $('blockers').replaceChildren();
    $('rosterSummary').textContent = '';
    $('rosterWarning').textContent = '';
    $('rosterWarning').hidden = true;
    if (current.status === 'registration' && owner()) {
        updateEventLabels();
        const playing = draft.filter(entry => !entry.standby);
        const groups = new Map();
        for (const entry of playing) {
            const tag = entry.tag.trim();
            if (tag) groups.set(tag, (groups.get(tag) || 0) + 1);
        }
        const paired = playing.filter(entry => groups.get(entry.tag.trim()) === 2).length;
        $('rosterSummary').textContent = `${playing.length} playing, ${paired} paired up${playing.length - paired ? `, ${playing.length - paired} still need a partner` : ''}${draft.length - playing.length ? `, ${draft.length - playing.length} on standby` : ''}`;
        if (playing.length % 2) {
            $('rosterWarning').textContent = 'That’s an odd number of players. Put one on standby or add one more.';
            $('rosterWarning').hidden = false;
        }
        try {
            const candidate = engine.saveRoster(current, validRoster());
            const preview = engine.createPreview(candidate);
            diagramState = { ...candidate, teams: preview.teams, matches: preview.matches };
            for (const blocker of engine.readiness(candidate)) $('blockers').append(textElement('li', blocker));
        } catch (error) {
            diagramState = { ...current, matches: [] };
            $('blockers').append(textElement('li', error.message));
        }
    } else {
        // Spectator flags are redacted: never derive membership or previews from them.
        diagramState = current;
    }
    draw();
    controls();
}

function markRosterDirty() {
    invalidateConfirmation();
    rosterDirty = true;
    clearStartFeedback();
    controls();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, 120);
    $('draftStatus').textContent = 'Unsaved changes.';
}

function renderRoster() {
    $('rosterRows').replaceChildren();
    for (const [index, entry] of draft.entries()) {
        const row = document.createElement('tr');
        row.dataset.registration = entry.id;
        const number = textElement('th', String(index + 1));
        number.scope = 'row';
        row.append(number);
        for (const field of ['name', 'tag', 'paid', 'checkedIn', 'standby']) {
            const cell = document.createElement('td');
            const input = document.createElement('input');
            const checkbox = ['paid', 'checkedIn', 'standby'].includes(field);
            input.type = checkbox ? 'checkbox' : 'text';
            input.dataset.field = field;
            input.setAttribute('aria-label', `${{ name: 'Display name', tag: 'Team number', paid: 'Paid', checkedIn: 'Checked in', standby: 'Standby' }[field]} for ${entry.name}`);
            if (checkbox) input.checked = entry[field];
            else {
                input.value = entry[field];
                input.maxLength = field === 'name' ? 40 : 100;
                if (field === 'tag') input.inputMode = 'numeric';
                input.required = field === 'name';
            }
            input.addEventListener(checkbox ? 'change' : 'input', () => {
                entry[field] = checkbox ? input.checked : input.value;
                markRosterDirty();
            });
            cell.append(input);
            if (field === 'name') {
                cell.append(textElement('small', '', 'row-note'));
                cell.append(textElement('small', '', 'event-name-label'));
            }
            row.append(cell);
        }
        const orderCell = document.createElement('td');
        for (const [direction, offset, label] of [['up', -1, '▲'], ['down', 1, '▼']]) {
            const move = textElement('button', label);
            move.type = 'button';
            move.dataset.move = direction;
            move.setAttribute('aria-label', `Move row ${index + 1} (${entry.name}) ${direction}`);
            move.disabled = index + offset < 0 || index + offset >= draft.length;
            move.addEventListener('click', () => {
                if (!owner() || busy || needsAccountReload || current.status !== 'registration') return;
                const from = draft.findIndex(item => item.id === entry.id);
                const to = from + offset;
                if (from < 0 || to < 0 || to >= draft.length) return;
                [draft[from], draft[to]] = [draft[to], draft[from]];
                markRosterDirty();
                renderRoster();
                updatePreview();
                const movedRow = [...$('rosterRows').rows].find(item => item.dataset.registration === entry.id);
                const sameDirection = movedRow.querySelector(`[data-move="${direction}"]`);
                (sameDirection.disabled ? movedRow.querySelector('[data-move]:not(:disabled)') : sameDirection)?.focus();
            });
            orderCell.append(move);
        }
        row.append(orderCell);
        const cell = document.createElement('td');
        const remove = textElement('button', 'Remove');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Remove ${entry.name}`);
        remove.addEventListener('click', () => {
            draft = draft.filter(item => item.id !== entry.id);
            markRosterDirty();
            renderRoster();
            updatePreview();
        });
        cell.append(remove);
        row.append(cell);
        $('rosterRows').append(row);
    }
}

function renderProfiles() {
    $('profile').replaceChildren(new Option('Tournament-only guest', ''));
    for (const profile of profiles) {
        if (!draft.some(entry => entry.playerId === profile.id)) $('profile').append(new Option(profile.name, profile.id));
    }
    $('guestName').disabled = false;
    $('guestName').required = true;
}

function renderList() {
    for (const [container, completed] of [['currentList', false], ['historyList', true]]) {
        const host = $(container);
        host.replaceChildren();
        const entries = list.filter(t => (t.status === 'complete') === completed).sort((a, b) => b.date.localeCompare(a.date));
        if (!entries.length) host.append(textElement('p', completed ? 'None finished yet.' : 'No tournaments yet. Start one above.'));
        for (const tournament of entries) {
            const link = document.createElement('a');
            link.className = 'tournament-link';
            link.href = `?id=${encodeURIComponent(tournament.id)}`;
            link.append(textElement('strong', tournament.title), textElement('span', `${dayLabel(tournament.date)}, ${formatLabel(tournament)}, ${STATUS[tournament.status] || tournament.status}`));
            link.addEventListener('click', async event => {
                event.preventDefault();
                if (busy || pendingConfirmation) return;
                const confirmation = dirty() ? await confirmCurrent('Discard your unsaved changes and open another tournament?')
                    : { answer: true, isCurrent: captureContext() };
                if (!confirmation?.answer || !confirmation.isCurrent()) return;
                const isCurrent = confirmation.isCurrent;
                action(async () => {
                    const next = await platform.getTournament(tournament.id);
                    if (!isCurrent()) return;
                    if (!next) throw new Error('Tournament not found.');
                    accept(next);
                    history.replaceState(null, '', `?id=${encodeURIComponent(next.id)}`);
                    notice('');
                }, null, isCurrent);
            });
            host.append(link);
        }
    }
}

function accept(tournament) {
    invalidateConfirmation();
    clearStartFeedback();
    needsAccountReload = false;
    current = tournament;
    latestCloud = tournament;
    draft = structuredClone(tournament.registrations);
    rosterDirty = false;
    resultDirty = false;
    selectedMatch = null;
    clearTimeout(previewTimer);
    list = [...list.filter(item => item.id !== tournament.id), tournament];
    renderList();
    renderTournament();
}

function renderTournament() {
    $('tournament').hidden = !current;
    if (!current) return;
    $('tournamentTitle').textContent = current.title;
    renderFormats();
    $('tournamentMeta').textContent = `${dayLabel(current.date)}. ${formatLabel(current)}, best of ${current.bestOf}. ${{ registration: 'Not started yet', live: 'Under way', complete: 'Finished' }[current.status]}.`;
    $('rosterPanel').hidden = !owner() || current.status !== 'registration';
    $('paymentPanel').hidden = !owner() || current.status === 'registration';
    $('paymentRows').replaceChildren();
    if (owner() && current.status !== 'registration') {
        for (const entry of current.registrations) {
            const label = textElement('label', `${entry.name} `);
            const input = document.createElement('input');
            input.type = 'checkbox'; input.checked = entry.paid;
            input.setAttribute('aria-label', `Paid for ${entry.name}`);
            input.addEventListener('change', () => {
                if (busy || pendingConfirmation || needsAccountReload || resultDirty || !owner()) return;
                const paid = input.checked;
                const isCurrent = captureContext({ requireOwner: true });
                action(async () => {
                    const saved = await platform.updateTournament(current.id, current.revision,
                        stored => engine.setPlayerPaid(stored, entry.id, paid));
                    if (!isCurrent()) return;
                    accept(saved);
                    notice('Payment saved.');
                }, error => { input.checked = entry.paid; notice(error.message, true); }, isCurrent);
            });
            label.append(input); $('paymentRows').append(label);
        }
    }
    $('spectatorNote').hidden = !!owner();
    $('lockedNote').hidden = current.status === 'registration';
    $('resultPanel').hidden = true;
    // Do not render organizer flags or account IDs into spectator markup.
    publicRoster(current);
    $('champion').hidden = current.status !== 'complete';
    if (current.status === 'complete') {
        const final = current.matches.find(m => m.code === 'GF2' && m.status === 'complete') || current.matches.find(m => m.code === 'GF1');
        $('champion').textContent = teamLabel(current, final?.winnerId);
    }
    $('bracketHeading').textContent = current.status === 'registration'
        ? 'Bracket preview' : 'Bracket';
    $('bracketHelp').textContent = current.status === 'registration'
        ? 'The draw is shuffled when you start.'
        : 'Lose once and you drop to the losers bracket. Lose twice and you’re out.';
    if (owner() && current.status === 'registration') {
        renderRoster();
        renderProfiles();
    } else $('rosterRows').replaceChildren();
    updatePreview();
}

async function loadProfiles() {
    if (!verified()) { profiles = []; return; }
    try { profiles = await platform.listProfiles(); renderProfiles(); }
    catch (error) { notice(`Saved players could not be read: ${error.message}`, true); }
}

export async function refreshSelected({ discard = false } = {}) {
    if (busy || refreshing) return;
    refreshing = true;
    try {
        if (current) {
            const selectedId = current.id;
            const reader = platform.getAccount();
            const next = await platform.getTournament(selectedId);
            const activeReader = platform.getAccount();
            if (busy || current?.id !== selectedId || reader !== activeReader) return;
            if (!next) throw new Error('This tournament is no longer available.');
            // A read started before a successful write can finish after that write.
            if (next.revision < current.revision) return;
            if (dirty() && !discard) {
                observeCloud(next);
                notice(next.revision !== current.revision
                    ? 'This tournament changed in another tab. Discard your edits to see the latest.'
                    : '');
                return;
            }
            if (next.revision !== current.revision || discard || needsAccountReload) accept(next);
        } else {
            const next = await platform.listTournaments();
            if (!busy) { list = next; renderList(); }
        }
        notice('');
    } catch (error) { notice(`Couldn’t reload: ${error.message}`, true); }
    finally { refreshing = false; controls(); }
}

async function openResult(matchId) {
    if (!owner() || busy || pendingConfirmation || needsAccountReload) return;
    const confirmation = resultDirty ? await confirmCurrent('Discard the result you were entering?', { requireOwner: true })
        : { answer: true, isCurrent: captureContext({ requireOwner: true }) };
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    const match = current.matches.find(item => item.id === matchId);
    if (!match || (match.status !== 'ready' && !(platform.LOCAL_ONLY && engine.canCorrect(current, match)))) return;
    invalidateConfirmation();
    selectedMatch = match.id;
    resultDirty = false;
    $('resultPanel').hidden = false;
    const format = engine.matchFormat(current, match);
    $('resultHeading').textContent = `${match.status === 'complete' ? 'Correct' : 'Play'} match ${match.code}`;
    $('resultNames').textContent = `${teamLabel(current, match.teamA)} against ${teamLabel(current, match.teamB)}. ${formatLabel(format)}, best of ${format.bestOf}.`;
    $('winner').replaceChildren(new Option(teamLabel(current, match.teamA), match.teamA), new Option(teamLabel(current, match.teamB), match.teamB));
    $('winner').value = match.winnerId || match.teamA;
    $('scoreALabel').textContent = `${current.teams.find(t => t.id === match.teamA).name} legs`;
    $('scoreBLabel').textContent = `${current.teams.find(t => t.id === match.teamB).name} legs`;
    $('scoreA').value = match.scoreA ?? '';
    $('scoreB').value = match.scoreB ?? '';
    $('forfeit').checked = match.forfeit;
    $('launchScorer').hidden = match.status !== 'ready';
    scoreControls();
    controls();
    $('resultPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function scoreControls() {
    for (const field of ['scoreA', 'scoreB']) {
        $(field).disabled = $('forfeit').checked;
        $(field).required = !$('forfeit').checked;
    }
}

function renderFormats() {
    $('formatPanel').hidden = !platform.LOCAL_ONLY || !owner() || current?.status !== 'live';
    $('formatSummary').textContent = Object.entries(current?.formats || {}).flatMap(([scope, entries]) => Object.entries(entries).map(([key, f]) => `${scopeLabel(scope, key)}: ${formatLabel(f)}, best of ${f.bestOf}`)).join('. ') || 'Every match plays the same game.';
    const scope = $('formatScope').value;
    const matches = current?.matches || [];
    const keys = [...new Set(matches.map(m => scope === 'brackets' ? m.bracket : scope === 'rounds' ? `${m.bracket}:${m.round}` : m.id))];
    const old = $('formatTarget').value;
    $('formatTarget').replaceChildren(...keys.map(key => new Option(scopeLabel(scope, key), key)));
    if (keys.includes(old)) $('formatTarget').value = old;
}
$('formatScope').addEventListener('change', renderFormats);
$('formatGame').addEventListener('change', () => {
    $('formatMinnesotaOption').hidden = !platform.LOCAL_ONLY || $('formatGame').value !== 'minnesota';
    $('formatBestOf').disabled = $('formatGame').value === 'chicago';
    if ($('formatBestOf').disabled) $('formatBestOf').value = '3';
});
$('formatForm').addEventListener('submit', event => {
    event.preventDefault();
    if (!platform.LOCAL_ONLY || !owner() || busy || pendingConfirmation) return;
    const scope = $('formatScope').value, key = $('formatTarget').value;
    const format = { gameType: $('formatGame').value, bestOf: Number($('formatBestOf').value),
        ...($('formatGame').value === 'minnesota' && $('formatMinnesotaCutthroat').checked ? { minnesotaCutthroat: true } : {}) };
    action(async () => {
        const saved = await platform.updateTournament(current.id, current.revision, stored => engine.setFormat(stored, scope, key, format));
        accept(saved);
        notice(`${scopeLabel(scope, key)} now plays ${formatLabel(format)}, best of ${format.bestOf}.`);
    });
});
$('drawPartners').addEventListener('click', async () => {
    if (!owner() || busy || pendingConfirmation || needsAccountReload || current.status !== 'registration') return;
    const confirmation = await confirmCurrent('Everyone who isn’t on standby gets a random partner. It replaces the pairs you have now.', { requireOwner: true, confirmLabel: 'Draw partners', title: 'Draw random partners?' });
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    try {
        const drawn = engine.blindDraw({ ...current, registrations: validRoster() });
        draft = drawn.registrations;
        markRosterDirty(); renderRoster(); updatePreview();
        notice('Partners drawn. Check the pairs, then start.');
    } catch (error) { notice(error.message, true); }
});

$('createForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || pendingConfirmation || !verified() || needsAccountReload) return;
    const confirmation = dirty() ? await confirmCurrent('Discard your unsaved changes and create a new tournament?')
        : { answer: true, isCurrent: captureContext() };
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    const isCurrent = confirmation.isCurrent;
    action(async () => {
        const user = platform.requireVerifiedAccount();
        const next = engine.createTournament({
            id: id('t'), ownerId: user.uid, title: publicLabel($('title').value, 'Title', 100),
            date: $('date').value, gameType: $('gameType').value, bestOf: Number($('bestOf').value),
            ...(platform.LOCAL_ONLY && $('gameType').value === 'minnesota' && $('createMinnesotaCutthroat').checked ? { minnesotaCutthroat: true } : {}),
        });
        const saved = await platform.createTournamentDocument(next);
        if (!isCurrent()) return;
        accept(saved);
        history.replaceState(null, '', `?id=${encodeURIComponent(saved.id)}`);
        $('createForm').reset();
        $('createMinnesotaOption').hidden = true;
        $('bestOf').disabled = true;
        $('date').value = new Date().toLocaleDateString('en-CA');
        $('createPanel').open = false;
        notice('Created. Now add the players.');
    }, null, isCurrent);
});
$('createForm').addEventListener('input', invalidateConfirmation);
$('createForm').addEventListener('change', invalidateConfirmation);
$('gameType').addEventListener('change', () => {
    $('createMinnesotaOption').hidden = !platform.LOCAL_ONLY || $('gameType').value !== 'minnesota';
    $('bestOf').disabled = $('gameType').value === 'chicago';
    if ($('bestOf').disabled) $('bestOf').value = '3';
});
$('profile').addEventListener('change', () => {
    $('guestName').disabled = !!$('profile').value;
    $('guestName').required = !$('profile').value;
});
$('addForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
        if (!owner() || busy || current.status !== 'registration') throw new Error('Roster editing is closed.');
        const profile = profiles.find(item => item.id === $('profile').value);
        if ($('profile').value && !profile) throw new Error('Select a verified player from the directory.');
        if (profile && draft.some(entry => entry.playerId === profile.id)) throw new Error('That verified player is already registered.');
        draft.push({
            id: id('r'), playerId: profile?.id || null,
            name: publicLabel(profile?.name || $('guestName').value, 'Player name'), tag: '',
            paid: false, checkedIn: false, standby: false,
        });
        $('guestName').value = '';
        markRosterDirty();
        renderRoster();
        renderProfiles();
        updatePreview();
    } catch (error) { notice(error.message, true); }
});
$('rosterForm').addEventListener('submit', event => {
    event.preventDefault();
    action(async () => {
        const rows = validRoster();
        engine.saveRoster(current, rows);
        const saved = await platform.updateTournament(current.id, current.revision, stored => engine.saveRoster(stored, rows));
        accept(saved);
        notice('Players saved.');
    });
});
for (const input of document.querySelectorAll('[data-bulk-field]')) {
    input.addEventListener('change', () => {
        if (!owner() || busy || needsAccountReload || current.status !== 'registration' || !draft.length) return;
        for (const entry of draft) entry[input.dataset.bulkField] = input.checked;
        markRosterDirty();
        renderRoster();
        updatePreview();
    });
}
$('startTournament').addEventListener('click', async () => {
    if (busy || pendingConfirmation || needsAccountReload || !owner() || current.status !== 'registration') return;
    const blockers = startBlockers();
    if (blockers.length) {
        startFeedback('Not ready to start yet', blockers, true);
        return;
    }
    const confirmation = await confirmCurrent('The draw gets shuffled and the player list is locked.',
        { requireOwner: true, confirmLabel: 'Start tournament', title: 'Start the tournament?' });
    if (!confirmation || !confirmation.isCurrent()) return;
    if (!confirmation.answer) {
        startFeedback('Not started', ['You can keep editing.']);
        return;
    }
    const sameStartContext = confirmation.isCurrent;
    action(async () => {
        startFeedback('Starting tournament…', ['Saving the draw.']);
        // Transaction callbacks may retry: the randomized draw must be computed once.
        const started = engine.startTournament(current, rosterDirty ? validRoster() : null);
        const saved = await platform.updateTournament(current.id, current.revision, () => structuredClone(started));
        if (!sameStartContext()) return;
        accept(saved);
        notice('Started. Pick a match that’s ready to play.');
        $('bracketHeading').focus({ preventScroll: true });
        $('bracketHeading').scrollIntoView({ block: 'nearest' });
    }, error => {
        if (!sameStartContext()) return;
        startFeedback('It didn’t start', [
            error.message,
            'Nothing was saved. Reload and try again.',
        ], true);
    });
});
const markResultDirty = () => { invalidateConfirmation(); resultDirty = true; controls(); };
$('resultForm').addEventListener('input', markResultDirty);
$('resultForm').addEventListener('change', markResultDirty);
$('forfeit').addEventListener('change', scoreControls);
$('resultForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || pendingConfirmation || needsAccountReload || !owner()) return;
    if (!platform.LOCAL_ONLY && isFeatureAvailable('history')) { notice('Use the shared result desk for this tournament.'); return; }
    const matchId = selectedMatch;
    const forfeit = $('forfeit').checked;
    const result = { winnerId: $('winner').value, forfeit,
        scoreA: forfeit ? null : Number($('scoreA').value),
        scoreB: forfeit ? null : Number($('scoreB').value) };
    try { engine.recordResult(current, matchId, result); }
    catch (error) { notice(error.message, true); return; }
    const confirmation = await confirmCurrent('The winner moves on in the bracket.',
        { requireOwner: true, confirmLabel: 'Save result', title: 'Save this result?' });
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    action(async () => {
        const saved = await platform.updateTournament(current.id, current.revision, stored => engine.recordResult(stored, matchId, result));
        if (!confirmation.isCurrent()) return;
        accept(saved);
        notice('Result saved.');
    }, null, confirmation.isCurrent);
});
$('closeResult').addEventListener('click', async () => {
    if (busy || pendingConfirmation || needsAccountReload || !owner()) return;
    const confirmation = resultDirty ? await confirmCurrent('Discard the result you were entering?', { requireOwner: true })
        : { answer: true, isCurrent: captureContext({ requireOwner: true }) };
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    invalidateConfirmation();
    resultDirty = false;
    selectedMatch = null;
    $('resultPanel').hidden = true;
    controls();
});
$('launchScorer').addEventListener('click', async () => {
    if (!platform.LOCAL_ONLY && isFeatureAvailable('history')) { notice('Launch from the shared result desk.'); return; }
    if (busy || pendingConfirmation || needsAccountReload || !owner()) return;
    const confirmation = resultDirty ? await confirmCurrent('Discard the result you were entering and score the match instead?', { requireOwner: true })
        : { answer: true, isCurrent: captureContext({ requireOwner: true }) };
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    const isCurrent = confirmation.isCurrent;
    action(async () => {
        const fresh = await platform.getTournament(current.id);
        if (!isCurrent()) return;
        if (!fresh || fresh.revision !== current.revision) throw new Error('The tournament changed. Reload before launching.');
        const match = fresh.matches.find(item => item.id === selectedMatch);
        if (fresh.status !== 'live' || match?.status !== 'ready') throw new Error('This match is no longer ready.');
        localStorage.setItem(platform.LOCAL_ONLY ? 'blakeout_next_local_match_launch' : 'blakeout_next_dev_match_launch', JSON.stringify({
            tournamentId: fresh.id, matchId: match.id, revision: fresh.revision,
        }));
        resultDirty = false;
        location.assign(new URL(platform.LOCAL_ONLY ? '../../index.html?localTournament=1&tournamentMatch=1' : '../?tournamentMatch=1', location.href).href);
    }, null, isCurrent);
});
$('joinTournament').addEventListener('click', () => action(async () => {
    const user = platform.requireVerifiedAccount();
    const selectedId = current.id;
    if (current.status !== 'registration') throw new Error('Registration is closed.');
    if (ownProfileState !== 'ready') throw new Error('Create your public player profile before joining.');
    const saved = await platform.joinTournament(selectedId);
    if (!verified() || platform.getAccount().uid !== user.uid || current?.id !== selectedId) {
        throw new Error('The active account changed. Reload to see the current registration.');
    }
    if (!saved.registrations.some(entry => entry.playerId === user.uid)) {
        throw new Error('The server did not confirm your registration. Refresh before retrying.');
    }
    if (dirty()) {
        observeCloud(saved);
        notice('Registration confirmed in cloud. Your unsaved organizer edits are preserved; discard & reload before saving against the new roster.');
    } else {
        accept(saved);
        notice('You are registered! Your name is immediately visible to the organizer and other players.');
    }
}));
$('guestJoinForm').addEventListener('submit', event => {
    event.preventDefault();
    action(async () => {
        const tournamentId = current.id;
        if (current.status !== 'registration') throw new Error('Registration is closed.');
        const name = publicLabel($('guestJoinName').value, 'Guest name');
        const { tournament, registrationId } = await platform.joinTournamentAsGuest(tournamentId, name);
        if (current?.id !== tournamentId || tournament?.id !== tournamentId) throw new Error('Reload this tournament to confirm the guest registration.');
        const entry = tournament.registrations.find(item => item.id === registrationId && item.playerId === null);
        if (!entry) throw new Error('The server did not confirm this device’s guest entry. Refresh before retrying.');
        guestReceipts.set(tournamentId, registrationId);
        if (dirty()) {
            observeCloud(tournament);
            notice('Guest registration confirmed in cloud. Your unsaved organizer edits are preserved; discard & reload before saving against the new roster.');
        } else {
            accept(tournament);
            notice('Guest registration confirmed! Your name is publicly visible. This tournament-only entry has no lifetime statistics.');
        }
        $('guestJoinName').value = entry.name;
    });
});
$('refreshJoinProfile').addEventListener('click', loadOwnProfile);
$('refresh').addEventListener('click', () => { refreshSelected(); loadOwnProfile(); });
$('discard').addEventListener('click', async () => {
    if (busy || pendingConfirmation || needsAccountReload || !owner()) return;
    const confirmation = await confirmCurrent('Discard your unsaved changes?', { requireOwner: true });
    if (!confirmation?.answer || !confirmation.isCurrent()) return;
    action(async () => {
        const next = await platform.getTournament(current.id);
        if (!confirmation.isCurrent()) return;
        if (!next) throw new Error('This tournament is no longer available.');
        if (next.revision < current.revision) throw new Error('A newer tournament revision is already displayed. Refresh again.');
        accept(next);
        notice('');
    }, null, confirmation.isCurrent);
});
diagramViewport($('diagram')).configure({
    select: $('diagramScale'), zoomOut: $('diagramZoomOut'), zoomIn: $('diagramZoomIn'),
    fit: $('diagramFit'), reset: $('diagramReset'), label: $('diagramZoomLabel'),
    left: $('diagramPanLeft'), right: $('diagramPanRight'),
});
for (const event of ['pagehide', 'popstate', 'hashchange']) window.addEventListener(event, invalidateConfirmation);
window.addEventListener('beforeunload', event => {
    invalidateConfirmation();
    if (dirty()) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('online', () => refreshSelected());
setInterval(() => { if (!document.hidden) refreshSelected(); }, 8000);

async function boot() {
    busy = true;
    $('date').value = new Date().toLocaleDateString('en-CA');
    accountUI();
    controls();
    platform.subscribeAccount(() => {
        accountUI();
        const accountId = verified() ? platform.getAccount().uid : null;
        const user = platform.getAccount();
        const accountChanged = accountId !== renderedAccount || user !== renderedUser;
        if (accountChanged) invalidateConfirmation();
        if (current && accountChanged) {
            clearStartFeedback();
            needsAccountReload = true;
            rosterDirty = false;
            resultDirty = false;
            selectedMatch = null;
            renderTournament();
            refreshSelected({ discard: true });
        }
        renderedAccount = accountId;
        renderedUser = user;
        if (accountChanged && !busy) { loadProfiles(); loadOwnProfile(); }
        if (!accountId) { profiles = []; renderProfiles(); }
        controls();
    });
    try {
        await platform.initPlatform();
        accountUI();
        list = await platform.listTournaments();
        renderList();
        const selectedId = new URLSearchParams(location.search).get('id');
        if (selectedId) {
            const tournament = await platform.getTournament(selectedId);
            if (!tournament) throw new Error('Tournament not found.');
            accept(tournament);
        }
        notice('');
        await Promise.all([loadProfiles(), loadOwnProfile()]);
    } catch (error) { notice(`Tournaments could not be opened: ${error.message}`, true); }
    busy = false;
    controls();
}
boot();

