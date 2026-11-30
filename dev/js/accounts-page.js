import {
    initPlatform, subscribeAccount, getAccount, sendAccountLink, completeAccountLink,
    isAccountLink, accountEmailLinkAvailable, signOutAccount, saveProfile, getProfile, listMyResults,
    registerAccount, signInAccount, sendAccountVerification, resetAccountPassword, refreshAccount, accountProviderAvailability,
    signInAccountProvider, completeAccountProviderRedirect
} from './platform.js';
import { GAME_REGISTRY } from './registry.js';

const $ = id => document.getElementById(id);
let records = [];
let unavailableHistory = [];
let accountGeneration = 0;
let renderedAccount;
let accountSession = 0;
let recordRequest = 0;
let verificationRefresh = null;
let redirectProvider = null;
let providers = { google: { enabled: false }, apple: { enabled: false } };
const signInButtons = ['passwordSignIn', 'passwordRegister', 'passwordReset', 'sendLink', 'completeLink', 'googleSignIn', 'appleSignIn', 'providerRedirect'];
const operations = new Set();
const buttonOwners = new Map();

function status(message, error = false) {
    $('accountStatus').textContent = message;
    $('accountStatus').classList.toggle('platform-error', error);
    $('accountStatus').setAttribute('role', error ? 'alert' : 'status');
}

function showError(error) {
    if (['auth/weak-password', 'auth/password-does-not-meet-requirements'].includes(error.code)) {
        status('Password requirements were not met. For a new account, use 10–4096 characters with uppercase, lowercase, a number and a special character. If this continues, check the current DEV password policy.', true);
        return;
    }
    const code = error.code ? `${error.code}: ` : '';
    status(`${code}${error.message || error} Check Firebase setup below if configuration or permissions are unavailable.`, true);
}

function finishOperation(operation) {
    operations.delete(operation);
    for (const button of operation.buttons) {
        if (buttonOwners.get(button) !== operation) continue;
        buttonOwners.delete(button);
        button.disabled = operation.disabled.get(button);
    }
}

function beginOperation(buttons, nextAccount) {
    buttons = buttons.filter(Boolean);
    if (buttons.some(button => buttonOwners.has(button))) return null;
    const operation = { buttons, disabled: new Map(buttons.map(button => [button, button.disabled])), user: getAccount(), session: accountSession, nextAccount };
    operations.add(operation);
    for (const button of buttons) {
        buttonOwners.set(button, operation);
        button.disabled = true;
    }
    return operation;
}

function isCurrentOperation(operation) {
    return operations.has(operation) && operation.session === accountSession
        && operation.user === getAccount();
}

function accountForEmail(email) {
    const expected = email.trim().toLowerCase();
    return user => !!user && !user.isAnonymous && user.email?.toLowerCase() === expected;
}

async function action(button, callback, nextAccount) {
    const operation = beginOperation(Array.isArray(button) ? button : [button], nextAccount);
    if (!operation) return;
    const isCurrent = () => isCurrentOperation(operation);
    try { await callback(isCurrent); }
    catch (error) { if (isCurrent()) showError(error); }
    finally { finishOperation(operation); }
}

