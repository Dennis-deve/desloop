/* desloop service worker: lets the app shell and visited pages open with no connection. */
const VERSION = 'v7';
const SHELL = `desloop-shell-${VERSION}`;
const PAGES = `desloop-pages-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/signin', '/learn', '/offline', '/manifest.webmanifest', '/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Only remove obsolete caches owned by this worker. Lesson content and other
      // application caches must survive a worker update so offline learning still works.
      .then((keys) => Promise.all(keys.filter((k) =>
        (k.startsWith('desloop-shell-') && k !== SHELL) || (k.startsWith('desloop-pages-') && k !== PAGES),
      ).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // never touch API calls

  // Built assets are fingerprinted, so cache-first is safe.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/pyodide/') || url.pathname === '/py-worker.js' || /\.(png|svg|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone(); // clone before the page starts reading the body
              event.waitUntil(caches.open(SHELL).then((c) => c.put(req, copy)));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: try the network, remember the result, fall back to the saved copy, then to /offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(PAGES).then((c) => c.put(req, copy)));
          }
          return res;
        })
        .catch(async () =>
          (await caches.match(req)) ||
          // Every lab and lesson address is the same app shell, so any /learn/... page can open from the saved /learn page.
          (url.pathname.startsWith('/learn/') && (await caches.match('/learn'))) ||
          (await caches.match('/')) ||
          (await caches.match('/offline')),
        ),
    );
  }
});

// ---- Phone alerts ----
// A push message is held by the phone's push service and delivered when the device is back online.
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = {}; }
  const title = d.title || 'desloop';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: d.tag || 'desloop',
    data: { url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/learn' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/learn';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    for (const c of all) { if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});

// Works with no connection where the browser allows it (installed app on Android Chrome): a gentle reminder from a note kept on the device.
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'desloop-nudge') return;
  event.waitUntil((async () => {
    const c = await caches.open('desloop-nudge');
    const hit = await c.match('/__nudge-state');
    const st = hit ? await hit.json().catch(() => ({})) : {};
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if ((st.streak || 0) >= 2 && st.learnedDay !== today && now.getHours() >= 15 && now.getHours() < 20) {
      await self.registration.showNotification(`Your ${st.streak}-day spark is glowing ✨`, { body: 'A 10-minute lesson keeps it going. It works offline too.', icon: '/icon-192.png', tag: 'desloop-streak', data: { url: '/learn' } });
    }
  })());
});
