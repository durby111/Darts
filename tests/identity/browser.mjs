// V2, V3 and V4 in Chromium against the local emulators, with simulated Omni throws.
// The test server opens the release gate by swapping identity/config.mjs, and adds
// the emulators to the page's allowed connections, exactly where a real activation
// would. Everything that is not this computer is blocked, so no live service is used.
// Optional: SHOTS=folder saves screenshots, ONLY=/v4/ runs one version.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { startEmulators, reporter, ROOT, sdkFile } from './emulators.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const { check, end } = reporter('V2, V3 and V4 in the browser');
const lab = await startEmulators();
const PASS = 'synthetic-only-1', TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
let gateOpen = true;
const server = createServer((req, res) => {
    let file = join(ROOT, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    let body = readFileSync(file);
    if (gateOpen && file.endsWith('identity/config.mjs')) body = String(body).replace(/Object\.freeze\(\{[\s\S]*?\n\}\)/, JSON.stringify(lab.config));
    if (gateOpen && file.endsWith('.html')) body = String(body).replace("connect-src 'self'", `connect-src 'self' ${lab.authUrl} http://127.0.0.1:${lab.storePort}`);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

async function tablet(path) {
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, serviceWorkers: 'block' });
    const outside = [], errors = [];
    let offline = false;
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === '127.0.0.1') return offline && url.origin !== base ? route.abort('internetdisconnected') : route.continue();
        outside.push(url.href);
        if (url.href.startsWith('https://www.gstatic.com/firebasejs/10.13.2/')) {
            return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(sdkFile(url.pathname.split('/').at(-1))) });
        }
        return route.abort();
    });
    const page = await context.newPage(), v3 = path === '/v3/';
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(base + path);
    await page.locator('#startupNotice').waitFor({ state: 'hidden' });
    const t = {
        page, path, v3, context, outside, errors, setOffline(value) { offline = value; },
        async setup(game, names, options = {}) {
            if (v3) {
                await page.locator(`[data-do="setup:${game}"]`).first().click();
                for (const [key, value] of Object.entries(options.v3 || {})) await page.locator(`[data-field="${key}"]`).selectOption(value);
                for (const [i, name] of names.entries()) { const field = page.locator(`[data-field="name.p.${i}"]`); await field.fill(name); await field.press('Tab'); }
                await page.locator('[data-do="start"]').click();
            } else {
                const set = (selector, value) => page.locator(selector).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
                await set('#gameType', game);
                for (const [selector, value] of Object.entries(options.v24 || {})) await set(selector, value);
                await set('#numPlayers', String(names.length));
                for (const [i, name] of names.entries()) await page.locator(`#player${i + 1}`).fill(name);
                await page.locator('#startGameBtn').click();
            }
        },
        omni: data => page.evaluate(async data => (await import([...document.scripts].find(s => s.src.includes('/omni/omni-board.js')).src)).handleMessage(data), data),
        async visit(darts) {
            for (const [i, [n, m]] of darts.entries()) await t.omni({ responseType: 'throw', dartIndex: i, fieldHit: n, multiplier: m, coordinate_rho: 55 + i * 11, coordinate_theta: .5 + n / 9 });
            const done = await t.omni({ responseType: 'playerchange' });
            await page.waitForTimeout(1650);
            return done;
        },
        async type(score) {
            for (const digit of String(score)) await page.locator(v3 ? `[data-do="key:${digit}"]` : `[data-digit="${digit}"]:visible`).first().click();
            await page.locator(v3 ? '[data-do="enter"]' : '#x01EnterBtn').click();
            await page.waitForTimeout(1650);
        },
        async panel() {
            if (await page.locator('#blakePlayers').isVisible()) return;
            await page.locator('.blake-account-chip:visible').first().click();
            await page.locator('#blakePlayersOpen').click();
        },
        async signIn(email) {
            await t.panel();
            await page.locator('#blakePlayerEmail').fill(email);
            await page.locator('#blakePlayerPassword').fill(PASS);
            await page.getByRole('button', { name: 'Sign in player' }).click();
            await page.locator('#blakePlayersStatus').filter({ hasText: 'is signed in' }).waitFor();
        },
        async link(row, label) {
            await t.panel();
            await page.locator('#blakePlayers [data-seat]').nth(row).getByRole('button', { name: 'Link ' + label }).click();
            await page.getByRole('button', { name: `Yes, link ${label}` }).click();
            await page.locator('#blakePlayersStatus').filter({ hasText: 'is linked to' }).waitFor();
        },
        close: () => page.locator('#blakePlayers').getByRole('button', { name: 'Close' }).click(),
        undo: () => page.locator(v3 ? '[data-do="undo"]:visible' : '#winnerCancelBtn').first().click(),
        async matchId() {
            return page.evaluate(async v3 => {
                if (v3) return (await import('./omni/omni-bridge.js')).scorer.session().identity.matchId;
                return (await import('./js/state.js')).game.identity.matchId;
            }, v3);
        },
        waiting: () => page.evaluate(() => JSON.parse(localStorage.getItem('blakeout_player_outbox') || '[]')),
        shot: name => process.env.SHOTS && page.screenshot({ path: join(process.env.SHOTS, path.replaceAll('/', '') + '-' + name + '.png') }),
        async done() {
            assert.deepEqual(errors, []);
            assert.deepEqual([...new Set(outside.filter(url => !/gstatic\.com\/firebasejs|fonts\./.test(url)))], [], 'nothing left this computer');
            await context.close();
        }
    };
    return t;
}