function renderRecords(uid) {
    const summary = {};
    $('records').replaceChildren();
    for (const record of records) {
        const item = document.createElement('p');
        item.className = 'platform-data-row';
        item.style.overflowWrap = 'anywhere';
        const date = typeof record.createdAt === 'number'
            ? new Date(record.createdAt).toLocaleDateString() : '';
        const source = record.source === 'casual' ? 'Casual · scorekeeper-recorded' : 'Tournament · organizer-recorded';
        item.textContent = `${date} · ${source} · ${record.gameType} · Match ${record.matchId}`;
        $('records').append(item);
        const seenGames = new Set();
        for (const player of record.perPlayer || []) {
            if ((player.playerId || player.id) !== uid) continue;
            const type = player.gameType || record.gameType;
            const game = summary[type] ||= { matches: 0, points: 0, marks: 0, darts: 0 };
            if (!seenGames.has(type)) game.matches += 1;
            seenGames.add(type);
            game.points += Number(player.points || 0);
            game.marks += Number(player.marks || 0);
            game.darts += Number(player.darts || 0);
        }
    }
    $('lifetimeSummary').replaceChildren();
    for (const [type, counters] of Object.entries(summary)) {
        const item = document.createElement('p');
        item.className = 'platform-data-row';
        const cricket = ['cricket', 'teamcricket'].includes(GAME_REGISTRY.find(game => game.id === type)?.engine);
        const rate = counters.darts ? ((cricket ? counters.marks * 3 : counters.points) / counters.darts).toFixed(2) : '—';
        item.textContent = `${type}: ${counters.matches} matches · ${counters.darts} actual darts · ${cricket ? counters.marks + ' marks' : counters.points + ' points'} · ${rate} ${cricket ? 'MPR' : 'PPD'}`;
        $('lifetimeSummary').append(item);
    }
    if (!records.length) $('records').textContent = 'No recorded matches for this verified player ID yet.';
    $('exportRecords').disabled = false;
}

async function refreshRecords() {
    const user = getAccount();
    const uid = user?.uid;
    const generation = accountGeneration;
    const request = ++recordRequest;
    const isCurrent = () => generation === accountGeneration && getAccount() === user
        && request === recordRequest;
    let loaded;
    let unavailable = [];
    try { loaded = await listMyResults({ onUnavailable: sources => { unavailable = sources; } }); }
    catch (error) { if (isCurrent()) throw error; return; }
    if (!isCurrent()) return;
    unavailableHistory = unavailable;
    records = loaded.sort((a, b) => b.createdAt - a.createdAt);
    renderRecords(uid);
    if (unavailableHistory.length) {
        const warning = document.createElement('p');
        const sources = unavailableHistory.map(source => source === 'tournament' ? 'tournament records' : 'some linked casual records');
        warning.textContent = `History incomplete: ${sources.join(' and ')} are unavailable to this account. Displayed totals and export include accessible records only.`;
        $('records').append(warning);
    }
}

async function renderAccount(user) {
    if (renderedAccount !== user) {
        renderedAccount = user;
        accountSession += 1;
        $('accountPassword').value = '';
        for (const operation of operations) {
            // Login and logout may own one expected identity transition. An
            // unrelated account change releases the old UI without cancelling
            // or retrying the provider request itself.
            if (operation.nextAccount?.(user)) {
                operation.user = user;
                operation.session = accountSession;
                operation.nextAccount = null;
            } else finishOperation(operation);
        }
    }
    const generation = ++accountGeneration;
    const signedIn = !!user && !user.isAnonymous;
    const verified = signedIn && user.emailVerified;
    $('signInPanel').hidden = signedIn;
    $('verificationPanel').hidden = !signedIn || verified;
    $('accountControls').hidden = !signedIn;
    $('verificationIdentity').textContent = signedIn && !verified ? `Signed in as ${user.email}` : '';
    $('profilePanel').hidden = !verified;
    $('recordsPanel').hidden = !verified;
    $('identity').textContent = '';
    $('displayName').value = '';
    $('records').replaceChildren();
    $('lifetimeSummary').replaceChildren();
    $('exportRecords').disabled = true;
    records = [];
    unavailableHistory = [];
    if (!verified) {
        status(signedIn
            ? 'You are signed in, but your email is not verified. Verify it before accessing profiles, records, or organizer actions.'
            : 'Sign in with email and password, or create an account and verify your email.');
        return;
    }
    $('identity').textContent = `${user.email} · Your stable player ID: ${user.uid}`;
    status('Signed in with a verified email address.');
    try {
        const profile = await getProfile();
        if (generation !== accountGeneration || getAccount() !== user) return;
        $('displayName').value = profile?.name || '';
        await refreshRecords();
    } catch (error) {
        if (generation === accountGeneration && getAccount() === user) showError(error);
    }
}

