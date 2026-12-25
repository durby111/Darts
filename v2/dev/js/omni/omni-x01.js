/**
 * Plays one turn of detected darts under the rules a turn total can't see:
 * double in, double out, busts and exact finishes. Pure; no game state.
 * darts: [{ n, m }] (n 0 = miss, 25 = bull). `values` is what each dart scored.
 */
export function playX01Darts(darts, { mode, score, target = 301, doubleOut = false, needsDoubleIn = false }) {
    const values = [];
    let total = 0;
    let isIn = !needsDoubleIn;
    let won = false;
    let bust = false;
    let over = false;

    for (const { n, m } of darts) {
        if (over) break;
        let value = n * m;
        if (mode === 'sharktank' && n === 25) value = 0;
        if (!isIn) {
            if (n && m === 2) isIn = true;
            else value = 0;
        }
        values.push(value);
        total += value;

        if (mode === 'x01') {
            const left = score - total;
            if (left < 0 || (doubleOut && (left === 1 || (left === 0 && m !== 2)))) bust = true;
            else if (left === 0) won = true;
        } else if (mode === 'gotcha') {
            if (score + total === target) won = true;
            else if (score + total > target) over = true; // V1 takes the overshoot off
        }
        over = over || won || bust;
    }
    return { values, total, won, bust, over };
}
