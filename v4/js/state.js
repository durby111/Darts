/* ============================================
   State Management
   Game state, undo/redo, localStorage configs
   ============================================ */

import { BUILD_STORAGE } from './build-context.js';
import { win121ConfigValue } from './game121-modes.mjs';

// Singleton game state
export let game = {
    type: '501',
    players: [],
    currentPlayer: 0,
    currentInput: '',
    cricketPoints: true,
    minnesotaCutthroat: false,
    minnesotaPlaces: null,
    cricketTargets: [],
    finishType: 'double-out',
    pendingDarts: [],
    completedRounds: 0,
    undoHistory: [],
    redoHistory: [],
    chicago: null,
    game121: null,
    baseball: null,
    bermuda: null,
    golf: null,
    shanghai: null,
    countUp: null,
    gotcha: null,
    hammer: null,
    sharkTank: null,
    dash:null,
    ticTacToe: null,
    robinHood: null,
    doubleDown: null,
    teamCricket: null,
    // Team mode (Phase 2). When teamMode is true, game.players[] still has
    // exactly two entries — Home and Away — which the scoring engine treats
    // as the two "players". The actual humans throwing live in
    // game.teams[i].members and rotate per-turn.
    teamMode: false,
    teams: null,
    tournament: null,
    recording: null,
    scoringRecords: null,
    x01Input: null,
    minnesotaInput: null
};

// Undo/Redo cooldown
const BUTTON_COOLDOWN = 500;
let undoCooldown = false;
let redoCooldown = false;

export function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

export function recordingSession(state = game) {
    return state.recording || state.tournament || null;
}

export function resetGameState(newState) {
    Object.assign(game, newState);
}

// --- Undo/Redo System ---

function snapshot() {
    return {
        players: deepClone(game.players),
        currentPlayer: game.currentPlayer,
        completedRounds: game.completedRounds,
        pendingDarts: deepClone(game.pendingDarts),
        currentInput: game.currentInput,
        cricketTargets: deepClone(game.cricketTargets),
        countUp: game.countUp ? deepClone(game.countUp) : null,
        gotcha: game.gotcha ? deepClone(game.gotcha) : null,
        hammer: game.hammer ? deepClone(game.hammer) : null,
        sharkTank: game.sharkTank ? deepClone(game.sharkTank) : null,
        dash: game.dash ? deepClone(game.dash) : null,
        ticTacToe: game.ticTacToe ? deepClone(game.ticTacToe) : null,
        robinHood: game.robinHood ? deepClone(game.robinHood) : null,
        doubleDown: game.doubleDown ? deepClone(game.doubleDown) : null,
        teamCricket: game.teamCricket ? deepClone(game.teamCricket) : null,
        chicago: game.chicago ? deepClone(game.chicago) : null,
        game121: game.game121 ? deepClone(game.game121) : null,
        baseball: game.baseball ? deepClone(game.baseball) : null,
        bermuda: game.bermuda ? deepClone(game.bermuda) : null,
        golf: game.golf ? deepClone(game.golf) : null,
        shanghai: game.shanghai ? deepClone(game.shanghai) : null,
        // Snapshot teams so undo rolls back rotationIndex too.
        teams: game.teams ? deepClone(game.teams) : null,
        tournament: !game.minnesotaPlaces?.locked && game.tournament ? deepClone(game.tournament) : null,
        recording: !game.minnesotaPlaces?.locked && game.recording ? deepClone(game.recording) : null,
        scoringRecords: !game.minnesotaPlaces?.locked && game.scoringRecords ? deepClone(game.scoringRecords) : null,
        x01Input: game.x01Input ? deepClone(game.x01Input) : null,
        minnesotaPlaces: game.minnesotaPlaces ? deepClone(game.minnesotaPlaces) : null,
        minnesotaInput: game.minnesotaInput ? deepClone(game.minnesotaInput) : null,
        timestamp: Date.now()
    };
}