const plain = f => f && Object.fromEntries(Object.entries(f).map(([k, v]) => [k, 'mapValue' in v ? plain(v.mapValue.fields) : 'integerValue' in v ? Number(v.integerValue) : v.stringValue ?? v.timestampValue]));
/** Wait until the server holds this player's result in the wanted state. */
async function stored(uid, matchId, wanted = r => r) {
    let last;
    for (let i = 0; i < 60; i++) {
        last = plain((await lab.stored(`blakeoutPlayerHistory/${uid}/results/${matchId}`))?.fields);
        if (last && wanted(last)) return last;
        await new Promise(r => setTimeout(r, 100));
    }
    assert.fail('Result not stored as expected: ' + JSON.stringify(last));
}
const T = n => [n, 3], MISS = [0, 1];

async function version(path) {
    const v = path.replaceAll('/', '').slice(0, 2), mail = name => `${name}.${v}@example.test`;
    const mike = await lab.person(mail('mike'), PASS, { displayName: 'Mike' }), blake = await lab.person(mail('blake'), PASS, { displayName: 'Blake' });

    await check(`${path} co-op 121 by Omni: one countdown, two personal records`, async () => {
        const t = await tablet(path);
        await t.setup('121', ['Mike', 'Blake'], { v3: { game121Mode: 'coop', darts: '9' }, v24: { '#game121Mode': 'coop', '#dartsPerLeg': '9' } });
        await t.signIn(mail('mike')); await t.signIn(mail('blake'));
        assert.equal(await t.page.locator('#blakePlayers [data-seat]').count(), 2);
        await t.link(0, 'Mike'); await t.link(1, 'Blake');
        await t.shot('linked');
        await t.close();
        assert.equal(await t.visit([[20, 3], MISS, MISS]), 'committed');
        await t.visit([[15, 3], [8, 2]]);                 // Blake takes out 61
        const id = await t.matchId();
        if (t.v3) { await t.page.locator('[data-do="pause"]').click(); await t.page.getByText('Finish or discard challenge', { exact: true }).click(); await t.page.locator('[data-do="end121"]').click(); }
        else { await t.page.locator('#menuBtn').click(); await t.page.locator('#gameMenuEnd121Btn').click(); if (path === '/v2/dev/') await t.page.getByRole('button', { name: 'End & Show Stats' }).click(); }
        const a = await stored(mike, id), b = await stored(blake, id);
        for (const r of [a, b]) { assert.equal(r.mode, 'coop'); assert.equal(r.outcome, 'complete'); assert.equal(r.legsWon, 1); assert.equal(r.legsPlayed, 1); assert.equal(r.source, 'omni'); assert.equal(r.build, v); }
        assert.equal(a.stats.x01Points, 60); assert.equal(a.stats.checkouts, 0); assert.equal(a.stats.highCheckout, 0);
        assert.equal(b.stats.x01Points, 61); assert.equal(b.stats.checkouts, 1); assert.equal(b.stats.highCheckout, 61); assert.equal(b.stats.x01Darts, 2);
        // The averages shown on the board and the ones saved to each history must agree.
        const board = await t.page.evaluate(async v3 => (v3 ? (await import('./omni/omni-bridge.js')).scorer.game() : (await import('./js/state.js')).game).game121.memberVisitStats.members, t.v3);
        assert.deepEqual(board.map(m => [m.points, m.darts]), [a, b].map(r => [r.stats.x01Points, r.stats.x01Darts]));
        assert.match(a.heat, /^\d+,3,/); assert.match(b.heat, /^2,2,/); assert.notEqual(a.heat, b.heat);
        await t.done();
    });

    await check(`${path} by hand: guest, reload, signed-out owner, undo and finish again`, async () => {
        const t = await tablet(path), names = t.v3 ? ['Mike', 'Guest'] : ['Mike', 'Mike'];   // V3 itself refuses duplicate names
        await t.setup('301', names, { v3: { finish: 'open' }, v24: { '#finishType': 'open' } });
        await t.signIn(mail('mike')); await t.link(0, 'Mike'); await t.close();
        await t.type(180); await t.type(45);
        const id = await t.matchId();
        const saved = await t.page.evaluate(() => JSON.stringify(localStorage));
        assert.ok(!/example\.test|synthetic-only|eyJhbGci/.test(saved), 'no email, password or token saved');
        await t.page.reload();
        if (!t.v3) await t.page.locator('#resumeGameBtn').first().click();
        await t.page.waitForTimeout(600);
        assert.equal(await t.matchId(), id);
        await t.type(121);                                // Mike finishes while signed out
        assert.equal((await t.waiting()).length, 1);
        assert.equal(await lab.stored(`blakeoutPlayerHistory/${mike}/results/${id}`), null);
        await t.undo(); await t.page.waitForTimeout(1650);
        assert.equal((await t.waiting())[0].result.state, 'void');
        // V3 and V4 put the undone entry back in the input, ready to correct.
        const draft = t.v3 ? await t.page.evaluate(async () => (await import('./omni/omni-bridge.js')).scorer.game().input) : await t.page.locator('#inputDisplay').innerText();
        await t.type(draft === '121' ? '' : 121);
        assert.deepEqual((await t.waiting()).map(w => w.result.state), ['complete']);
        if (t.v3) await t.panel(); else { await t.page.locator('#winnerModal').evaluate(el => { el.style.display = 'none'; }); await t.panel(); }
        await t.shot('waiting');
        await t.signIn(mail('blake'));                    // someone else cannot release it
        assert.equal((await t.waiting()).length, 1);
        await t.signIn(mail('mike'));
        assert.deepEqual(await t.waiting(), []);
        const r = await stored(mike, id);
        assert.deepEqual([r.state, r.outcome, r.revision, r.source], ['complete', 'win', 3, 'manual']);
        assert.equal(r.stats.x01Points, 301); assert.equal(r.stats.highVisit, 180); assert.equal(r.stats.highCheckout, 121); assert.equal(r.stats.visits, 2);
        assert.equal((await t.waiting()).length, 0);
        await t.panel();
        await t.page.locator('#blakePlayers .row').filter({ hasText: 'Mike' }).getByRole('button', { name: 'History' }).first().click();
        await t.page.getByText('Mike’s history').waitFor();
        assert.match(await t.page.locator('#blakePlayers dl').innerText(), /Games\s*2[\s\S]*Highest checkout\s*121/);
        await t.shot('history');
        await t.page.getByRole('button', { name: 'Back' }).click();
        await t.page.locator('#blakePlayers .row').filter({ hasText: 'Mike' }).getByRole('button', { name: 'Sign out' }).first().click();
        await t.page.locator('#blakePlayersStatus').filter({ hasText: 'is signed out' }).waitFor();
        assert.equal(await t.page.locator('#blakePlayers').getByRole('button', { name: 'History' }).count(), 1);
        await t.done();
    });

    await check(`${path} Cricket by Omni, internet lost before the finish`, async () => {
        const t = await tablet(path);
        await t.setup('cricket', ['Mike', 'Blake']);
        await t.signIn(mail('mike')); await t.signIn(mail('blake'));
        await t.link(1, 'Mike'); await t.link(0, 'Blake');   // Mike chose the seat named Blake: the tap decides, not the name
        await t.close();
        const id = await t.matchId();
        await t.visit([T(20), T(19), T(18)]); await t.visit([MISS, MISS, MISS]); await t.visit([T(17), T(16), T(15)]); await t.visit([[20, 1], MISS, MISS]);
        t.setOffline(true);
        await t.visit([[25, 2], [25, 1]]);
        assert.equal((await t.waiting()).length, 2);
        t.setOffline(false);
        await t.page.evaluate(() => dispatchEvent(new Event('online')));
        const winner = await stored(blake, id), loser = await stored(mike, id);
        assert.equal(winner.outcome, 'win'); assert.equal(winner.stats.marks, 21); assert.equal(winner.stats.highMarks, 9); assert.equal(winner.stats.x01Points, 0); assert.equal(winner.source, 'omni');
        assert.equal(loser.outcome, 'loss'); assert.equal(loser.stats.marks, 1);
        await t.done();
    });
}

async function gateShut(path) {
    await check(`${path} gate shut: no sign-in code, no button, no identity in the saved game`, async () => {
        const t = await tablet(path);
        const seen = []; t.page.on('request', r => seen.push(r.url()));
        await t.setup('301', ['Mike', 'Blake'], { v3: { finish: 'open' } });
        await t.type(60);
        await t.page.locator('.blake-account-chip:visible').first().click();
        assert.equal(await t.page.locator('#blakePlayersOpen').count(), 0);
        assert.ok(!seen.some(url => /identity-scorer|identity\/(start|sessions|cloud|panel)|firestore-lite/.test(url)));
        assert.ok(!/matchId|seatId/.test(await t.page.evaluate(() => JSON.stringify(localStorage))));
        await t.done();
    });
}

const paths = process.env.ONLY ? [process.env.ONLY] : ['/v2/dev/', '/v3/', '/v4/'];
await Promise.all(paths.map(version));
gateOpen = false;
await Promise.all(paths.map(gateShut));
await browser.close(); server.close(); await lab.stop();
end();
setTimeout(() => process.exit(), 500).unref();
