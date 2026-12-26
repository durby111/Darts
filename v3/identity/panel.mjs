// The "Players and stats" dialog. Shared by V2, V3 and V4, so it brings its own
// plain styling and adds one button to the existing account dialog.
import { averages, lifetime, unpackHeat } from './ledger.mjs';

const CSS = `
#blakePlayers{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:18px;border:1px solid #5b6b67;border-radius:14px;background:#141a19;color:#eef4f1;font:16px/1.45 system-ui,sans-serif}
#blakePlayers::backdrop{background:rgb(0 0 0/.65)}
#blakePlayers h2{margin:0 0 4px;font-size:22px}#blakePlayers h3{margin:18px 0 6px;font-size:16px}#blakePlayers p{margin:4px 0}
#blakePlayers button,#blakePlayersBar button{min-height:44px;padding:8px 14px;border:1px solid #5b6b67;border-radius:10px;background:#24302d;color:inherit;font:inherit;cursor:pointer}
#blakePlayers button.main,#blakePlayersBar button.main{background:#1f7a35;border-color:#55d66b;color:#fff;font-weight:700}
#blakePlayers button:disabled{opacity:.5;cursor:default}
#blakePlayers :is(button,input):focus-visible{outline:3px solid #9fd8ff;outline-offset:2px}
#blakePlayers label{display:block;margin-top:8px}#blakePlayers input{box-sizing:border-box;width:100%;min-height:48px;padding:8px 10px;border:1px solid #5b6b67;border-radius:10px;background:#0d1211;color:inherit;font:inherit}
#blakePlayers .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0;border-top:1px solid #2c3936}
#blakePlayers .row>div:first-child{flex:1 1 160px;min-width:0;overflow-wrap:anywhere}
#blakePlayers small{display:block;font:14px/1.4 system-ui,sans-serif;letter-spacing:0;text-transform:none;color:#b7c6c1}#blakePlayers .bad{color:#ffa8a0;font-weight:700}
#blakePlayers .sure{flex-basis:100%;padding:10px;border:1px solid #55d66b;border-radius:10px}
#blakePlayers .sure div{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
#blakePlayers dl{display:grid;grid-template-columns:1fr auto;gap:4px 12px;margin:0}#blakePlayers dd{margin:0;font-weight:700;text-align:right}
#blakePlayers svg{display:block;width:min(260px,100%);margin:8px auto}
#blakePlayersBar{position:fixed;z-index:9000;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:8px;align-items:center;box-sizing:border-box;width:max-content;max-width:calc(100vw - 16px);padding:8px 12px;border:1px solid #55d66b;border-radius:12px;background:#141a19;color:#eef4f1;font:15px/1.4 system-ui,sans-serif}
#blakePlayersBar[hidden]{display:none}`;

const GAMES = { 121: '121', chicago: 'Chicago', cricket: 'Cricket' };
const OUTCOMES = { win: 'Won', loss: 'Lost', tie: 'Tied', complete: 'Finished', unknown: 'Finished' };
const number = (value, places = 1) => value == null ? '–' : value.toFixed(places);