function restore(state) {
    game.players = state.players;
    game.currentPlayer = state.currentPlayer;
    game.completedRounds = state.completedRounds;
    game.pendingDarts = state.pendingDarts;
    game.currentInput = state.currentInput;
    if (state.cricketTargets !== undefined) game.cricketTargets = state.cricketTargets;
    if (state.countUp !== undefined) game.countUp = state.countUp;
    if (state.gotcha !== undefined) game.gotcha = state.gotcha;
    if (state.hammer !== undefined) game.hammer = state.hammer;
    if (state.sharkTank !== undefined) game.sharkTank = state.sharkTank;
    if (state.dash !== undefined) game.dash=state.dash;
    if (state.ticTacToe !== undefined) game.ticTacToe = state.ticTacToe;
    if (state.robinHood !== undefined) game.robinHood = state.robinHood;
    if (state.doubleDown !== undefined) game.doubleDown = state.doubleDown;
    if (state.teamCricket !== undefined) game.teamCricket = state.teamCricket;
    ['chicago', 'game121', 'baseball', 'bermuda', 'golf', 'shanghai'].forEach(key => {
        if (state[key] !== undefined) game[key] = state[key];
    });
    if (state.teams !== undefined) game.teams = state.teams;
    // Placement undo never rewinds the already decided primary result.
    if (!game.minnesotaPlaces?.locked) {
        game.tournament = state.tournament || null;
        game.recording = state.recording || null;
        game.scoringRecords = state.scoringRecords || null;
    }
    game.minnesotaPlaces = state.minnesotaPlaces || null;
    game.x01Input = state.x01Input || null;
    game.minnesotaInput = state.minnesotaInput || null;
}

export function saveGameState() {
    game.undoHistory.push(snapshot());
    game.redoHistory = [];

    // Tournament engines persist after mutation, with this undo entry included.
    if (!recordingSession()) saveActiveGame();
}

export function undoLastAction(onAfterRestore) {
    if (!game.minnesotaPlaces?.locked && ['pending', 'saving', 'saved'].includes(recordingSession()?.status)) return;
    if (game.undoHistory.length === 0) return;
    game.redoHistory.push(snapshot());
    restore(game.undoHistory.pop());
    if (onAfterRestore) onAfterRestore();
    saveActiveGame();
    document.dispatchEvent(new CustomEvent('scorerRestored'));
}

export function redoLastAction(onAfterRestore) {
    if (!game.minnesotaPlaces?.locked && ['pending', 'saving', 'saved'].includes(recordingSession()?.status)) return;
    if (game.redoHistory.length === 0) return;
    game.undoHistory.push(snapshot());
    restore(game.redoHistory.pop());
    if (onAfterRestore) onAfterRestore();
    saveActiveGame();
    document.dispatchEvent(new CustomEvent('scorerRestored'));
}

export function undoWithCooldown(onAfterRestore) {
    if (undoCooldown || game.undoHistory.length === 0) return;
    undoCooldown = true;
    undoLastAction(onAfterRestore);
    setTimeout(() => { undoCooldown = false; }, BUTTON_COOLDOWN);
}

export function redoWithCooldown(onAfterRestore) {
    if (redoCooldown || game.redoHistory.length === 0) return;
    redoCooldown = true;
    redoLastAction(onAfterRestore);
    setTimeout(() => { redoCooldown = false; }, BUTTON_COOLDOWN);
}

export function canUndo() {
    return game.undoHistory.length > 0;
}

export function canRedo() {
    return game.redoHistory.length > 0;
}

// --- Cricket Initialization ---

