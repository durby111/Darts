/* Look: night / day / match the device, plus the set of player colours.
   Colour values live in css/tokens.css. Applied at import, before first paint. */

const MODE_KEY = 'blakeout_next_mode';
const COLORS_KEY = 'blakeout_next_player_colors';

export const MODES = [
    { id: 'night', label: 'Night' },
    { id: 'day', label: 'Day' },
    { id: 'auto', label: 'Match device' }
];

export const COLOR_SETS = [
    { id: 'board', label: 'Dartboard', note: 'Red and green, like the rings' },
    { id: 'chalk', label: 'Blue and orange', note: 'Easiest to tell apart' },
    { id: 'league', label: 'League', note: 'Purple and gold' },
    { id: 'mono', label: 'Black and white', note: 'Highest contrast' }
];

function stored(key, allowed, fallback) {
    try {
        const value = localStorage.getItem(key);
        if (allowed.some(item => item.id === value)) return value;
    } catch { /* storage unavailable: use the default */ }
    return fallback;
}

export const getMode = () => stored(MODE_KEY, MODES, 'night');
export const getColorSet = () => stored(COLORS_KEY, COLOR_SETS, 'board');

const daylight = globalThis.matchMedia?.('(prefers-color-scheme: light)');

export function applyLook() {
    const root = document.documentElement;
    const mode = getMode();
    const day = mode === 'day' || (mode === 'auto' && daylight?.matches);
    root.dataset.mode = day ? 'day' : 'night';
    root.dataset.colors = getColorSet();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', day ? '#ece7db' : '#121413');
}

function save(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
}

applyLook();
daylight?.addEventListener?.('change', applyLook);

export function initThemePickerUI() {
    const modes = document.getElementById('modeChoices');
    const sets = document.getElementById('colorChoices');
    if (!modes || !sets) return;
    let session = {};
    const render = () => {
        const mode = session.mode || getMode(), set = session.set || getColorSet();
        modes.innerHTML = MODES.map(m =>
            `<button type="button" class="seg${m.id === mode ? ' on' : ''}" data-mode-choice="${m.id}" aria-pressed="${m.id === mode}">${m.label}</button>`).join('');
        sets.innerHTML = COLOR_SETS.map(s =>
            `<button type="button" class="color-set" data-colors="${s.id}" data-color-choice="${s.id}" aria-pressed="${s.id === set}">
                <span class="color-chips" aria-hidden="true"><i data-side="0"></i><i data-side="1"></i><i data-side="2"></i><i data-side="3"></i></span>
                <span><b>${s.label}</b><small>${s.note}</small></span>
            </button>`).join('');
    };
    modes.addEventListener('click', event => {
        const id = event.target.closest('[data-mode-choice]')?.dataset.modeChoice;
        if (!id) return;
        if (save(MODE_KEY, id)) applyLook();
        else { session.mode = id; document.documentElement.dataset.mode = id === 'day' ? 'day' : 'night'; }
        render();
    });
    sets.addEventListener('click', event => {
        const id = event.target.closest('[data-color-choice]')?.dataset.colorChoice;
        if (!id) return;
        if (save(COLORS_KEY, id)) applyLook();
        else { session.set = id; document.documentElement.dataset.colors = id; }
        render();
    });
    render();
}
