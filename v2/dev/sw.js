const CACHE_NAME = 'blakeout-public-v2-release-8a30cdcb8e35e050';
const APP_SCOPE_PATH = new URL('./', self.location.href).pathname;
const IS_DEV_SCOPE = APP_SCOPE_PATH.endsWith('/dev/');
const NESTED_DEV_PATH = new URL('./dev/', self.location.href).pathname;

function isOwnCache(name) {
    return IS_DEV_SCOPE ? name.startsWith('blakeout-public-v2-') : /^blakeout-v\d/.test(name);
}

function isOwnPath(url) {
    if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_SCOPE_PATH)) return false;
    return IS_DEV_SCOPE || (url.pathname !== NESTED_DEV_PATH.slice(0, -1) && !url.pathname.startsWith(NESTED_DEV_PATH));
}

const ASSETS = [
    './js/app.js?v=8a30cdcb8e35e050',
    './release-check.js?v=8a30cdcb8e35e050',
    './js/backend-context.js',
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
    './js/score-celebrations.mjs',
    './js/score-impact.mjs',
    './js/impact/blank.webp',
    './js/impact/emerald.webp',
    './js/impact/first.webp',
    './js/impact/flight0.webp',
    './js/impact/flight1.webp',
    './js/impact/flight2.webp',
    './js/impact/focus.webp',
    './js/impact/green.webp',
    './js/impact/one.webp',
    './js/impact/pair.webp',
    './js/impact/three.webp',
    './blakeout-version-picker.css?v=4',
    './js/appearance-profile.js',
    './css/appearance-profile.css',
    './js/menu-style.js',
    './css/menu-style-picker.css',
    './css/menu-astra62.css',
    './css/menu-fable52.css',
    './css/menu-neon.css',
    './css/home-next.css',
    './js/home-next.js',
    './',
    './index.html',
    './compat/',
    './compat/index.html',
    './manifest.json',
    './css/variables.css',
    './css/scoreboard-palettes.css',
    './css/layout.css',
    './css/components.css',
    './css/games.css',
    './css/setup.css',
    './css/platform-nav.css',
    './css/feature-availability.css',
    './css/tournament-scoring.css',
    './css/casual-recording.css',
    './css/winner.css',
    './css/winner-celebration.css',
    './css/dot-better.css',
    './css/fable.css',
    './css/astra-flight-deck.css',
    './css/platform.css',
    './css/brackets.css',
    './local/brackets/',
    './local/brackets/index.html',
    './brackets/index.html',
    './local/brackets.js',
    './local/platform.js',
    './js/platform-nav.js',
    './js/home-account.js',
    './js/shared-player-auth.js',
    './js/shared-player-dialog.js',
    './js/shared-player-list.js',
    './js/feature-availability.js',
    './js/score-appearance.js',
    './js/feature-appearance.js',
    './js/confirm-dialog.js',
    './js/feature-page.js',
    './js/build-context.js',
    './js/result-payload.js',
    './js/platform.js',
    './js/transaction-conflict.js',
    './js/profile-directory.js',
    './js/account-email.js',
    './js/brackets/engine.js',
    './js/brackets/diagram.js',
    './js/brackets/viewport.js',
    './js/brackets/zoom-steps.js',
    './js/brackets/labels.js',
    './js/brackets/page.js',
    './js/brackets/scorer-status.js',
    './js/tournament-bridge.js',
    './js/confirm-action.js',
    './js/recording-start-state.js',
    './js/casual-recording.js',
    './js/scoring-records.js',
    './js/teams.js',
    './js/firebase.js',
    './js/app.js',
    './js/botblake.js',
    './js/botblake-engine.js',
    './js/state.js',
    './js/ui.js',
    './js/setup.js',
    './js/player-names.js',
    './js/registry.js',
    './js/picker.js',
    './js/cricket.js',
    './js/x01.js',
    './js/chicago.js',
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
    './js/baseball.js',
    './js/bermuda.js',
    './js/golf.js',
    './js/shanghai.js',
    './js/hammer.js',
    './js/tictactoe.js',
    './js/robinhood.js',
    './js/doubledown.js',
    './js/teamcricket.js',
    './js/target_game.js',
    './js/theme.js',
    './js/settings.js',
    './assets/background.jpg',
    './assets/wallpapers/slate.svg',
    './assets/wallpapers/felt.svg',
    './assets/wallpapers/wood.svg',
    './assets/wallpapers/carbon.svg',
    './assets/logo.png',
    './assets/qr-prod.svg'
];