// Chaos Cricket: draw 6 unique random numbers (1–20) + Bull. Sorted
// descending so the board reads like a normal cricket sheet.
export function generateChaosTargets() {
    const pool = [];
    for (let n = 1; n <= 20; n++) pool.push(n);
    // Fisher–Yates partial shuffle — take 6.
    for (let i = pool.length - 1; i > pool.length - 1 - 6; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const picked = pool.slice(-6).sort((a, b) => b - a).map(String);
    picked.push('Bull');
    return picked;
}

// Wild Card Cricket draws six unique values from 7–20. Unlike Chaos,
// their row positions matter because each still-unmarked value is replaced
// after every turn, so preserve draw order rather than sorting.
export function generateWildcardTargets() {
    const pool = [];
    for (let n = 7; n <= 20; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 6).map(String).concat('Bull');
}

export function createCricketTargetState() {
    return {
        marks: 0,
        closed: false,
        closedInOneTurn: false,
        marksBeforeClose: 0,
        showBoobie: false,
        maxMarks: 3
    };
}

// Brisket's confirmed rule: six consecutive numbered targets, optional Bull.
export function brisketTargets(start = 1, bull = true) {
    if (!Number.isInteger(start) || start < 1 || start > 15) throw new RangeError('Brisket starts from 1 to 15: six targets within 1–20.');
    const targets = Array.from({ length: 6 }, (_, index) => String(start + index));
    return bull ? [...targets, 'Bull'] : targets;
}

export function initCricket(type, includeBulls = false, brisketOptions = {}) {
    let targets;
    if (type === 'cricket' || type === 'quickie' || type === 'cutthroat') {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull'];
    } else if (type === 'brisket') {
        targets = brisketTargets(brisketOptions.start ?? 1, brisketOptions.bull !== false);
    } else if (type === 'spanish') {
        targets = includeBulls
            ? ['20', '19', '18', '17', '16', '15', '14', '13', '12', '11', '10', 'Bull']
            : ['20', '19', '18', '17', '16', '15', '14', '13', '12', '11', '10'];
    } else if (type === 'bullshit') {
        targets = Array.from({ length: 10 }, (_, i) => String(10 - i));
        if (includeBulls) targets.push('Bull');
    } else if (type === 'chaos') {
        targets = generateChaosTargets();
    } else if (type === 'wildcard') {
        targets = generateWildcardTargets();
    } else if (type === 'minnesota') {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull', 'Triples', 'Doubles', 'Bed'];
    } else {
        targets = ['20', '19', '18', '17', '16', '15', 'Bull'];
    }

    game.cricketTargets = targets;

    const data = {};
    targets.forEach(t => {
        data[t] = createCricketTargetState();
    });
    return data;
}

// --- Live Game Save/Restore (survives page reload, exit to setup, updates) ---

const ACTIVE_GAME_KEY = BUILD_STORAGE.activeGame;
const ACTIVE_GAME_IMPORT_KEY = BUILD_STORAGE.legacyImport;
const MATCH_RECOVERY_PREFIX = BUILD_STORAGE.matchRecoveryPrefix;
const CASUAL_RECOVERY_PREFIX = BUILD_STORAGE.casualRecoveryPrefix;

function recoveryKey(session) {
    return (session.source === 'casual' ? CASUAL_RECOVERY_PREFIX : MATCH_RECOVERY_PREFIX) + session.resultId;
}

function archivePreviousTournament(nextResultId = null) {
    const stored = localStorage.getItem(ACTIVE_GAME_KEY);
    if (!stored) return;
    let previous;
    try { previous = JSON.parse(stored); } catch { return; }
    const tournament = recordingSession(previous);
    if (tournament?.resultId && tournament.resultId !== nextResultId && tournament.status !== 'saved') {
        localStorage.setItem(recoveryKey(tournament), stored);
    }
}

function compactTournamentSnapshot(snapshot) {
    const session = recordingSession(snapshot);
    if (!session) return snapshot;
    if (!snapshot.minnesotaPlaces?.locked && session.status === 'saved') {
        snapshot.undoHistory = [];
        snapshot.redoHistory = [];
        delete session.pendingResult;
        snapshot.scoringRecords = snapshot.scoringRecords && {
            id: snapshot.scoringRecords.id,
            legs: snapshot.scoringRecords.legs.map(({ id, gameType, winnerId }) => ({ id, gameType, winnerId, turns: [] }))
        };
        snapshot.players.forEach(player => { player.history = []; });
        return snapshot;
    }
    if (!snapshot.minnesotaPlaces?.locked && ['pending', 'saving'].includes(session.status)) {
        // Confirmation already locks undo. The immutable ledger also supplies pendingResult.records.
        snapshot.undoHistory = [];
        snapshot.redoHistory = [];
        if (session.pendingResult?.records) {
            delete session.pendingResult.records;
            snapshot.pendingRecordsFromLedger = true;
        }
        return snapshot;
    }

    // Undo/redo ledgers are prefixes of the current leg; store raw turns only once.
    // Keep an explicit fallback for unusual/non-prefix legacy histories.
    const activeLegs = new Map((snapshot.scoringRecords?.legs || []).map(leg => [leg.id, leg]));
    const pool = new Map(activeLegs);
    for (const entry of [...snapshot.undoHistory, ...snapshot.redoHistory]) {
        for (const leg of entry.scoringRecords?.legs || []) {
            if (!pool.has(leg.id) || pool.get(leg.id).turns.length < leg.turns.length) pool.set(leg.id, leg);
        }
    }
    const compactHistory = history => history.map(entry => {
        const records = entry.scoringRecords;
        if (!records || !records.legs.every(leg => leg.turns.every((turn, i) => pool.get(leg.id)?.turns[i]?.id === turn.id))) return entry;
        const { scoringRecords, ...rest } = entry;
        return {
            ...rest,
            scoringCursor: {
                id: records.id,
                legs: records.legs.map(leg => ({ id: leg.id, winnerId: leg.winnerId, turnCount: leg.turns.length }))
            }
        };
    });
    snapshot.undoHistory = compactHistory(snapshot.undoHistory);
    snapshot.redoHistory = compactHistory(snapshot.redoHistory);
    const values = [];
    const valueIds = new Map();
    const intern = value => {
        const key = JSON.stringify(value);
        if (!valueIds.has(key)) {
            valueIds.set(key, values.length);
            values.push(value);
        }
        return valueIds.get(key);
    };
    const shareContext = history => history.map(entry => {
        const { players, teams, tournament, recording, ...rest } = entry;
        return {
            ...rest,
            playerRefs: players.map(player => {
                if (!player.cricketData) return intern(player);
                const { cricketData, ...fields } = player;
                return intern({ ...fields, cricketDataRef: intern(cricketData) });
            }),
            tournamentContextRef: intern({ teams, tournament, recording })
        };
    });
    snapshot.undoHistory = shareContext(snapshot.undoHistory);
    snapshot.redoHistory = shareContext(snapshot.redoHistory);
    snapshot.historyValuePool = values;
    snapshot.scoringRecordPool = [...pool.values()].filter(leg => leg !== activeLegs.get(leg.id));
    return snapshot;
}

function expandTournamentSnapshot(snapshot) {
    const pool = new Map([
        ...(snapshot.scoringRecords?.legs || []),
        ...(snapshot.scoringRecordPool || [])
    ].map(leg => [leg.id, leg]));
    const expandHistory = history => (history || []).map(entry => {
        if (entry.playerRefs) {
            const { playerRefs, tournamentContextRef, ...rest } = entry;
            entry = {
                ...rest,
                ...deepClone(snapshot.historyValuePool[tournamentContextRef]),
                players: playerRefs.map(index => {
                    const player = deepClone(snapshot.historyValuePool[index]);
                    if (player.cricketDataRef === undefined) return player;
                    const { cricketDataRef, ...fields } = player;
                    return { ...fields, cricketData: deepClone(snapshot.historyValuePool[cricketDataRef]) };
                })
            };
        }
        if (!entry.scoringCursor) return entry;
        const { scoringCursor, ...rest } = entry;
        return {
            ...rest,
            scoringRecords: {
                id: scoringCursor.id,
                legs: scoringCursor.legs.map(cursor => {
                    const leg = pool.get(cursor.id);
                    if (!leg || cursor.turnCount > leg.turns.length) throw new Error('Incomplete tournament undo ledger.');
                    return { ...leg, winnerId: cursor.winnerId, turns: leg.turns.slice(0, cursor.turnCount) };
                })
            }
        };
    });
    const session = recordingSession(snapshot);
    if (snapshot.pendingRecordsFromLedger && session?.pendingResult) {
        session.pendingResult.records = deepClone(snapshot.scoringRecords);
    }
    return {
        ...snapshot,
        undoHistory: expandHistory(snapshot.undoHistory),
        redoHistory: expandHistory(snapshot.redoHistory)
    };
}

function pruneSavedRecoveries(session) {
    localStorage.removeItem(recoveryKey(session));
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) {
        if (!key?.startsWith(MATCH_RECOVERY_PREFIX) && !key?.startsWith(CASUAL_RECOVERY_PREFIX)) continue;
        let saved;
        try { saved = JSON.parse(localStorage.getItem(key)); } catch { continue; }
        if (recordingSession(saved || {})?.status === 'saved') localStorage.removeItem(key);
    }
}