async function passwordAuth(create) {
    if (!$('passwordForm').reportValidity()) return;
    const email = $('accountEmail').value;
    const buttons = [...signInButtons];
    if (create) buttons.push('sendVerification');
    const operation = beginOperation(buttons.map($), accountForEmail(email));
    if (!operation) return;
    try {
        if (create) {
            await registerAccount(email, $('accountPassword').value, { remember: $('rememberAccount').checked === true });
            if (isCurrentOperation(operation)) status('Account created. Check your verification email, then return here. Private features remain locked until verification.');
        } else {
            await signInAccount(email, $('accountPassword').value, { remember: $('rememberAccount').checked === true });
        }
    } catch (error) { if (isCurrentOperation(operation)) showError(error); }
    finally {
        if (isCurrentOperation(operation)) $('accountPassword').value = '';
        finishOperation(operation);
    }
}

function renderProviders() {
    providers = accountProviderAvailability();
    for (const [name, label] of [['google', 'Google'], ['apple', 'Apple']]) {
        const button = $(name + 'SignIn');
        button.disabled = !providers[name]?.enabled || buttonOwners.has(button);
        button.textContent = providers[name]?.enabled ? `Continue with ${label}` : `${label} — not enabled yet`;
    }
    $('providerSignInHint').textContent = Object.values(providers).some(item => item.enabled)
        ? 'Choose a sign-in method. A provider window will open; email and password remain available.'
        : 'Google and Apple sign-in are not enabled for DEV yet.';
}

async function providerAuth(name, mode = 'popup') {
    if (!providers[name]?.enabled || (mode === 'redirect' && !providers[name]?.redirectEnabled)) return;
    // The popup's UID is unknown until Firebase returns. Any account change
    // ends this operation's UI ownership; the account subscription renders a
    // successful sign-in without guessing identity from email or provider name.
    const operation = beginOperation(signInButtons.map($));
    if (!operation) return;
    redirectProvider = null;
    $('providerRedirect').hidden = true;
    try {
        status(mode === 'redirect' ? 'Opening provider sign-in in this tab…' : 'Complete sign-in in the provider window.');
        await signInAccountProvider(name, mode, { remember: $('rememberAccount').checked === true });
    } catch (error) {
        if (isCurrentOperation(operation)) {
            const canceled = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code);
            status(error.message, !canceled);
            if (error.code === 'auth/popup-blocked' && providers[name].redirectEnabled) {
                redirectProvider = name;
                $('providerRedirect').hidden = false;
            }
        }
    } finally {
        finishOperation(operation);
        renderProviders();
        $('providerRedirect').disabled = !redirectProvider;
    }
}

$('googleSignIn').addEventListener('click', () => providerAuth('google'));
$('appleSignIn').addEventListener('click', () => providerAuth('apple'));
$('providerRedirect').addEventListener('click', () => {
    if (redirectProvider) providerAuth(redirectProvider, 'redirect');
});

async function refreshVerificationOnReturn() {
    const user = getAccount();
    if (!user || user.isAnonymous || user.emailVerified || verificationRefresh?.user === user) return;
    const refresh = { user };
    verificationRefresh = refresh;
    try { await refreshAccount(); }
    catch (error) { if (getAccount() === user) showError(error); }
    finally { if (verificationRefresh === refresh) verificationRefresh = null; }
}

