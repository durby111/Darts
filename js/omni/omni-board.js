/* Target Omni -> BlakeOut V1, every game. Darts go in through each game's own input. */
import { io } from './socket.io.esm.min.js';
import { createVisits } from './omni-visits.js';
import { DEFAULT_SETTINGS, addDart, buildTurn, choices, needsChoice, pickBed, pickRing } from './omni-minnesota.js';
import { game, recordingSession } from '../state.js';
import { engineOf } from '../registry.js';
import { activeBot } from '../botblake-engine.js';
import { pendingDartCount } from '../scoring-records.js';
import { currentThrower } from '../teams.js';
import { hitTarget, missDart, cricketConfirm, cricketMiss, replacePendingDarts } from '../cricket.js';
import { omniX01Dart, omniX01Count, omniX01Commit } from '../x01.js';
import { omniTargetDart, omniTargetCount, endTurn as commitTarget } from '../target_game.js';
import { omniTicTacToeDart, commitTurn as commitTicTacToe } from '../tictactoe.js';
import { omniDoubleDownDart, commitTurn as commitDoubleDown } from '../doubledown.js';
import { omniTeamCricketDart, omniTeamCricketCommit } from '../teamcricket.js';

const HOST_KEY = 'blakeout_omni_host';
const ON_KEY = 'blakeout_omni_on';
const MINNESOTA_KEY = 'blakeout_omni_minnesota';
const LOCAL = window.BLAKEOUT_LOCAL_ONLY === true;
// From an https page, browsers only allow a local device by its number.
const SECURE = location.protocol === 'https:';
const DEFAULT_HOST = SECURE ? '' : 'targetdarts.lan';
const PRIVATE_IP = /^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/;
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
    return '';
}

const visits = createVisits({
    blocked,
    pendingCount: () => engine().count(),
    applyDart: dart => {
        const result = engine().dart(dart);
        return typeof result === 'string' && result !== 'added' ? result : undefined;
    },
    commitTurn: () => engine().commit(),
    needsChoice: choiceOpen,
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
function choiceOpen() { return minnesotaLive() && needsChoice(game.pendingDarts); }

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
        ['ask', 'Ask me after the third dart'], ['bed', 'Always count the Bed'], ['numbers', 'Never count it automatically']]],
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
    box.hidden = !(playing || (shown('setupScreen') && $('gameType')?.value === 'minnesota')) || (!inPanel && !socket);
}

// --- Connection ---

function send(command, extra = {}) {
    if (!socket?.connected) return false;
    socket.emit('message', JSON.stringify({ command, ...extra }));
    log('sent', command);
    return true;
}

function setStatus(next, text) { status = next; statusText = text; render(); }

function connect() {
    const host = $('omniHost').value.trim();
    if (!/^[a-zA-Z0-9.-]+$/.test(host)) { setStatus('error', 'Enter a host name or IP address only.'); return; }
    if (SECURE && !PRIVATE_IP.test(host)) {
        setStatus('error', "Enter the board's number, like 192.168.1.50. Your router or Wi-Fi app lists it.");
        return;
    }
    disconnect();
    store.set(HOST_KEY, host);
    store.set(ON_KEY, '1');
    setStatus('connecting', `Connecting to ${host}…`);
    const s = socket = io(`ws://${host}:8765`, {
        path: '/socket.io/', transports: ['websocket'], forceNew: true,
        reconnection: true, reconnectionAttempts: 10,
        reconnectionDelay: 1000, reconnectionDelayMax: 10000, timeout: 10000
    });
    s.on('connect', () => { setStatus('on', 'Connected'); log('socket', 'connected'); send('info'); syncDetection(); });
    s.on('disconnect', reason => {
        detecting = false; boardText = '';
        setStatus('connecting', 'Connection lost. Reconnecting… You can still tap scores.');
        log('socket', `disconnected: ${reason}`);
    });
    s.on('connect_error', error => { setStatus('connecting', `Can't reach ${host}. Retrying…`); explainBlock(s); log('socket', `error: ${error.message}`); });
    s.io.on('reconnect_failed', () => setStatus('error', `Couldn't reach ${host}. Check the board and Wi-Fi, then tap Connect.`));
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
    setStatus('off', 'Not connected');
}

