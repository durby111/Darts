/* Looks for Omni boards on this Wi-Fi by asking each address whether a board answers. Sends no board commands. */
const PORT = 8765;
const LANES = 48;
const WAIT = 1500;
// Usual home networks, tried after the ones already known.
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

/** Networks to search, known ones first, no repeats. */
export const networksToTry = hints => [...new Set([...hints.map(networkOf).filter(Boolean), ...COMMON])];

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

async function isBoard(host, signal) {
    const reply = await ask(`http://${host}:${PORT}/socket.io/?EIO=4&transport=polling`, {}, signal, WAIT);
    return /^0\{"sid"/.test(reply?.text || '');
}

// Networks whose router answers go ahead of the other guesses.
async function likelyFirst(networks, known, signal) {
    const guesses = networks.slice(known);
    const answers = await Promise.all(guesses.map(n => ask(`http://${n}.1/`, { mode: 'no-cors' }, signal, 1000)));
    return [...networks.slice(0, known), ...guesses.filter((n, i) => answers[i]), ...guesses.filter((n, i) => !answers[i])];
}

/**
 * Resolves to { hosts, network }: every board on the first network that has one, or no hosts.
 * hints: addresses already known or typed. onNetwork(network) is called before each search.
 */
export async function findBoards({ hints = [], signal, onNetwork = () => {} }) {
    const known = new Set(hints.map(networkOf).filter(Boolean)).size;
    let networks = networksToTry(hints), sorted = false;
    for (let i = 0; i < networks.length && !signal.aborted; i++) {
        if (i >= known && !sorted) { networks = await likelyFirst(networks, known, signal); sorted = true; }
        const network = networks[i], hosts = [];
        onNetwork(network);
        let next = 1;
        await Promise.all(Array.from({ length: LANES }, async () => {
            while (next < 255 && !signal.aborted) {
                const host = `${network}.${next++}`;
                if (await isBoard(host, signal)) hosts.push(host);
            }
        }));
        if (hosts.length && !signal.aborted) return { hosts, network };
    }
    return { hosts: [], network: '' };
}
