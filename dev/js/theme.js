/* ============================================
   Theme picker — applies user-selected theme at
   boot and persists the choice to localStorage.

   12 themes: the 3 originals (blue / red / neon)
   plus 9 bright, bar-visible themes tuned for
   high contrast and readability at distance.
   Token blocks live in css/variables.css — add a
   theme there, list it here, done.
   ============================================ */

import { AREAS, chooseAppearance, getAppearanceProfile, listAppearancePresets, loadAppearancePreset, removeAppearancePreset, saveAppearancePreset, setAppearancePalette } from './appearance-profile.js';

const STORAGE_KEY = 'blakeout_theme';

export const themeMeta = {
    blue:     { label: 'Classic',  swatch: '#0066cc' },
    red:      { label: 'Crimson',  swatch: '#cc1f3a' },
    neon:     { label: 'Neon',     swatch: '#00d4ff' },
    // Bright bar-visible themes — saturated hues on pure black for max
    // contrast, plus one light theme (Arctic) that maxes panel luminance.
    sunburst: { label: 'Sunburst', swatch: '#ffb300', bright: true },
    volt:     { label: 'Volt',     swatch: '#aaff00', bright: true },
    inferno:  { label: 'Inferno',  swatch: '#ff5500', bright: true },
    miami:    { label: 'Miami',    swatch: '#ff2ec4', bright: true },
    grape:    { label: 'Grape',    swatch: '#b44bff', bright: true },
    aqua:     { label: 'Aqua',     swatch: '#00e5c3', bright: true },
    royal:    { label: 'Royal',    swatch: '#2979ff', bright: true },
    shamrock: { label: 'Shamrock', swatch: '#00e639', bright: true },
    arctic:   { label: 'Arctic',   swatch: '#f4f7fa', bright: true, light: true }
};

const THEMES = Object.keys(themeMeta);

export function getTheme() {
    const appearance = getAppearanceProfile();
    if (appearance) return appearance.palette;
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && THEMES.includes(saved)) return saved;
    } catch { /* no storage — fall through */ }
    return 'blue';
}

export function listThemes() {
    return THEMES.slice();
}

const surfaces = {
    home: '#setupScreen',
    menu: '#gameMenuModal',
    settings: '#settingsModal',
    game: '#gameScreen, #winnerModal, #chicagoLegModal, #chicagoGameModal, #game121SummaryModal, #scoreKeypadModal, #bermudaFacePickerModal',
    tournament: '.brackets-page'
};

export function applyAppearancePalette() {
    const profile = getAppearanceProfile();
    const root = document.documentElement;
    root.toggleAttribute('data-appearance-unified', Boolean(profile));
    root.setAttribute('data-theme', getTheme());
    for (const [area, selector] of Object.entries(surfaces)) {
        const value = profile?.palettes[area];
        for (const surface of document.querySelectorAll(selector)) {
            if (value) surface.setAttribute('data-appearance-palette', value);
            else surface.removeAttribute('data-appearance-palette');
        }
    }
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: getTheme() } }));
}

export function applyTheme(theme) {
    if (!THEMES.includes(theme)) theme = 'blue';
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(STORAGE_KEY, theme); } catch {}
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
}

// Apply at module load so the painted UI matches the saved theme on first
// render. theme.js is imported up-front from app.js for this side effect.
applyAppearancePalette();
document.addEventListener('appearanceprofilechange', applyAppearancePalette);
document.addEventListener('DOMContentLoaded', applyAppearancePalette, { once: true });

export function initThemePickerUI() {
    const container = document.getElementById('themePicker');
    if (!container) return;

    function render() {
        const current = getTheme();
        container.innerHTML = THEMES.map(t => {
            const meta = themeMeta[t];
            return `
                <button class="theme-swatch${t === current ? ' active' : ''}"
                        data-theme-choice="${t}"
                        aria-pressed="${t === current}" aria-label="${meta.label} theme"
                        title="${meta.label}${meta.bright ? ' — bright / bar-visible' : ''}">
                    <span class="theme-swatch-dot" style="background:${meta.swatch};"></span>
                    <span class="theme-swatch-label">${meta.label}</span>
                </button>`;
        }).join('');
    }
    render();

    container.addEventListener('click', e => {
        const btn = e.target.closest('[data-theme-choice]');
        if (!btn) return;
        const saved = chooseAppearance(btn.dataset.themeChoice);
        const status = document.getElementById('appearanceStatus');
        if (status) status.textContent = saved
            ? 'Theme applied app-wide. Optional overrides are reset.'
            : 'Applied for this visit only; browser storage is unavailable.';
        // Rendering the swatch grid replaces the clicked button.
        container.querySelector('[data-theme-choice="' + btn.dataset.themeChoice + '"]')?.focus({ preventScroll: true });
    });
    document.addEventListener('appearanceprofilechange', render);
    initProfileControls();
}