// Detection follows the game: on while one is in play, off otherwise.
function syncDetection() {
    const wanted = !!socket?.connected && !paused && gameLive();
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

export function handleMessage(event) {
    let data = event;
    if (typeof event === 'string') {
        try { data = JSON.parse(event); } catch { log('unreadable', event.slice(0, 500)); return; }
    }
    if (!data || typeof data !== 'object') return;
    const { deviceGuid, ...safe } = data;
    const type = data.responseType;
    let result;
    if (type === 'throw') result = visits.onThrow(data);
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
    document.querySelectorAll('.omni-chip').forEach(chip => {
        chip.dataset.state = status === 'on' && detecting ? 'live' : status;
        chip.textContent = 'Omni';
        chip.setAttribute('aria-label', `Omni board: ${statusText}`);
    });
    $('omniStatus').textContent = [statusText, status === 'on' && (paused ? 'Scoring paused' :
        detecting ? boardText || 'Auto-scoring on' : 'Start a game to score')].filter(Boolean).join(' · ');
    $('omniConnect').textContent = socket ? 'Disconnect' : 'Connect';
    $('omniHost').disabled = !!socket;
    $('omniPause').disabled = $('omniEmpty').disabled = status !== 'on';
    $('omniPause').textContent = paused ? 'Resume auto-scoring' : 'Pause auto-scoring';
    placeSettings();
}

function buildUi() {
    const chip = () => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'omni-chip';
        b.addEventListener('click', () => {
            $('omniLog').textContent = logLines.join('\n');
            $('omniPanel').showModal();
            placeSettings();
        });
        return b;
    };
    document.querySelector('#gameScreen .center-logo')?.append(chip());
    document.querySelector('#setupScreen .setup-header-side')?.append(chip());
    document.body.insertAdjacentHTML('beforeend', `
        <div id="omniToast" role="status"></div>
        <dialog id="omniPanel" aria-labelledby="omniTitle">
            <h2 id="omniTitle">Target Omni</h2>
            <p>Auto-scores every game. Pull your darts to end the turn, or enter it by hand.</p>
            <label for="omniHost">Board address${SECURE ? ' (its number on your Wi-Fi)' : ''}</label>
            <input id="omniHost" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="192.168.1.50">
            <p id="omniStatus" role="status"></p>
            <p id="omniDevice"></p>
            <div class="omni-actions">
                <button type="button" class="btn btn--md btn--primary" id="omniConnect"></button>
                <button type="button" class="btn btn--md btn--neutral" id="omniPause"></button>
                <button type="button" class="btn btn--md btn--neutral" id="omniEmpty">Board is empty</button>
                <button type="button" class="btn btn--md btn--neutral" id="omniClose">Close</button>
            </div>
            <div id="omniSettingsSlot"></div>
            <details><summary>Board messages</summary><pre id="omniLog"></pre></details>
        </dialog>`);
    $('omniSettingsSlot').append(buildSettings());
    const strip = document.createElement('section');
    strip.id = 'omniChoices';
    strip.hidden = true;
    strip.setAttribute('aria-label', 'Choose where each dart counts');
    $('cricketMain').after(strip);
    $('omniHost').value = store.get(HOST_KEY) || DEFAULT_HOST;
    $('omniConnect').addEventListener('click', () => {
        if (socket) { store.set(ON_KEY, '0'); disconnect(); } else connect();
    });
    $('omniPause').addEventListener('click', () => { paused = !paused; syncDetection(); render(); });
    $('omniEmpty').addEventListener('click', () => { if (send('BoardEmpty')) visits.onBoardEmpty(true); });
    $('omniClose').addEventListener('click', () => $('omniPanel').close());
    $('omniPanel').addEventListener('close', placeSettings);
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
document.addEventListener('scorerRestored', visits.onRestored);
document.addEventListener('blakeoutGameStarted', freshBoard);
document.addEventListener('chicagoLegReady', freshBoard);
setInterval(() => { syncDetection(); renderChoices(); placeSettings(); }, 500);
window.addEventListener('pagehide', disconnect);
window.addEventListener('pageshow', e => { if (e.persisted && store.get(ON_KEY) === '1') connect(); });
if (store.get(ON_KEY) === '1') connect();
