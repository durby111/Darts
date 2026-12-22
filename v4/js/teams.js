/* ============================================
   Teams — Phase 2.
   - Team-builder screen with tap-to-assign + drag-and-drop
   - Per-member reorder + swap-between-teams buttons
   - Persistent last team setup (localStorage)
   - First-team toggle (which team throws first)
   - Rotation helpers (currentThrower, advanceRotation)

   When team mode is on, game.players[] still has exactly two entries
   (Home and Away — or whichever team firstTeam picks first) for the
   scoring engine. The actual humans live in game.teams[i].members and
   rotate one whole turn at a time, alternating teams.
   ============================================ */

import { game } from './state.js';
import { getRosterCache, findPlayerByName } from './firebase.js';
import { supportsBot } from './botblake-engine.js';
import { getGame } from './registry.js';
import { notify } from './dialogs.js';

const STORAGE_KEY = 'blakeout_next_last_team_setup';
const LEGACY_STORAGE_KEY = 'blakeout_next_last_team_setup';

let onTeamsConfirmed = null;
let trayPeople = [];        // chips not yet assigned: [{name, rosterEmail, id}]
let teamMembers = [[], []]; // 0 = Home, 1 = Away
let selectedChipId = null;
let firstTeam = 0;          // which zone index throws first
let controlsInitialized = false;

const DRAG_THRESHOLD = 8;
let drag = null;

export function setTeamsConfirmedCallback(fn) {
    onTeamsConfirmed = fn;
}

export function showTeamBuilder() {
    const roster = getRosterCache();
    trayPeople = roster.map(p => ({
        name: p.name,
        rosterEmail: p.email,
        id: makeId()
    }));
    teamMembers = [[], []];
    selectedChipId = null;
    firstTeam = 0;
    document.getElementById('setupScreen').style.display = 'none';
    document.getElementById('teamBuilderScreen').style.display = 'flex';
    // Auto-load the last saved team setup so each match's default is the
    // previous one. Falls back silently if nothing's saved or it's stale.
    loadSavedSetup();
    render();
}

// --- Rotation helpers ---

export function currentThrower(teamIndex) {
    const t = game.teams && game.teams[teamIndex];
    if (!t || !t.members || !t.members.length) return null;
    return t.members[t.rotationIndex % t.members.length];
}

export function advanceRotation(teamIndex) {
    const t = game.teams && game.teams[teamIndex];
    if (!t || !t.members || !t.members.length) return;
    t.rotationIndex = (t.rotationIndex + 1) % t.members.length;
}

// --- Internal ---

function makeId() {
    return Math.random().toString(36).slice(2, 10);
}

function requiredTeamSize() {
    const gameType = document.getElementById('gameType')?.value;
    return getGame(gameType)?.teamMembers || null;
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c =>
        ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])
    );
}

function memberChipHtml(p, order, zoneIdx, isFirst, isLast) {
    return `
        <div class="team-zone-member" data-zone-member-id="${p.id}" data-zone-idx="${zoneIdx}">
            <span class="team-zone-member-name">
                <span class="team-chip-order">${order + 1}.</span>${escapeHtml(p.name)}
            </span>
            ${p.bot ? `<label><span class="visually-hidden">Skill level</span><select data-bot-skill="${p.id}">${['auto','easy','medium','hard','expert'].map(skill => `<option value="${skill}" ${p.bot.skill === skill ? 'selected' : ''}>${skill}</option>`).join('')}</select></label>` : ''}
            <button class="team-zone-member-swap-btn" data-member-action="swap" data-member-id="${p.id}" data-zone-idx="${zoneIdx}" aria-label="Move ${escapeHtml(p.name)} to the other team">⇄</button>
            <span class="team-zone-member-order-btns">
                <button data-member-action="up" data-member-id="${p.id}" data-zone-idx="${zoneIdx}" aria-label="${escapeHtml(p.name)} throws earlier"${isFirst ? ' disabled' : ''}>▲</button>
                <button data-member-action="down" data-member-id="${p.id}" data-zone-idx="${zoneIdx}" aria-label="${escapeHtml(p.name)} throws later"${isLast ? ' disabled' : ''}>▼</button>
            </span>
        </div>
    `;
}

