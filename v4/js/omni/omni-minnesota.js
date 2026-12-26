/**
 * Minnesota with the Omni: decides where each dart counts.
 *
 * A treble or double can mark its number or the Triples/Doubles row, and
 * three darts in one bed can be the Bed or three separate darts. A choice is
 * only offered when both places would really help the player.
 *
 * settings.rings: 'ask' | 'number' | 'row'
 * settings.bed:   'ask' | 'bed' | 'numbers'
 * settings.bedRule: 'ring' (same number and ring) | 'number' (same number)
 * settings.ringsOn: 'cricket' (Triples, Doubles and Bed need 15-20 or Bull) | 'any' number
 */
export const DEFAULT_SETTINGS = { rings: 'ask', bed: 'ask', bedRule: 'ring', ringsOn: 'cricket' };

const SPECIAL = ['Triples', 'Doubles', 'Bed'];
const nameOf = n => (n === 25 ? 'Bull' : String(n));

/** Unpack this turn's darts, turning a counted Bed back into its three darts. */
function unpack(pending) {
    return pending.flatMap(d => (d.omni?.darts ? d.omni.darts.map(omni => ({ omni })) : [d]));
}

function sameBed(darts, rule) {
    return darts.length === 3 && darts.every(d => d.omni?.n > 0 && d.omni.n === darts[0].omni.n &&
        (rule === 'number' || d.omni.m === darts[0].omni.m));
}

/** ctx: { targets, marks: {target: n}, opponentOpen: {target: bool}, points, thrower } */
export function buildTurn(pending, ctx, settings = DEFAULT_SETTINGS) {
    const darts = unpack(pending);
    const local = { ...ctx.marks };
    const useful = t => ctx.targets.includes(t) && (local[t] < 3 || (ctx.points && ctx.opponentOpen[t]));
    const special = (target, score) => ({
        target, multiplier: 1, thrower: ctx.thrower,
        ...(local[target] >= 3 && ctx.points && ctx.opponentOpen[target] ? { specialScore: score } : {})
    });

    const allowed = number => settings.ringsOn !== 'cricket' || ctx.targets.includes(number);
    const canBed = sameBed(darts, settings.bedRule) && allowed(nameOf(darts[0].omni.n)) && useful('Bed');
    // A closed number cannot help unless an unfinished opponent still leaves
    // it open for points. Doubles/triples may nevertheless help their row.
    // If every individual dart is useless, Bed is the sole scoring option.
    const dartsHelp = darts.some(({ omni }) => {
        if (!omni || omni.n <= 0) return false;
        const number = nameOf(omni.n);
        const row = omni.m === 3 ? 'Triples' : omni.m === 2 ? 'Doubles' : null;
        return useful(number) || (!!row && allowed(number) && useful(row));
    });
    const forcedBed = canBed && !dartsHelp;
    const bedPick = darts[0]?.omni?.bedPick;
    if (canBed && (forcedBed || (bedPick || settings.bed) === 'bed')) {
        const score = darts.reduce((sum, d) => sum + d.omni.n * d.omni.m, 0);
        return [{ ...special('Bed', score), omni: { darts: darts.map(d => d.omni), ...(forcedBed ? { forcedBed: true } : {}) } }];
    }
    const askBed = canBed && !bedPick && settings.bed === 'ask';

    return darts.map((d, i) => {
        if (!d.omni) { // tapped in by hand: leave it alone
            if (d.target in local) local[d.target] = Math.min(3, local[d.target] + (SPECIAL.includes(d.target) ? 1 : d.multiplier));
            return d;
        }
        const { n, m, pick, bedPick: keptBedPick } = d.omni;
        const number = nameOf(n);
        const row = m === 3 ? 'Triples' : m === 2 ? 'Doubles' : null;
        const numberHelps = n > 0 && useful(number);
        const rowHelps = !!row && allowed(number) && useful(row);
        const both = numberHelps && rowHelps;
        const place = both ? pick || (settings.rings === 'row' ? 'row' : 'number')
            : rowHelps ? 'row' : ctx.targets.includes(number) ? 'number' : 'miss';

        const out = place === 'row' ? special(row, n * m)
            : place === 'number' ? { target: number, multiplier: m, thrower: ctx.thrower }
                : { target: 'MISS', multiplier: 0, thrower: ctx.thrower };
        const texts = both && {
            number: describe(number, m, local[number], ctx.points && ctx.opponentOpen[number] ? (n === 25 ? 25 : n) : 0),
            row: local[row] >= 3 ? `${n * m} points on ${row}` : `1 mark on ${row}`
        };
        if (out.target !== 'MISS') local[out.target] = Math.min(3, local[out.target] + (place === 'row' ? 1 : m));

        out.omni = { n, m };
        if (pick) out.omni.pick = pick;
        if (keptBedPick) out.omni.bedPick = keptBedPick;
        if (both) {
            out.omni.place = place;
            out.omni.texts = texts;
            // The bed question comes first; answering it may settle this one.
            if (!pick && settings.rings === 'ask' && !askBed) out.omni.ask = true;
        }
        if (i === 0 && canBed) out.omni.bedOffer = askBed ? 'ask' : 'numbers';
        return out;
    });
}

