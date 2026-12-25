/* Quiet dart sounds, made in the browser so there are no files to load. */

// Each tone: wave, start and end pitch (Hz), delay and length (seconds), volume, brightness (Hz).
// In every style a hit is bright or rising and a miss falls, so the two can't be mixed up.
export const SOUND_STYLES = [
    { id: 'chime', name: 'Chime', note: 'Light and friendly',
        hit: [['triangle', 659, 659, 0, 0.14, 0.14, 3000], ['triangle', 988, 988, 0.075, 0.24, 0.13, 3000]],
        miss: [['sawtooth', 311, 185, 0, 0.36, 0.13, 750]] },
    { id: 'thud', name: 'Thud', note: 'Like a dart hitting the board',
        hit: [['triangle', 330, 120, 0, 0.13, 0.34, 1400], ['square', 1900, 900, 0, 0.03, 0.05, 4000]],
        miss: [['triangle', 170, 80, 0, 0.3, 0.3, 500], ['triangle', 150, 75, 0.16, 0.26, 0.2, 500]] },
    { id: 'bell', name: 'Bell', note: 'A clear ding',
        hit: [['sine', 1175, 1175, 0, 0.6, 0.13, 6000], ['sine', 2350, 2350, 0, 0.3, 0.04, 6000]],
        miss: [['sine', 440, 440, 0, 0.22, 0.14, 2000], ['sine', 330, 330, 0.18, 0.4, 0.14, 2000]] },
    { id: 'arcade', name: 'Arcade', note: 'Quick video game beeps',
        hit: [['square', 523, 523, 0, 0.07, 0.07, 3500], ['square', 784, 784, 0.06, 0.07, 0.07, 3500], ['square', 1047, 1047, 0.12, 0.13, 0.07, 3500]],
        miss: [['square', 330, 330, 0, 0.12, 0.07, 1800], ['square', 220, 165, 0.12, 0.24, 0.07, 1800]] },
    { id: 'pop', name: 'Pop', note: 'Short and soft',
        hit: [['sine', 420, 1100, 0, 0.09, 0.22, 4000]],
        miss: [['sine', 480, 170, 0, 0.22, 0.2, 2000]] }
];

/** Schedules one sound, 'hit' or 'miss', in the chosen style. */
export function playSound(ctx, kind, style = 'chime', at = ctx.currentTime) {
    const { [kind === 'hit' ? 'hit' : 'miss']: tones } = SOUND_STYLES.find(s => s.id === style) || SOUND_STYLES[0];
    for (const [type, from, to, delay, length, volume, cutoff] of tones) {
        const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), start = at + delay;
        osc.type = type;
        osc.frequency.setValueAtTime(from, start);
        if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + length);
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.012, length / 4));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
        osc.connect(filter).connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + length + 0.02);
    }
}

export function createSounds({ on = true, style = 'chime', Context = globalThis.AudioContext } = {}) {
    let ctx = null;
    const known = id => SOUND_STYLES.some(s => s.id === id) ? id : 'chime';
    style = known(style);
    return {
        get on() { return on; },
        set on(value) { on = value; },
        get style() { return style; },
        set style(id) { style = known(id); },
        /** Browsers keep sound off until the page is tapped, so call this from taps. */
        unlock() {
            if (!on || !Context) return;
            try {
                ctx ||= new Context();
                if (ctx.state !== 'running') ctx.resume().catch(() => {});
            } catch { ctx = null; }
        },
        /** Never throws and never plays late: sound must not get in the way of scoring. */
        play(kind) {
            if (!on || ctx?.state !== 'running') return false;
            try { playSound(ctx, kind, style); return true; } catch { return false; }
        }
    };
}