export function saveActiveGame() {
    const snapshot = {
        type: game.type,
        players: deepClone(game.players),
        currentPlayer: game.currentPlayer,
        currentInput: game.currentInput,
        cricketPoints: game.cricketPoints,
        minnesotaCutthroat: game.type === 'minnesota' && game.minnesotaCutthroat === true,
        cricketTargets: game.cricketTargets,
        finishType: game.finishType,
        pendingDarts: deepClone(game.pendingDarts),
        completedRounds: game.completedRounds,
        chicago: game.chicago ? deepClone(game.chicago) : null,
        game121: game.game121 ? deepClone(game.game121) : null,
        baseball: game.baseball ? deepClone(game.baseball) : null,
        bermuda: game.bermuda ? deepClone(game.bermuda) : null,
        golf: game.golf ? deepClone(game.golf) : null,
        shanghai: game.shanghai ? deepClone(game.shanghai) : null,
        countUp: game.countUp ? deepClone(game.countUp) : null,
        gotcha: game.gotcha ? deepClone(game.gotcha) : null,
        hammer: game.hammer ? deepClone(game.hammer) : null,
        sharkTank: game.sharkTank ? deepClone(game.sharkTank) : null,
        dash: game.dash ? deepClone(game.dash) : null,
        ticTacToe: game.ticTacToe ? deepClone(game.ticTacToe) : null,
        robinHood: game.robinHood ? deepClone(game.robinHood) : null,
        doubleDown: game.doubleDown ? deepClone(game.doubleDown) : null,
        teamCricket: game.teamCricket ? deepClone(game.teamCricket) : null,
        teamMode: game.teamMode || false,
        teams: game.teams ? deepClone(game.teams) : null,
        tournament: game.tournament ? deepClone(game.tournament) : null,
        recording: game.recording ? deepClone(game.recording) : null,
        scoringRecords: game.scoringRecords ? deepClone(game.scoringRecords) : null,
        x01Input: game.x01Input ? deepClone(game.x01Input) : null,
        minnesotaPlaces: game.minnesotaPlaces ? deepClone(game.minnesotaPlaces) : null,
        minnesotaInput: game.minnesotaInput ? deepClone(game.minnesotaInput) : null,
        undoHistory: (recordingSession() || game.minnesotaPlaces || (game.players.some(p => p.bot) || game.teams?.some(t => t.members.some(m => m.bot)))) ? game.undoHistory : (game.dash||['cricket','minnesota'].includes(game.ticTacToe?.variant)) ? game.undoHistory.slice(-20) : [],
        redoHistory: (recordingSession() || game.minnesotaPlaces || (game.players.some(p => p.bot) || game.teams?.some(t => t.members.some(m => m.bot)))) ? game.redoHistory : (game.dash||['cricket','minnesota'].includes(game.ticTacToe?.variant)) ? game.redoHistory.slice(-20) : [],
        timestamp: Date.now()
    };
    try {
        const session = recordingSession();
        archivePreviousTournament(session?.resultId);
        const stored = JSON.stringify(compactTournamentSnapshot(snapshot));
        if (ACTIVE_GAME_IMPORT_KEY) localStorage.setItem(ACTIVE_GAME_IMPORT_KEY, '1');
        localStorage.setItem(ACTIVE_GAME_KEY, stored);
        if (game.minnesotaPlaces?.locked) {
            // One stable key per continuation: reload/retry/undo update its local
            // record without duplicating or editing the primary scoring result.
            localStorage.setItem(ACTIVE_GAME_KEY + '_places_' + game.minnesotaPlaces.id, JSON.stringify({
                ...deepClone(game.minnesotaPlaces), minnesotaCutthroat: game.minnesotaCutthroat,
                primaryResultId: session?.resultId || null,
                players: game.players.map(p => ({ id: p.id, name: p.name, score: p.score })),
                teams: game.teams ? deepClone(game.teams) : null
            }));
        }
        if (session?.status === 'saved') {
            pruneSavedRecoveries(session);
        } else if (session && ['pending', 'saving'].includes(session.status)) {
            localStorage.setItem(recoveryKey(session), stored);
        }
        return true;
    } catch (e) {
        console.warn('[BlakeOut] Failed to save game:', e);
        if (recordingSession()) {
            document.dispatchEvent(new CustomEvent('tournamentStorageError'));
        }
        return false;
    }
}

