// DEV-only menu preference. Independent of game/scoreboard appearance and data.
import { getAppearanceProfile, setAppearanceOverride } from './appearance-profile.js';

export const MENU_STYLE_KEY = 'blakeout_dev_menu_style_v1';
const labels = new Map([['current', 'Current']]);
const allowed = new Set(['astra62', 'fable52', 'neon', 'neon-revamp']);
const pickers = [];
let selected = 'current';
let initialized = false;
function stored() {
    const profile = getAppearanceProfile();
    if (profile) return profile.menu || 'neon-revamp';
    try { return localStorage.getItem(MENU_STYLE_KEY) || 'current'; } catch { return 'current'; }
}
function apply(value) {
    selected = labels.has(value) ? value : 'current';
    if (selected === 'current') delete document.documentElement.dataset.menuStyle;
    else document.documentElement.dataset.menuStyle = selected;
    for (const { select } of pickers) select.value = getAppearanceProfile() && !getAppearanceProfile().menu ? 'inherit' : selected;
    const Ev = document.defaultView?.CustomEvent || window.CustomEvent;
    if (typeof Ev === 'function') {
        document.dispatchEvent(new Ev('menustylechange', { detail: { style: selected } }));
    }
}
// Register ONLY after a genuine variant's stylesheet is included in the build.
// Safe before or after init; unknown/missing styles never become selectable.
export function registerMenuStyle(id, label) {
    if (!allowed.has(id) || typeof label !== 'string' || !label.trim()) throw Error('Invalid menu style');
    labels.set(id, label);
    for (const { select } of pickers) options(select);
    if (initialized) apply(stored());
}
function options(select) {
    const profile = getAppearanceProfile();
    select.replaceChildren(...(profile ? [new Option('Follow app theme', 'inherit')] : []), ...[...labels].map(([value, label]) => new Option(label, value)));
    select.value = profile && !profile.menu ? 'inherit' : selected;
}
export function initMenuStyles() {
    if (initialized) return;
    initialized = true;
    for (const id of ['gameMenuModal', 'settingsModal']) {
        const host = document.querySelector(`#${id} .modal-content`);
        if (!host) continue;
        const section = document.createElement('section');
        section.className = 'menu-style-picker';
        const label = document.createElement('label');
        const select = document.createElement('select');
        select.id = `${id}MenuStyle`;
        label.htmlFor = select.id;
        label.textContent = id === 'settingsModal' ? 'Menu layout' : 'Menu Style';
        const note = document.createElement('p');
        note.textContent = 'Changes the shape of the game menu and Customize, not the app colors or scoreboard.';
        const status = document.createElement('p');
        status.setAttribute('role', 'status');
        options(select);
        select.addEventListener('change', () => {
            if (getAppearanceProfile()) {
                const saved = setAppearanceOverride('menu', select.value === 'inherit' ? null : select.value);
                status.textContent = saved ? '' : 'Applied for this visit only; browser storage is unavailable.';
                return;
            }
            apply(select.value);
            let saved = true;
            try { localStorage.setItem(MENU_STYLE_KEY, selected); } catch { saved = false; }
            for (const picker of pickers) picker.status.textContent = saved ? '' : 'Applied for this visit only; browser storage is unavailable.';
        });
        section.append(label, select, note, status);
        const done = id === 'settingsModal' && host.querySelector('#settingsCloseBtn');
        if (done) done.before(section);
        else host.append(section);
        pickers.push({ select, status });
        // platform-nav.js can execute after app initialization; preserve its
        // anchors/buttons and order while keeping this escape hatch last.
        if (id === 'gameMenuModal') new MutationObserver(() => {
            if (host.lastElementChild !== section) host.append(section);
        }).observe(host, { childList: true });
    }
    apply(stored());
    document.addEventListener('appearanceprofilechange', () => {
        for (const { select } of pickers) options(select);
        const next = stored();
        if (next !== selected) apply(next);
        else for (const { select } of pickers) select.value = getAppearanceProfile() && !getAppearanceProfile().menu ? 'inherit' : selected;
    });
    window.addEventListener('storage', event => {
        if (event.key === MENU_STYLE_KEY || event.key === null) apply(stored());
    });
}
