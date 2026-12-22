/* Saved players, kept in this browser only.
   Same exports as the live app's cloud roster, so the scorer modules are
   unchanged. This build never opens a network connection. `email` is the
   record key the scorer expects; here it is a generated local id. */

const KEY = 'blakeout_next_roster';
export const MAX_NAME_LENGTH = 40;

let roster = read();
const listeners = new Set();

function read() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
        return Array.isArray(saved) ? saved.filter(p => p && typeof p.name === 'string' && typeof p.email === 'string') : [];
    } catch { return []; }
}

function write(next) {
    localStorage.setItem(KEY, JSON.stringify(next));
    roster = next;
    listeners.forEach(fn => fn(roster));
}

export async function initFirebase() { listeners.forEach(fn => fn(roster)); }
export function getInitState() { return { state: 'ready', error: null }; }
export function getRosterCache() { return roster; }
export function onRosterChange(fn) { listeners.add(fn); fn(roster); return () => listeners.delete(fn); }
export function isRealEmail() { return false; }

export async function upsertPlayer({ name }) {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
    if (!clean) throw new Error('Enter a name.');
    if (findPlayerByName(clean)) throw new Error(`${clean} is already on the list.`);
    write([...roster, { name: clean, email: `local-${crypto.randomUUID()}` }].sort((a, b) => a.name.localeCompare(b.name)));
    return 'saved';
}

export async function deletePlayer(email) { write(roster.filter(p => p.email !== email)); }

export function findPlayerByName(name) {
    const key = String(name || '').trim().toLowerCase();
    return roster.find(p => p.name.toLowerCase() === key) || null;
}
