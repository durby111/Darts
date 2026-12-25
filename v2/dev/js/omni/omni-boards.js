/* The saved list of boards: [{ name, host }]. Kept on this device only. */
export const MAX_NAME = 30;

/**
 * What is wrong with a board address, or '' when it can be used.
 * ipOnly: names aren't allowed (https pages can only reach a local device by number).
 * typing: only report what more typing can't fix.
 */
export function hostProblem(host, { ipOnly = false, typing = false } = {}) {
    if (!host) return typing ? '' : "Enter the board's address.";
    const looksLikeIp = /^[\d.]+$/.test(host);
    if (!looksLikeIp) {
        if (ipOnly) return 'Use numbers and dots only, like 192.168.1.50.';
        return /^[a-zA-Z0-9.-]+$/.test(host) ? '' : 'Use letters, numbers, dots and dashes only.';
    }
    const parts = host.split('.');
    const high = parts.find(p => Number(p) > 255);
    if (high) return `${high} is too high. Each number goes from 0 to 255.`;
    if (parts.some(p => /^0\d/.test(p))) return 'Leave off extra zeros at the start of a number.';
    if (parts.length > 4 || parts.slice(0, -1).includes('')) return 'An address is four numbers with one dot between each.';
    if (parts.length < 4 || parts.includes('')) return typing ? '' : 'That address is incomplete. It needs four numbers, like 192.168.1.50.';
    const [a, b] = parts.map(Number);
    if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return '';
    return "That isn't a home network address. They start with 192.168, 10, or 172.16 to 172.31.";
}

/** Reads a saved list. `lastHost` seeds it for devices that connected before there was a list. */
export function readBoards(text, lastHost) {
    let saved = null;
    try { saved = JSON.parse(text); } catch { /* unreadable: start again */ }
    if (!Array.isArray(saved)) return lastHost ? saveBoard([], { host: lastHost }) : [];
    return saved.filter(b => b && typeof b.host === 'string' && b.host && typeof b.name === 'string')
        .map(({ name, host }) => ({ name, host }));
}

function freeName(boards) {
    let n = 1;
    while (boards.some(b => b.name === `Board ${n}`)) n++;
    return `Board ${n}`;
}

/** Adds a board, or updates the one at `oldHost` (or the same address). */
export function saveBoard(boards, { name = '', host }, oldHost = host) {
    const label = name.trim().slice(0, MAX_NAME);
    const current = boards.find(b => b.host === oldHost) || boards.find(b => b.host === host);
    const next = { name: label || current?.name || freeName(boards), host };
    if (!current) return [...boards, next];
    return boards.filter(b => b === current || b.host !== host).map(b => b === current ? next : b);
}

export const removeBoard = (boards, host) => boards.filter(b => b.host !== host);
