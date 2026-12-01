/* ==========================================================================
   Neon Menu Revamp (DEV opt-in workflow redesign)
   Active ONLY when html[data-menu-style="neon-revamp"] is selected.
   Preserves all existing button IDs, listeners, scoring rules, saves,
   themes, permission gates, and the new DEV home screen (.hn-dialog).
   ========================================================================== */

import { game, canUndo, canRedo, recordingSession } from './state.js';
import { showModal, hideModal } from './ui.js';
import { confirmDialog, cancelConfirmation } from './confirm-dialog.js';
import { getGame } from './registry.js';

const STYLE_ID = 'neon-revamp';

const STYLE_DESCRIPTIONS = {
    inherit: 'Use the app theme and its shared menu layout',
    current: 'Original BlakeOut menu',
    fable52: 'Brass Wire dark green & gold',
    astra62: 'Oche Line light paper sheet',
    neon: 'Dark neon glass drawer',
    'neon-revamp': 'Guided play, safe end & customize flow'
};

let initialized = false;
let mounted = false;
let openedSettingsFromMenu = false;
let returningToMenu = false;
let bypassedConfirmBtn = null;
let confirmPending = false;

let gameMenuDialogActive = false;
let settingsDialogActive = false;
let gameMenuReturnFocus = null;
let settingsReturnFocus = null;
const gameMenuInerted = [];
const settingsInerted = [];

// Snapshots for 100% lossless teardown when switching back to another style.
let legacyStack = null;
let legacyStackNodes = [];
let legacyMenuHeading = null;
let legacySettingsHeading = null;
const originalText = new Map();

// Revamp nodes created during mount.
let menuHeaderEl = null;
let menuMatchMetaEl = null;
let menuScoresRowEl = null;
let menuBodyEl = null;
let menuCorrectionStatusEl = null;
let menuTournamentSlotEl = null;
let menuNavSlotEl = null;
let menuStyleDetailsEl = null;
let menuStyleSummaryEl = null;
let menuContentObserver = null;

let settingsHeaderEl = null;
let settingsBackBtnEl = null;
let settingsStyleCardEl = null;
let settingsRadioGroupEl = null;

function byId(id) {
    return document.getElementById(id);
}

function isRevampActive() {
    return document.documentElement.dataset.menuStyle === STYLE_ID;
}

function isVisibleModal(modal) {
    return !!modal && modal.style.display !== 'none' && getComputedStyle(modal).display !== 'none';
}

function isSetupShowing() {
    const setup = byId('setupScreen');
    return !!setup && setup.style.display !== 'none';
}

function saveOriginalText(el) {
    if (el && !originalText.has(el)) {
        originalText.set(el, el.textContent);
    }
}

function restoreOriginalText(el) {
    if (el && originalText.has(el)) {
        el.textContent = originalText.get(el);
    }
}

function setRichButtonContent(btn, title, sub = '', { icon = '', chevron = false } = {}) {
    if (!btn) return;
    saveOriginalText(btn);
    btn.replaceChildren();
    if (icon) {
        const iconSpan = document.createElement('span');
        iconSpan.className = 'nmr-btn-icon';
        iconSpan.setAttribute('aria-hidden', 'true');
        iconSpan.textContent = icon;
        btn.append(iconSpan);
    }
    const copy = document.createElement('span');
    copy.className = 'nmr-btn-copy';
    const titleEl = document.createElement('span');
    titleEl.className = 'nmr-btn-title';
    titleEl.textContent = title;
    copy.append(titleEl);
    if (sub) {
        const subEl = document.createElement('span');
        subEl.className = 'nmr-btn-sub';
        subEl.textContent = sub;
        copy.append(subEl);
    }
    btn.append(copy);
    if (chevron) {
        const chev = document.createElement('span');
        chev.className = 'nmr-btn-chevron';
        chev.setAttribute('aria-hidden', 'true');
        chev.textContent = '›';
        btn.append(chev);
    }
}

function visibleFocusables(container) {
    if (!container) return [];
    return [...container.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'
    )].filter(el => {
        if (el.disabled || el.hidden) return false;
        if (el.getAttribute('aria-hidden') === 'true') return false;
        if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        if (el.closest('details:not([open])') && el.tagName !== 'SUMMARY') return false;
        return el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
    });
}

function applyInertAround(modal, bucket) {
    releaseInert(bucket);
    for (const child of [...document.body.children]) {
        if (child === modal || child.contains(modal) || child.inert) continue;
        if (/^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(child.tagName)) continue;
        child.inert = true;
        bucket.push(child);
    }
}

function releaseInert(bucket) {
    for (const el of bucket.splice(0)) {
        if (el?.isConnected) el.inert = false;
    }
}

function formatGameTitle() {
    const effectiveType = game.chicago ? game.chicago.currentGameType : game.type;
    const meta = getGame(effectiveType);
    return meta?.label || String(effectiveType || 'Match');
}

