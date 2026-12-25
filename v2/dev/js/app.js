import { initCelebrations } from './score-celebrations.mjs';
import { initBotBlake } from './botblake.js';
/* ============================================
   App Entry Point
   Screen routing, display dispatcher, PWA
   ============================================ */

import { game, recordingSession, undoWithCooldown, redoWithCooldown, saveActiveGame, clearActiveGame } from './state.js';
import { updateUndoRedoButtons, updatePlayerHeaders, showModal, hideModal } from './ui.js';
import { updateCricketDisplay, initCricketControls } from './cricket.js';
import { updateX01Display, initX01Controls, clearInput } from './x01.js';
import { initChicagoControls } from './chicago.js';
import { initSetupControls, setGameStartCallback, showSetup, showSetupAsOverlay, playAgain } from './setup.js';
import { initTeamBuilder, currentThrower } from './teams.js';
import { initTargetGameControls, updateTargetGameDisplay } from './target_game.js';
import { init121SummaryControls } from './game121.js';
import { getGame, isCricketGame, isTargetGame, isX01Game } from './registry.js';
import { initMenuStyles, registerMenuStyle } from './menu-style.js';
import { initHomeNext } from './home-next.js';
import { initSettings } from './settings.js';
import { initTicTacToeControls, updateTicTacToeDisplay } from './tictactoe.js';
import { initDoubleDownControls, updateDoubleDownDisplay } from './doubledown.js';
import { initTeamCricketControls, updateTeamCricketDisplay } from './teamcricket.js';
// Side-effect import: applies the saved theme before any UI paints.
import './theme.js';
import { initTournamentBridge, renderTournamentControls } from './tournament-bridge.js';
import { initCasualRecording } from './casual-recording.js';
import { APP_BASE_URL, clearBuildCaches, getBuildServiceWorker } from './build-context.js';
import { confirmDialog } from './confirm-dialog.js';

// --- Safe element helper ---
function on(id, event, handler) {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener(event, handler);
    }
}

// --- Master Display Updater ---

function updateDisplay() {
    const effectiveType = game.chicago ? game.chicago.currentGameType : game.type;
    const isCricket = isCricketGame(effectiveType);
    const isX01 = isX01Game(effectiveType);
    const isTarget = isTargetGame(effectiveType);
    const isTicTacToe = effectiveType === 'tictactoe';
    const isDoubleDown = effectiveType === 'doubledown';
    const isTeamCricket = effectiveType === 'teamcricket';
    const gameScreen = document.getElementById('gameScreen');
    const isCricketCategoryTarget = isTarget && getGame(effectiveType)?.category === 'cricket';
    const scoreboardFamily = isX01 ? 'x01'
        : (isCricket || isCricketCategoryTarget || isDoubleDown || isTeamCricket) ? 'cricket'
            : '';
    if (scoreboardFamily) gameScreen.dataset.scoreboardFamily = scoreboardFamily;
    else delete gameScreen.dataset.scoreboardFamily;

    // Show/hide game areas
    const cricketMain = document.getElementById('cricketMain');
    cricketMain.classList.toggle('hidden', !isCricket);
    cricketMain.classList.toggle('minnesota-layout', effectiveType === 'minnesota');
    document.getElementById('x01Main').classList.toggle('hidden', isCricket || isTarget || isTicTacToe || isDoubleDown || isTeamCricket);
    document.getElementById('targetGameMain').classList.toggle('hidden', !isTarget);
    document.getElementById('ticTacToeMain').classList.toggle('hidden', !isTicTacToe);
    document.getElementById('doubleDownMain').classList.toggle('hidden', !isDoubleDown);
    document.getElementById('teamCricketMain').classList.toggle('hidden', !isTeamCricket);
    document.getElementById('cricketControls').classList.toggle('hidden', !isCricket);
    document.getElementById('x01Controls').classList.toggle('hidden', isCricket || isTarget || isTicTacToe || isDoubleDown || isTeamCricket);
    document.getElementById('targetGameControls').classList.toggle('hidden', !isTarget);
    document.getElementById('ticTacToeControls').classList.toggle('hidden', !isTicTacToe);
    document.getElementById('doubleDownControls').classList.toggle('hidden', !isDoubleDown);
    document.getElementById('teamCricketControls').classList.toggle('hidden', !isTeamCricket);

    if (isCricket) {
        updateCricketDisplay();
    } else if (isTarget) {
        updateTargetGameDisplay();
    } else if (isTicTacToe) {
        updateTicTacToeDisplay();
    } else if (isDoubleDown) {
        updateDoubleDownDisplay();
    } else if (isTeamCricket) {
        updateTeamCricketDisplay();
    } else {
        updateX01Display();
    }

    updateUndoRedoButtons();
}