function render() {
    const tray = document.getElementById('teamTray');
    if (!tray) return;

    if (trayPeople.length === 0) {
        tray.innerHTML = '<div class="team-tray-empty">Everyone has a team. Add another player, or drag someone back here.</div>';
    } else {
        tray.innerHTML = trayPeople.map(p => `
            <button class="team-chip${selectedChipId === p.id ? ' selected' : ''}" data-chip-id="${p.id}">
                ${escapeHtml(p.name)}
            </button>
        `).join('');
    }

    [0, 1].forEach(idx => {
        const mems = document.getElementById(`teamZone${idx}Members`);
        if (!mems) return;
        if (teamMembers[idx].length === 0) {
            mems.innerHTML = '<div class="team-zone-empty">No one yet</div>';
        } else {
            mems.innerHTML = teamMembers[idx].map((p, order) =>
                memberChipHtml(p, order, idx, order === 0, order === teamMembers[idx].length - 1)
            ).join('');
        }
        const zone = document.getElementById(`teamZone${idx}`);
        if (zone) {
            zone.classList.toggle('drop-ready', !!selectedChipId);
            zone.classList.toggle('first', firstTeam === idx);
        }
    });

    const required = requiredTeamSize();
    const ready = required
        ? teamMembers[0].length === required && teamMembers[1].length === required
        : teamMembers[0].length > 0 && teamMembers[1].length > 0;
    const startBtn = document.getElementById('teamStartMatchBtn');
    if (startBtn) startBtn.disabled = !ready;

    const loadLastBtn = document.getElementById('teamLoadLastBtn');
    if (loadLastBtn) loadLastBtn.disabled = !hasSavedSetup();

    const randomizeBtn = document.getElementById('teamRandomizeBtn');
    if (randomizeBtn) randomizeBtn.disabled = !teamMembers.some(zone => zone.length > 1);

    const hint = document.getElementById('teamBuilderHint');
    if (hint) {
        if (selectedChipId) {
            hint.textContent = 'Now tap a team.';
        } else if (ready) {
            const firstName = firstTeam === 0 ? 'Home' : 'Away';
            hint.textContent = `${teamMembers[0].length} against ${teamMembers[1].length}. ${firstName} throws first.`;
        } else {
            hint.textContent = required
                ? `This game needs exactly ${required} players on each team.`
                : 'Tap a player, then tap a team. Dragging works too.';
        }
    }
}

function assignSelectedTo(zoneIdx) {
    if (!selectedChipId) return;
    const required = requiredTeamSize();
    if (required && teamMembers[zoneIdx].length >= required) return;
    const person = trayPeople.find(p => p.id === selectedChipId);
    if (!person) return;
    trayPeople = trayPeople.filter(p => p.id !== selectedChipId);
    teamMembers[zoneIdx].push(person);
    selectedChipId = null;
    render();
}

function reorderMember(zoneIdx, memberId, direction) {
    const list = teamMembers[zoneIdx];
    const i = list.findIndex(p => p.id === memberId);
    if (i < 0) return;
    const swapWith = i + (direction === 'up' ? -1 : 1);
    if (swapWith < 0 || swapWith >= list.length) return;
    [list[i], list[swapWith]] = [list[swapWith], list[i]];
    render();
}

function swapToOtherTeam(zoneIdx, memberId) {
    const required = requiredTeamSize();
    if (required && teamMembers[1 - zoneIdx].length >= required) return;
    const i = teamMembers[zoneIdx].findIndex(p => p.id === memberId);
    if (i < 0) return;
    const [person] = teamMembers[zoneIdx].splice(i, 1);
    teamMembers[1 - zoneIdx].push(person);
    render();
}

// --- Drag-and-drop ---

function findPerson(chipId, sourceZone) {
    if (sourceZone == null) return trayPeople.find(p => p.id === chipId);
    return teamMembers[sourceZone].find(p => p.id === chipId);
}