function updateMatchHeader() {
    if (!mounted) return;
    const players = Array.isArray(game.players) ? game.players : [];
    const roundText = byId('roundBadge')?.textContent?.trim();
    const activePlayer = players[game.currentPlayer];

    if (menuMatchMetaEl) {
        if (!players.length) {
            menuMatchMetaEl.textContent = 'No active match';
        } else {
            const parts = [formatGameTitle()];
            if (roundText) {
                const prefixed = /^[A-Za-z]/.test(roundText) ? roundText : `Round ${roundText}`;
                parts.push(prefixed);
            }
            if (activePlayer?.name) {
                parts.push(`${activePlayer.name} throwing`);
            }
            menuMatchMetaEl.textContent = parts.join(' · ');
        }
    }

    if (menuScoresRowEl) {
        menuScoresRowEl.replaceChildren();
        const scoreIds = ['homeScore', 'awayScore', 'player3Score', 'player4Score'];
        if (players.length > 0) {
            players.forEach((p, idx) => {
                const pill = document.createElement('span');
                pill.className = 'nmr-score-pill' + (idx === game.currentPlayer ? ' is-active' : '');
                const nameEl = document.createElement('span');
                nameEl.className = 'nmr-score-pill-name';
                nameEl.textContent = p.name || `Player ${idx + 1}`;
                const valEl = document.createElement('span');
                valEl.className = 'nmr-score-pill-val';
                const liveText = byId(scoreIds[idx])?.textContent?.trim();
                valEl.textContent = liveText !== undefined && liveText !== '' ? liveText : String(p.score ?? 0);
                pill.append(nameEl, valEl);
                menuScoresRowEl.append(pill);
            });
            menuScoresRowEl.hidden = false;
        } else {
            menuScoresRowEl.hidden = true;
        }
    }
}

function syncCorrectionControls() {
    if (!mounted) return;
    const undoBtn = byId('gameMenuUndoBtn');
    const redoBtn = byId('gameMenuRedoBtn');
    const undoCount = game.undoHistory?.length || 0;
    const redoCount = game.redoHistory?.length || 0;
    const locked = !game.minnesotaPlaces?.locked && ['pending', 'saving', 'saved'].includes(recordingSession()?.status);

    if (undoBtn) {
        const allowUndo = canUndo() && !locked;
        undoBtn.disabled = !allowUndo;
        setRichButtonContent(
            undoBtn,
            'Undo',
            allowUndo
                ? (undoCount === 1 ? 'Step back 1 turn' : `Step back (${undoCount} saved)`)
                : 'Nothing to undo yet',
            { icon: '↶' }
        );
    }

    if (redoBtn) {
        const allowRedo = canRedo() && !locked;
        redoBtn.disabled = !allowRedo;
        if (redoBtn.style.display === 'block') redoBtn.style.display = 'flex';
        setRichButtonContent(
            redoBtn,
            'Redo',
            allowRedo
                ? (redoCount === 1 ? 'Restore 1 turn' : `Restore (${redoCount} available)`)
                : 'Nothing to redo',
            { icon: '↷' }
        );
    }

    if (menuCorrectionStatusEl) {
        if (locked) {
            menuCorrectionStatusEl.textContent = 'Result pending or saved — score edits locked';
        } else if (undoCount === 0 && redoCount === 0) {
            menuCorrectionStatusEl.textContent = 'No scored turns yet';
        } else if (redoCount > 0) {
            menuCorrectionStatusEl.textContent = `${undoCount} undo · ${redoCount} redo available`;
        } else {
            menuCorrectionStatusEl.textContent = undoCount === 1 ? '1 turn can be undone' : `${undoCount} turns can be undone`;
        }
    }
}

function syncDynamicMenuSlots() {
    if (!mounted) return;
    const modal = byId('gameMenuModal');
    const content = modal?.querySelector('.modal-content');
    if (!content) return;

    const tournamentReturn = byId('tournamentReturn');
    if (tournamentReturn && menuTournamentSlotEl) {
        if (tournamentReturn.parentElement !== menuTournamentSlotEl) {
            menuTournamentSlotEl.append(tournamentReturn);
        }
        menuTournamentSlotEl.hidden = tournamentReturn.hidden;
    }

    const devNav = content.querySelector('.dev-game-nav');
    if (devNav && menuNavSlotEl && devNav.parentElement !== menuNavSlotEl) {
        menuNavSlotEl.append(devNav);
    }

    const updateBtn = byId('gameMenuUpdateBtn');
    if (updateBtn && !updateBtn.disabled && !updateBtn.querySelector('.nmr-btn-title')) {
        setRichButtonContent(updateBtn, 'Check for App Updates', 'Reload with latest DEV version', { icon: '↻' });
    }
}

function buildSectionCard(className, labelText, helperText = '') {
    const section = document.createElement('section');
    section.className = `nmr-card ${className}`;
    if (labelText) {
        const head = document.createElement('div');
        head.className = 'nmr-card-head';
        const label = document.createElement('h3');
        label.className = 'nmr-section-label';
        label.textContent = labelText;
        head.append(label);
        section.append(head);
    }
    if (helperText) {
        const helper = document.createElement('p');
        helper.className = 'nmr-section-note';
        helper.textContent = helperText;
        section.append(helper);
    }
    return section;
}