export function mountPanel({ players, sessions, config, doc = document }) {
    // Text always goes in as text, so a name can never become markup.
    const el = (tag, props = {}, ...children) => {
        const node = Object.assign(doc.createElement(tag), props);
        node.append(...children.filter(child => child != null && child !== false));
        return node;
    };
    const button = (text, action, className = '') => {
        const node = el('button', { type: 'button', textContent: text, className });
        node.addEventListener('click', () => run(action, node));
        return node;
    };

    doc.head.append(el('style', { textContent: CSS }));
    const status = el('p', { id: 'blakePlayersStatus' });
    status.setAttribute('role', 'status');
    const body = el('div');
    const dialog = el('dialog', { id: 'blakePlayers' }, el('h2', { id: 'blakePlayersTitle', textContent: 'Players and stats' }), status, body);
    dialog.setAttribute('aria-labelledby', 'blakePlayersTitle');
    dialog.addEventListener('keydown', event => event.stopPropagation());   // keep typing away from score shortcuts
    dialog.addEventListener('close', () => { asking = null; view = 'main'; body.replaceChildren(); say(''); });
    const bar = el('div', { id: 'blakePlayersBar', hidden: true });
    bar.setAttribute('role', 'status');
    doc.body.append(dialog, bar);

    let asking = null, view = 'main', creating = false, barTimer;
    const say = (text, bad = false) => { status.textContent = text; status.className = bad ? 'bad' : ''; };
    async function run(action, node) {
        if (node) node.disabled = true;
        try { await action(); }
        catch (error) { say(error?.message || 'That did not work. Try again.', true); }
        finally { if (node) node.disabled = false; }
    }

    function signInForm() {
        const email = el('input', { type: 'email', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, required: true, id: 'blakePlayerEmail' });
        const password = el('input', { type: 'password', autocomplete: creating ? 'new-password' : 'off', required: true, id: 'blakePlayerPassword' });
        const submit = el('button', { type: 'submit', className: 'main', textContent: creating ? 'Create account' : 'Sign in player' });
        const form = el('form', { noValidate: true },
            el('h3', { textContent: creating ? 'New account' : 'Add a player' }),
            el('small', { textContent: 'Each player signs in for themselves. You stay signed in until you sign out or this page closes.' }),
            el('label', { htmlFor: email.id, textContent: 'Email' }), email,
            el('label', { htmlFor: password.id, textContent: 'Password' }), password,
            el('div', { className: 'row' }, submit, config.selfServiceSignup === true &&
                button(creating ? 'I have an account' : 'Create an account', () => { creating = !creating; draw(); })));
        form.addEventListener('submit', event => {
            event.preventDefault();
            const secret = password.value;
            password.value = '';
            if (!email.value.trim() || !secret) { say('Enter an email and password.', true); return; }
            say(creating ? 'Creating the account…' : 'Signing in…');
            run(async () => {
                if (creating) {
                    await sessions.signUp(email.value, secret);
                    creating = false;
                    draw();
                    say('If that address is new, a confirmation email is on its way. Open the link in it, then sign in here.');
                    return;
                }
                const person = await sessions.signIn(email.value, secret);
                const report = await players.flush(person.uid);
                draw();
                say(person.label + ' is signed in.' + (report.saved ? ` ${report.saved} waiting result${report.saved === 1 ? '' : 's'} saved.` : ''));
            }, submit);
        });
        return form;
    }

    function seatRow(seat, blocked, people, linked) {
        const place = seat.team ? `${seat.team} · thrower ${seat.member + 1}` : `Side ${seat.side + 1}`;
        const signedIn = seat.link && people.some(p => p.uid === seat.link.uid);
        const state = seat.bot ? 'Bot' : !seat.link ? 'Guest · nothing is saved to an account'
            : signedIn ? `Saves to ${seat.link.label}` : `Saves to ${seat.link.label} after ${seat.link.label} signs in again`;
        const row = el('div', { className: 'row' }, el('div', {}, el('b', { textContent: seat.name }), el('small', { textContent: place + ' · ' + state })));
        row.dataset.seat = seat.seatId;
        if (seat.bot || blocked) return row;
        if (asking?.seatId === seat.seatId) {
            const who = asking;
            row.append(el('div', { className: 'sure' },
                el('p', { textContent: `Is ${who.label} throwing as “${seat.name}” (${place})?` }),
                el('small', { textContent: `This game, ${seat.visits ? `including the ${seat.visits} turn${seat.visits === 1 ? '' : 's'} already thrown, ` : ''}will be saved to ${who.label}’s own history. Only ${who.label} can read it.` }),
                el('div', {}, button(`Yes, link ${who.label}`, async () => {
                    say('Linking…');
                    await players.link(who.uid, seat.seatId);
                    asking = null; draw();
                    say(`${who.label} is linked to “${seat.name}”.`);
                }, 'main'), button('Cancel', () => { asking = null; draw(); }))));
        } else if (seat.link) {
            if (signedIn) row.append(button('Make guest', async () => { await players.unlink(seat.seatId); draw(); say(`“${seat.name}” is a guest again.`); }));
        } else for (const person of people.filter(p => !linked.has(p.uid))) {
            row.append(button('Link ' + person.label, () => { asking = { ...person, seatId: seat.seatId }; draw(); dialog.querySelector('.sure button')?.focus(); }));
        }
        return row;
    }

    function drawMain() {
        const people = sessions.list(), table = players.seats(), waiting = players.waiting();
        const linked = new Set(table?.seats.map(s => s.link?.uid).filter(Boolean));
        body.replaceChildren(
            el('h3', { textContent: 'Signed in on this device' }),
            ...(people.length ? people.map(person => el('div', { className: 'row' }, el('div', {}, el('b', { textContent: person.label })),
                button('History', () => openHistory(person)),
                button('Sign out', async () => { await sessions.signOut(person.uid); draw(); say(person.label + ' is signed out.'); })))
                : [el('p', { textContent: 'Nobody yet. Everyone can keep playing as a guest.' })]),
            ...(table ? [el('h3', { textContent: 'This game' }), table.blocked ? el('p', { textContent: table.blocked }) : null,
                ...table.seats.map(seat => seatRow(seat, table.blocked, people, linked))].filter(Boolean) : []),
            ...(waiting.length ? [el('h3', { textContent: 'Waiting to be saved' }), ...waiting.map(item => el('div', { className: 'row' },
                el('div', {}, el('b', { textContent: item.label }), el('small', { textContent: `${GAMES[item.result.game] || item.result.game} · ` +
                    (item.refused || (people.some(p => p.uid === item.uid) ? 'Will save when the internet is back' : `${item.label} must sign in`)) })),
                item.refused ? button('Remove', () => { players.discard(item.uid, item.result.matchId, item.result.revision); draw(); })
                    : people.some(p => p.uid === item.uid) ? button('Try now', async () => {
                        const report = await players.flush(item.uid); draw();
                        say(report.saved ? 'Saved.' : 'Not saved yet. The result is kept on this device.', !report.saved);
                    }) : null))] : []),
            signInForm(),
            el('div', { className: 'row' }, button('Close', () => dialog.close())));
    }

    function heatMap(text) {
        const heat = unpackHeat(text);
        if (!heat?.mapped) return null;
        const NS = 'http://www.w3.org/2000/svg';
        const shape = (tag, attributes) => {
            const node = doc.createElementNS(NS, tag);
            for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
            return node;
        };
        const svg = shape('svg', { viewBox: '-228 -228 456 456', role: 'img', 'aria-label': `Dart map, ${heat.mapped} located darts` });
        for (const r of [225.5, 170, 162, 107.4, 99.4, 15.9]) svg.append(shape('circle', { r, fill: r > 200 ? '#0d1211' : 'none', stroke: '#697a77' }));
        const most = Math.max(...Object.values(heat.cells));
        for (const [key, n] of Object.entries(heat.cells)) {
            const [x, y] = key.split(',').map(v => v * 10);
            svg.append(shape('circle', { cx: x, cy: y, r: 7, fill: '#ff9e28', 'fill-opacity': .3 + .7 * n / most }));
        }
        return svg;
    }

    async function openHistory(person) {
        const cloud = sessions.cloud(person.uid);
        if (!cloud) { draw(); say('Sign in again to see history.', true); return; }
        say('Loading…');
        const all = [];
        let next = null;
        do {
            const page = await cloud.history(next);
            all.push(...page.results);
            next = page.next;
        } while (next && all.length < 1000);
        // The person may have signed out while this was loading.
        if (!sessions.cloud(person.uid)) { draw(); say('Signed out.'); return; }
        view = 'history';
        say('');
        const games = all.filter(result => result.state === 'complete'), life = lifetime(games);
        const line = (name, value) => [el('dt', { textContent: name }), el('dd', { textContent: String(value) })];
        body.replaceChildren(el('h3', { textContent: person.label + '’s history' }),
            el('dl', {}, ...line('Games', life.games), ...line('Won / lost', `${life.wins} / ${life.losses}`),
                ...line('3-dart average', number(life.threeDart)), ...line('Highest checkout', life.highCheckout || '–'),
                ...line('Checkouts', life.checkouts), ...line('180s', life.max180s), ...line('Marks per round', number(life.marksPerRound, 2))),
            ...(next ? [el('small', { textContent: 'Totals cover the latest 1,000 games.' })] : []),
            ...games.slice(0, 50).map(result => {
                const average = averages(result.stats);
                const facts = [OUTCOMES[result.outcome], result.mode === 'coop' && `team checkouts ${result.legsWon}`,
                    average.threeDart != null && `average ${number(average.threeDart)}`, result.stats.highCheckout && `best checkout ${result.stats.highCheckout}`,
                    average.marksPerRound != null && `${number(average.marksPerRound, 2)} marks per round`,
                    result.stats.assumedFinishes && 'finish counted as 3 darts'].filter(Boolean).join(' · ');
                return el('div', { className: 'row' }, el('div', {},
                    el('b', { textContent: `${GAMES[result.game] || result.game}${result.mode === 'coop' ? ' co-op' : ''} · ${new Date(result.playedAt).toLocaleDateString()}` }),
                    el('small', { textContent: `${facts} · ${result.build.toUpperCase()} · ${{ omni: 'Omni', manual: 'Entered by hand', mixed: 'Omni and by hand' }[result.source]}` }), heatMap(result.heat)));
            }),
            el('div', { className: 'row' }, button('Back', () => { view = 'main'; draw(); }), button('Close', () => dialog.close())));
    }

    function draw() { if (dialog.open && view === 'main') drawMain(); }

    function open() {
        doc.getElementById('blakeAccountPanel')?.close();
        bar.hidden = true;
        if (!dialog.open) dialog.showModal();
        view = 'main';
        say('');
        drawMain();
    }

    // The account dialog is built by the Omni module, which may still be loading.
    function attach(tries = 40) {
        const close = doc.getElementById('omniSignInClose');
        if (!close) { if (tries) setTimeout(attach, 250, tries - 1); return; }
        if (doc.getElementById('blakePlayersOpen')) return;
        const entry = el('button', { type: 'button', id: 'blakePlayersOpen', textContent: 'Players and stats' });
        entry.addEventListener('click', open);
        close.before(entry);
    }
    attach();

    return {
        open,
        refresh(failure) {
            // Do not redraw under someone who is typing a password.
            if (!dialog.contains(doc.activeElement) || doc.activeElement?.tagName !== 'INPUT') draw();
            if (failure) { open(); say(failure.message, true); }
        },
        /** New game: remind signed-in players that each game needs its own link. */
        offer() {
            const table = players.seats(), people = sessions.list();
            const linked = new Set(table?.seats.map(s => s.link?.uid).filter(Boolean));
            const free = people.filter(person => !linked.has(person.uid));
            clearTimeout(barTimer);
            bar.hidden = !table || !!table.blocked || !free.length || dialog.open;
            if (bar.hidden) return;
            bar.replaceChildren(el('span', { textContent: `${free.map(p => p.label).join(' and ')}: save this game?` }),
                button('Choose seats', open, 'main'), button('Not now', () => { bar.hidden = true; }));
            barTimer = setTimeout(() => { bar.hidden = true; }, 15000);
        }
    };
}