function startPointerTrack(e, chipId, sourceZone) {
    if (e.button !== undefined && e.button !== 0) return;
    drag = {
        chipId, sourceZone,
        pointerId: e.pointerId,
        startX: e.clientX, startY: e.clientY,
        isDragging: false, ghost: null,
        hoverZone: null, insertIndex: null, overTray: false
    };
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
}

function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.isDragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        beginDrag(e);
    }
    moveGhost(e.clientX, e.clientY);
    updateHover(e.clientX, e.clientY);
}

function beginDrag(e) {
    const person = findPerson(drag.chipId, drag.sourceZone);
    if (!person) { cleanupDrag(); return; }
    drag.isDragging = true;
    const ghost = document.createElement('div');
    ghost.className = 'team-chip team-chip-ghost';
    ghost.textContent = person.name;
    ghost.style.left = e.clientX + 'px';
    ghost.style.top = e.clientY + 'px';
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    [0, 1].forEach(idx => {
        const z = document.getElementById(`teamZone${idx}`);
        if (z) z.classList.add('drop-ready');
    });
    if (drag.sourceZone != null) {
        const tray = document.getElementById('teamTray');
        if (tray) tray.classList.add('drop-ready');
    }
}

function moveGhost(x, y) {
    if (!drag || !drag.ghost) return;
    drag.ghost.style.left = x + 'px';
    drag.ghost.style.top = y + 'px';
}

function rectContains(el, x, y) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

function clearDropIndicators() {
    document.querySelectorAll('.team-zone-member.drop-before, .team-zone-member.drop-after').forEach(el => {
        el.classList.remove('drop-before', 'drop-after');
    });
}

function insertionIndexFor(zoneIdx, y) {
    const members = Array.from(document.querySelectorAll(`#teamZone${zoneIdx}Members .team-zone-member`))
        .filter(el => !(drag?.sourceZone === zoneIdx && el.dataset.zoneMemberId === drag?.chipId));
    let index = 0;
    while (index < members.length) {
        const rect = members[index].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) break;
        index++;
    }
    return { index, members };
}

function updateHover(x, y) {
    let hover = null;
    if (rectContains(document.getElementById('teamZone0'), x, y)) hover = 0;
    else if (rectContains(document.getElementById('teamZone1'), x, y)) hover = 1;
    const overTray = drag.sourceZone != null && rectContains(document.getElementById('teamTray'), x, y);
    const insertion = hover == null ? null : insertionIndexFor(hover, y);
    const insertIndex = insertion?.index ?? null;
    if (hover === drag.hoverZone && insertIndex === drag.insertIndex && overTray === drag.overTray) return;
    drag.hoverZone = hover;
    drag.insertIndex = insertIndex;
    drag.overTray = overTray;
    [0, 1].forEach(idx => {
        const z = document.getElementById(`teamZone${idx}`);
        if (z) z.classList.toggle('drop-hover', hover === idx);
    });
    const tray = document.getElementById('teamTray');
    if (tray) tray.classList.toggle('drop-hover', overTray);

    clearDropIndicators();
    if (insertion?.members.length) {
        if (insertIndex < insertion.members.length) {
            insertion.members[insertIndex].classList.add('drop-before');
        } else {
            insertion.members[insertion.members.length - 1].classList.add('drop-after');
        }
    }
}

function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const wasDragging = drag.isDragging;
    const target = drag.hoverZone;
    const droppedOnTray = drag.overTray;
    const chipId = drag.chipId;
    const sourceZone = drag.sourceZone;
    const insertIndex = drag.insertIndex;
    cleanupDrag();

    if (wasDragging) {
        if (target != null) {
            moveChip(chipId, sourceZone, target, insertIndex);
        } else if (droppedOnTray && sourceZone != null) {
            moveChipToTray(chipId, sourceZone);
        } else {
            render();
        }
        return;
    }
    if (sourceZone == null) {
        selectedChipId = (selectedChipId === chipId) ? null : chipId;
        render();
    }
    // Member-in-zone taps no longer auto-remove — reorder/swap buttons handle that.
}

function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupDrag();
    render();
}