// Same-origin app code has no version query string, and ES module imports
// (app.js -> x01.js -> ...) can't get one without rewriting every import.
// GitHub Pages serves these with max-age, so a plain fetch can hand back a
// stale file for minutes after a deploy — which shows up as a fresh
// index.html running old CSS/JS. Force a revalidation for them instead;
// unchanged files still come back as a cheap 304.
const REVALIDATE = /\.(?:js|css|json)$/i;

function shouldRevalidate(request) {
    if (request.mode === 'navigate') return false;  // browser already does
    const url = new URL(request.url);
    return isOwnPath(url) && REVALIDATE.test(url.pathname);
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(
            // cache:'reload' skips the HTTP cache, so a new SW version can
            // never precache the files the old one was already serving.
            ASSETS.map((url) => new Request(url, { cache: 'reload' }))
        ))
    );
    // Activate immediately — don't wait for old SW to release
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    // The dev app must never remove the production app's offline cache.
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => isOwnCache(k) && k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

// Only our own files and the Firebase SDK belong in Cache Storage. Caching
// every successful cross-origin GET persisted third-party responses on shared
// devices and bloated the cache for no offline benefit.
const SDK_ORIGIN = 'https://www.gstatic.com';

function isCacheable(request) {
    const url = new URL(request.url);
    if (url.searchParams.has('oobCode') || url.searchParams.has('apiKey')) return false;
    if (url.origin === self.location.origin) return isOwnPath(url);
    return false;
}

// Retry a transient HTTP failure once for a known, query-free static asset.
// Never substitute an older cached module for an HTTP error: the rest of the
// module graph may already have loaded from the current network release.
const RETRY_ASSETS = new Set(ASSETS.filter(asset => /\.(?:js|css)$/.test(asset))
    .map(asset => new URL(asset, self.location.href).href));
const RETRY_STATUSES = new Set([404, 502, 503, 504]);

async function fetchStaticWithRetry(request) {
    const response = await fetch(request);
    const url = new URL(request.url);
    if (request.method !== 'GET' || !isOwnPath(url) || url.search
        || !RETRY_ASSETS.has(url.href) || !RETRY_STATUSES.has(response.status)) return response;
    await new Promise(resolve => setTimeout(resolve, 250));
    try {
        // Preserve the original credentials/mode; only bypass HTTP cache.
        return await fetch(new Request(request, { cache: 'reload' }));
    } catch {
        // A failed retry must not turn a real HTTP error into cached success.
        return response;
    }
}

self.addEventListener('fetch', (event) => {
    // Network-first: always try network, fall back to cache offline
    const request = event.request;
    const networkRequest = shouldRevalidate(request)
        ? new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' })
        : request;
    event.respondWith(
        fetchStaticWithRetry(networkRequest).then((response) => {
            if (response.ok && request.method === 'GET' && isCacheable(request)) {
                const clone = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
        }).catch(() => {
            return caches.open(CACHE_NAME).then(async cache => {
                const cached = await cache.match(request);
                if (cached) return cached;
                const url = new URL(request.url);
                // These are static device-local shells. Keep the browser URL
                // (and its tournament query) intact, but use the precached HTML
                // for a cold offline navigation. Never alias auth/action URLs,
                // cloud feature routes, assets, POSTs or the other build scope.
                if (request.method === 'GET' && request.mode === 'navigate'
                    && isOwnPath(url) && isCacheable(request)) {
                    if (url.pathname === APP_SCOPE_PATH + 'local/brackets/'
                        || url.pathname === APP_SCOPE_PATH + 'local/brackets/index.html')
                        return cache.match(new URL('./local/brackets/index.html', self.location.href).href);
                    if ((url.pathname === APP_SCOPE_PATH || url.pathname === APP_SCOPE_PATH + 'index.html')
                        && url.searchParams.get('localTournament') === '1')
                        return cache.match(new URL('./index.html', self.location.href).href);
                }
                return cached;
            });
        })
    );
});

self.addEventListener('message', (event) => {
    if (event.data === 'skipWaiting') {
        self.skipWaiting();
    }
});
