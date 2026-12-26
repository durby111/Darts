// Offline copy of this version only. It never touches V1, V2 or V3's caches.
const CACHE = 'blakeout-next-release-a0284bdb6e2c4608';
const ASSETS = [
    './js/app.js?v=a0284bdb6e2c4608',
    './release-check.js?v=a0284bdb6e2c4608',
    './js/omni/omni-access.js',
    './js/omni/omni-board.js',
    './js/omni/omni-boards.js',
    './js/omni/omni-find.js',
    './js/omni/omni-minnesota.js',
    './js/omni/omni-cricket-sound.js',
    './js/omni/omni-cork.js',
    './js/omni/omni-protocol.js',
    './js/omni/omni-sounds.js',
    './js/omni/omni-visits.js',
    './js/omni/omni-x01.js',
    './js/omni/socket.io.esm.min.js',
    './css/omni.css',
    './',
    './assets/archivo.woff2',
    './assets/icon-192.png',
    './assets/icon-512.png',
    './css/app.css',
    './css/game.css',
    './css/tokens.css',
    './css/tournaments.css',
    './index.html',
    './js/app.js',
    './js/baseball.js',
    './js/bermuda.js',
    './js/board.js',
    './js/botblake-engine.js',
    './js/botblake.js',
    './js/brackets/diagram.js',
    './js/brackets/engine.js',
    './js/brackets/labels.js',
    './js/brackets/page.js',
    './js/brackets/scorer-status.js',
    './js/brackets/viewport.js',
    './js/brackets/zoom-steps.js',
    './js/build-context.js',
    './js/chicago.js',
    './js/confirm-action.js',
    './js/confirm-dialog.js',
    './js/cricket.js',
    './js/dialogs.js',
    './js/doubledown.js',
    './js/feature-availability.js',
    './js/firebase.js',
    './js/game121.js',
    './js/identity-scorer.js',
    './js/identity/cloud.mjs',
    './js/identity/config.mjs',
    './js/identity/ledger.mjs',
    './js/identity/outbox.mjs',
    './js/identity/panel.mjs',
    './js/identity/players.mjs',
    './js/identity/sessions.mjs',
    './js/identity/start.mjs',
    './js/game121-modes.mjs',
    './js/game121-heatmap.mjs',
    './js/golf.js',
    './js/hammer.js',
    './js/picker.js',
    './js/player-names.js',
    './js/registry.js',
    './js/robinhood.js',
    './js/scoring-records.js',
    './js/segments.js',
    './js/settings.js',
    './js/setup.js',
    './js/shanghai.js',
    './js/state.js',
    './js/target_game.js',
    './js/teamcricket.js',
    './js/teams.js',
    './js/theme.js',
    './js/tictactoe.js',
    './js/tournament-bridge.js',
    './js/ui.js',
    './js/views.js',
    './js/x01.js',
    './local/brackets.js',
    './local/brackets/index.html',
    './local/platform.js',
    './manifest.json'
];
const SCOPE = new URL('./', self.location.href).href;

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache =>
        cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))));
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(key => key.startsWith('blakeout-next-') && key !== CACHE).map(key => caches.delete(key))))
        .then(() => self.clients.claim()));
});

// Network first, so a deploy shows up straight away; the saved copy when offline.
self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
    const page = request.mode === 'navigate';
    const fresh = page ? request : new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' });
    event.respondWith(fetch(fresh).then(response => {
        if (response.ok) {
            const copy = response.clone();
            // Pages are stored without their query: match links carry one-off parameters.
            const key = page ? request.url.split(/[?#]/)[0] : request;
            event.waitUntil(caches.open(CACHE).then(cache => cache.put(key, copy)));
        }
        return response;
    }).catch(async error => {
        const saved = await (await caches.open(CACHE)).match(request, { ignoreSearch: page });
        if (saved) return saved;
        throw error;
    }));
});

self.addEventListener('message', event => {
    if (event.data === 'skipWaiting') self.skipWaiting();
});