function cleanupDrag() {
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerCancel);
    if (drag) {
        if (drag.ghost) drag.ghost.remove();
        [0, 1].forEach(idx => {
            const z = document.getElementById(`teamZone${idx}`);
            if (z) z.classList.remove('drop-hover');
        });
        const tray = document.getElementById('teamTray');
        if (tray) tray.classList.remove('drop-hover', 'drop-ready');
        clearDropIndicators();
    }
    drag = null;
}

function moveChip(chipId, sourceZone, targetZone, insertIndex = null) {
    const required = requiredTeamSize();
    if (required && sourceZone !== targetZone && teamMembers[targetZone].length >= required) return;
    let person;
    if (sourceZone == null) {
        person = trayPeople.find(p => p.id === chipId);
        if (!person) return;
        trayPeople = trayPeople.filter(p => p.id !== chipId);
    } else {
        const sourceIndex = teamMembers[sourceZone].findIndex(p => p.id === chipId);
        if (sourceIndex < 0) return;
        [person] = teamMembers[sourceZone].splice(sourceIndex, 1);
    }
    const target = teamMembers[targetZone];
    const safeIndex = insertIndex == null
        ? target.length
        : Math.max(0, Math.min(target.length, insertIndex));
    target.splice(safeIndex, 0, person);
    selectedChipId = null;
    render();
}

function moveChipToTray(chipId, sourceZone) {
    const person = teamMembers[sourceZone].find(p => p.id === chipId);
    if (!person) return;
    teamMembers[sourceZone] = teamMembers[sourceZone].filter(p => p.id !== chipId);
    trayPeople.push(person);
    selectedChipId = null;
    render();
}

function shuffleMembers(list) {
    if (list.length < 2) return;
    const originalIds = list.map(person => person.id);
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    if (list.every((person, index) => person.id === originalIds[index])) {
        list.push(list.shift());
    }
}

function randomizeTeamOrder() {
    teamMembers.forEach(shuffleMembers);
    selectedChipId = null;
    render();
}

// --- Persistence ---

function hasSavedSetup() {
    try { return !!(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY)); } catch { return false; }
}

function saveSetup() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            teams: teamMembers.map(zone => zone.map(p => ({
                name: p.name, rosterEmail: p.rosterEmail || null, bot: p.bot, id: p.id
            }))),
            firstTeam
        }));
    } catch { /* localStorage full or unavailable — ignore */ }
}

function loadSavedSetup() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (!saved || !Array.isArray(saved.teams) || saved.teams.length !== 2) return;
        // Preserve valid instance IDs; older setups receive new IDs.
        teamMembers = saved.teams.map(zone => zone.map(p => ({
            name: p.name,
            rosterEmail: p.rosterEmail || null,
            id: /^[a-zA-Z0-9-]{1,64}$/.test(p.id || '') ? p.id : makeId(),
            ...(p.bot ? { bot: { skill: p.bot.skill } } : {})
        })));
        // Remove from tray any roster entries that are now in zones (by name).
        const inZone = new Set();
        teamMembers.forEach(zone => zone.forEach(p => inZone.add(p.name)));
        trayPeople = trayPeople.filter(p => !inZone.has(p.name));
        firstTeam = saved.firstTeam === 1 ? 1 : 0;
        selectedChipId = null;
        render();
    } catch { /* corrupt save — ignore */ }
}

// --- Confirm + exit ---

function confirmTeams() {
    const required = requiredTeamSize();
    if (required) {
        if (teamMembers[0].length !== required || teamMembers[1].length !== required) return;
    } else if (!teamMembers[0].length || !teamMembers[1].length) {
        return;
    }
    saveSetup();
    // Build teams in throwing order: first-team-index goes to slot 0.
    const order = firstTeam === 0 ? [0, 1] : [1, 0];
    const labels = ['Home', 'Away'];
    const teams = order.map(srcIdx => ({
        name: labels[srcIdx],
        members: teamMembers[srcIdx].map(stripId),
        rotationIndex: 0
    }));
    if (onTeamsConfirmed) onTeamsConfirmed(teams);
}