// --- Game Start Callback ---

setGameStartCallback(() => {
    updateDisplay();
    updateUndoRedoButtons();
    renderTournamentControls();
    document.dispatchEvent(new CustomEvent('blakeoutGameStarted'));
});

// --- Score Keypad Modal (Minnesota) ---

let keypadInput = '';
let keypadTarget = '';

function initKeypadControls() {
    initCelebrations();
    const showKeypad = () => {
        document.getElementById('scoreKeypadTitle').textContent = `Score for ${keypadTarget}${recordingSession() ? (keypadTarget === 'Bed' ? ' (3 darts)' : ' (1 dart)') : ''}`;
        document.getElementById('keypadDisplay').textContent = keypadInput || '0';
        showModal('scoreKeypadModal');
    };
    document.addEventListener('showScoreKeypad', (e) => {
        keypadTarget = e.detail.target;
        keypadInput = '';
        game.minnesotaInput = { target: keypadTarget, input: keypadInput };
        saveActiveGame();
        showKeypad();
    });
    document.addEventListener('scorerRestored', () => {
        if (!game.minnesotaInput) { hideModal('scoreKeypadModal'); return; }
        keypadTarget = game.minnesotaInput.target;
        keypadInput = game.minnesotaInput.input;
        showKeypad();
    });

    document.querySelectorAll('[data-keypad]').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.keypad;
            if (val === 'CLR') {
                keypadInput = '';
                document.getElementById('keypadDisplay').textContent = '0';
            } else if (val === 'OK') {
                const scoreValue = parseInt(keypadInput) || 0;
                if (scoreValue < 0 || scoreValue > 180) return;
                if (recordingSession()) {
                    const valid = keypadTarget === 'Triples' ? scoreValue >= 3 && scoreValue <= 60 && scoreValue % 3 === 0 :
                        keypadTarget === 'Doubles' ? (scoreValue >= 2 && scoreValue <= 40 && scoreValue % 2 === 0) || scoreValue === 50 :
                            keypadTarget === 'Bed' && scoreValue >= 3 && scoreValue <= 180;
                    if (!valid) { alert('Enter the actual score of this qualifying dart, or all three darts for a Bed.'); return; }
                }

                const thrower = game.teamMode
                    ? (currentThrower(game.currentPlayer)?.name || null)
                    : null;
                game.pendingDarts.push({
                    target: keypadTarget,
                    multiplier: 1,
                    specialScore: scoreValue,
                    thrower
                });

                hideModal('scoreKeypadModal');
                keypadInput = '';
                keypadTarget = '';
                game.minnesotaInput = null;
                saveActiveGame();
                updateDisplay();
            } else {
                keypadInput += val;
                if (parseInt(keypadInput) > 180) keypadInput = '180';
                document.getElementById('keypadDisplay').textContent = keypadInput || '0';
            }
            if (keypadTarget) {
                game.minnesotaInput = { target: keypadTarget, input: keypadInput };
                saveActiveGame();
            }
        });
    });

    on('keypadCancelBtn', 'click', () => {
        hideModal('scoreKeypadModal');
        keypadInput = '';
        keypadTarget = '';
        game.minnesotaInput = null;
        saveActiveGame();
    });
}

// --- Game Menu ---

let bypassedConfirmBtn = null;
let confirmPending = false;

// --- Plain-English Confirmation Guards for Destructive Match Actions ---

async function handleDestructiveCapture(event) {
    const btn = event.target?.closest?.('#gameMenuExitBtn, #gameMenuNewGameBtn, #gameMenuEnd121Btn');
    if (!btn) return;

    if (btn === bypassedConfirmBtn) {
        bypassedConfirmBtn = null;
        return;
    }

    // Recorded restarts already have their own protection in playAgain().
    if (btn.id === 'gameMenuNewGameBtn' && recordingSession()) return;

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

    const matchPlayers = game.players;
    const session = recordingSession();
    try {
        const approved = await confirmDialog(message, { title, confirmLabel, cancelLabel });
        if (approved && matchPlayers === game.players && session === recordingSession() &&
            getComputedStyle(document.getElementById('gameMenuModal')).display !== 'none') {
            bypassedConfirmBtn = btn;
            btn.click();
        }
    } finally {
        confirmPending = false;
    }
}