function mountGameMenuStructure() {
    const modal = byId('gameMenuModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content) return;

    const resumeBtn = byId('gameMenuResumeBtn');
    const undoBtn = byId('gameMenuUndoBtn');
    const redoBtn = byId('gameMenuRedoBtn');
    const end121Btn = byId('gameMenuEnd121Btn');
    const newGameBtn = byId('gameMenuNewGameBtn');
    const visualBtn = byId('gameMenuVisualBtn');
    const settingsBtn = byId('gameMenuSettingsBtn');
    const exitBtn = byId('gameMenuExitBtn');
    const updateBtn = byId('gameMenuUpdateBtn');
    const heading = content.querySelector('h2');

    if (!resumeBtn || !heading) return;

    if (!legacyStack) {
        legacyStack = resumeBtn.parentElement;
        legacyStackNodes = [...legacyStack.children];
        legacyMenuHeading = heading;
    }

    saveOriginalText(heading);
    heading.textContent = 'Game Menu';
    if (!heading.id) heading.id = 'nmrMenuTitle';
    heading.tabIndex = -1;

    // Header
    menuHeaderEl = document.createElement('header');
    menuHeaderEl.className = 'nmr-header';

    const handle = document.createElement('div');
    handle.className = 'nmr-sheet-handle';
    handle.setAttribute('aria-hidden', 'true');

    const headerRow = document.createElement('div');
    headerRow.className = 'nmr-header-row';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'nmr-header-copy';
    menuMatchMetaEl = document.createElement('p');
    menuMatchMetaEl.className = 'nmr-match-meta';
    titleWrap.append(heading, menuMatchMetaEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'nmrMenuCloseBtn';
    closeBtn.className = 'nmr-icon-close';
    closeBtn.setAttribute('aria-label', 'Close menu and resume game');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => byId('gameMenuResumeBtn')?.click());

    headerRow.append(titleWrap, closeBtn);

    menuScoresRowEl = document.createElement('div');
    menuScoresRowEl.className = 'nmr-scores-strip';
    menuScoresRowEl.setAttribute('aria-label', 'Current match scores');

    menuHeaderEl.append(handle, headerRow, menuScoresRowEl);

    // Body container
    menuBodyEl = document.createElement('div');
    menuBodyEl.className = 'nmr-body';

    // 1. Play & Score Correction card
    const playCard = buildSectionCard('nmr-card--play', 'Play');
    setRichButtonContent(resumeBtn, 'Resume Game', 'Back to the scoreboard', { icon: '▶' });
    playCard.append(resumeBtn);

    const correctionBox = document.createElement('div');
    correctionBox.className = 'nmr-correction-box';
    const corrHead = document.createElement('div');
    corrHead.className = 'nmr-correction-head';
    const corrTitle = document.createElement('span');
    corrTitle.className = 'nmr-correction-label';
    corrTitle.textContent = 'Score Correction';
    menuCorrectionStatusEl = document.createElement('span');
    menuCorrectionStatusEl.className = 'nmr-correction-status';
    corrHead.append(corrTitle, menuCorrectionStatusEl);

    const corrRow = document.createElement('div');
    corrRow.className = 'nmr-correction-row';
    if (undoBtn) corrRow.append(undoBtn);
    if (redoBtn) corrRow.append(redoBtn);
    correctionBox.append(corrHead, corrRow);
    playCard.append(correctionBox);

    menuTournamentSlotEl = document.createElement('div');
    menuTournamentSlotEl.className = 'nmr-tournament-slot';
    menuTournamentSlotEl.hidden = true;
    playCard.append(menuTournamentSlotEl);

    // 2. Customize & Match Setup card (separated from Play & Danger)
    const appearCard = buildSectionCard('nmr-card--appearance', 'Customize & Setup');
    if (visualBtn) {
        setRichButtonContent(visualBtn, 'Customize', 'Themes, wallpaper, board & menu style', { icon: '⚙', chevron: true });
        appearCard.append(visualBtn);
    }
    if (settingsBtn) {
        setRichButtonContent(settingsBtn, 'Game Setup & Players', 'Switch game or players — match stays saved', { icon: '⇄', chevron: true });
        appearCard.append(settingsBtn);
    }

    // 3. Destructive Match Actions card (deliberately separated & confirmed)
    const dangerCard = buildSectionCard(
        'nmr-card--danger',
        'End or Restart Match',
        'These actions reset or close the live match and ask before running.'
    );
    if (newGameBtn) {
        setRichButtonContent(newGameBtn, 'Restart Match', 'Fresh leg with the same players', { icon: '↺' });
        dangerCard.append(newGameBtn);
    }
    if (end121Btn) {
        setRichButtonContent(end121Btn, 'End Game & Show Stats', 'Finish 121 match and open summary', { icon: '▤' });
        dangerCard.append(end121Btn);
    }
    if (exitBtn) {
        const divider = document.createElement('div');
        divider.className = 'nmr-danger-divider';
        divider.setAttribute('aria-hidden', 'true');
        setRichButtonContent(exitBtn, recordingSession() ? 'Leave Recorded Match' : 'Cancel & End Game', recordingSession() ? 'Return to Home and keep local recovery' : 'Discard this match and return to Home', { icon: '✕' });
        dangerCard.append(divider, exitBtn);
    }

    // 4. Subordinate App Navigation & Updates card (preserves all links & gates)
    const utilityCard = buildSectionCard('nmr-card--utility', 'App & Updates');
    menuNavSlotEl = document.createElement('div');
    menuNavSlotEl.className = 'nmr-nav-slot';
    utilityCard.append(menuNavSlotEl);
    if (updateBtn) {
        setRichButtonContent(updateBtn, 'Check for App Updates', 'Reload with latest DEV version', { icon: '↻' });
        utilityCard.append(updateBtn);
    }

    menuBodyEl.append(playCard, appearCard, dangerCard, utilityCard);

    // Hide empty legacy wrapper without removing it (lossless restore on unmount).
    if (legacyStack) {
        legacyStack.hidden = true;
        legacyStack.style.display = 'none';
    }

    const picker = content.querySelector(':scope > .menu-style-picker');
    if (picker) {
        content.insertBefore(menuHeaderEl, picker);
        content.insertBefore(menuBodyEl, picker);
    } else {
        content.prepend(menuHeaderEl, menuBodyEl);
    }

    // Make #gameMenuModal's escape-hatch picker a quiet, collapsed disclosure
    // so Customize remains the primary home of Menu Style while keeping the
    // native control in DOM last-child position.
    if (picker && !menuStyleDetailsEl) {
        const select = byId('gameMenuModalMenuStyle');
        menuStyleDetailsEl = document.createElement('details');
        menuStyleDetailsEl.className = 'nmr-style-shortcut';
        menuStyleSummaryEl = document.createElement('summary');
        menuStyleSummaryEl.className = 'nmr-style-shortcut-summary';
        const selectedLabel = select?.selectedOptions?.[0]?.textContent || 'Neon Menu Revamp';
        menuStyleSummaryEl.textContent = `Menu style: ${selectedLabel}`;
        const inner = document.createElement('div');
        inner.className = 'nmr-style-shortcut-body';
        inner.append(...[...picker.childNodes]);
        menuStyleDetailsEl.append(menuStyleSummaryEl, inner);
        picker.append(menuStyleDetailsEl);
    }

    syncDynamicMenuSlots();
    updateMatchHeader();
    syncCorrectionControls();

    menuContentObserver = new MutationObserver(() => {
        syncDynamicMenuSlots();
    });
    menuContentObserver.observe(content, { childList: true });
}

function unmountGameMenuStructure() {
    menuContentObserver?.disconnect();
    menuContentObserver = null;

    const modal = byId('gameMenuModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content) return;

    // Unwrap quiet disclosure inside #gameMenuModal .menu-style-picker.
    const picker = content.querySelector(':scope > .menu-style-picker');
    if (picker && menuStyleDetailsEl) {
        const inner = menuStyleDetailsEl.querySelector('.nmr-style-shortcut-body');
        if (inner) picker.prepend(...inner.childNodes);
        menuStyleDetailsEl.remove();
        menuStyleDetailsEl = null;
        menuStyleSummaryEl = null;
    }

    // Restore original button text & order into legacyStack.
    if (legacyMenuHeading) {
        restoreOriginalText(legacyMenuHeading);
        legacyMenuHeading.removeAttribute('tabindex');
        if (legacyMenuHeading.id === 'nmrMenuTitle') legacyMenuHeading.removeAttribute('id');
        content.prepend(legacyMenuHeading);
    }

    const tournamentReturn = byId('tournamentReturn');
    if (tournamentReturn && legacyMenuHeading) {
        legacyMenuHeading.after(tournamentReturn);
    }

    if (legacyStack) {
        for (const node of legacyStackNodes) {
            restoreOriginalText(node);
            if (node.id === 'gameMenuUndoBtn') node.disabled = false;
            if (node.id === 'gameMenuRedoBtn' && node.style.display === 'flex') node.style.display = 'block';
            legacyStack.append(node);
        }
        legacyStack.hidden = false;
        legacyStack.style.display = 'flex';
        if (tournamentReturn) tournamentReturn.after(legacyStack);
        else if (legacyMenuHeading) legacyMenuHeading.after(legacyStack);
    }

    const devNav = content.querySelector('.dev-game-nav');
    if (devNav) {
        if (picker) content.insertBefore(devNav, picker);
        else content.append(devNav);
    }

    menuHeaderEl?.remove();
    menuBodyEl?.remove();
    menuHeaderEl = null;
    menuMatchMetaEl = null;
    menuScoresRowEl = null;
    menuBodyEl = null;
    menuCorrectionStatusEl = null;
    menuTournamentSlotEl = null;
    menuNavSlotEl = null;
}

// --- Settings / Customize Enhancements ---

function renderSettingsMenuStyleRadios() {
    const select = byId('settingsModalMenuStyle');
    if (!select) return;
    const host = select.parentElement;
    if (!host) return;

    if (!settingsRadioGroupEl) {
        settingsRadioGroupEl = document.createElement('div');
        settingsRadioGroupEl.className = 'nmr-menu-style-grid';
        settingsRadioGroupEl.setAttribute('role', 'radiogroup');
        const label = host.querySelector('label[for="settingsModalMenuStyle"]');
        if (label) {
            if (!label.id) label.id = 'nmrMenuStyleLabel';
            settingsRadioGroupEl.setAttribute('aria-labelledby', label.id);
        } else {
            settingsRadioGroupEl.setAttribute('aria-label', 'Menu Style');
        }
        settingsRadioGroupEl.addEventListener('click', event => {
            const btn = event.target.closest('[data-menu-style-choice]');
            if (!btn) return;
            const nextValue = btn.dataset.menuStyleChoice;
            if (!nextValue || select.value === nextValue) return;
            select.value = nextValue;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        settingsRadioGroupEl.addEventListener('keydown', event => {
            const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
            if (!keys.includes(event.key)) return;
            const radios = [...settingsRadioGroupEl.querySelectorAll('[role="radio"]')];
            const index = radios.indexOf(document.activeElement);
            if (index < 0 || !radios.length) return;
            event.preventDefault();
            const delta = (event.key === 'ArrowDown' || event.key === 'ArrowRight') ? 1 : -1;
            const target = radios[(index + delta + radios.length) % radios.length];
            target.focus();
            target.click();
        });
    }

    if (settingsRadioGroupEl.parentElement !== host || settingsRadioGroupEl.previousElementSibling !== select) {
        select.after(settingsRadioGroupEl);
    }

    // Keep native select synced and visually tucked while visual radio tiles are active.
    select.classList.add('nmr-sr-select');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const currentValue = select.value;
    const signature = JSON.stringify([currentValue, [...select.options].map(opt => [opt.value, opt.textContent])]);
    // Opening the sheet can request a second render on the next animation frame.
    // Keep existing controls when nothing changed so it cannot remove the
    // target between pointer down and click, or steal keyboard focus.
    if (settingsRadioGroupEl.dataset.visualSignature === signature) return;
    settingsRadioGroupEl.dataset.visualSignature = signature;
    const focused = document.activeElement?.dataset.menuStyleChoice;
    const items = [...select.options].map(opt => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nmr-style-option' + (opt.value === currentValue ? ' active' : '');
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', opt.value === currentValue ? 'true' : 'false');
        btn.tabIndex = opt.value === currentValue ? 0 : -1;
        btn.dataset.menuStyleChoice = opt.value;

        const top = document.createElement('span');
        top.className = 'nmr-style-option-top';
        const name = document.createElement('span');
        name.className = 'nmr-style-option-name';
        name.textContent = opt.textContent;
        const badge = document.createElement('span');
        badge.className = 'nmr-style-option-check';
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = opt.value === currentValue ? 'Active' : '';
        top.append(name, badge);

        const desc = document.createElement('span');
        desc.className = 'nmr-style-option-desc';
        desc.textContent = STYLE_DESCRIPTIONS[opt.value] || 'Menu presentation style';

        btn.append(top, desc);
        return btn;
    });
    settingsRadioGroupEl.replaceChildren(...items);
    if (focused) items.find(item => item.dataset.menuStyleChoice === focused)?.focus({ preventScroll: true });
}

function removeSettingsMenuStyleRadios() {
    const select = byId('settingsModalMenuStyle');
    if (select) {
        select.classList.remove('nmr-sr-select');
        select.removeAttribute('tabindex');
        select.removeAttribute('aria-hidden');
    }
    settingsRadioGroupEl?.remove();
    settingsRadioGroupEl = null;
}

function mountMidGameSettingsChrome() {
    const modal = byId('settingsModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content) return;
    // Never interfere with the new DEV home screen's .hn-dialog Customize modal.
    if (content.classList.contains('hn-dialog') || isSetupShowing()) {
        unmountMidGameSettingsChrome();
        renderSettingsMenuStyleRadios();
        return;
    }

    const heading = content.querySelector('h2');
    const doneBtn = byId('settingsCloseBtn');
    const picker = content.querySelector(':scope > .menu-style-picker');

    if (heading && !settingsHeaderEl) {
        legacySettingsHeading = heading;
        saveOriginalText(heading);
        heading.textContent = 'Customize';
        if (!heading.id) heading.id = 'nmrSettingsTitle';
        heading.tabIndex = -1;

        settingsHeaderEl = document.createElement('header');
        settingsHeaderEl.className = 'nmr-header nmr-settings-header';

        const handle = document.createElement('div');
        handle.className = 'nmr-sheet-handle';
        handle.setAttribute('aria-hidden', 'true');

        const row = document.createElement('div');
        row.className = 'nmr-header-row nmr-settings-header-row';

        settingsBackBtnEl = document.createElement('button');
        settingsBackBtnEl.type = 'button';
        settingsBackBtnEl.id = 'nmrSettingsBackBtn';
        settingsBackBtnEl.className = 'nmr-back-btn';
        settingsBackBtnEl.textContent = '← Menu';
        settingsBackBtnEl.setAttribute('aria-label', 'Back to Game Menu');
        settingsBackBtnEl.addEventListener('click', () => {
            returningToMenu = true;
            openedSettingsFromMenu = false;
            hideModal('settingsModal');
            showModal('gameMenuModal');
        });

        const copy = document.createElement('div');
        copy.className = 'nmr-header-copy';
        const sub = document.createElement('p');
        sub.className = 'nmr-match-meta';
        sub.textContent = 'Saved automatically';
        copy.append(heading, sub);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.id = 'nmrSettingsCloseBtn';
        closeBtn.className = 'nmr-icon-close';
        closeBtn.setAttribute('aria-label', 'Close Customize and return to game');
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', () => byId('settingsCloseBtn')?.click());

        row.append(settingsBackBtnEl, copy, closeBtn);
        settingsHeaderEl.append(handle, row);
        content.prepend(settingsHeaderEl);
    }

    if (settingsBackBtnEl) {
        settingsBackBtnEl.hidden = !openedSettingsFromMenu;
    }

    // Keep Menu Style at the bottom of settings (above the Done/Back to Game button)
    // without moving section.menu-style-picker out of lastElementChild.
    if (picker && doneBtn && !document.documentElement.hasAttribute('data-appearance-unified')) {
        if (!settingsStyleCardEl) {
            settingsStyleCardEl = document.createElement('div');
            settingsStyleCardEl.className = 'nmr-settings-style-card';
            settingsStyleCardEl.append(...[...picker.children].filter(el => el !== doneBtn));
            picker.prepend(settingsStyleCardEl);
        }
        if (picker.lastElementChild !== doneBtn) {
            picker.append(doneBtn);
        }
        saveOriginalText(doneBtn);
        doneBtn.textContent = 'Back to Game';
    }

    renderSettingsMenuStyleRadios();

    content.classList.add('nmr-settings-sheet');
    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-modal', 'true');
    if (heading?.id) content.setAttribute('aria-labelledby', heading.id);
}

function unmountMidGameSettingsChrome() {
    const modal = byId('settingsModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content) return;

    const doneBtn = byId('settingsCloseBtn');
    const picker = content.querySelector(':scope > .menu-style-picker');

    if (settingsHeaderEl) {
        if (legacySettingsHeading) {
            restoreOriginalText(legacySettingsHeading);
            legacySettingsHeading.removeAttribute('tabindex');
            if (legacySettingsHeading.id === 'nmrSettingsTitle') legacySettingsHeading.removeAttribute('id');
            content.prepend(legacySettingsHeading);
        }
        settingsHeaderEl.remove();
        settingsHeaderEl = null;
        settingsBackBtnEl = null;
    }

    if (settingsStyleCardEl) {
        settingsStyleCardEl.replaceWith(...settingsStyleCardEl.childNodes);
        settingsStyleCardEl = null;
    }

    if (!content.classList.contains('hn-dialog')) {
        if (doneBtn) {
            restoreOriginalText(doneBtn);
            if (picker && doneBtn.nextElementSibling !== picker) {
                picker.before(doneBtn);
            }
        }
        content.removeAttribute('role');
        content.removeAttribute('aria-modal');
        content.removeAttribute('aria-labelledby');
    }

    content.classList.remove('nmr-settings-sheet');
}

// --- Modal Open / Close / Focus / Backdrop / Keyboard ---

function activateGameMenuDialog() {
    const modal = byId('gameMenuModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content || !mounted) return;
    gameMenuDialogActive = true;
    gameMenuReturnFocus = document.activeElement;
    updateMatchHeader();
    syncCorrectionControls();
    syncDynamicMenuSlots();

    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-modal', 'true');
    const heading = content.querySelector('h2');
    if (heading?.id) content.setAttribute('aria-labelledby', heading.id);
    content.scrollTop = 0;
    applyInertAround(modal, gameMenuInerted);

    if (menuStyleDetailsEl) menuStyleDetailsEl.open = false;

    requestAnimationFrame(() => {
        if (!gameMenuDialogActive || document.querySelector('.platform-confirm-host')) return;
        const focusTarget = byId('gameMenuResumeBtn') || heading || visibleFocusables(content)[0];
        focusTarget?.focus({ preventScroll: true });
    });
}

function deactivateGameMenuDialog(restoreFocus = true) {
    const modal = byId('gameMenuModal');
    const content = modal?.querySelector('.modal-content');
    gameMenuDialogActive = false;
    releaseInert(gameMenuInerted);
    if (content) {
        content.removeAttribute('role');
        content.removeAttribute('aria-modal');
        content.removeAttribute('aria-labelledby');
    }
    if (restoreFocus && !openedSettingsFromMenu && !isVisibleModal(byId('settingsModal')) && !isSetupShowing()) {
        const target = gameMenuReturnFocus?.isConnected && gameMenuReturnFocus.offsetParent !== null
            ? gameMenuReturnFocus
            : byId('menuBtn');
        requestAnimationFrame(() => target?.focus({ preventScroll: true }));
    }
    gameMenuReturnFocus = null;
}

function activateSettingsDialog() {
    const modal = byId('settingsModal');
    const content = modal?.querySelector('.modal-content');
    if (!modal || !content || !mounted) return;

    // On Home screen, home-next.js manages .hn-dialog focus/backdrop/close;
    // we only ensure the visible model-name Menu Style cards are rendered.
    if (content.classList.contains('hn-dialog') || isSetupShowing()) {
        renderSettingsMenuStyleRadios();
        return;
    }

    settingsDialogActive = true;
    settingsReturnFocus = document.activeElement;
    mountMidGameSettingsChrome();
    content.scrollTop = 0;
    applyInertAround(modal, settingsInerted);

    requestAnimationFrame(() => {
        if (!settingsDialogActive) return;
        const target = (openedSettingsFromMenu && settingsBackBtnEl && !settingsBackBtnEl.hidden)
            ? settingsBackBtnEl
            : (byId('nmrSettingsTitle') || visibleFocusables(content)[0]);
        target?.focus({ preventScroll: true });
    });
}

function deactivateSettingsDialog(restoreFocus = true) {
    const wasActive = settingsDialogActive;
    settingsDialogActive = false;
    releaseInert(settingsInerted);
    unmountMidGameSettingsChrome();
    const goToMenu = returningToMenu;
    returningToMenu = false;
    if (!goToMenu) openedSettingsFromMenu = false;

    if (wasActive && restoreFocus && !goToMenu && !isSetupShowing() && !isVisibleModal(byId('gameMenuModal'))) {
        const target = byId('menuBtn') || settingsReturnFocus;
        requestAnimationFrame(() => target?.focus({ preventScroll: true }));
    }
    settingsReturnFocus = null;
}

function bindBackdropDismiss(modal, getActive, onDismiss) {
    if (!modal) return;
    let downOnBackdrop = false;
    const isBackdropEvent = event => {
        if (!getActive() || event.target !== modal) return false;
        if (document.querySelector('.platform-confirm-host')) return false;
        const content = modal.querySelector('.modal-content');
        if (!content || content.style.pointerEvents === 'none') return false;
        const rect = content.getBoundingClientRect();
        return !(event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom);
    };
    modal.addEventListener('pointerdown', event => { downOnBackdrop = isBackdropEvent(event); });
    modal.addEventListener('click', event => {
        const shouldClose = downOnBackdrop && isBackdropEvent(event);
        downOnBackdrop = false;
        if (shouldClose) onDismiss();
    });
}

function bindDialogKeyboard(modal, getActive, onEscape) {
    if (!modal) return;
    modal.addEventListener('keydown', event => {
        if (!getActive() || document.querySelector('.platform-confirm-host')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onEscape();
            return;
        }
        if (event.key === 'Tab') {
            const content = modal.querySelector('.modal-content');
            const list = visibleFocusables(content);
            if (!list.length) return;
            const first = list[0];
            const last = list[list.length - 1];
            const current = document.activeElement;
            if (event.shiftKey && (!content.contains(current) || current === first || current.tagName === 'H2')) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (!content.contains(current) || current === last)) {
                event.preventDefault();
                first.focus();
            }
        }
    });
}

// --- Plain-English Confirmation Guards for Destructive Match Actions ---

async function handleDestructiveCapture(event) {
    if (!isRevampActive()) return;
    const btn = event.target?.closest?.('#gameMenuExitBtn, #gameMenuNewGameBtn, #gameMenuEnd121Btn');
    if (!btn) return;

    if (btn === bypassedConfirmBtn) {
        bypassedConfirmBtn = null;
        return;
    }

    // Tournament Restart already has an explicit tournament guard in setup.js.
    if (btn.id === 'gameMenuNewGameBtn' && game.tournament) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    if (confirmPending) return;
    confirmPending = true;

    let title = 'Confirm action';
    let message = 'Are you sure you want to continue?';
    let confirmLabel = 'Continue';
    const cancelLabel = 'Keep Playing';

    if (btn.id === 'gameMenuExitBtn') {
        if (recordingSession()) {
            title = 'Leave this recorded game?';
            message = 'You will return to the home screen. This match and any local recovery copy remain available on this device.';
            confirmLabel = 'Leave Match';
        } else {
            title = 'Cancel this game?';
            message = 'Current scores and turn history will be cleared, and you will return to the home screen. This cannot be undone.';
            confirmLabel = 'Cancel Game';
        }
    } else if (btn.id === 'gameMenuNewGameBtn') {
        title = 'Restart this match?';
        message = 'Current scores and turn history will be cleared, and a fresh game will start with the same players.';
        confirmLabel = 'Restart Match';
    } else if (btn.id === 'gameMenuEnd121Btn') {
        title = 'End 121 match now?';
        message = 'Finish this match now and open the 121 summary stats.';
        confirmLabel = 'End & Show Stats';
    }

    try {
        const approved = await confirmDialog(message, { title, confirmLabel, cancelLabel });
        if (approved && isRevampActive() && isVisibleModal(byId('gameMenuModal'))) {
            bypassedConfirmBtn = btn;
            btn.click();
        }
    } finally {
        confirmPending = false;
    }
}

// --- Top-Level Mount / Unmount ---

function mountRevamp() {
    if (mounted) {
        renderSettingsMenuStyleRadios();
        return;
    }
    mounted = true;
    mountGameMenuStructure();
    renderSettingsMenuStyleRadios();

    if (isVisibleModal(byId('gameMenuModal'))) {
        activateGameMenuDialog();
    }
    if (isVisibleModal(byId('settingsModal'))) {
        activateSettingsDialog();
    }
}

function unmountRevamp() {
    if (!mounted) return;
    const settingsWasOpen = isVisibleModal(byId('settingsModal'));
    const menuWasOpen = isVisibleModal(byId('gameMenuModal'));

    cancelConfirmation({ restoreFocus: false });
    deactivateGameMenuDialog(false);
    deactivateSettingsDialog(false);
    removeSettingsMenuStyleRadios();
    unmountGameMenuStructure();
    mounted = false;

    if (settingsWasOpen) {
        requestAnimationFrame(() => byId('settingsModalMenuStyle')?.focus({ preventScroll: true }));
    } else if (menuWasOpen) {
        requestAnimationFrame(() => byId('gameMenuModalMenuStyle')?.focus({ preventScroll: true }));
    }
}

function syncRevampState() {
    if (isRevampActive()) {
        mountRevamp();
        if (menuStyleSummaryEl) {
            const label = byId('gameMenuModalMenuStyle')?.selectedOptions?.[0]?.textContent || 'Neon Menu Revamp';
            menuStyleSummaryEl.textContent = `Menu style: ${label}`;
        }
    } else {
        unmountRevamp();
    }
}

export function initNeonMenuRevamp() {
    if (initialized) return;
    initialized = true;

    const gameMenuModal = byId('gameMenuModal');
    const settingsModal = byId('settingsModal');

    if (gameMenuModal) {
        gameMenuModal.addEventListener('click', handleDestructiveCapture, true);
        bindBackdropDismiss(gameMenuModal, () => gameMenuDialogActive, () => byId('gameMenuResumeBtn')?.click());
        bindDialogKeyboard(gameMenuModal, () => gameMenuDialogActive, () => byId('gameMenuResumeBtn')?.click());

        new MutationObserver(() => {
            if (!mounted) return;
            const open = gameMenuModal.style.display !== 'none';
            if (open && !gameMenuDialogActive) activateGameMenuDialog();
            else if (!open && gameMenuDialogActive) deactivateGameMenuDialog();
        }).observe(gameMenuModal, { attributes: true, attributeFilter: ['style'] });
    }

    if (settingsModal) {
        bindBackdropDismiss(settingsModal, () => settingsDialogActive, () => byId('settingsCloseBtn')?.click());
        bindDialogKeyboard(settingsModal, () => settingsDialogActive, () => byId('settingsCloseBtn')?.click());

        new MutationObserver(() => {
            if (!mounted) return;
            const open = settingsModal.style.display !== 'none';
            if (open) {
                const content = settingsModal.querySelector('.modal-content');
                if (content?.classList.contains('hn-dialog') || isSetupShowing()) {
                    // Let home-next.js finish wrapping .hn-menu-card, then render radios cleanly inside it.
                    requestAnimationFrame(() => { if (mounted) renderSettingsMenuStyleRadios(); });
                } else if (!settingsDialogActive) {
                    activateSettingsDialog();
                }
            } else if (settingsDialogActive) {
                deactivateSettingsDialog();
            }
        }).observe(settingsModal, { attributes: true, attributeFilter: ['style'] });

        const settingsContent = settingsModal.querySelector('.modal-content');
        if (settingsContent) {
            new MutationObserver(() => {
                if (!mounted) return;
                if (settingsModal.style.display !== 'none') {
                    if (settingsContent.classList.contains('hn-dialog')) {
                        if (settingsDialogActive) deactivateSettingsDialog(false);
                        requestAnimationFrame(() => { if (mounted) renderSettingsMenuStyleRadios(); });
                    } else if (!isSetupShowing() && !settingsDialogActive) {
                        activateSettingsDialog();
                    }
                }
            }).observe(settingsContent, { attributes: true, attributeFilter: ['class'] });
        }
    }

    // Track whether Customize was opened from the in-game Menu vs Home screen.
    byId('gameMenuVisualBtn')?.addEventListener('click', () => {
        if (isRevampActive()) openedSettingsFromMenu = true;
    }, true);
    byId('settingsBtnSetup')?.addEventListener('click', () => {
        openedSettingsFromMenu = false;
    }, true);

    document.addEventListener('menustylechange', syncRevampState);
    document.addEventListener('appearanceprofilechange', () => {
        if (!document.documentElement.hasAttribute('data-appearance-unified')) return;
        const done = byId('settingsCloseBtn');
        const content = byId('settingsModal')?.querySelector('.modal-content');
        const picker = content?.querySelector(':scope > .menu-style-picker');
        if (picker && done && picker.contains(done)) picker.before(done);
        if (mounted) syncRevampState();
    });
    document.addEventListener('scorerRestored', () => {
        if (mounted && gameMenuDialogActive) {
            updateMatchHeader();
            syncCorrectionControls();
        }
    });
    new MutationObserver(syncRevampState).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-menu-style']
    });

    syncRevampState();
}
