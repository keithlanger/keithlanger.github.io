// Offline support. vite.config.ts fills in VERSION and FILES at build time.
const VERSION = "919f61f113ef";
const FILES = [
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/icon.svg",
  "./index.html",
  "./manifest.webmanifest",
  "./score/city-base.mp3",
  "./score/city-epic.mp3",
  "./score/city-lead.mp3",
  "./score/duet-full.mp3",
  "./score/fair-base.mp3",
  "./score/fair-epic.mp3",
  "./score/fair-lead.mp3",
  "./score/finale-full.mp3",
  "./score/hearth-full.mp3",
  "./score/jura-base.mp3",
  "./score/jura-epic.mp3",
  "./score/jura-lead.mp3",
  "./score/lab-base.mp3",
  "./score/lab-epic.mp3",
  "./score/lab-lead.mp3",
  "./score/opening.mp3",
  "./score/paradox-base.mp3",
  "./score/paradox-lead.mp3",
  "./score/shore-base.mp3",
  "./score/shore-epic.mp3",
  "./score/shore-lead.mp3",
  "./score/vortex.mp3"
];
const PREFIX = `chrononaut:${self.registration.scope}:`;
const CACHE = PREFIX + VERSION;

// A new version waits until the page asks for it (see src/update.ts), so the page
// and its score always come from the same build.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

// Only when a single copy is open: switching would pull the old score out from
// under any other one.
self.addEventListener('message', e => {
  if (e.data !== 'update') return;
  // includeUncontrolled: open pages belong to the old version, not this waiting one
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => {
    const open = all.filter(c => c.url.startsWith(self.registration.scope));
    return open.length === 1 ? self.skipWaiting() : undefined;
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  const page = request.mode === 'navigate' && (url.href.split(/[?#]/)[0] === self.registration.scope || url.pathname.endsWith('/index.html'));
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(page ? './index.html' : request, { ignoreSearch: true }))
    .then(hit => hit || fetch(request)));
});
