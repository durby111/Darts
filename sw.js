/* Retirement handoff: no game data erased, no sibling caches touched.
   The old root worker cannot intercept the active version routes anymore. */
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()));