function describe(name, m, before, value) {
    const marks = Math.min(m, Math.max(0, 3 - before));
    const points = (m - marks) * value;
    return [marks && `${marks} mark${marks > 1 ? 's' : ''}`, points && `${points} points`]
        .filter(Boolean).join(' + ') + ` on ${name}`;
}

export function addDart(pending, { n, m }, ctx, settings) {
    return buildTurn([...pending, { omni: { n, m } }], ctx, settings);
}

/** index is the dart in throwing order; pick is 'number' or 'row'. */
export function pickRing(pending, index, pick, ctx, settings) {
    return buildTurn(unpack(pending).map((d, i) => (i === index && d.omni ? { ...d, omni: { ...d.omni, pick } } : d)), ctx, settings);
}

export function pickBed(pending, bedPick, ctx, settings) {
    return buildTurn(unpack(pending).map((d, i) => (i === 0 ? { ...d, omni: { ...d.omni, bedPick } } : d)), ctx, settings);
}

export const needsChoice = pending => pending.some(d => d.omni?.ask || d.omni?.bedOffer === 'ask');

/** What the on-screen strip should offer: [{ label, ask, options: [{ text, on, kind, index, pick }] }] */
export function choices(pending) {
    const bed = pending[0]?.omni;
    if (bed?.forcedBed) return [];
    if (bed?.darts || bed?.bedOffer) {
        const strip = [{
            label: 'Three in a bed', ask: bed.bedOffer === 'ask',
            options: [
                { text: 'Count the Bed', on: !!bed.darts, kind: 'bed', pick: 'bed' },
                { text: 'Keep the darts', on: !bed.darts && bed.bedOffer !== 'ask', kind: 'bed', pick: 'numbers' }
            ]
        }];
        if (bed.darts || bed.bedOffer === 'ask') return strip;
        return strip.concat(ringChoices(pending));
    }
    return ringChoices(pending);
}

function ringChoices(pending) {
    return pending.flatMap((d, index) => {
        if (!d.omni?.place) return [];
        const { n, m, place, ask, texts } = d.omni;
        const ring = m === 3 ? 'Triple' : 'Double';
        return [{
            label: `Dart ${index + 1}: ${n === 25 ? 'Double Bull' : `${ring} ${n}`}`, ask: !!ask,
            options: [
                { text: texts.number, on: !ask && place === 'number', kind: 'ring', index, pick: 'number' },
                { text: texts.row, on: !ask && place === 'row', kind: 'ring', index, pick: 'row' }
            ]
        }];
    });
}
