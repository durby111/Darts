// DEV-only presentation state. It never touches account, score, or game saves.
export const PROFILE_KEY = 'blakeout_dev_appearance_profiles_v1';
export const PALETTES = ['blue', 'red', 'neon', 'sunburst', 'volt', 'inferno', 'miami', 'grape', 'aqua', 'royal', 'shamrock', 'arctic'];
export const AREAS = { home: 'Home', menu: 'Game menu', settings: 'Customize', game: 'Scoreboard', tournament: 'Tournament' };
const MENUS = ['current', 'astra62', 'fable52', 'neon', 'neon-revamp'];
const SCORES = ['modern', 'classic', 'dc', 'dot-better', 'fable', 'astra', 'neon'];
const MARKS = ['theme', 'white', 'blue', 'red', 'yellow', 'green', 'purple'];
const MAX_PRESETS = 20;
const known = (value, choices) => choices.includes(value) ? value : null;

function profile(value) {
    if (!value || !known(value.palette, PALETTES)) return null;
    const palettes = {};
    for (const key of Object.keys(AREAS)) {
        const palette = known(value.palettes?.[key], PALETTES);
        if (palette) palettes[key] = palette;
    }
    // A previously uploaded photo lives in the existing wallpaper key, not in
    // each preset; this avoids duplicating image data and exhausting storage.
    const wallpaper = known(value.wallpaper, ['default', 'none', 'slate', 'felt', 'wood', 'carbon', 'custom']);
    return { palette: value.palette, palettes, menu: known(value.menu, MENUS), score: known(value.score, SCORES), marks: known(value.marks, MARKS), wallpaper };
}

function nameOf(name) {
    return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 36) : '';
}

function read() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (!parsed) return { current: null, presets: [] };
        const presets = [];
        for (const item of Array.isArray(parsed.presets) ? parsed.presets.slice(0, MAX_PRESETS) : []) {
            const name = nameOf(item?.name);
            const value = profile(item?.value);
            if (name && value && !presets.some(preset => preset.name.toLowerCase() === name.toLowerCase())) presets.push({ name, value });
        }
        return { current: profile(parsed.current), presets };
    } catch { return { current: null, presets: [] }; }
}

let state = read();
const announce = () => document.dispatchEvent(new CustomEvent('appearanceprofilechange'));

export function getAppearanceProfile() { return profile(state.current); }

function update(next) {
    state = next;
    let persisted = true;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { persisted = false; }
    announce();
    return persisted;
}

export function chooseAppearance(palette) {
    if (!known(palette, PALETTES)) return false;
    return update({ ...state, current: profile({ palette }) });
}

export function setAppearanceOverride(key, value) {
    const current = getAppearanceProfile();
    if (!current) return false;
    if (!['menu', 'score', 'marks', 'wallpaper'].includes(key)) return false;
    current[key] = value;
    return update({ ...state, current: profile(current) });
}

export function setAppearancePalette(area, palette) {
    const current = getAppearanceProfile();
    if (!current || !Object.hasOwn(AREAS, area)) return false;
    current.palettes[area] = palette;
    return update({ ...state, current: profile(current) });
}

export function listAppearancePresets() { return state.presets.map(item => item.name); }

export function saveAppearancePreset(name, overwrite = false) {
    const label = nameOf(name);
    const value = getAppearanceProfile();
    if (!label || !value) return 'invalid';
    const found = state.presets.findIndex(item => item.name.toLowerCase() === label.toLowerCase());
    if (found !== -1 && !overwrite) return 'exists';
    if (found === -1 && state.presets.length >= MAX_PRESETS) return 'limit';
    const presets = [...state.presets];
    if (found === -1) presets.push({ name: label, value });
    else presets[found] = { name: label, value };
    return update({ ...state, presets }) ? 'saved' : 'session';
}

export function loadAppearancePreset(name) {
    const preset = state.presets.find(item => item.name === name);
    return !!preset && update({ ...state, current: profile(preset.value) });
}

export function removeAppearancePreset(name) {
    if (!state.presets.some(item => item.name === name)) return false;
    return update({ ...state, presets: state.presets.filter(item => item.name !== name) });
}

if (typeof window !== 'undefined') window.addEventListener('storage', event => {
    if (event.key !== PROFILE_KEY && event.key !== null) return;
    state = read();
    announce();
});
