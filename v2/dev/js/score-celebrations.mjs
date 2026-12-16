// Presentation only. Scorers call these at the point a new turn/result is
// accepted; never infer highlights from rendered score, storage, or draft input.
import { celebrate, prepare, stop, turnEffect, winEffect, moment } from './score-impact.mjs';

const theme = () => document.getElementById('gameScreen')?.dataset.appearancePalette
    || document.documentElement.dataset.theme || 'blue';

function play(effect) {
    if (effect) celebrate(effect, { theme: theme() });
}

export function celebrateTurn(points, { darts = [], dartCount = darts.length, numeric = false,
    highlight, checkout = false, mode, miss = false } = {}) {
    if (miss) return;
    play(turnEffect({ points, darts: dartCount, mode }, { darts, numeric, highlight, checkout }));
}

export function celebrateWinner(name, { leg = false, blake = false } = {}) {
    play(blake ? turnEffect({ points: 0 }, { blake: true }) : winEffect(name, leg));
}

export function celebrateHighlight(label, value) { play(moment(label, value)); }
export function initCelebrations() {
    document.addEventListener('scorerRestored', stop);
    // Preload only once play begins, rather than competing with menu navigation.
    const screen = document.getElementById('gameScreen');
    if (!screen) return;
    const observer = new MutationObserver(() => {
        if (getComputedStyle(screen).display !== 'none') prepare(true);
        else stop();
    });
    observer.observe(screen, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    if (getComputedStyle(screen).display !== 'none') prepare(true);
}