function initGameMenuControls() {
    document.getElementById('gameMenuModal')?.addEventListener('click', handleDestructiveCapture, true);
    on('menuBtn', 'click', () => {
        const redoBtn = document.getElementById('gameMenuRedoBtn');
        if (redoBtn) redoBtn.style.display = game.redoHistory && game.redoHistory.length > 0 ? 'block' : 'none';
        // Surface "End Game & Show Stats" only for 121 (needed for infinite legs).
        const end121Btn = document.getElementById('gameMenuEnd121Btn');
        if (end121Btn) end121Btn.style.display = game.game121 ? 'block' : 'none';
        showModal('gameMenuModal');
    });

    on('gameMenuEnd121Btn', 'click', async () => {
        hideModal('gameMenuModal');
        const mod = await import('./game121.js');
        mod.show121MatchSummary();
    });

    on('gameMenuUndoBtn', 'click', () => {
        hideModal('gameMenuModal');
        undoWithCooldown(() => {
            const effectiveType = game.chicago ? game.chicago.currentGameType : game.type;
            if (!isCricketGame(effectiveType)) {
                game.x01Input = null;
                clearInput();
            }
            updateDisplay();
            updateUndoRedoButtons();
        });
    });

    on('gameMenuRedoBtn', 'click', () => {
        hideModal('gameMenuModal');
        redoWithCooldown(() => {
            const effectiveType = game.chicago ? game.chicago.currentGameType : game.type;
            if (!isCricketGame(effectiveType)) {
                game.x01Input = null;
                clearInput();
            }
            updateDisplay();
            updateUndoRedoButtons();
        });
    });

    on('gameMenuResumeBtn', 'click', () => {
        hideModal('gameMenuModal');
    });

    on('gameMenuNewGameBtn', 'click', () => {
        hideModal('gameMenuModal');
        playAgain();
    });

    on('gameMenuSettingsBtn', 'click', () => {
        hideModal('gameMenuModal');
        // Save game and show setup as overlay — game stays alive underneath
        saveActiveGame();
        showSetupAsOverlay();
    });

    on('gameMenuExitBtn', 'click', () => {
        hideModal('gameMenuModal');
        if (!recordingSession()) {
            // Retire the confirmed guest match before setup and unload can save it again.
            game.players = [];
        }
        clearActiveGame();
        showSetup();
    });

    on('gameMenuUpdateBtn', 'click', async () => {
        const btn = document.getElementById('gameMenuUpdateBtn');
        if (btn) {
            btn.textContent = 'Updating...';
            btn.disabled = true;
        }
        try {
            if ('caches' in window) {
                await clearBuildCaches(caches);
            }
            if ('serviceWorker' in navigator) {
                const reg = await getBuildServiceWorker(navigator.serviceWorker);
                if (reg) {
                    await reg.update();
                    if (reg.waiting) reg.waiting.postMessage('skipWaiting');
                }
            }
            setTimeout(() => window.location.reload(true), 300);
        } catch (e) {
            if (btn) {
                btn.textContent = 'Update failed';
                btn.disabled = false;
            }
        }
    });
}

// --- Winner Modal ---

function initWinnerModalControls() {
    on('winnerCancelBtn', 'click', () => {
        hideModal('winnerModal');
        undoWithCooldown(() => {
            const effectiveType = game.chicago ? game.chicago.currentGameType : game.type;
            if (!isCricketGame(effectiveType)) {
                game.x01Input = null;
                clearInput();
            }
            updateDisplay();
            updateUndoRedoButtons();
        });
    });

    on('playAgainBtn', 'click', () => {
        playAgain();
    });

    on('newGameBtn', 'click', () => {
        showSetup();
    });
}

// --- Chicago Events ---

function initChicagoEvents() {
    document.addEventListener('chicagoLegReady', () => {
        updateDisplay();
        updateUndoRedoButtons();
    });
}

// --- 121 Game Events ---

function initGame121Events() {
    document.addEventListener('game121LegReady', () => {
        updateDisplay();
        updateUndoRedoButtons();
    });
}

// --- Undo/Redo for Cricket (global buttons) ---

