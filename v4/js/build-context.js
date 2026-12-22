// Derive isolation from this deployed module's location, never from cosmetic
// DEV labels or the currently open page's query string.
export const APP_BASE_URL = new URL('../', import.meta.url).href;
export const IS_DEV_BUILD = new URL(APP_BASE_URL).pathname.endsWith('/dev/');

const pageURL = new URL(typeof location === 'undefined' ? APP_BASE_URL : location.href || APP_BASE_URL);
export const LOCAL_TOURNAMENT = pageURL.pathname.startsWith(new URL('local/', APP_BASE_URL).pathname) || pageURL.searchParams.get('localTournament') === '1';

export const BUILD_STORAGE = Object.freeze({
    activeGame: LOCAL_TOURNAMENT ? 'blakeout_next_local_active_game' : IS_DEV_BUILD ? 'blakeout_next_dev_active_game' : 'blakeout_next_active_game',
    legacyImport: LOCAL_TOURNAMENT ? null : IS_DEV_BUILD ? 'blakeout_next_dev_active_game_imported' : null,
    matchRecoveryPrefix: LOCAL_TOURNAMENT ? 'blakeout_next_local_match_' : IS_DEV_BUILD ? 'blakeout_next_dev_match_' : 'blakeout_next_match_',
    casualRecoveryPrefix: LOCAL_TOURNAMENT ? 'blakeout_next_local_casual_' : IS_DEV_BUILD ? 'blakeout_next_dev_casual_' : 'blakeout_next_casual_'
});

export function isBuildCache(name) {
    return name.startsWith('blakeout-next-');
}

export async function clearBuildCaches(cacheStorage) {
    const keys = await cacheStorage.keys();
    await Promise.all(keys.filter(isBuildCache).map(key => cacheStorage.delete(key)));
}

export async function getBuildServiceWorker(serviceWorkers) {
    const registrations = await serviceWorkers.getRegistrations();
    return registrations.find(registration => registration.scope === APP_BASE_URL) || null;
}