export function loadActiveGame() {
    try {
        let stored = localStorage.getItem(ACTIVE_GAME_KEY);
        if (ACTIVE_GAME_IMPORT_KEY && !localStorage.getItem(ACTIVE_GAME_IMPORT_KEY)) {
            if (stored === null) {
                const legacy = localStorage.getItem('blakeout_next_active_game');
                let parsed;
                try { parsed = JSON.parse(legacy); } catch { /* Invalid legacy data is not imported. */ }
                if (parsed && typeof parsed.type === 'string' && Array.isArray(parsed.players) && parsed.players.length) {
                    // Preserve the entire snapshot, including a legacy DEV tournament ledger.
                    localStorage.setItem(ACTIVE_GAME_KEY, legacy);
                    stored = legacy;
                }
            }
            localStorage.setItem(ACTIVE_GAME_IMPORT_KEY, '1');
        }
        if (!stored) return null;
        return expandTournamentSnapshot(JSON.parse(stored));
    } catch {
        return null;
    }
}

export function clearActiveGame() {
    try {
        archivePreviousTournament();
        if (ACTIVE_GAME_IMPORT_KEY) localStorage.setItem(ACTIVE_GAME_IMPORT_KEY, '1');
        localStorage.removeItem(ACTIVE_GAME_KEY);
    } catch (error) {
        console.warn('[BlakeOut] Failed to clear game:', error);
    }
}