$('passwordForm').addEventListener('submit', event => {
    event.preventDefault();
    passwordAuth(false);
});
$('passwordRegister').addEventListener('click', () => passwordAuth(true));
$('recoveryPanel').addEventListener('toggle', () => {
    if ($('recoveryPanel').open && !$('recoveryEmail').value) $('recoveryEmail').value = $('accountEmail').value;
});
$('recoveryForm').addEventListener('submit', event => {
    event.preventDefault();
    if ($('passwordReset').disabled || !$('recoveryForm').reportValidity()) return;
    return action($('passwordReset'), async isCurrent => {
        try {
            await resetAccountPassword($('recoveryEmail').value);
        } catch (error) {
            if (isCurrent()) status(error?.code === 'auth/too-many-requests'
                ? 'Too many password reset requests. Wait and try again.'
                : 'Could not request a reset email right now. Check the address and try again.', true);
            return;
        }
        if (isCurrent()) status('If this email has a password account, check its inbox and spam folder for reset instructions.');
    });
});
$('sendVerification').addEventListener('click', () => action($('sendVerification'), async isCurrent => {
    await sendAccountVerification();
    if (isCurrent()) status('Verification email sent. Open it and return here to unlock your account.');
}));
$('refreshVerification').addEventListener('click', () => action($('refreshVerification'), refreshAccount));
window.addEventListener('focus', refreshVerificationOnReturn);
// A frozen Back-cache document must not retain another account's private UI.
// Only presentation is cleared; Firebase persistence and saved games are untouched.
window.addEventListener('pagehide', () => renderAccount(null));
window.addEventListener('pageshow', () => renderAccount(getAccount()));
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshVerificationOnReturn();
});

function setEmailLinkReturn(returning) {
    $('sendLink').hidden = returning;
    $('completeLink').hidden = !returning;
    $('linkHelp').hidden = !returning;
}

async function emailLinkAuth(complete) {
    if (!accountEmailLinkAvailable() || getAccount() || !$('emailForm').reportValidity()) return;
    const email = $('linkEmail').value;
    const finish = complete || isAccountLink();
    if (finish && !isAccountLink()) return;
    await action(signInButtons.map($), async isCurrent => {
        try {
            if (finish) {
                await completeAccountLink(email, { remember: $('rememberAccount').checked === true });
                if (isCurrent()) setEmailLinkReturn(false);
            } else {
                await sendAccountLink(email);
                if (isCurrent()) status('Check your inbox for a sign-in link. Open it and confirm this email address.');
            }
        } catch {
            if (isCurrent()) status(finish
                ? 'This link could not sign you in. Use the email it was sent to, or request a new link.'
                : 'Could not request a sign-in link. Try email and password or reset your password.', true);
        }
    }, finish ? accountForEmail(email) : undefined);
}

$('emailForm').addEventListener('submit', event => {
    event.preventDefault();
    return emailLinkAuth(false);
});
$('completeLink').addEventListener('click', () => emailLinkAuth(true));
$('profileForm').addEventListener('submit', event => {
    event.preventDefault();
    action(event.submitter || $('profileForm').querySelector('button[type="submit"]'), async isCurrent => {
        await saveProfile($('displayName').value);
        if (isCurrent()) status('Public display name saved to your verified player ID.');
    });
});
$('signOut').addEventListener('click', () => action($('signOut'), signOutAccount, user => !user));
$('refreshRecords').addEventListener('click', () => action($('refreshRecords'), refreshRecords));
$('exportRecords').addEventListener('click', () => {
    const user = getAccount();
    if (!user?.emailVerified || user.isAnonymous || renderedAccount !== user || $('exportRecords').disabled) return;
    const content = JSON.stringify({ format: 'blakeout-dev-results-v1', playerId: user.uid, exportedAt: new Date().toISOString(), results: records, historyComplete: unavailableHistory.length === 0, unavailableSources: unavailableHistory }, null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'blakeout-dev-my-results.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

try {
    await initPlatform();
    subscribeAccount(renderAccount);
    const returningAccount = getAccount();
    try { await completeAccountProviderRedirect(); }
    catch (error) { if (getAccount() === returningAccount) status(error.message, true); }
    $('emailLinkPanel').hidden = !accountEmailLinkAvailable();
    $('sendLink').disabled = !accountEmailLinkAvailable();
    for (const id of ['passwordSignIn', 'passwordRegister', 'passwordReset']) $(id).disabled = false;
    renderProviders();
    if (isAccountLink()) {
        if (!getAccount()) {
            setEmailLinkReturn(true);
            $('emailLinkPanel').open = true;
        }
        if (!getAccount()) status('Email link detected. Confirm the receiving email address to finish sign-in.');
    } else await refreshVerificationOnReturn();
} catch (error) { showError(error); }
