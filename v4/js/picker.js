/* ============================================
   Game Picker — scalable game selection UI.

   Renders from registry.js:
   - search box (label / sub / desc / tags)
   - category chips (All / Favorites / per-category)
   - favorites: star toggle on each card → localStorage
   - recents: last 4 played games as one-tap chips
   - quick start: restart the last-played setup in one tap

   The hidden <select id="gameType"> stays the single source of truth
   for the selected game — the picker only reads/writes it and fires
   'change' so every existing listener keeps working.
   ============================================ */

import { searchGames, getGame, CATEGORIES, syncSelectWithRegistry } from './registry.js';
import { boardIcon, boardSvg, targetsFor } from './board.js';
import { showModal, hideModal } from './ui.js';

const FAVS_KEY = 'blakeout_next_game_favs';
const RECENTS_KEY = 'blakeout_next_recent_games';
const RECENTS_MAX = 4;
const QUICK_PICKS = ['chicago', 'minnesota', 'cricket', '501', '301', 'spanish'];

let currentCategory = 'all';
let currentQuery = '';
let rulesGame = null;
let onQuickStart = null;   // callback provided by setup.js

// --- Persistence ---

function loadIds(key) {
    try {
        const raw = localStorage.getItem(key);
        if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) return arr.filter(id => getGame(id));
        }
    } catch { }
    return [];
}

function saveIds(key, ids) {
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch { }
}

export function getFavorites() { return loadIds(FAVS_KEY); }
export function getRecents() { return loadIds(RECENTS_KEY); }

export function toggleFavorite(id) {
    const favs = getFavorites();
    const idx = favs.indexOf(id);
    if (idx >= 0) favs.splice(idx, 1);
    else favs.push(id);
    saveIds(FAVS_KEY, favs);
    return favs;
}

// Called by setup.js when a match actually starts.
export function recordRecentGame(id) {
    if (!getGame(id)) return;
    const recents = getRecents().filter(r => r !== id);
    recents.unshift(id);
    saveIds(RECENTS_KEY, recents.slice(0, RECENTS_MAX));
}

// --- DOM helpers ---

function el(id) { return document.getElementById(id); }

function selectedGameId() {
    const select = el('gameType');
    return select ? select.value : '501';
}

