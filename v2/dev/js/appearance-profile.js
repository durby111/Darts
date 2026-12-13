// DEV-only presentation state. It never touches account, score, or game saves.
export const PROFILE_KEY = 'blake_public_v2_dev_appearance_profiles_v1';
export const PALETTES = ['blue', 'red', 'neon', 'sunburst', 'volt', 'inferno', 'miami', 'grape', 'aqua', 'royal', 'shamrock', 'arctic'];
export const AREAS = { home: 'Home', menu: 'Game menu', settings: 'Customize screen', game: 'Scoreboard', tournament: 'Tournament' };
const MENUS = ['current', 'astra62', 'fable52', 'neon', 'neon-revamp'];
const SCORES = ['modern', 'classic', 'dc', 'dot-better', 'fable', 'astra', 'neon'];
const MARKS = ['theme', 'white', 'blue', 'red', 'yellow', 'green', 'purple'];
const MAX_PRESETS = 20;
const LEGACY_WALLPAPER_KEY = 'blake_public_v2_wallpaper';
const DEV_WALLPAPER_KEY = 'blake_public_v2_dev_wallpaper_v1';
const LEGACY_THEME_KEY = 'blake_public_v2_theme';
const LEGACY_SCORE_KEY = 'blake_public_v2_x01_skin';
const LEGACY_MENU_KEY = 'blake_public_v2_dev_menu_style_v1';
const LEGACY_MARKS_KEY = 'blake_public_v2_dev_cricket_mark_color';
export const isWallpaperImage = value => typeof value === 'string' && value.length <= 3_000_000
    && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
const validPhotoId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const known = (value, choices) => choices.includes(value) ? value : null;

function profile(value) {
    if (!value || !known(value.palette, PALETTES)) return null;
    const palettes = {};
    for (const key of Object.keys(AREAS)) {
        const palette = known(value.palettes?.[key], PALETTES);
        if (palette) palettes[key] = palette;
    }
    const wallpaper = known(value.wallpaper, ['default', 'none', 'slate', 'felt', 'wood', 'carbon', 'custom']);
    return { palette: value.palette, palettes, menu: known(value.menu, MENUS), score: known(value.score, SCORES), marks: known(value.marks, MARKS), wallpaper, ...(wallpaper === 'custom' && validPhotoId(value.wallpaperPhoto) ? { wallpaperPhoto: value.wallpaperPhoto } : {}) };
}

function nameOf(name) {
    return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 36) : '';
}

function read() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (!parsed) return { current: null, presets: [], photos: {} };
        const presets = [];
        for (const item of Array.isArray(parsed.presets) ? parsed.presets.slice(0, MAX_PRESETS) : []) {
            const name = nameOf(item?.name);
            const value = profile(item?.value);
            if (name && value && !presets.some(preset => preset.name.toLowerCase() === name.toLowerCase())) presets.push({ name, value });
        }
        return retainPhotos({ current: profile(parsed.current), presets, photos: parsed.photos });
    } catch { return { current: null, presets: [], photos: {} }; }
}

function retainPhotos(next) {
    const ids = new Set([next.current, ...next.presets.map(item => item.value)].map(item => item?.wallpaperPhoto).filter(validPhotoId));
    return { ...next, photos: Object.fromEntries([...ids].flatMap(id => {
        const photo = Object.hasOwn(next.photos ?? {}, id) ? next.photos[id] : null;
        return isWallpaperImage(photo) ? [[id, photo]] : [];
    })) };
}

