import { read121Dart } from '../game121-heatmap.mjs';
/* Omni -> BlakeOut V2, every game. Darts go in through each game's own input. */
import { io } from './socket.io.esm.min.js';
import { createVisits } from './omni-visits.js';
import { corkActive, handleCorkMessage, setCorkConnection } from './omni-cork.js';
import { createSounds, SOUND_STYLES } from './omni-sounds.js';
import { cricketDartUseful } from './omni-cricket-sound.js';
import { accessMessage, createAccess } from './omni-access.js';
import { MAX_NAME, hostProblem, readBoards, removeBoard, saveBoard } from './omni-boards.js';
import { findBoards, networkOf } from './omni-find.js';
import { DEFAULT_SETTINGS, addDart, buildTurn, choices, needsChoice, pickBed, pickRing } from './omni-minnesota.js';
import { game, recordingSession } from '../state.js';
import { engineOf } from '../registry.js';
import { activeBot } from '../botblake-engine.js';
import { pendingDartCount } from '../scoring-records.js';
import { currentThrower } from '../teams.js';
import { hitTarget, missDart, cricketConfirm, cricketMiss, replacePendingDarts } from '../cricket.js';
import { omniX01Dart, omniX01Count, omniX01Commit } from '../x01.js';
import { omniTargetDart, omniTargetCount, omniTargetMissed, endTurn as commitTarget } from '../target_game.js';
import { omniTicTacToeDart, canCountBed as ticBedChoiceOpen, commitTurn as commitTicTacToe } from '../tictactoe.js';
import { omniDoubleDownDart, commitTurn as commitDoubleDown } from '../doubledown.js';
import { omniTeamCricketDart, omniTeamCricketCommit } from '../teamcricket.js';

const HOST_KEY = 'blakeout_omni_host';
const ON_KEY = 'blakeout_omni_on';
const BOARDS_KEY = 'blakeout_omni_boards';
const SOUND_KEY = 'blakeout_omni_sound';
const SOUND_STYLE_KEY = 'blakeout_omni_sound_style';
const MINNESOTA_KEY = 'blakeout_omni_minnesota';
const LOCAL = window.BLAKEOUT_LOCAL_ONLY === true;
// From an https page, browsers only allow a local device by its number.
const SECURE = location.protocol === 'https:';
const DEFAULT_HOST = SECURE ? '' : 'targetdarts.lan';
const NOT_PLAYING = ['setupScreen', 'teamBuilderScreen'];
const GAME_OVER = ['winnerModal', 'chicagoGameModal', 'chicagoLegModal', 'game121SummaryModal'];

let socket = null;
let detecting = false;
let paused = false;
let status = 'off';
let statusText = 'Not connected';
let boardText = '';
const logLines = [];

const $ = id => document.getElementById(id);
const shown = id => { const el = $(id); return !!el && getComputedStyle(el).display !== 'none'; };
const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* setting just won't persist */ } }
};

// --- One small adapter per scoring engine ---

const pendingCount = () => game.pendingDarts.length;
const x01 = { count: omniX01Count, dart: omniX01Dart, commit: omniX01Commit };
const ENGINES = {
    x01, score: x01,
    cricket: {
        count: pendingDartCount,
        dart({ n, m }) {
            if (game.type === 'minnesota') {
                replacePendingDarts(addDart(game.pendingDarts, { n, m }, minnesotaContext(), minnesota));
                return;
            }
            const target = n === 25 ? 'Bull' : String(n);
            if (game.cricketTargets.includes(target)) hitTarget(target, m);
            else missDart();
        },
        commit() {
            if (game.pendingDarts.every(d => d.target === 'MISS')) cricketMiss();
            else cricketConfirm();
        }
    },
    target: { count: omniTargetCount, dart: omniTargetDart, commit: commitTarget },
    tictactoe: { count: pendingCount, dart: omniTicTacToeDart, commit: commitTicTacToe },
    doubledown: { count: pendingCount, dart: omniDoubleDownDart, commit: commitDoubleDown },
    teamcricket: { count: pendingCount, dart: omniTeamCricketDart, commit: omniTeamCricketCommit }
};

function engine() {
    if (game.type === '121') return x01;
    return ENGINES[engineOf(game.chicago ? game.chicago.currentGameType : game.type)] || null;
}

function gameLive() {
    return game.players.length > 0 && !!engine() && !recordingSession() && shown('gameScreen') &&
        ![...NOT_PLAYING, ...GAME_OVER].some(shown);
}

function blocked() {
    if (!gameLive()) return 'no game in play.';
    if (activeBot(game)) return 'it is BotBlake\'s turn.';
    if (paused) return 'auto-scoring is paused.';
    return '';
}

const sounds = createSounds({ on: store.get(SOUND_KEY) !== '0', style: store.get(SOUND_STYLE_KEY) });
for (const type of ['pointerup', 'click', 'keydown']) {
    document.addEventListener(type, () => { if (socket) sounds.unlock(); }, { capture: true, passive: true });
}