function initGlobalUndoRedo() {
    // pointerdown matches the rest of the touch-optimized buttons so a tap
    // never gets eaten by scroll-disambiguation or a stray pointerup.
    on('undoBtn', 'pointerdown', (e) => {
        e.preventDefault();
        undoWithCooldown(() => {
            updateDisplay();
            updateUndoRedoButtons();
        });
    });

    on('redoBtn', 'pointerdown', (e) => {
        e.preventDefault();
        redoWithCooldown(() => {
            updateDisplay();
            updateUndoRedoButtons();
        });
    });
}

// --- PWA Service Worker ---

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    // Reload exactly once when a new SW takes control — standard pattern,
    // avoids multi-tab reload loops from per-tab statechange handlers.
    // Only reload if an SW was ALREADY controlling this page: on the very
    // first install (fresh device / fresh profile) the page was served
    // straight from the network, so a reload is pointless and jarring —
    // and it can interrupt a game being set up.
    const hadController = !!navigator.serviceWorker.controller;
    let reloadedOnce = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloadedOnce) return;
        reloadedOnce = true;
        window.location.reload();
    });

    navigator.serviceWorker.register(new URL('sw.js', APP_BASE_URL).href, { scope: APP_BASE_URL }).then(reg => {
        reg.update().catch(() => {});
        if (reg.waiting) reg.waiting.postMessage('skipWaiting');
        reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    // New SW installed alongside an existing one — activate it.
                    newWorker.postMessage('skipWaiting');
                }
            });
        });
    }).catch(() => {});
}

function initUpdateButton() {
    const btn = document.getElementById('updateAppBtn');
    const status = document.getElementById('updateStatus');
    if (!btn) return;

    btn.addEventListener('click', async () => {
        if (status) status.textContent = 'Checking for updates...';
        btn.disabled = true;

        try {
            // Reset only this app; DEV and production share the same origin.
            if ('serviceWorker' in navigator) {
                const reg = await getBuildServiceWorker(navigator.serviceWorker);
                if (reg) await reg.unregister();
            }
            if ('caches' in window) {
                await clearBuildCaches(caches);
            }
            if (status) status.textContent = 'Reloading with latest version...';
            setTimeout(() => window.location.reload(true), 300);
        } catch (e) {
            if (status) status.textContent = 'Update failed. Try refreshing the page.';
            btn.disabled = false;
        }
    });
}

// --- Init with error isolation ---

function safeInit(name, fn) {
    try {
        fn();
    } catch (e) {
        console.error(`[BlakeOut] ${name} failed:`, e);
        if (!['settings', 'serviceWorker', 'updateButton', 'tournamentBridge', 'casualRecording'].includes(name)) window.BlakeOutStartup?.fail(name);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    safeInit('setup', initSetupControls);
    safeInit('homeNext', initHomeNext);
    safeInit('botBlake', initBotBlake);
    safeInit('teams', initTeamBuilder);
    safeInit('cricket', initCricketControls);
    safeInit('x01', initX01Controls);
    safeInit('chicago', initChicagoControls);
    safeInit('targetGame', () => initTargetGameControls(updateDisplay));
    safeInit('ticTacToe', initTicTacToeControls);
    safeInit('doubleDown', initDoubleDownControls);
    safeInit('teamCricket', initTeamCricketControls);
    safeInit('game121Summary', () => init121SummaryControls(
        // "Play Again": go back to setup with all current settings preserved.
        // playAgain() doesn't re-init game121 state, so this is the safe path.
        () => showSetup(),
        () => showSetup()
    ));
    safeInit('keypad', initKeypadControls);
    safeInit('gameMenu', initGameMenuControls);
    safeInit('menuStyle', () => {
        registerMenuStyle('fable52', 'Fable 5.2');
        registerMenuStyle('astra62', 'Astra 6.2');
        registerMenuStyle('neon', 'Neon');
        initMenuStyles();
    });
    safeInit('winnerModal', initWinnerModalControls);
    safeInit('chicagoEvents', initChicagoEvents);
    safeInit('game121Events', initGame121Events);
    safeInit('undoRedo', initGlobalUndoRedo);
    safeInit('settings', initSettings);
    safeInit('serviceWorker', registerServiceWorker);
    safeInit('updateButton', initUpdateButton);
    safeInit('tournamentBridge', initTournamentBridge);
    safeInit('casualRecording', initCasualRecording);
    window.BlakeOutStartup?.ready();
});

// Save game on page unload (refresh, close, update)
window.addEventListener('beforeunload', () => {
    if (game.players.length > 0) {
        saveActiveGame();
    }
});
