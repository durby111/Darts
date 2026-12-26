/* Home screen structure: the tabs (Play, Players, Rules), the game list that
   opens as a sheet on phones, the player-count buttons, the Start summary and
   the title line above a running game. */

import { CATEGORIES, getGame, listGames } from './registry.js';
import { boardIcon } from './board.js';
import { showRules } from './picker.js';
import { loadLeaderboard } from './game121.js';
import { game } from './state.js';
import { label121 } from './game121-modes.mjs';

const el = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const VIEWS = ['play', 'players', 'rules'];

export function syncGameLine(type) {
    const title = el('gameTitle');
    if (!title) return;
    title.textContent = game.game121 && type==='121' ? label121(game.game121) : getGame(type)?.label || type;
}

export function showView(view) {
    const next = VIEWS.includes(view) ? view : 'play';
    el('setupScreen').dataset.view = next;
    document.querySelectorAll('[data-view-tab]').forEach(tab => {
        if (tab.dataset.viewTab === next) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    });
    VIEWS.forEach(id => { el(`view-${id}`).hidden = id !== next; });
    if (next === 'players') renderLeaderboard();
    if (next !== 'play') closeLibrary();
    el('setupScreen').scrollTop = 0;
}

function renderLeaderboard() {
    const rows = [...loadLeaderboard()].sort((a, b) => b.highestStart - a.highestStart || b.legsWon - a.legsWon).slice(0, 10);
    el('leaderboard121').innerHTML = rows.length
        ? rows.map((r, i) => `<li><b>${i + 1}</b><span>${escapeHtml(r.name)}</span><span class="num">${Number(r.highestStart) || 0}</span><span class="num">${Number(r.legsWon) || 0}</span></li>`).join('')
        : '';
    el('leaderboard121Head').hidden = rows.length === 0;
    el('leaderboard121Empty').hidden = rows.length > 0;
}

function renderRules() {
    el('rulesList').innerHTML = CATEGORIES.filter(c => c.id !== 'all' && c.id !== 'fav').map(c => `
        <section><h3>${c.label}</h3><div class="rules-group">${listGames().filter(g => g.category === c.id).map(g => `
            <button type="button" class="rules-row" data-rules="${g.id}">${boardIcon(g.id)}<span><b>${g.label}</b><small>${escapeHtml(g.desc)}</small></span></button>`).join('')}</div></section>`).join('');
}

// --- Game list as a sheet (phones) ---

let sheetOpener = null;
function openLibrary() {
    sheetOpener = document.activeElement;
    el('gamePickerSection').classList.add('open');
    el('setupScreen').classList.add('sheet-open');
    const grid = el('gameTypeGrid');
    const defaultList = el('gameCategoryChips').querySelector('[data-category="all"][aria-pressed="true"]')
        && !el('gameSearchInput').value.trim();
    // The unfiltered picker always opens at the six quick picks, even when a
    // less common game remains selected. Keep search/filter choices intact.
    if (defaultList) grid.scrollTop = 0;
    else grid.querySelector('.game-card.active')?.scrollIntoView?.({ block: 'center' });
    el('libraryCloseBtn').focus({ preventScroll: true });
}
function closeLibrary() {
    if (!el('gamePickerSection').classList.contains('open')) return;
    el('gamePickerSection').classList.remove('open');
    el('setupScreen').classList.remove('sheet-open');
    sheetOpener?.focus?.({ preventScroll: true });
}

// --- Players at the board: 1 2 3 4 Teams, over the original controls ---

function initPlayerCount() {
    const row = el('playerCount'), select = el('numPlayers'), teams = el('teamMode');
    const fire = control => control.dispatchEvent(new Event('change', { bubbles: true }));
    row.addEventListener('click', event => {
        const value = event.target.closest('[data-count]')?.dataset.count;
        if (!value || (el('gameType').value === '121' && el('game121Mode').value === 'coop')) return;
        if (value === 'teams') { if (!teams.checked) { teams.checked = true; fire(teams); } }
        else {
            if (teams.checked) { teams.checked = false; fire(teams); }
            if (select.value !== value) { select.value = value; fire(select); }
        }
        syncSummary();
    });
}

function syncSummary() {
    const teams = el('teamMode').checked, count = el('numPlayers').value;
    const coop = el('gameType').value === '121' && el('game121Mode').value === 'coop';
    document.querySelectorAll('#playerCount [data-count]').forEach(button => {
        if(Number(button.dataset.count)>4)button.hidden=el('gameType').value!=='sharktank';
        const on = teams ? button.dataset.count === 'teams' : button.dataset.count === count;
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));
        // Some games fix the number of sides or are teams only.
        button.disabled = coop || button.dataset.count !== 'teams' &&
            (el('teamMode').disabled || !![...el('numPlayers').options].find(o => o.value === button.dataset.count)?.disabled);
    });
    el('teamNote').hidden = !teams;
    const id = el('gameType').value, meta = getGame(id);
    const label = meta?.label || id;
    const start = el('startGameBtn');
    start.textContent = teams ? 'Pick the teams' : id === 'chicago' ? 'Start Chicago' : `Start ${label}`;
    const parts = [coop ? '2 players, 1 shared team' : teams ? 'Teams' : count === '1' ? 'Solo' : `${count} players`];
    if (!el('finishTypeOptions').classList.contains('hidden')) parts.push(el('finishType').selectedOptions[0]?.textContent || '');
    if (!el('cricketOptions').classList.contains('hidden') && !el('cricketPoints').checked) parts.push('No points');
    el('startSummary').textContent = parts.filter(Boolean).join(', ');
}

export function initViews() {
    // Score size follows its length, so 38 fills the panel and 1101 still fits.
    const fit = new MutationObserver(list => list.forEach(m => { m.target.dataset.len = Math.min(5, m.target.textContent.length); }));
    document.querySelectorAll('.score-big').forEach(node => fit.observe(node, { childList: true }));
    renderRules();
    initPlayerCount();
    el('setupScreen').addEventListener('change', () => setTimeout(syncSummary, 0));
    el('setupScreen').addEventListener('click', event => {
        const tab = event.target.closest('[data-view-tab]');
        if (tab) { event.preventDefault(); showView(tab.dataset.viewTab); return; }
        const rules = event.target.closest('[data-rules]');
        if (rules) showRules(rules.dataset.rules);
        // Presets and recents write controls directly, without change events.
        setTimeout(syncSummary, 0);
    });
    el('changeGameBtn').addEventListener('click', openLibrary);
    el('libraryCloseBtn').addEventListener('click', closeLibrary);
    document.addEventListener('gamePicked', () => { closeLibrary(); showView('play'); syncSummary(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeLibrary(); });
    showView(location.hash.slice(1));
    syncSummary();
}