export function localRecordingRecoveries(source = 'casual') {
    const found = new Map();
    try {
        const prefix = source === 'casual' ? CASUAL_RECOVERY_PREFIX : MATCH_RECOVERY_PREFIX;
        for (const key of Object.keys(localStorage)) {
            if (!key.startsWith(prefix) && key !== ACTIVE_GAME_KEY) continue;
            let saved;
            try { saved = JSON.parse(localStorage.getItem(key)); } catch { continue; }
            const session = recordingSession(saved || {});
            if (!session || (session.source || 'tournament') !== source) continue;
            if (!found.has(session.resultId) || saved.timestamp >= found.get(session.resultId).timestamp) found.set(session.resultId, saved);
        }
    } catch { /* The setup panel remains usable without local storage. */ }
    return [...found.values()].sort((a, b) => b.timestamp - a.timestamp);
}

export function restoreActiveGame(snapshot) {
    snapshot = expandTournamentSnapshot(snapshot);
    Object.assign(game, {
        type: snapshot.type,
        players: snapshot.players,
        currentPlayer: snapshot.currentPlayer,
        currentInput: snapshot.currentInput || '',
        cricketPoints: snapshot.type === 'minnesota' && snapshot.minnesotaCutthroat === true ? true : snapshot.cricketPoints,
        minnesotaPlaces: snapshot.type === 'minnesota' ? deepClone(snapshot.minnesotaPlaces || null) : null,
        minnesotaCutthroat: snapshot.type === 'minnesota' && snapshot.minnesotaCutthroat === true,
        cricketTargets: snapshot.cricketTargets || [],
        finishType: snapshot.finishType,
        pendingDarts: snapshot.pendingDarts || [],
        completedRounds: snapshot.completedRounds || 0,
        undoHistory: snapshot.undoHistory || [],
        redoHistory: snapshot.redoHistory || [],
        chicago: snapshot.chicago || null,
        game121: snapshot.game121 || null,
        baseball: snapshot.baseball || null,
        bermuda: snapshot.bermuda || null,
        golf: snapshot.golf || null,
        shanghai: snapshot.shanghai || null,
        countUp: snapshot.countUp || null,
        gotcha: snapshot.gotcha || null,
        hammer: snapshot.hammer || null,
        sharkTank: snapshot.sharkTank || null,
        dash: snapshot.dash || null,
        ticTacToe: snapshot.ticTacToe || null,
        robinHood: snapshot.robinHood || null,
        doubleDown: snapshot.doubleDown || null,
        teamCricket: snapshot.teamCricket || null,
        teamMode: snapshot.teamMode || false,
        teams: snapshot.teams || null,
        tournament: snapshot.tournament || null,
        recording: snapshot.recording || null,
        scoringRecords: snapshot.scoringRecords || null,
        // Older production currentInput may be an already committed quick
        // score. Only explicit x01Input carries resumable expression/mode data.
        x01Input: snapshot.x01Input || null,
        minnesotaInput: snapshot.minnesotaInput || null
    });
}

