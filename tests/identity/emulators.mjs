// Google's own Auth and Firestore emulators on this computer, demo project only.
// Needs two environment variables:
//   BLAKEOUT_QA_MODULES    node_modules with firebase@10.13.2 and firebase-tools
//   FIRESTORE_EMULATOR_JAR the official Firestore emulator JAR
// Optional: BASE_RULES, the published rules of the target project, in place of firestore.rules.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const PROJECT = 'demo-blakeout-identity';
const modules = process.env.BLAKEOUT_QA_MODULES, jar = process.env.FIRESTORE_EMULATOR_JAR;
if (!modules || !jar) { console.error('Set BLAKEOUT_QA_MODULES and FIRESTORE_EMULATOR_JAR. See dev/PLAYER_IDENTITY_ROLLOUT.md.'); process.exit(2); }
export const sdkFile = name => join(modules, 'firebase', name);
const require = createRequire(join(modules, 'x.js'));

const freePort = () => new Promise(resolve => {
    const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

export async function startEmulators() {
    const work = mkdtempSync(join(tmpdir(), 'blakeout-identity-'));
    const rules = join(work, 'candidate.rules');
    execFileSync('python3', [join(ROOT, 'dev/player-identity/compose_rules.py'), process.env.BASE_RULES || join(ROOT, 'firestore.rules'), rules]);
    const [authPort, storePort] = [await freePort(), await freePort()];
    const { AuthEmulator, SingleProjectMode } = require('firebase-tools/lib/emulator/auth/index.js');
    const auth = new AuthEmulator({ projectId: PROJECT, host: '127.0.0.1', port: authPort, singleProjectMode: SingleProjectMode.ERROR });
    await auth.start();
    const store = spawn('java', ['-Xmx512m', '-jar', jar, '--host', '127.0.0.1', '--port', String(storePort), '--project_id', PROJECT, '--rules', rules, '--single_project_mode', 'true'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [store.stdout, store.stderr]) stream.on('data', chunk => { output += chunk; });
    for (let i = 0; ; i++) {
        if (await fetch(`http://127.0.0.1:${storePort}/`).then(r => r.ok, () => false)) break;
        if (i > 200 || store.exitCode != null) throw new Error('Firestore emulator did not start:\n' + output);
        await new Promise(r => setTimeout(r, 100));
    }
    const authUrl = `http://127.0.0.1:${authPort}`;
    const admin = (path, body) => fetch(`${authUrl}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/${path}`,
        { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
    return {
        authUrl, storePort, log: () => output,
        config: Object.freeze({ enabled: true, selfServiceSignup: false,
            project: { apiKey: 'demo-key', authDomain: 'demo.invalid', projectId: PROJECT, appId: '1:1:web:1' },
            emulator: { auth: authUrl, firestorePort: storePort } }),
        /** A synthetic verified account. Returns its account ID. */
        async person(email, password, { displayName, verified = true } = {}) {
            const { localId, error } = await admin('accounts', { email, password, displayName, emailVerified: verified });
            if (!localId) throw new Error(JSON.stringify(error));
            return localId;
        },
        disable: localId => admin('accounts:update', { localId, disableUser: true }),
        emails: () => fetch(`${authUrl}/emulator/v1/projects/${PROJECT}/oobCodes`).then(r => r.json()).then(r => r.oobCodes),
        /** Read as an administrator, past the rules, to see what is really stored. */
        stored: path => fetch(`http://127.0.0.1:${storePort}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
            { headers: { Authorization: 'Bearer owner' } }).then(async r => r.ok ? r.json() : null),
        async stop() { store.kill(); await auth.stop(); rmSync(work, { recursive: true, force: true }); }
    };
}

export const nodeLoad = url => import(sdkFile({ 'firebase-app.js': 'app/dist/index.mjs', 'firebase-auth.js': 'auth/dist/index.mjs',
    'firebase-firestore-lite.js': 'firestore/lite/dist/index.mjs' }[url.split('/').at(-1)]));

export function reporter(name) {
    let passed = 0, failed = 0;
    return {
        async check(title, work) {
            try { await work(); passed++; console.log('  ok   ' + title); }
            catch (error) { failed++; console.log('  FAIL ' + title + '\n       ' + (error.stack || error).split('\n').slice(0, 4).join('\n       ')); }
        },
        end() { console.log(`${name}: ${passed} passed, ${failed} failed`); if (failed) process.exitCode = 1; }
    };
}