function setSelectedGame(id) {
    const select = el('gameType');
    if (!select || select.value === id) return;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

// --- Renderers ---

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"/></svg>';

function renderChips() {
    const bar = el('gameCategoryChips');
    if (!bar) return;
    const favCount = getFavorites().length;
    bar.innerHTML = CATEGORIES.map(c => {
        if (c.id === 'fav' && favCount === 0) return '';
        const active = c.id === currentCategory;
        return `<button type="button" class="chip${active ? ' on' : ''}" data-category="${c.id}" aria-pressed="${active}">${c.label}</button>`;
    }).join('');
}

function renderRecents() {
    const row = el('gameRecentsRow');
    if (!row) return;
    const recents = getRecents();
    row.classList.toggle('hidden', recents.length === 0);
    row.innerHTML = recents.length === 0 ? '' :
        `<button type="button" class="chip chip--strong" data-quickstart="1">Repeat last game</button>` +
        recents.map(id => `<button type="button" class="chip" data-recent="${id}">${getGame(id).label}</button>`).join('');
}

/* The options that change which numbers are in play. */
function liveOptions() {
    return {
        bulls: el('spanishBulls')?.checked,
        start: Number(el('brisketStart')?.value || 1),
        brisketBull: el('brisketBulls')?.checked !== false
    };
}

function renderHero() {
    const id = selectedGameId(), meta = getGame(id);
    const title = el('selectedGameTitle');
    if (title) {
        title.textContent = meta?.label || id;
        title.dataset.size = (meta?.label || id).length > 8 ? 'long' : 'short';
    }
    const text = el('gameDescription');
    if (text) text.textContent = meta?.desc || '';
    const art = el('heroBoard');
    if (art) {
        const target = targetsFor(id, liveOptions());
        const key = JSON.stringify(target);
        if (art.dataset.key !== key) { art.dataset.key = key; art.innerHTML = boardSvg(target); }
    }
}

function renderGrid() {
    renderHero();
    const grid = el('gameTypeGrid');
    if (!grid) return;
    const favs = getFavorites();
    const current = selectedGameId();
    const games = searchGames(currentQuery, currentCategory, favs);
    if (games.length === 0) {
        grid.innerHTML = `<p class="picker-empty">No games match “${escapeHtml(currentQuery)}”.</p>`;
        return;
    }
    const card = g => {
        const isActive = g.id === current, isFav = favs.includes(g.id);
        return `
            <div class="game-card-wrap${isActive ? ' on' : ''}">
                <button type="button" class="game-card${isActive ? ' active' : ''}" data-game-value="${g.id}" data-game-engine="${g.engine}" aria-pressed="${isActive}">
                    ${boardIcon(g.id)}
                    <span class="game-card-text"><b class="game-card-label">${g.label}</b><span class="game-card-sub">${g.sub || ''}</span></span>
                </button>
                <button type="button" class="game-card-info" data-rules-toggle="${g.id}" aria-label="How to play ${g.label}">?</button>
                <button type="button" class="game-card-fav${isFav ? ' faved' : ''}" data-fav-toggle="${g.id}" aria-pressed="${isFav}" aria-label="Favorite ${g.label}">${STAR}</button>
            </div>`;
    };
    // Browsing everything: quick picks first, then the remaining original
    // family groups in their original order. Search and category filters remain flat.
    if (currentCategory === 'all' && !currentQuery.trim()) {
        const quick = QUICK_PICKS.map(id => games.find(g => g.id === id)).filter(Boolean);
        const groups = CATEGORIES.filter(c => c.id !== 'all' && c.id !== 'fav').map(c => {
            const remaining = games.filter(g => g.category === c.id && !QUICK_PICKS.includes(g.id));
            return remaining.length ? `<h3 class="game-group">${c.label}</h3>` + remaining.map(card).join('') : '';
        }).join('');
        grid.innerHTML = (quick.length ? '<h3 class="game-group">Quick picks</h3>' + quick.map(card).join('') : '') + groups;
    } else grid.innerHTML = games.map(card).join('');
}

// --- How to play ---

export function showRules(gameId) {
    const meta = getGame(gameId);
    if (!meta) return;
    rulesGame = gameId;
    el('rulesBoard').innerHTML = boardSvg(targetsFor(gameId, gameId === selectedGameId() ? liveOptions() : {}));
    el('rulesTitle').textContent = meta.label;
    el('rulesText').textContent = meta.rules || meta.desc;
    el('rulesGuideLink').href = `https://blakeoutdarts.com/guides/${gameId}/`;
    showModal('rulesModal');
}

export function refreshPicker() {
    renderChips();
    renderRecents();
    renderGrid();
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// --- Init ---

export function initGamePicker(quickStartFn) {
    onQuickStart = quickStartFn || null;
    syncSelectWithRegistry(el('gameType'));

    // Search
    const search = el('gameSearchInput');
    if (search) {
        search.addEventListener('input', () => {
            currentQuery = search.value;
            renderGrid();
        });
    }

    // Category chips
    const chips = el('gameCategoryChips');
    if (chips) {
        chips.addEventListener('click', e => {
            const btn = e.target.closest('[data-category]');
            if (!btn) return;
            currentCategory = btn.dataset.category;
            renderChips();
            renderGrid();
        });
    }

    // Recents + quick start
    const recentsRow = el('gameRecentsRow');
    if (recentsRow) {
        recentsRow.addEventListener('click', e => {
            const quick = e.target.closest('[data-quickstart]');
            if (quick) {
                if (onQuickStart) onQuickStart();
                return;
            }
            const btn = e.target.closest('[data-recent]');
            if (!btn) return;
            setSelectedGame(btn.dataset.recent);
            refreshPicker();
        });
    }

    const grid = el('gameTypeGrid');
    if (grid) {
        grid.addEventListener('click', e => {
            const info = e.target.closest('[data-rules-toggle]');
            if (info) { showRules(info.dataset.rulesToggle); return; }
            const fav = e.target.closest('[data-fav-toggle]');
            if (fav) {
                const id = fav.dataset.favToggle;
                toggleFavorite(id);
                // Removing the last favorite must not strand the list empty.
                if (currentCategory === 'fav' && getFavorites().length === 0) currentCategory = 'all';
                const top = grid.scrollTop;
                refreshPicker();
                grid.scrollTop = top;
                grid.querySelector(`[data-fav-toggle="${id}"]`)?.focus({ preventScroll: true });
                return;
            }
            const card = e.target.closest('[data-game-value]');
            if (!card) return;
            const id = card.dataset.gameValue, top = grid.scrollTop;
            setSelectedGame(id);
            renderGrid();
            grid.scrollTop = top;
            grid.querySelector(`[data-game-value="${id}"]`)?.focus({ preventScroll: true });
            document.dispatchEvent(new CustomEvent('gamePicked', { detail: { id } }));
        });
    }
    el('rulesCloseBtn')?.addEventListener('click', () => hideModal('rulesModal'));
    el('rulesPlayBtn')?.addEventListener('click', () => {
        hideModal('rulesModal');
        setSelectedGame(rulesGame);
        renderGrid();
        document.dispatchEvent(new CustomEvent('gamePicked', { detail: { id: rulesGame } }));
    });
    el('heroRulesBtn')?.addEventListener('click', () => showRules(selectedGameId()));
    ['spanishBulls', 'brisketStart', 'brisketBulls'].forEach(id => el(id)?.addEventListener('change', renderHero));

    // Keep the active card in sync if something else changes the select
    // (config load, applyConfig, etc.).
    const select = el('gameType');
    if (select) select.addEventListener('change', renderGrid);

    refreshPicker();
}
