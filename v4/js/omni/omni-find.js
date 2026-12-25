/* Looks for Omni boards on this Wi-Fi. It runs only when asked, stays on the network the player is on,
   and only lists a device that identifies itself as an Omni. The one board command it sends is "info",
   which reads the board's details and changes nothing. */
import { io } from './socket.io.esm.min.js';

const PORT = 8765;
const LANES = 48;
const WAIT = 1500;
const INFO_WAIT = 5000;
// Usual home networks. Used only to work out which one this device is on, by asking for its router.
// V2 and V3 also list these routers in the Content-Security-Policy in index.html; keep the two in step.
const COMMON = ['192.168.1', '192.168.0', '192.168.86', '10.0.0', '192.168.4', '192.168.68', '192.168.50',
    '192.168.2', '10.0.1', '192.168.100', '192.168.178', '10.1.10'];

/** First three numbers of a home address (or of a half-typed one), else ''. */
export function networkOf(text) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\.\d{0,3})?$/.exec(text || '');
    if (!m) return '';
    const [a, b, c] = m.slice(1, 4).map(Number);
    const home = (a === 10 && b < 256) || (a === 192 && b === 168) || (a === 172 && b > 15 && b < 32);
    return home && c < 256 ? `${a}.${b}.${c}` : '';
}

async function ask(url, options, signal, wait) {
    const stop = new AbortController();
    const end = () => stop.abort();
    const timer = setTimeout(end, wait);
    signal.addEventListener('abort', end);
    try {
        const reply = await fetch(url, { ...options, cache: 'no-store', credentials: 'omit', signal: stop.signal });
        return { text: options.mode === 'no-cors' ? '' : await reply.text() };
    } catch { return stop.signal.aborted ? null : { refused: true }; }
    finally { clearTimeout(timer); signal.removeEventListener('abort', end); }
}

async function answers(host, signal) {
    const reply = await ask(`http://${host}:${PORT}/socket.io/?EIO=4&transport=polling`, {}, signal, WAIT);
    return /^0\{"sid"/.test(reply?.text || '');
}

/** An Omni's reply to "info". Other devices can speak the same connection language, but not this. */
export function isOmniInfo(event) {
    let data = event;
    if (typeof event === 'string') { try { data = JSON.parse(event); } catch { return false; } }
    return data?.responseType === 'info' && data.firmware != null && typeof data.successfulCamerasetup === 'boolean';
}

/** Resolves true once the device at `host` says it is an Omni. */
export function confirmOmni(host, signal, open = io) {
    return new Promise(resolve => {
        const socket = open(`ws://${host}:${PORT}`, { path: '/socket.io/', transports: ['websocket'], forceNew: true, reconnection: false, timeout: INFO_WAIT });
        const done = result => {
            clearTimeout(timer);
            signal.removeEventListener('abort', stop);
            socket.removeAllListeners();
            socket.disconnect();
            resolve(result);
        };
        const stop = () => done(false);
        const timer = setTimeout(stop, INFO_WAIT);
        signal.addEventListener('abort', stop);
        socket.on('connect', () => socket.emit('message', JSON.stringify({ command: 'info' })));
        socket.on('connect_error', stop);
        socket.on('message', event => { if (isOmniInfo(event)) done(true); });
        if (signal.aborted) stop();
    });
}

/** The usual home networks whose router replies here: normally just the one this device is on. */
async function currentNetworks(skip, signal) {
    const guesses = COMMON.filter(n => !skip.includes(n));
    const replies = await Promise.all(guesses.map(n => ask(`http://${n}.1/`, { mode: 'no-cors' }, signal, 1000)));
    const replied = guesses.filter((n, i) => replies[i] && !replies[i].refused);
    if (replied.length) return replied.slice(0, 2);
    // Some routers have no web page and turn the request away. When many do, it says nothing about where this device is.
    const refused = guesses.filter((n, i) => replies[i]);
    return refused.length <= 2 ? refused : [];
}

/**
 * typed: address box contents; when it names a network, only that one is searched.
 * saved: addresses of saved boards. connected: a board in use now, counted as found and not asked again.
 * Resolves to { hosts, others, network, searched }: Omnis on the first network that has one, devices that
 * answered without identifying as an Omni, and every network that was searched.
 */
export async function findBoards({ typed = '', saved = [], connected = '', signal, onNetwork = () => {}, confirm = confirmOmni }) {
    const others = [], searched = [];

    async function search(network) {
        searched.push(network);
        onNetwork(network);
        const replied = [];
        let next = 1;
        await Promise.all(Array.from({ length: LANES }, async () => {
            while (next < 255 && !signal.aborted) {
                const host = `${network}.${next++}`;
                if (host === connected || await answers(host, signal)) replied.push(host);
            }
        }));
        const omni = await Promise.all(replied.map(host => host === connected || confirm(host, signal)));
        others.push(...replied.filter((h, i) => !omni[i]));
        return replied.filter((h, i) => omni[i]);
    }

    const only = networkOf(typed);
    const known = only ? [only] : [...new Set([connected, ...saved].map(networkOf).filter(Boolean))];
    const found = async networks => {
        for (const network of networks) {
            if (signal.aborted) return null;
            const hosts = await search(network);
            if (hosts.length && !signal.aborted) return { hosts, others, network, searched };
        }
        return null;
    };
    return await found(known) || (!only && !signal.aborted && await found(await currentNetworks(known, signal)))
        || { hosts: [], others, network: '', searched };
}