/** Whether the dart just entered was worth nothing in this game. */
function lastDartMissed({ n }) {
    const e = engine();
    if (!n) return true;
    if (e === x01) return /(^|\+)0$/.test(game.x01Input?.expressionStr || '');
    if (e === ENGINES.target) return omniTargetMissed();
    if (e === ENGINES.cricket || e === ENGINES.teamcricket) return !cricketDartUseful(game);
    const last = game.pendingDarts.at(-1);
    return !last || last.miss === true || last.target === 'MISS';
}

const visits = createVisits({
    blocked,
    pendingCount: () => engine().count(),
    applyDart: (dart, raw) => {
        const result = engine().dart(game.game121 ? { ...dart, heat: read121Dart(raw, dart) } : dart);
        if (result !== 'over' && result !== 'refused') sounds.play(result === 'bust' || lastDartMissed(dart) ? 'miss' : 'hit');
        return typeof result === 'string' && result !== 'added' ? result : undefined;
    },
    commitTurn: () => engine().commit(),
    needsChoice: choiceOpen,
    strictChoice: ticChoiceOpen,
    holdPlace() {
        if (!game.hammer) return false;
        omniTargetDart({ n: 0, m: 0 });
        return true;
    },
    send,
    notify(message) { log('notice', message); toast(message); }
});

// --- Minnesota: where a dart counts ---

let minnesota = { ...DEFAULT_SETTINGS };
try {
    const saved = JSON.parse(store.get(MINNESOTA_KEY) || '{}');
    for (const key of Object.keys(DEFAULT_SETTINGS)) if (typeof saved[key] === 'string') minnesota[key] = saved[key];
} catch { /* unreadable saved settings: use the defaults */ }

const minnesotaLive = () => game.type === 'minnesota' && gameLive();
function ticChoiceOpen() { return game.ticTacToe?.variant === "minnesota" && gameLive() && ticBedChoiceOpen(); }
function choiceOpen() { return ticChoiceOpen() || (minnesotaLive() && needsChoice(game.pendingDarts)); }

function minnesotaContext() {
    const player = game.players[game.currentPlayer];
    const placed = game.minnesotaPlaces?.order || [];
    const marks = {}, opponentOpen = {};
    for (const target of game.cricketTargets) {
        marks[target] = player.cricketData[target].marks;
        opponentOpen[target] = game.players.some((p, i) =>
            i !== game.currentPlayer && !placed.includes(i) && !p.cricketData[target].closed);
    }
    return {
        targets: game.cricketTargets, marks, opponentOpen, points: game.cricketPoints,
        thrower: game.teamMode ? currentThrower(game.currentPlayer)?.name || null : null
    };
}

let choicesEarly = false;  // ENTER was tapped, or the darts pulled, before three darts
let choicesDrawn = '';

function renderChoices() {
    const strip = $('omniChoices');
    const omniTurn = minnesotaLive() && game.pendingDarts.some(d => d.omni);
    if (!omniTurn) choicesEarly = false;
    const list = omniTurn && (choicesEarly || pendingDartCount() >= 3) ? choices(game.pendingDarts) : [];
    const key = JSON.stringify(list);
    if (key === choicesDrawn) return;
    choicesDrawn = key;
    strip.hidden = !list.length;
    strip.replaceChildren(...list.map(row => {
        const line = document.createElement('div');
        line.className = `omni-choice${row.ask ? ' ask' : ''}`;
        const label = document.createElement('span');
        label.textContent = row.label;
        line.append(label, ...row.options.map(option => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = option.text;
            button.setAttribute('aria-pressed', String(option.on));
            button.addEventListener('click', () => choose(option));
            return button;
        }));
        return line;
    }));
}

function choose({ kind, index, pick }) {
    if (!minnesotaLive()) return;
    const context = minnesotaContext();
    replacePendingDarts(kind === 'bed'
        ? pickBed(game.pendingDarts, pick, context, minnesota)
        : pickRing(game.pendingDarts, index, pick, context, minnesota));
    log('choice', { kind, index, pick });
    visits.onChoice();
    renderChoices();
}

