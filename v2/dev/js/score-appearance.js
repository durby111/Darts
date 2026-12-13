/* Shared presentation preference only: no scorer UI, account, or network imports.
   Keep the legacy key and Modern default so existing installations retain their
   chosen appearance across scoring, player records, and brackets. */
import { getAppearanceProfile, setAppearanceOverride } from './appearance-profile.js';

const STORAGE_KEY = 'blake_public_v2_x01_skin';
const DEFAULT_SKIN = 'modern';

export const SCORE_SKINS = [
    { id: 'modern', label: 'Modern', desc: 'Themed keys, roomier pad' },
    { id: 'classic', label: 'Classic', desc: 'Original grey keypad' },
    { id: 'dc', label: 'DC Mode', desc: 'Black/red X01 + Cricket board' },
    { id: 'dot-better', label: 'Dot Better', desc: 'Charcoal panels, clear scores, full-width pad' },
    { id: 'fable', label: 'Fable 5.2', desc: 'Green baize, brass trim, ivory keys' },
    { id: 'astra', label: 'Astra 6.2', desc: 'X01: fixed score lanes, cyan checkout and quick-score bank' },
    { id: 'neon', label: 'Neon', desc: 'High-contrast portrait X01 and Cricket' }
];

function isScoreSkin(skin) {
    return SCORE_SKINS.some(option => option.id === skin);
}

export function getScoreSkin() {
    const profile = getAppearanceProfile();
    if (profile) return profile.score || DEFAULT_SKIN;
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isScoreSkin(saved)) return saved;
    } catch { /* storage unavailable: retain the ordinary default */ }
    return DEFAULT_SKIN;
}

export function saveScoreSkin(skin) {
    if (getAppearanceProfile()) {
        if (skin !== 'inherit' && !isScoreSkin(skin)) return false;
        setAppearanceOverride('score', skin === 'inherit' ? null : skin);
        return true;
    }
    if (!isScoreSkin(skin)) return false;
    try { localStorage.setItem(STORAGE_KEY, skin); } catch { /* non-fatal */ }
    return true;
}

export function applyScoreAppearance(skin = getScoreSkin(), root = document.documentElement) {
    const selected = isScoreSkin(skin) ? skin : DEFAULT_SKIN;
    root.setAttribute('data-x01-skin', selected);
    root.setAttribute('data-scoreboard-mode', selected);
    return selected;
}