// --- localStorage Config Management ---

export function getConfigs() {
    const stored = localStorage.getItem('blakeout_next_configs');
    return stored ? JSON.parse(stored) : { lastConfig: null, savedConfigs: [] };
}

export function saveConfigs(configs) {
    try {
        localStorage.setItem('blakeout_next_configs', JSON.stringify(configs));
    } catch (e) {
        console.warn('[BlakeOut] Failed to save configs:', e);
    }
}

export function getCurrentConfig() {
    return {
        playerSkills: [1,2,3,4,5,6,7,8].map(i => document.getElementById(`player${i}Skill`)?.value || 'off'),
        gameType: document.getElementById('gameType').value,
        finishType: document.getElementById('finishType').value,
        numPlayers: document.getElementById('numPlayers').value,
        player1: document.getElementById('player1').value,
        player2: document.getElementById('player2').value,
        player3: document.getElementById('player3').value,
        player4: document.getElementById('player4').value,
        sharkStrikeLimit: document.getElementById('sharkStrikeLimit').value,
        ...Object.fromEntries([5,6,7,8].map(i=>['player'+i,document.getElementById('player'+i).value])),
        cricketPoints: document.getElementById('cricketPoints').checked,
        minnesotaCutthroat: document.getElementById('gameType').value === 'minnesota' && document.getElementById('minnesotaCutthroat')?.checked === true,
        spanishBulls: document.getElementById('spanishBulls').checked,
        brisketStart: Number(document.getElementById('brisketStart')?.value || 1),
        brisketBulls: document.getElementById('brisketBulls')?.checked !== false,
        dashMode:document.getElementById('dashMode').value,
        dashStart:document.getElementById('dashStart').value,
        ticTacToeVariant: document.getElementById('ticTacToeVariant').value,
        game121Mode: document.getElementById('game121Mode').value,
        game121Solo: document.getElementById('game121SoloMode').checked,
        game121Penalty: document.getElementById('legLossPenalty121').value,
        game121WinIncrement: win121ConfigValue(document.getElementById('legWinIncrement121').value),
        dartsPerLeg: document.getElementById('dartsPerLeg').value,
        totalLegs121: document.getElementById('totalLegs121').value,
        baseballVariant: document.getElementById('baseballVariant')?.value,
        bermudaVariant: document.getElementById('bermudaVariant')?.value,
        golfVariant: document.getElementById('golfVariant')?.value,
        shanghaiVariant: document.getElementById('shanghaiVariant')?.value,
        teamCricketRules: document.getElementById('teamCricketRules')?.value,
        uiScale: document.getElementById('uiScale')?.value || '1.0',
        timestamp: Date.now()
    };
}