function storedWallpaper(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

let state = read();
const announce = () => document.dispatchEvent(new CustomEvent('appearanceprofilechange'));

export function getAppearanceProfile() { return profile(state.current); }

function update(next, requirePersistence = false) {
    next = retainPhotos(next);
    let persisted = true;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { persisted = false; }
    if (!persisted && requirePersistence) return false;
    state = next;
    announce();
    return persisted;
}

export function chooseAppearance(palette) {
    if (!known(palette, PALETTES)) return false;
    return update({ ...state, current: profile({ palette }) });
}

export function getBoundWallpaperPhoto() {
    const current = getAppearanceProfile();
    if (current?.wallpaper !== 'custom') return null;
    if (current.wallpaperPhoto) return state.photos[current.wallpaperPhoto] ?? null;
    // Old DEV profiles only pointed at the legacy shared photo. Reading it
    // preserves their existing appearance; DEV never writes that key.
    const legacy = storedWallpaper(LEGACY_WALLPAPER_KEY);
    return legacy?.type === 'custom' && isWallpaperImage(legacy.dataUrl) ? legacy.dataUrl : null;
}

export function setAppearanceWallpaperPhoto(dataUrl) {
    const current = getAppearanceProfile();
    if (!current || !isWallpaperImage(dataUrl)) return false;
    const id = Object.keys(state.photos).find(key => state.photos[key] === dataUrl) ?? crypto.randomUUID();
    return update({ ...state, current: profile({ ...current, wallpaper: 'custom', wallpaperPhoto: id }),
        photos: { ...state.photos, [id]: dataUrl } }, true);
}

export function getDeviceWallpaper() {
    const value = storedWallpaper(DEV_WALLPAPER_KEY) ?? storedWallpaper(LEGACY_WALLPAPER_KEY);
    if (value?.type === 'custom' && isWallpaperImage(value.dataUrl)) return value;
    if (value?.type === 'preset' && ['slate', 'felt', 'wood', 'carbon'].includes(value.id)) return value;
    return { type: value?.type === 'none' ? 'none' : 'default' };
}

export function setDeviceWallpaper(value) {
    try { localStorage.setItem(DEV_WALLPAPER_KEY, JSON.stringify(value)); return true; } catch { return false; }
}

export function setAppearanceOverride(key, value) {
    const current = getAppearanceProfile();
    if (!current) return false;
    if (!['menu', 'score', 'marks', 'wallpaper'].includes(key)) return false;
    if (key === 'wallpaper' && value === 'custom') return false;
    current[key] = value;
    return update({ ...state, current: profile(current) });
}

function effectiveProfile() {
    const existing = getAppearanceProfile();
    if (existing) return existing;
    let palette = 'blue', score = null, menu = 'current', marks = null;
    try {
        palette = known(localStorage.getItem(LEGACY_THEME_KEY), PALETTES) || 'blue';
        score = known(localStorage.getItem(LEGACY_SCORE_KEY), SCORES);
        menu = known(localStorage.getItem(LEGACY_MENU_KEY), MENUS) || 'current';
        const savedMark = known(localStorage.getItem(LEGACY_MARKS_KEY), MARKS);
        marks = savedMark && savedMark !== 'theme' ? savedMark : null;
    } catch { /* unavailable storage falls back to safe defaults */ }
    const wp = getDeviceWallpaper();
    const wallpaper = wp.type === 'preset' ? wp.id : wp.type;
    return profile({ palette, score, menu, marks, wallpaper });
}

export function setAppearancePalette(area, palette) {
    const current = effectiveProfile();
    if (!current || !Object.hasOwn(AREAS, area)) return false;
    current.palettes[area] = palette;
    return update({ ...state, current: profile(current) });
}

export function listAppearancePresets() { return state.presets.map(item => item.name); }

export function saveAppearancePreset(name, overwrite = false) {
    const label = nameOf(name);
    let value = effectiveProfile();
    if (!label || !value) return 'invalid';
    const found = state.presets.findIndex(item => item.name.toLowerCase() === label.toLowerCase());
    if (found !== -1 && !overwrite) return 'exists';
    if (found === -1 && state.presets.length >= MAX_PRESETS) return 'limit';
    let photos = state.photos;
    const devicePhoto = getDeviceWallpaper();
    const oldPhoto = value.wallpaper === 'custom' && !value.wallpaperPhoto
        ? (getBoundWallpaperPhoto() || (devicePhoto.type === 'custom' ? devicePhoto.dataUrl : null))
        : null;
    if (oldPhoto) {
        const id = Object.keys(photos).find(key => photos[key] === oldPhoto) ?? crypto.randomUUID();
        value = profile({ ...value, wallpaperPhoto: id });
        photos = { ...photos, [id]: oldPhoto };
    }
    const presets = [...state.presets];
    if (found === -1) presets.push({ name: label, value });
    else presets[found] = { name: label, value };
    return update({ ...state, current: value, presets, photos }) ? 'saved' : 'session';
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
