/* Settings sheet, opened from the home screen and from the in-game menu.
   Mode and player colours are drawn by theme.js; this owns the cricket mark
   colour and opening and closing the sheet. */

import { showModal, hideModal } from './ui.js';

const el = id => document.getElementById(id);

// A display choice for this device; never part of a saved game.
const MARK_COLOR_KEY = 'blakeout_next_cricket_mark_color';
const MARK_COLORS = ['player', 'ink', 'blue', 'red', 'yellow', 'green', 'purple'];

function applyMarkColor(value) {
    const selected = MARK_COLORS.includes(value) ? value : 'player';
    document.documentElement.dataset.marks = selected;
    const picker = el('cricketMarkColor');
    if (picker) picker.value = selected;
    return selected;
}

export function openSettingsModal() {
    showModal('settingsModal');
}

export function initSettings() {
    let markColor = 'player';
    try { markColor = localStorage.getItem(MARK_COLOR_KEY) || 'player'; } catch { /* optional preference */ }
    applyMarkColor(markColor);
    el('cricketMarkColor')?.addEventListener('change', event => {
        const selected = applyMarkColor(event.target.value);
        try { localStorage.setItem(MARK_COLOR_KEY, selected); } catch { /* usable for this session */ }
    });
    el('settingsBtnSetup')?.addEventListener('click', openSettingsModal);
    el('gameMenuVisualBtn')?.addEventListener('click', () => {
        hideModal('gameMenuModal');
        openSettingsModal();
    });
    el('settingsCloseBtn')?.addEventListener('click', () => hideModal('settingsModal'));
}
