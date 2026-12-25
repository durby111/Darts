/* Omni is limited to signed-in accounts while it is being tested.
   This keeps ordinary visitors out. It is a page check, not a security boundary.
   Its own named Firebase app leaves the scorer's anonymous sign-in alone, and
   the scorer restores the account asynchronously so its header can show the real sign-in status. */
const SDK_BASE = 'https://www.gstatic.com/firebasejs/10.13.2';
const APP_NAME = 'blakeout-omni-access';

const MESSAGES = {
    'auth/invalid-email': 'That email address looks incomplete. It should look like name@example.com.',
    'auth/missing-password': 'Enter your password.',
    'auth/invalid-credential': "That email and password don't match. Tap Show to check your password, or tap Forgot password.",
    'auth/invalid-login-credentials': "That email and password don't match. Tap Show to check your password, or tap Forgot password.",
    'auth/user-not-found': "That email and password don't match. Tap Show to check your password, or tap Forgot password.",
    'auth/wrong-password': "That email and password don't match. Tap Show to check your password, or tap Forgot password.",
    'auth/user-disabled': 'This account has been turned off.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
    'auth/network-request-failed': "Can't reach sign-in. Check the internet connection, then try again.",
    'auth/operation-not-allowed': "Email sign-in isn't turned on for BlakeOut yet."
};
export const accessMessage = error => MESSAGES[error?.code] || 'Sign-in did not work. Try again.';

/** onChange gets { state: 'checking' | 'in' | 'out' | 'unavailable', email } */
export function createAccess(onChange, load = loadAuth) {
    let started = null, auth, sdk;

    function start() {
        if (started) return started;
        onChange({ state: 'checking', email: '' });
        started = load().then(loaded => {
            ({ auth, sdk } = loaded);
            sdk.onAuthStateChanged(auth, user => {
                const allowed = !!user && !user.isAnonymous;
                onChange({ state: allowed ? 'in' : 'out', email: allowed ? user.email || '' : '' });
                // An account turned off since last time gets signed out; being offline changes nothing.
                if (allowed) user.reload().catch(() => {});
            });
        }).catch(error => {
            console.warn('[Omni] sign-in unavailable:', error?.message || error);
            started = null;
            onChange({ state: 'unavailable', email: '' });
        });
        return started;
    }

    return {
        start,
        async signIn(email, password) {
            await start();
            if (!auth) throw Object.assign(new Error('offline'), { code: 'auth/network-request-failed' });
            await sdk.signInWithEmailAndPassword(auth, email, password);
        },
        async resetPassword(email) {
            await start();
            if (!auth) throw Object.assign(new Error('offline'), { code: 'auth/network-request-failed' });
            try { await sdk.sendPasswordResetEmail(auth, email); }
            catch (error) { if (error?.code !== 'auth/user-not-found') throw error; } // don't reveal who has an account
        },
        async signOut() { if (auth) await sdk.signOut(auth); }
    };
}

async function loadAuth() {
    const [{ firebaseConfig }, apps, sdk] = await Promise.all([
        import('../../../../js/firebase-config.js'), import(`${SDK_BASE}/firebase-app.js`), import(`${SDK_BASE}/firebase-auth.js`)
    ]);
    const app = apps.getApps().find(a => a.name === APP_NAME) || apps.initializeApp(firebaseConfig, APP_NAME);
    return { sdk, auth: sdk.getAuth(app) };
}