// ENTER can't skip an open question.
document.addEventListener('pointerdown', event => {
    if (!event.target.closest?.('#enterBtn') || !choiceOpen()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    choicesEarly = true;
    renderChoices();
    toast('Choose where the dart counts first.');
}, true);

const SETTINGS = [
    ['rings', 'When a triple or double fits two places', [
        ['ask', 'Ask me after the third dart'], ['number', 'Always use the number'], ['row', 'Always use Triples / Doubles']]],
    ['bed', 'Three in a bed', [
        ['ask', 'Ask when both can score'], ['bed', 'Prefer the Bed'], ['numbers', 'Prefer the darts when they can score']]],
    ['bedRule', 'What makes a Bed', [
        ['ring', 'Same number and same ring'], ['number', 'Same number, any ring']]]
];

function buildSettings() {
    const box = document.createElement('fieldset');
    box.id = 'omniMinnesota';
    box.innerHTML = '<legend>Minnesota with the Omni</legend>' +
        '<label class="omni-check"><input type="checkbox" id="omniCricketOnly"><span>Cricket numbers only' +
        '<small>On: Triples, Doubles and Beds count on 15–20 and Bull. Off: any number.</small></span></label>' + SETTINGS.map(([key, label, options]) =>
        `<label>${label}<select data-key="${key}">${options.map(([value, text]) =>
            `<option value="${value}">${text}</option>`).join('')}</select></label>`).join('');
    const saveSettings = () => {
        store.set(MINNESOTA_KEY, JSON.stringify(minnesota));
        if (minnesotaLive() && game.pendingDarts.some(d => d.omni)) {
            replacePendingDarts(buildTurn(game.pendingDarts, minnesotaContext(), minnesota));
            visits.onChoice();
            renderChoices();
        }
    };
    const cricketOnly = box.querySelector('#omniCricketOnly');
    cricketOnly.checked = minnesota.ringsOn !== 'any';
    cricketOnly.addEventListener('change', () => {
        minnesota.ringsOn = cricketOnly.checked ? 'cricket' : 'any';
        saveSettings();
    });
    box.querySelectorAll('select').forEach(select => {
        select.value = minnesota[select.dataset.key];
        if (!select.value) select.value = minnesota[select.dataset.key] = DEFAULT_SETTINGS[select.dataset.key];
        select.addEventListener('change', () => {
            minnesota[select.dataset.key] = select.value;
            saveSettings();
        });
    });
    return box;
}

// One set of controls: in game setup, or in the Omni panel while it is open.
function placeSettings() {
    const box = $('omniMinnesota');
    const inPanel = $('omniPanel').open;
    const home = inPanel ? $('omniSettingsSlot') : $('cricketOptions');
    if (home && box.parentElement !== home) home.append(box);
    const playing = game.type === 'minnesota' && shown('gameScreen') && !shown('setupScreen');
    box.hidden = !(playing || (shown('setupScreen') && $('gameType')?.value === 'minnesota')) || (!inPanel && !socket) || access.state !== 'in';
}

// --- Who can use it ---

let access = { state: LOCAL ? 'in' : 'checking', email: '' };
const account = createAccess(next => {
    access = next;
    if (access.state !== 'in') { stopFinding(); disconnect(); }
    else if (!socket && store.get(ON_KEY) === '1') connect();
    render();
});

// A real account control uses the same named Firebase session as Omni, not
// the anonymous/manual scorer or a new account. No scorekeeper identity is changed.
const accountChips = [];
function paintAccountChip(chip) {
    const signedIn = access.state === 'in' && !LOCAL;
    const label = signedIn ? (access.email.split('@')[0] || 'Account') :
        access.state === 'checking' ? 'Account…' : 'Sign in';
    chip.dataset.accountState = access.state;
    chip.querySelector('span').textContent = label;
    const details = signedIn ? 'Account: signed in as ' + (access.email || 'your account') :
        access.state === 'checking' ? 'Account: checking sign-in status' :
        access.state === 'unavailable' ? 'Account: sign-in unavailable, tap to retry' : 'Sign in to BlakeOut';
    chip.title = details;
    chip.setAttribute('aria-label', details);
}

function openAccount() {
    if (LOCAL) return;
    if ($('omniPanel').open) $('omniPanel').close();
    if (!$('blakeAccountPanel').open) $('blakeAccountPanel').showModal();
    account.start();
    renderAccess();
}

function accountChip() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'blake-account-chip';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'blakeAccountPanel');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20v-1a7.5 7.5 0 0 1 15 0v1"/></svg><span></span>';
    button.hidden = LOCAL;
    paintAccountChip(button);
    button.addEventListener('click', openAccount);
    accountChips.push(button);
    return button;
}

function renderAccess() {
    const open = access.state === 'in';
    $('omniControls').hidden = !open;
    $('omniLocked').hidden = open;
    $('omniSignIn').hidden = open;
    $('omniSignInFields').hidden = access.state === 'checking';
    $('omniAccount').hidden = !open || LOCAL;
    $('omniAccountEmail').textContent = access.email;
    $('omniSignInNote').textContent = access.state === 'checking' ? 'Checking your sign-in…'
        : access.state === 'unavailable' ? "Can't reach sign-in. Check the internet connection, then try again." : '';
    $('omniLockedNote').textContent = access.state === 'checking' ? 'Checking your account…' :
        'Sign in with your BlakeOut account to connect an Omni board. You can still score by hand.';
    $('omniOpenAccount').disabled = access.state === 'checking';
    accountChips.forEach(paintAccountChip);
}

// Says what is missing and puts the cursor there. Returns the email, or '' if it isn't usable yet.
function typedEmail() {
    const email = $('omniEmail').value.trim();
    const wrong = !email ? 'Type your email address first.' : !/^\S+@\S+\.\S+$/.test(email) ? 'That email address looks incomplete. It should look like name@example.com.' : '';
    $('omniSignInProblem').textContent = wrong;
    if (wrong) $('omniEmail').focus();
    return wrong ? '' : email;
}

