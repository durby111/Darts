// Several people signed in on one tablet at once. Each person gets a separate
// Firebase app kept in memory only: closing or reloading the page signs everyone
// out, and the Omni and anonymous scorer sign-ins are never touched.
import { SDK, assertIdentityConfig } from './config.mjs';
import { createCloud, problem } from './cloud.mjs';

const FRESH_SECONDS = 300;
export const SESSION_MS = 12 * 60 * 60 * 1000 - 5 * 60 * 1000;   // just inside the server's 12 hours

const signInProblem = error => {
    const code = String(error?.code || '');
    if (/network|timeout/.test(code)) return problem('offline', "Can't reach sign-in. Check the internet connection. You can keep scoring as a guest.");
    if (/too-many/.test(code)) return problem('wait', 'Too many tries. Wait a few minutes, then try again.');
    // One message for every credential failure, so this never confirms who has an account.
    if (/invalid|wrong-password|user-not-found|user-disabled|missing/.test(code)) return problem('refused', 'That email and password did not work.');
    return error?.code && !code.startsWith('auth/') ? error : problem('failed', 'Sign-in did not work. Try again.');
};

export function createSessions({ config, hostname, load = path => import(path), now = Date.now, onChange = () => {} }) {
    const live = new Map();
    let sdkPromise, busy = false;

    async function sdks() {
        assertIdentityConfig(config, hostname);
        sdkPromise ||= Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore-lite.js'].map(file => load(`${SDK}/${file}`)));
        try { return await sdkPromise; }
        catch { sdkPromise = null; throw problem('offline', "Can't load sign-in. Check the internet connection. You can keep scoring as a guest."); }
    }

    async function open() {
        const [apps, auth, store] = await sdks();
        const { apiKey, authDomain, projectId, appId } = config.project;
        const app = apps.initializeApp({ apiKey, authDomain, projectId, appId }, 'blakeout-player-' + crypto.randomUUID());
        const session = { app, async close() {
            try { if (session.auth) await auth.signOut(session.auth); }
            finally { await apps.deleteApp(app); }
        } };
        try {
            session.auth = auth.initializeAuth(app, { persistence: auth.inMemoryPersistence });
            const db = store.getFirestore(app);
            if (config.emulator) {
                auth.connectAuthEmulator(session.auth, config.emulator.auth, { disableWarnings: true });
                store.connectFirestoreEmulator(db, '127.0.0.1', config.emulator.firestorePort);
            }
            return { session, auth, store, db };
        } catch (error) { await session.close(); throw error; }
    }

    async function exclusive(work) {
        if (busy) throw problem('busy', 'Another sign-in is still finishing.');
        busy = true;
        try { return await work(); }
        catch (error) { throw signInProblem(error); }
        finally { busy = false; }
    }

    async function drop(uid) {
        const session = live.get(uid);
        if (!session) return;
        live.delete(uid);
        onChange();
        await session.close();
    }

    return {
        signIn: (email, password) => exclusive(async () => {
            const { session, auth, store, db } = await open();
            try {
                const { user } = await auth.signInWithEmailAndPassword(session.auth, email.trim(), password);
                await auth.reload(user);
                const { claims } = await auth.getIdTokenResult(user, true);
                const age = now() / 1000 - Number(claims.auth_time);
                if (user.isAnonymous || claims.sub !== user.uid || session.auth.currentUser !== user
                    || !Number.isFinite(age) || age < -60 || age > FRESH_SECONDS) {
                    throw problem('stale', 'A fresh sign-in is needed. Check the clock on this device, then try again.');
                }
                if (!user.emailVerified || claims.email_verified !== true) {
                    throw problem('unverified', 'This email address has not been confirmed yet. Open the link in the confirmation email, then sign in.');
                }
                const label = (user.displayName || user.email.split('@')[0]).trim().slice(0, 40) || 'Player';
                const uid = user.uid;
                const previous = live.get(uid);
                live.set(uid, { uid, label, expiresAt: Number(claims.auth_time) * 1000 + SESSION_MS,
                    close: session.close, cloud: createCloud({ sdk: store, db, uid }) });
                if (previous) await previous.close();
                onChange();
                return { uid, label };
            } catch (error) { await session.close().catch(() => {}); throw error; }
        }),
        /** Creates an account and stops: nobody is signed in until the email is confirmed. */
        signUp: (email, password) => exclusive(async () => {
            if (config.selfServiceSignup !== true) throw problem('closed', 'New accounts are not open yet.');
            if (password.length < 10) throw problem('weak', 'Use at least 10 characters for the password.');
            const { session, auth } = await open();
            try {
                const { user } = await auth.createUserWithEmailAndPassword(session.auth, email.trim(), password);
                await auth.sendEmailVerification(user);
            } catch (error) {
                if (/weak-password/.test(error?.code)) throw problem('weak', 'Choose a stronger password.');
                // An existing address gets the same answer as a new one.
                if (!/email-already-in-use/.test(error?.code)) throw error;
            } finally { await session.close().catch(() => {}); }
        }),
        signOut: drop,
        list: () => [...live.values()].filter(s => s.expiresAt > now()).map(({ uid, label }) => ({ uid, label })),
        /** The signed-in player's own store, or null once signed out or expired. */
        cloud(uid) {
            const session = live.get(uid);
            if (!session) return null;
            if (session.expiresAt > now()) return session.cloud;
            drop(uid).catch(() => {});
            return null;
        },
        closeAll: () => Promise.all([...live.keys()].map(drop))
    };
}