function stripId(p) {
    return { id: p.id || null, playerId: p.playerId || null, name: p.name, rosterEmail: p.rosterEmail || null, ...(p.bot ? { bot: { skill: p.bot.skill } } : {}) };
}

export function initTeamBuilder() {
    if (controlsInitialized) return;
    controlsInitialized = true;

    document.getElementById('teamAddBotBtn')?.addEventListener('click', () => {
        if (!supportsBot(document.getElementById('gameType').value)) { notify('BotBlake plays X01, Cricket, Spanish, Bullshit and Cut-Throat.', 'BotBlake can’t play this one'); return; }
        const people = [...trayPeople, ...teamMembers.flat()];
        let number = 1; while (people.some(p => p.name === `BotBlake ${number}`)) number++;
        trayPeople.push({ id: makeId(), name: `BotBlake ${number}`, rosterEmail: null, bot: { skill: document.getElementById('teamBotSkill').value } });
        render();
    });
    document.getElementById('teamBuilderScreen')?.addEventListener('change', e => {
        const id = e.target.dataset.botSkill;
        const member = teamMembers.flat().find(p => p.id === id);
        if (member?.bot) member.bot.skill = e.target.value;
    });
    const tray = document.getElementById('teamTray');
    if (tray) {
        tray.addEventListener('pointerdown', (e) => {
            const chip = e.target.closest('[data-chip-id]');
            if (!chip) return;
            e.preventDefault();
            startPointerTrack(e, chip.dataset.chipId, null);
        });
    }

    [0, 1].forEach(idx => {
        const zone = document.getElementById(`teamZone${idx}`);
        if (!zone) return;
        zone.addEventListener('pointerdown', (e) => {
            if (e.target.closest('[data-bot-skill]')) return;
            // Reorder / swap buttons handled first — they shouldn't start a drag.
            const action = e.target.closest('[data-member-action]');
            if (action) {
                e.preventDefault();
                e.stopPropagation();
                const memberId = action.dataset.memberId;
                const act = action.dataset.memberAction;
                if (act === 'up' || act === 'down') reorderMember(idx, memberId, act);
                else if (act === 'swap') swapToOtherTeam(idx, memberId);
                return;
            }
            const member = e.target.closest('[data-zone-member-id]');
            if (member) {
                e.preventDefault();
                startPointerTrack(e, member.dataset.zoneMemberId, idx);
                return;
            }
            if (!selectedChipId) return;
            e.preventDefault();
            assignSelectedTo(idx);
        });
    });

    const addBtn = document.getElementById('teamAddBtn');
    const addInput = document.getElementById('teamAddName');
    const submitAdd = () => {
        const name = (addInput?.value || '').trim();
        if (!name) return;
        const match = findPlayerByName ? findPlayerByName(name) : null;
        trayPeople.push({
            name,
            rosterEmail: match ? match.email : null,
            id: makeId()
        });
        if (addInput) addInput.value = '';
        render();
    };
    if (addBtn) addBtn.addEventListener('click', submitAdd);
    if (addInput) addInput.addEventListener('keydown', e => { if (e.key === 'Enter') submitAdd(); });

    const startBtn = document.getElementById('teamStartMatchBtn');
    if (startBtn) startBtn.addEventListener('click', confirmTeams);

    const backBtn = document.getElementById('teamBackBtn');
    if (backBtn) backBtn.addEventListener('click', () => {
        document.getElementById('teamBuilderScreen').style.display = 'none';
        document.getElementById('setupScreen').style.display = 'flex';
    });

    const swapFirstBtn = document.getElementById('teamSwapFirstBtn');
    if (swapFirstBtn) swapFirstBtn.addEventListener('click', () => {
        firstTeam = 1 - firstTeam;
        render();
    });

    const randomizeBtn = document.getElementById('teamRandomizeBtn');
    if (randomizeBtn) randomizeBtn.addEventListener('click', randomizeTeamOrder);

    const loadLastBtn = document.getElementById('teamLoadLastBtn');
    if (loadLastBtn) loadLastBtn.addEventListener('click', loadSavedSetup);
}