function showPassword(show) {
    $('omniPassword').type = show ? 'text' : 'password';
    $('omniShowPassword').textContent = show ? 'Hide' : 'Show';
    $('omniShowPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
}

async function signIn(event) {
    event.preventDefault();
    const button = $('omniSignInButton'), problem = $('omniSignInProblem'), password = $('omniPassword');
    $('omniResetNote').textContent = '';
    const email = typedEmail();
    if (!email) return;
    if (!password.value) { problem.textContent = 'Type your password.'; password.focus(); return; }
    button.disabled = true;
    button.textContent = 'Signing in…';
    try {
        await account.signIn(email, password.value);
        password.value = '';
        showPassword(false);
    } catch (error) { problem.textContent = accessMessage(error); } // what was typed stays, so a typo can be fixed
    finally { button.disabled = false; button.textContent = 'Sign in'; }
}

async function forgotPassword() {
    const button = $('omniForgot'), note = $('omniResetNote');
    note.textContent = '';
    const email = typedEmail();
    if (!email) return;
    button.disabled = true;
    try {
        await account.resetPassword(email);
        note.textContent = `If ${email} has an account, an email is on its way with a link to choose a new password. Check your junk mail too, then come back here and sign in.`;
    } catch (error) { $('omniSignInProblem').textContent = accessMessage(error); }
    finally { button.disabled = false; }
}

// --- Saved boards ---

let boards = readBoards(store.get(BOARDS_KEY), store.get(HOST_KEY));
let boardHost = store.get(HOST_KEY) || '';  // the board in use, or the last one used
let editing = null;                         // address of the board being edited
let boardsDrawn = '';

function keepBoards(next) {
    boards = next;
    store.set(BOARDS_KEY, JSON.stringify(boards));
}

const boardName = host => boards.find(b => b.host === host)?.name || host;

const addressProblem = (host, typing = false) => hostProblem(host, { ipOnly: SECURE, typing });

// Marks the address box and says why: at once for a clear mistake, otherwise on leaving the box.
function flagAddress(input, message, text) {
    input.setAttribute('aria-invalid', String(!!text));
    if (message.textContent !== text) message.textContent = text;
    return text;
}

function watchAddress(input, message) {
    const check = typing => flagAddress(input, message, addressProblem(input.value.trim(), typing));
    input.addEventListener('input', () => check(true));
    input.addEventListener('change', () => { if (input.value.trim()) check(false); });
}

function element(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
}

function boardRow(board) {
    const invalid = addressProblem(board.host);
    const inUse = !!socket && board.host === boardHost;
    const pick = element('button', { type: 'button', className: 'omni-board-pick' },
        element('strong', { textContent: board.name }),
        element('small', { textContent: board.host + (invalid ? ' · address not valid, tap Edit' : inUse ? status === 'on' ? ' · connected' : status === 'error' ? ' · not reached' : ' · connecting' : '') }));
    pick.setAttribute('aria-pressed', String(inUse));
    pick.classList.toggle('omni-invalid', !!invalid);
    pick.addEventListener('click', () => { if (invalid) { editing = board.host; renderBoards(true); } else if (!inUse || status === 'error') connect(board.host); });
    const edit = element('button', { type: 'button', className: 'omni-board-edit', textContent: 'Edit' });
    edit.setAttribute('aria-label', `Edit ${board.name}`);
    edit.addEventListener('click', () => { editing = board.host; renderBoards(true); });
    return element('li', {}, pick, edit);
}

function boardEditor(board) {
    const name = element('input', { value: board.name, maxLength: MAX_NAME, autocomplete: 'off' });
    const host = element('input', { value: board.host, autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
    const problem = element('p', { className: 'omni-problem' });
    problem.setAttribute('role', 'alert');
    watchAddress(host, problem);
    flagAddress(host, problem, addressProblem(board.host));
    const button = (textContent, type, onClick) => {
        const b = element('button', { type, textContent });
        if (onClick) b.addEventListener('click', onClick);
        return b;
    };
    const done = () => { editing = null; renderBoards(true); };
    const form = element('form', { className: 'omni-board-form', noValidate: true },
        element('label', {}, 'Name', name), element('label', {}, 'Address', host), problem,
        element('div', { className: 'omni-board-buttons' },
            button('Save', 'submit'), button('Cancel', 'button', done),
            button('Remove', 'button', () => {
                keepBoards(removeBoard(boards, board.host));
                if (board.host === boardHost) {
                    store.set(ON_KEY, '0');
                    store.set(HOST_KEY, boardHost = '');
                    disconnect();
                }
                done();
                render();
            })));
    form.addEventListener('submit', event => {
        event.preventDefault();
        const next = host.value.trim().toLowerCase();
        const taken = next !== board.host && boards.some(b => b.host === next);
        if (flagAddress(host, problem, addressProblem(next) || (taken ? `${boardName(next)} already uses that address.` : ''))) return;
        keepBoards(saveBoard(boards, { name: name.value, host: next }, board.host));
        const moved = next !== board.host && board.host === boardHost;
        const wasInUse = !!socket;
        if (moved) store.set(HOST_KEY, boardHost = next);
        done();
        if (moved && wasInUse) connect(next);
    });
    return element('li', {}, form);
}

// An open editor is left alone, so a status change can't wipe what's being typed.
function renderBoards(force = false) {
    if (editing && !force) return;
    const key = JSON.stringify([boards, boardHost, !!socket, status, editing]);
    if (key === boardsDrawn) return;
    boardsDrawn = key;
    $('omniBoards').hidden = !boards.length;
    $('omniBoardList').replaceChildren(...boards.map(b => b.host === editing ? boardEditor(b) : boardRow(b)));
    if (!boards.length) $('omniAdd').open = true;
    if (editing) $('omniBoardList').querySelector('input').focus();
}

function addBoard(event) {
    event.preventDefault();
    const host = $('omniHost').value.trim().toLowerCase();
    if (flagAddress($('omniHost'), $('omniAddProblem'), addressProblem(host))) return;
    keepBoards(saveBoard(boards, { name: $('omniName').value, host }));
    $('omniName').value = $('omniHost').value = '';
    $('omniAdd').open = false;
    connect(host);
}

// --- Finding a board on this Wi-Fi ---

let finding = null;  // AbortController while a search runs

// Waits for the browser's "local network" question, so the search isn't spent while it is open.
async function localNetworkAllowed(signal) {
    let permission;
    try { permission = await navigator.permissions.query({ name: 'local-network' }); } catch { return 'unknown'; }
    if (permission.state === 'prompt') {
        fetch(`http://${boardHost || '192.168.1.1'}:8765/`, { mode: 'no-cors', signal }).catch(() => {});
        for (let i = 0; i < 240 && permission.state === 'prompt' && !signal.aborted; i++) await new Promise(r => setTimeout(r, 250));
    }
    return permission.state;
}

function stopFinding() { finding?.abort(); }

async function findMyBoard() {
    if (finding) { stopFinding(); return; }
    if (access.state !== 'in') return;
    const run = finding = new AbortController(), { signal } = run;
    const say = text => { $('omniFindStatus').textContent = text; };
    $('omniFound').replaceChildren();
    $('omniFind').textContent = 'Stop looking';
    try {
        if (SECURE) {
            say('Looking… If your browser asks about devices on your local network, tap Allow.');
            const allowed = await localNetworkAllowed(signal);
            if (signal.aborted) return;
            if (allowed === 'unknown') { say('This browser may not allow a board connection. Use an up-to-date Chrome or Edge.'); return; }
            if (allowed !== 'granted') { say('Allow local network access for this site in your browser, then try again.'); return; }
        }
        const { hosts, others, network, searched } = await findBoards({
            typed: $('omniHost').value.trim(), saved: [boardHost, ...boards.map(b => b.host)],
            connected: socket?.connected ? boardHost : '', signal,
            onNetwork: n => say(`Looking on ${n}… Keep this open. It can take up to a minute.`)
        });
        if (signal.aborted) return;
        if (!hosts.length && !searched.length) $('omniAdd').open = true;
        say(hosts.length ? hosts.length === 1 ? 'Found your Omni.' : `Found ${hosts.length} Omni boards.`
            : !searched.length ? "Couldn't tell which network this device is on. Type the first three numbers of your Wi-Fi address, like 192.168.1, in the address box below and try again."
                : others.length ? `Something answered at ${others.join(', ')}, but it didn't identify itself as an Omni. If that is your board, restart it and try again.`
                    : `No Omni found on ${searched.join(' or ')}. Check that it is on and on the same Wi-Fi as this device, or use the steps below.`);
        const missing = boards.filter(b => networkOf(b.host) === network && !hosts.includes(b.host));
        $('omniFound').replaceChildren(...hosts.map(host => foundRow(host, missing)));
    } finally {
        if (signal.aborted) say('');
        finding = null;
        $('omniFind').textContent = 'Find my board';
    }
}

function foundRow(host, missing) {
    const saved = boards.some(b => b.host === host);
    const act = (textContent, onClick) => {
        const b = element('button', { type: 'button', textContent });
        b.addEventListener('click', () => { onClick(); $('omniFound').replaceChildren(); $('omniFindStatus').textContent = ''; connect(host); });
        return b;
    };
    return element('li', {}, element('strong', { textContent: saved ? `${boardName(host)} · ${host}` : host }),
        element('div', { className: 'omni-board-buttons' },
            ...(saved ? [act('Connect', () => {})] : [
                ...missing.map(b => act(`This is ${b.name}, use the new address`, () => { editing = null; keepBoards(saveBoard(boards, { name: b.name, host }, b.host)); })),
                act(missing.length ? 'Add as another board' : 'Save and connect', () => { $('omniAdd').open = false; keepBoards(saveBoard(boards, { host })); })])));
}

// --- Connection ---

function send(command, extra = {}) {
    if (!socket?.connected) return false;
    socket.emit('message', JSON.stringify({ command, ...extra }));
    log('sent', command);
    return true;
}

function setStatus(next, text) { status = next; statusText = text; render(); }

function connect(host = boardHost) {
    if (access.state !== 'in') return;
    const problem = addressProblem(host);
    if (problem) { setStatus('error', problem); return; }
    disconnect();
    boardHost = host;
    const name = boardName(host);
    store.set(HOST_KEY, host);
    store.set(ON_KEY, '1');
    setStatus('connecting', `Connecting to ${name}…`);
    const s = socket = io(`ws://${host}:8765`, {
        path: '/socket.io/', transports: ['websocket'], forceNew: true,
        reconnection: true, reconnectionAttempts: 10,
        reconnectionDelay: 1000, reconnectionDelayMax: 10000, timeout: 10000
    });
    s.on('connect', () => { setStatus('on', `Connected to ${boardName(host)}`); log('socket', 'connected'); send('info'); syncDetection(); });
    s.on('disconnect', reason => {
        detecting = false; boardText = '';
        setStatus('connecting', 'Connection lost. Reconnecting… You can still tap scores.');
        log('socket', `disconnected: ${reason}`);
    });
    s.on('connect_error', error => { setStatus('connecting', `Can't reach ${boardName(host)}. Retrying…`); explainBlock(s); log('socket', `error: ${error.message}`); });
    s.io.on('reconnect_failed', () => setStatus('error', `Couldn't reach ${boardName(host)}. Check the board and Wi-Fi, then tap Disconnect and Connect. If its address may have changed, tap Find my board.`));
    s.on('message', handleMessage);
    render();
}

// Say so when the browser, not the board, is what's stopping us.
async function explainBlock(s) {
    if (!SECURE) return;
    let state = 'unknown';
    try { state = (await navigator.permissions.query({ name: 'local-network' })).state; } catch { /* older browser */ }
    if (s !== socket || s.connected || state === 'granted') return;
    setStatus('connecting', state === 'unknown'
        ? 'This browser may not allow a board connection. Use an up-to-date Chrome or Edge.'
        : 'Allow local network access for this site, then tap Disconnect and Connect.');
}

function disconnect() {
    if (!socket) return;
    if (detecting) send('Interrupt');
    detecting = false; boardText = '';
    socket.removeAllListeners();
    socket.io.removeAllListeners('reconnect_failed');
    socket.disconnect();
    socket = null;
    $('omniDevice').textContent = '';
    setStatus('off', 'Not connected');
}

// Detection follows the game: on while one is in play, off otherwise.
function syncDetection() {
    const wanted = !!socket?.connected && !paused && (gameLive() || corkActive());
    if (wanted === detecting) return;
    if (wanted) {
        if (!send('StartGame', { saveAllImages: false })) return;
        visits.onDetectionRestart();
    } else {
        send('Interrupt');
        boardText = '';
        if (!gameLive()) visits.reset();
    }
    detecting = wanted;
    render();
}

const NOT_COUNTED = new Set(['duplicate', 'blocked', 'late', 'waiting', 'conflict', 'unreadable', 'full', 'over', 'refused']);

export function handleMessage(event) {
    let data = event;
    if (typeof event === 'string') {
        try { data = JSON.parse(event); } catch { log('unreadable', event.slice(0, 500)); return; }
    }
    if (!data || typeof data !== 'object') return;
    const { deviceGuid, ...safe } = data;
    const type = data.responseType;
    let result;
    const corkResult = handleCorkMessage(data, paused);
    if (corkResult !== null) {
        if (corkResult === 'cork-visit-complete') send('AllThrown');
        log('event', { ...safe, blakeout: corkResult });
        render();
        return corkResult;
    }
    if (type === 'throw') {
        result = visits.onThrow(data);
        if (!NOT_COUNTED.has(result)) document.dispatchEvent(new CustomEvent('blakeoutOmniDart'));
    }
    else if (type === 'playerchange') {
        result = visits.onPlayerChange();
        if (result === 'waiting') { choicesEarly = true; toast('Choose where the dart counts to end the turn.'); }
    } else if (type === 'board_empty_state') {
        visits.onBoardEmpty(data.is_empty === true);
        boardText = data.is_empty === true ? 'Board is empty' : 'Darts in the board';
    } else if (type === 'system_ready') boardText = data.waitingForDarts ? 'Ready for darts' : 'Not ready yet';
    else if (type === 'info') {
        $('omniDevice').textContent = `Firmware ${data.firmware ?? 'unknown'} · cameras ${data.successfulCamerasetup ? 'set up' : 'NOT set up'}`;
    }
    log('event', { ...safe, ...(result && { blakeout: result }) });
    renderChoices();
    render();
    return result;
}

// --- Log: kept on screen and sent to the PC serving this page ---

let unsent = [];
function log(kind, detail) {
    // Only the local test server collects these.
    const line = JSON.stringify({ at: new Date().toISOString(), kind, detail });
    logLines.unshift(line);
    logLines.length = Math.min(logLines.length, 200);
    if (LOCAL) unsent.push(line);
    if (unsent.length > 200) unsent.shift();
    if ($('omniPanel')?.open) $('omniLog').textContent = logLines.join('\n');
}
setInterval(() => {
    if (!unsent.length) return;
    const batch = unsent;
    unsent = [];
    fetch('/omni-log', { method: 'POST', body: batch.join('\n') + '\n' })
        .catch(() => { unsent = [...batch, ...unsent].slice(-200); });
}, 2000);

// --- UI ---

let toastTimer;
function toast(message) {
    const el = $('omniToast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

function render() {
    setCorkConnection(status === 'on' && detecting && !paused);
    document.querySelectorAll('.omni-chip').forEach(chip => {
        chip.dataset.state = status === 'on' && detecting ? 'live' : status;
        chip.textContent = 'Omni';
        chip.setAttribute('aria-label', `Omni board: ${statusText}`);
    });
    renderAccess();
    $('omniStatus').textContent = [statusText, status === 'on' && (paused ? 'Scoring paused' :
        detecting ? boardText || 'Auto-scoring on' : 'Start a game to score')].filter(Boolean).join(' · ');
    $('omniConnect').textContent = socket ? 'Disconnect' : 'Connect';
    $('omniConnect').disabled = !socket && !boardHost;
    renderBoards();
    $('omniPause').disabled = $('omniEmpty').disabled = status !== 'on';
    $('omniPause').textContent = paused ? 'Resume auto-scoring' : 'Pause auto-scoring';
    $('omniSoundPicker').hidden = !sounds.on;
    placeSettings();
}

function buildUi() {
    const chip = () => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'omni-chip';
        b.textContent = 'Omni';
        b.addEventListener('click', () => {
            $('omniLog').textContent = logLines.join('\n');
            $('omniPanel').showModal();
            if (!LOCAL) account.start();
            placeSettings();
        });
        return b;
    };
    document.querySelector('#gameScreen .center-logo')?.append(chip(), accountChip());
    document.querySelector('#setupScreen .setup-header-text')?.append(accountChip());
    document.querySelector('#setupScreen .setup-header-side')?.append(chip());
    document.querySelector('#teamBuilderScreen h1')?.after(chip());
    document.body.insertAdjacentHTML('beforeend', `
        <div id="omniToast" role="status"></div>
        <dialog id="blakeAccountPanel" aria-labelledby="blakeAccountTitle">
            <h2 id="blakeAccountTitle">BlakeOut account</h2>
            <p>Sign in to use your Omni access. Manual scoring does not need an account.</p>
            <form class="omni-board-form" id="omniSignIn" novalidate>
                <h3>Sign in</h3>
                <p id="omniSignInNote" role="status"></p>
                <div id="omniSignInFields">
                <p>You only do this once on this device. Scoring by hand never needs an account.</p>
                <label for="omniEmail">Email</label>
                <input id="omniEmail" type="email" autocomplete="username" autocapitalize="none" spellcheck="false">
                <label for="omniPassword">Password</label>
                <div class="omni-password"><input id="omniPassword" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false"><button type="button" id="omniShowPassword" aria-label="Show password">Show</button></div>
                <p class="omni-problem" id="omniSignInProblem" role="alert"></p>
                <div class="omni-board-buttons"><button type="submit" id="omniSignInButton">Sign in</button></div>
                <p id="omniResetNote" role="status"></p>
                <div class="omni-board-buttons"><button type="button" id="omniForgot">Forgot password?</button></div>
                </div>
            </form>
            <section id="omniAccount" hidden>
                <p>Signed in as <strong id="omniAccountEmail"></strong></p>
                <p id="omniSignOutProblem" class="omni-problem" role="alert"></p>
                <div class="omni-board-buttons"><button type="button" id="omniSignOut">Sign out</button></div>
            </section>
            <div class="omni-board-buttons"><button type="button" id="omniSignInClose">Close</button></div>
        </dialog>
        <dialog id="omniPanel" aria-labelledby="omniTitle">
            <h2 id="omniTitle">Omni</h2>
            <p>Auto-scores every game. Pull your darts to end the turn, or enter it by hand.</p>
            <section id="omniLocked" hidden>
                <p id="omniLockedNote" role="status"></p>
                <div class="omni-board-buttons"><button type="button" id="omniOpenAccount">Open account</button><button type="button" id="omniLockedClose">Close</button></div>
            </section>
            <div id="omniControls" hidden>
            <section id="omniBoards" aria-labelledby="omniBoardsTitle" hidden>
                <h3 id="omniBoardsTitle">Your boards</h3>
                <ul id="omniBoardList"></ul>
            </section>
            <div class="omni-board-buttons"><button type="button" id="omniFind">Find my board</button></div>
            <p id="omniFindStatus" role="status"></p>
            <ul id="omniFound"></ul>
            <details id="omniAdd"><summary>Add a board</summary>
                <form class="omni-board-form" id="omniAddForm" novalidate>
                    <label for="omniName">Name (optional)</label>
                    <input id="omniName" autocomplete="off" maxlength="${MAX_NAME}" placeholder="Garage">
                    <label for="omniHost">Board address${SECURE ? ' (its number on your Wi-Fi)' : ''}</label>
                    <input id="omniHost" aria-describedby="omniAddProblem" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="192.168.1.50">
                    <p class="omni-problem" id="omniAddProblem" role="alert"></p>
                    <div class="omni-board-buttons"><button type="submit">Save and connect</button></div>
                </form>
            </details>
            <details id="omniHelp"><summary>Find the address yourself</summary>
                <ol>
                    <li>Open the app for your Wi-Fi router, such as Google Home, eero or Xfinity.</li>
                    <li>Open its list of connected devices and pick <strong>targetdarts</strong>.</li>
                    <li>Find its <strong>IP address</strong>: four numbers with dots, like 192.168.1.50.</li>
                    <li>Come back here, tap <strong>Add a board</strong>, type it in, then tap <strong>Save and connect</strong>.</li>
                </ol>
                <p>Not in the list? Open DartCounter, go to <strong>Smart Devices</strong>, and check that the Omni is connected to this same Wi-Fi.</p>
                <p>If the address keeps changing, turn on "reserve IP" for the board in the router app.</p>
            </details>
            <p id="omniStatus" role="status"></p>
            <p id="omniDevice"></p>
            <div class="omni-actions">
                <button type="button" class="btn btn--md btn--primary" id="omniConnect"></button>
                <button type="button" class="btn btn--md btn--neutral" id="omniPause"></button>
                <button type="button" class="btn btn--md btn--neutral" id="omniEmpty">Board is empty</button>
                <button type="button" class="btn btn--md btn--neutral" id="omniClose">Close</button>
            </div>
            <label class="omni-check"><input type="checkbox" id="omniSound"><span>Dart sounds<small>One sound when a dart counts, a lower one when it doesn't.</small></span></label>
            <fieldset id="omniSoundPicker"><legend>Pick a sound. Tap one to hear its hit, then its miss.</legend>
            ${SOUND_STYLES.map(s => `<label class="omni-check"><input type="radio" name="omniSoundStyle" value="${s.id}"><span>${s.name}<small>${s.note}</small></span></label>`).join('')}
            </fieldset>
            <div id="omniSettingsSlot"></div>
            <details><summary>Board messages</summary><pre id="omniLog"></pre></details>
            </div>
        </dialog>`);
    $('omniSettingsSlot').append(buildSettings());
    const strip = document.createElement('section');
    strip.id = 'omniChoices';
    strip.hidden = true;
    strip.setAttribute('aria-label', 'Choose where each dart counts');
    $('cricketMain').after(strip);
    if (!boards.length) $('omniHost').value = DEFAULT_HOST;
    $('omniAddForm').addEventListener('submit', addBoard);
    watchAddress($('omniHost'), $('omniAddProblem'));
    $('omniFind').addEventListener('click', findMyBoard);
    $('omniConnect').addEventListener('click', () => {
        if (socket) { store.set(ON_KEY, '0'); disconnect(); } else connect();
    });
    $('omniPause').addEventListener('click', () => { paused = !paused; syncDetection(); render(); });
    $('omniEmpty').addEventListener('click', () => { if (send('BoardEmpty')) visits.onBoardEmpty(true); });
    $('omniSignIn').addEventListener('submit', signIn);
    $('omniShowPassword').addEventListener('click', () => { showPassword($('omniPassword').type === 'password'); $('omniPassword').focus(); });
    $('omniForgot').addEventListener('click', forgotPassword);
    $('omniSignInClose').addEventListener('click', () => $('blakeAccountPanel').close());
    $('omniOpenAccount').addEventListener('click', openAccount);
    $('omniLockedClose').addEventListener('click', () => $('omniPanel').close());
    $('blakeAccountPanel').addEventListener('close', () => {
        $('omniPassword').value = '';
        showPassword(false);
    });
    $('omniSignOut').addEventListener('click', async () => {
        const button = $('omniSignOut'), problem = $('omniSignOutProblem');
        button.disabled = true;
        problem.textContent = '';
        try {
            await account.signOut();
            // Logging out must not reconnect automatically for the next person.
            store.set(ON_KEY, '0');
        } catch (error) { problem.textContent = 'Could not sign out. Try again.'; }
        finally { button.disabled = false; }
    });
    let preview = 0;
    const hear = async () => {
        sounds.unlock();
        clearTimeout(preview);
        for (let i = 0; i < 10 && !sounds.play('hit'); i++) await new Promise(r => setTimeout(r, 30));
        clearTimeout(preview); // a second tap while waiting has set its own
        preview = setTimeout(() => sounds.play('miss'), 800);
    };
    $('omniSound').checked = sounds.on;
    $('omniSound').addEventListener('change', () => {
        sounds.on = $('omniSound').checked;
        store.set(SOUND_KEY, sounds.on ? '1' : '0');
        render();
        if (sounds.on) hear();
    });
    for (const option of document.querySelectorAll('[name="omniSoundStyle"]')) {
        option.checked = option.value === sounds.style;
        // click, not change, so tapping the chosen one plays it again
        option.addEventListener('click', () => {
            sounds.style = option.value;
            store.set(SOUND_STYLE_KEY, sounds.style);
            hear();
        });
    }
    $('omniClose').addEventListener('click', () => $('omniPanel').close());
    $('omniPanel').addEventListener('close', () => { stopFinding(); placeSettings(); });
    $('gameType')?.addEventListener('change', placeSettings);
    render();
}

// Fresh game or leg: drop the old visit and restart detection on the next sync.
function freshBoard() {
    visits.reset();
    if (detecting) { send('Interrupt'); detecting = false; }
}

buildUi();
document.addEventListener('blakeoutTurnEntered', visits.onTurnCommitted);
document.addEventListener('blakeoutTicBedChoice', visits.onChoice);
document.addEventListener('scorerRestored', visits.onRestored);
document.addEventListener('blakeoutGameStarted', freshBoard);
document.addEventListener('chicagoLegReady', freshBoard);
document.addEventListener('blakeoutCorkVisitComplete', () => { if (corkActive() && detecting && !paused) send('AllThrown'); });
document.addEventListener('blakeoutCorkState', () => { freshBoard(); syncDetection(); render(); });
setInterval(() => { syncDetection(); renderChoices(); placeSettings(); }, 500);
window.addEventListener('pagehide', disconnect);
window.addEventListener('pageshow', e => { if (e.persisted && store.get(ON_KEY) === '1') connect(); });
if (LOCAL) { if (store.get(ON_KEY) === '1') connect(); }
else account.start();
