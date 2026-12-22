/* The dartboard picture. One drawing, used everywhere: it lights the beds a
   game is played on, so the picture tells you what to throw at. */

export const WHEEL = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const C = 100;
const at = (radius, degrees) => {
    const angle = (degrees - 90) * Math.PI / 180;
    return `${(C + radius * Math.cos(angle)).toFixed(2)} ${(C + radius * Math.sin(angle)).toFixed(2)}`;
};
function bed(inner, outer, index) {
    const from = index * 18 - 9, to = from + 18;
    return `M${at(inner, from)}L${at(outer, from)}A${outer} ${outer} 0 0 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 0 0 ${at(inner, from)}Z`;
}
const BEDS = WHEEL.map((_, i) => ({
    small: bed(13, 44, i), triple: bed(44, 53, i), big: bed(53, 77, i), double: bed(77, 86, i), whole: bed(13, 86, i)
}));

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/* What each game is played on. rings: which beds light on those numbers. */
export function targetsFor(id, options = {}) {
    switch (id) {
        case 'cricket': case 'quickie': case 'cutthroat': case 'teamcricket':
            return { numbers: range(15, 20), bull: true };
        case 'hammer': case 'teamhammer': case 'doubledown':
            return { numbers: range(15, 20), bull: false };
        case 'minnesota': return { numbers: range(15, 20), bull: true, everyDouble: true, everyTriple: true };
        case 'spanish': return { numbers: range(10, 20), bull: !!options.bulls };
        case 'bullshit': return { numbers: range(1, 10), bull: !!options.bulls };
        case 'brisket': return { numbers: range(options.start || 1, (options.start || 1) + 5), bull: options.brisketBull !== false };
        case 'baseball': return { numbers: range(1, 9), bull: false };
        case 'bermuda': return { numbers: range(12, 20), bull: true };
        case 'golf': return { numbers: range(1, 18), bull: false };
        case 'shanghai': return { numbers: range(1, 7), bull: false };
        case 'robinhood': return { numbers: [], bull: true };
        case 'chaos': case 'wildcard': case 'tictactoe': return { numbers: [], bull: true, mystery: true };
        case 'sharktank': return { numbers: range(1, 20), bull: false };
        default: return { numbers: range(1, 20), bull: true };
    }
}

/* Small mark for lists: whole wedges only, so 31 of them stay cheap. */
export function boardIcon(id) {
    const t = targetsFor(id);
    return `<svg class="board-icon" viewBox="10 10 180 180" aria-hidden="true" focusable="false">` +
        WHEEL.map((n, i) => `<path d="${BEDS[i].whole}" class="${t.mystery ? 'maybe' : t.numbers.includes(n) ? (i % 2 ? 'lit alt' : 'lit') : 'off'}"/>`).join('') +
        `<circle cx="100" cy="100" r="16" class="${t.bull ? 'bull' : 'off'}"/></svg>`;
}

/* Full board. target: { numbers, bull, ring } where ring narrows the lit beds
   to 'D' or 'T'. Numbers around the wire are drawn for lit wedges only. */
export function boardSvg(target, { numbers = true, label = '' } = {}) {
    const lit = new Set(target.numbers || []);
    const wedge = (n, i) => {
        const on = lit.has(n), alt = i % 2 ? ' alt' : '';
        const single = on && !target.ring ? `lit${alt}` : target.mystery ? 'maybe' : 'off';
        const ring = kind => (on && (!target.ring || target.ring === kind)) || (kind === 'D' ? target.everyDouble : target.everyTriple)
            ? `ring${alt}` : 'off';
        return `<path d="${BEDS[i].small}" class="${single}"/><path d="${BEDS[i].triple}" class="${ring('T')}"/>` +
            `<path d="${BEDS[i].big}" class="${single}"/><path d="${BEDS[i].double}" class="${ring('D')}"/>`;
    };
    const bull = target.bull === 'inner' ? ['off', 'bull'] : target.bull ? ['bull-outer', 'bull'] : ['off', 'off'];
    const text = numbers ? WHEEL.map((n, i) => {
        const [x, y] = at(94.5, i * 18).split(' ');
        return `<text x="${x}" y="${y}" class="${lit.has(n) ? 'on' : ''}">${n}</text>`;
    }).join('') : '';
    return `<svg class="board" viewBox="0 0 200 200" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} focusable="false">` +
        `<circle cx="100" cy="100" r="100" class="surround"/>${WHEEL.map(wedge).join('')}` +
        `<circle cx="100" cy="100" r="13" class="${bull[0]}"/><circle cx="100" cy="100" r="6" class="${bull[1]}"/>${text}</svg>`;
}
