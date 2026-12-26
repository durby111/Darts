// Release gate for per-player accounts on a shared tablet. Read before any
// Firebase code loads. Both switches stay false, and project stays null, until
// the backend review in dev/PLAYER_IDENTITY_ROLLOUT.md has been approved.
export const PLAYER_IDENTITY = Object.freeze({
    enabled: false,
    selfServiceSignup: false,
    // The exact approved web config: apiKey, authDomain, projectId, appId.
    project: null,
    // Loopback test servers only: { auth: 'http://127.0.0.1:9099', firestorePort: 8080 }
    emulator: null
});

export const SDK = 'https://www.gstatic.com/firebasejs/10.13.2';

/** Throws unless this exact configuration may be used from this page. */
export function assertIdentityConfig(config, hostname) {
    if (config?.enabled !== true) throw new Error('Player accounts are not available yet.');
    const project = config.project;
    if (!project || !['apiKey', 'authDomain', 'projectId', 'appId'].every(key => typeof project[key] === 'string' && project[key])) {
        throw new Error('Player accounts are not configured.');
    }
    const demo = project.projectId.startsWith('demo-');
    const loopback = hostname === '127.0.0.1' || hostname === 'localhost';
    // A demo project can only be an emulator, and an emulator can only be local.
    if (demo !== !!config.emulator || (config.emulator && !loopback)) {
        throw new Error('Player accounts are not configured for this address.');
    }
    if (config.emulator && !/^http:\/\/127\.0\.0\.1:\d+$/.test(config.emulator.auth)) {
        throw new Error('The test sign-in service must be on this computer.');
    }
    return project;
}
