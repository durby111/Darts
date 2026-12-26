/* Shared update control. Never delete app data or another version's caches. */
(() => {
  'use strict';
  const version = document.querySelector('meta[name="blakeout-version"]')?.content;
  const build = document.querySelector('meta[name="blakeout-build"]')?.content;
  const controls = '#updateAppBtn, #gameMenuUpdateBtn';
  const pendingByButton = new WeakMap();
  let busy = false;
  const statusFor = button => document.getElementById(button.id === 'gameMenuUpdateBtn' ? 'gameMenuUpdateStatus' : 'updateStatus');
  function report(button, message) {
    const status = statusFor(button);
    if (status) status.textContent = message;
  }
  function enableButtons() {
    document.querySelectorAll(controls).forEach(b => { b.disabled = false; });
  }
  async function check(button) {
    if (busy) return;
    if (!version || !build) { report(button, 'Build information unavailable. Reload and try again.'); return; }
    busy = true;
    document.querySelectorAll(controls).forEach(b => { b.disabled = true; });
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 10000);
    let label = 'Check for updates';
    const pending = pendingByButton.get(button);
    try {
      if (pending?.status === 'retired') { location.assign('/?choose=1'); return; }
      if (pending) {
        report(button, 'Loading the latest release… Your saved games are kept.');
        if ('serviceWorker' in navigator) {
          const scope = new URL(pending.path, location.origin).href;
          const registration = (await navigator.serviceWorker.getRegistrations()).find(r => r.scope === scope);
          if (registration) {
            await registration.update();
            if (registration.waiting) registration.waiting.postMessage('skipWaiting');
          }
        }
        // Bypass the HTTP cache for the actual document before reloading.
        const fresh = await fetch(location.href, {cache:'reload',signal:timeout.signal,credentials:'same-origin'});
        if (!fresh.ok) throw Error('Release page unavailable');
        // Reload keeps browser history and the app's existing saved-game handling.
        // The entry point has a release-specific cache key.
        location.reload();
        return;
      }
      report(button, 'Checking for updates…');
      const url = new URL('/release-registry.json', location.origin);
      url.searchParams.set('check', Date.now() + '-' + Math.random().toString(36).slice(2));
      const response = await fetch(url, {cache:'no-store', signal:timeout.signal, credentials:'same-origin'});
      if (!response.ok || response.redirected) throw Error('Registry unavailable');
      const data = await response.json();
      const latest = data.versions?.find(v => v.id === version);
      if (!latest || !['active','retired'].includes(latest.status)) throw Error('Unknown version');
      if (latest.status === 'retired') {
        pendingByButton.set(button,latest);
        label = 'Choose active version';
        report(button, version + ' has been retired. Your existing local saves have not been deleted.');
      } else if (!/^[a-f0-9]{16}$/.test(latest.build) || !/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(latest.path)) {
        throw Error('Invalid build');
      } else if (latest.build === build) {
        report(button, version + ' is up to date · ' + build.slice(0,8));
      } else {
        pendingByButton.set(button,latest);
        label = 'Install update';
        report(button, 'A newer ' + version + ' release is available. Finish the current turn before installing.');
      }
    } catch {
      pendingByButton.delete(button);
      report(button, 'Could not check or install the update. Check your connection and try again.');
    } finally {
      clearTimeout(timer);
      busy = false;
      enableButtons();
      if (button.isConnected) button.textContent = label;
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest(controls);
    if (button) { event.preventDefault(); void check(button); }
  });
})();