export function applyConfig(config) {
    [1,2,3,4,5,6,7,8].forEach(i => { const el = document.getElementById(`player${i}Skill`); if (el) el.value = config.playerSkills?.[i-1] || 'off'; });
    document.getElementById('gameType').value = config.gameType || '501';
    document.getElementById('finishType').value = config.finishType || 'double-out';
    document.getElementById('numPlayers').value = config.numPlayers || '2';
    document.getElementById('player1').value = config.player1 || 'Home';
    document.getElementById('player2').value = config.player2 || 'Away';
    document.getElementById('player3').value = config.player3 || 'Player 3';
    document.getElementById('player4').value = config.player4 || 'Player 4';
    document.getElementById('sharkStrikeLimit').value=config.sharkStrikeLimit||'3';
    for(let i=5;i<=8;i++)document.getElementById('player'+i).value=config['player'+i]||'Player '+i;
    document.getElementById('cricketPoints').checked = config.cricketPoints !== false;
    if (document.getElementById('minnesotaCutthroat')) document.getElementById('minnesotaCutthroat').checked = config.gameType === 'minnesota' && config.minnesotaCutthroat === true;
    document.getElementById('spanishBulls').checked = config.spanishBulls || false;
    const brisketStart = document.getElementById('brisketStart');
    if (brisketStart) brisketStart.value = String(Number.isInteger(Number(config.brisketStart)) && Number(config.brisketStart) >= 1 && Number(config.brisketStart) <= 15 ? Number(config.brisketStart) : 1);
    const brisketBulls = document.getElementById('brisketBulls');
    if (brisketBulls) brisketBulls.checked = config.brisketBulls !== false;
    document.getElementById('dashMode').value=config.dashMode==='pick'?'pick':'random';
    document.getElementById('dashStart').value=Number(config.dashStart)>=1&&Number(config.dashStart)<=20?String(config.dashStart):'20';
    document.getElementById('ticTacToeVariant').value = ['cricket','minnesota'].includes(config.ticTacToeVariant) ? config.ticTacToeVariant : 'standard';
    document.getElementById('game121Mode').value = ['vs','split','highscore','coop'].includes(config.game121Mode) ? config.game121Mode : 'vs';
    document.getElementById('game121SoloMode').checked = !!config.game121Solo;
    document.getElementById('legLossPenalty121').value = config.game121Penalty || '1';
    document.getElementById('legWinIncrement121').value = win121ConfigValue(config.game121WinIncrement);
    document.dispatchEvent(new CustomEvent('blakeout121ConfigRestored'));
    if (config.dartsPerLeg) document.getElementById('dartsPerLeg').value = config.dartsPerLeg;
    if (config.totalLegs121) document.getElementById('totalLegs121').value = config.totalLegs121;
    const variantMap = {
        baseballVariant: 'baseballVariant',
        bermudaVariant: 'bermudaVariant',
        golfVariant: 'golfVariant',
        shanghaiVariant: 'shanghaiVariant',
        teamCricketRules: 'teamCricketRules'
    };
    Object.entries(variantMap).forEach(([key, id]) => {
        const el = document.getElementById(id);
        if (el && config[key]) el.value = config[key];
    });

    // UI Scale
    const scale = config.uiScale || '1.0';
    const scaleSlider = document.getElementById('uiScale');
    const scaleLabel = document.getElementById('uiScaleValue');
    if (scaleSlider) scaleSlider.value = scale;
    if (scaleLabel) scaleLabel.textContent = `${Math.round(parseFloat(scale) * 100)}%`;
    document.documentElement.style.setProperty('--ui-scale', scale);

    // Trigger change events to update visibility
    document.getElementById('numPlayers').dispatchEvent(new Event('change'));
    document.getElementById('gameType').dispatchEvent(new CustomEvent('change', { detail: { restoringConfig: true } }));
}

// --- 121: the dart limit is per player; dartsThrown counts everyone's darts this leg ---

/** Darts thrown this leg by the player who has just thrown. */
export function darts121PerPlayer() {
    return 3 * Math.ceil(game.game121.dartsThrown / 3 / Math.max(1, game.players.length));
}

/** Darts the player about to throw still has. */
export function darts121Left() {
    const rounds = Math.floor(game.game121.dartsThrown / 3 / Math.max(1, game.players.length));
    return Math.max(0, game.game121.dartsPerLeg - 3 * rounds);
}

/** True once every player has used all their darts. */
export function darts121Gone() {
    return game.game121.dartsThrown >= game.game121.dartsPerLeg * Math.max(1, game.players.length);
}
