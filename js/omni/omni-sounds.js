/* Quiet dart sounds, made in the browser so there are no files to load. */

/** Schedules one sound: 'hit' steps up, 'miss' slides down. */
export function playSound(ctx, kind, at = ctx.currentTime) {
    const tone = (type, from, to, start, length, volume, cutoff) => {
        const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, start);
        if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + length);
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
        osc.connect(filter).connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + length + 0.02);
    };
    if (kind === 'hit') {
        tone('triangle', 659, 659, at, 0.14, 0.14, 3000);
        tone('triangle', 988, 988, at + 0.075, 0.24, 0.13, 3000);
    } else {
        tone('sawtooth', 311, 185, at, 0.36, 0.13, 750);
    }
}

export function createSounds({ on = true, Context = globalThis.AudioContext } = {}) {
    let ctx = null;
    return {
        get on() { return on; },
        set on(value) { on = value; },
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
            try { playSound(ctx, kind); return true; } catch { return false; }
        }
    };
}