function initProfileControls() {
    const areas = document.getElementById('appearanceAreas');
    const name = document.getElementById('appearancePresetName');
    const select = document.getElementById('appearancePresetList');
    const save = document.getElementById('appearancePresetSave');
    const update = document.getElementById('appearancePresetUpdate');
    const load = document.getElementById('appearancePresetLoad');
    const remove = document.getElementById('appearancePresetDelete');
    const status = document.getElementById('appearanceStatus');
    if (!areas || !name || !select || !save || !update || !load || !remove || !status) return;
    const inputs = {};
    for (const [key, label] of Object.entries(AREAS)) {
        const row = document.createElement('label');
        const title = document.createElement('span');
        title.textContent = label;
        const input = document.createElement('select');
        input.id = 'appearance-area-' + key;
        input.setAttribute('aria-label', label);
        row.htmlFor = input.id;
        input.append(new Option('Follow app theme', ''), ...THEMES.map(id => new Option(themeMeta[id].label, id)));
        input.addEventListener('change', () => {
            const persisted = setAppearancePalette(key, input.value || null);
            status.textContent = persisted ? label + ' updated.' : 'Applied for this visit only; browser storage is unavailable.';
        });
        row.append(title, input);
        areas.append(row);
        inputs[key] = input;
    }

    function refreshActions() {
        const available = Boolean(select.value);
        save.disabled = !getAppearanceProfile() || !name.value.trim();
        update.disabled = !getAppearanceProfile() || !available;
        load.disabled = !available;
        remove.disabled = !available;
    }

    function refresh() {
        const current = getAppearanceProfile();
        for (const [key, input] of Object.entries(inputs)) {
            input.disabled = !current;
            input.value = current?.palettes[key] || '';
        }
        const currentSelection = select.value;
        const presets = listAppearancePresets();
        select.replaceChildren(new Option(presets.length ? 'Select a preset' : 'No saved presets', ''),
            ...presets.map(item => new Option(item, item)));
        select.value = presets.includes(currentSelection) ? currentSelection : '';
        refreshActions();
    }

    function saveProfile(overwrite) {
        const label = overwrite ? select.value : name.value;
        const result = saveAppearancePreset(label, overwrite);
        if (result === 'saved' || result === 'session') {
            select.value = listAppearancePresets().find(item => item.toLowerCase() === label.trim().replace(/\s+/g, ' ').slice(0, 36).toLowerCase()) || '';
            if (!overwrite) name.value = '';
            refreshActions();
        }
        status.textContent = {
            saved: overwrite ? 'Preset updated.' : 'Preset saved.',
            session: 'Preset available for this visit only; browser storage is unavailable.',
            exists: 'That name already exists. Choose it and use Update preset to replace it.',
            limit: 'You can save up to 20 presets. Delete one to make room.',
            invalid: 'Choose an app theme and enter a preset name first.'
        }[result];
    }

    select.addEventListener('change', refreshActions);
    name.addEventListener('input', refreshActions);
    save.addEventListener('click', () => saveProfile(false));
    update.addEventListener('click', () => saveProfile(true));
    load.addEventListener('click', () => {
        if (select.value) status.textContent = loadAppearancePreset(select.value)
            ? 'Preset applied app-wide.' : 'Applied for this visit only; browser storage is unavailable.';
    });
    remove.addEventListener('click', () => {
        if (select.value) status.textContent = removeAppearancePreset(select.value)
            ? 'Preset deleted. Current appearance is unchanged.' : 'Removed for this visit only; browser storage is unavailable.';
    });
    document.addEventListener('appearanceprofilechange', refresh);
    refresh();
}
