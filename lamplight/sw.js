// The offline worker. The build fills in the two names below.
// The page is stored as './' because some hosts redirect index.html, and a
// stored redirect can't be used to open a page.
const CACHE = 'lamplight-0.5.0-ae708d6dd1', FILES = ["assets/apple-touch-icon-D0XsVdj9.png","assets/berkshire-swash-latin-400-normal-BqD_lFFb-BqD_lFFb.woff2","assets/caesar-dressing-latin-400-normal-DioiOa91-DioiOa91.woff2","assets/cinzel-decorative-latin-700-normal-CnX1aK6s-CnX1aK6s.woff2","assets/goudy-bookletter-1911-latin-400-normal-B32Ea9_U-B32Ea9_U.woff2","assets/grenze-gotisch-latin-600-normal-C3H1tCTC-C3H1tCTC.woff2","assets/grenze-latin-400-italic-MesA1gvh-MesA1gvh.woff2","assets/grenze-latin-400-normal-_EM9RsOu-_EM9RsOu.woff2","assets/grenze-latin-600-normal-TzCP4au2-TzCP4au2.woff2","assets/icon-192-RibTvU45.png","assets/index-Debejthx.css","assets/index-DruJBnNB.js","assets/limelight-latin-400-normal-CvlMCR9p-CvlMCR9p.woff2","assets/manifest-DgPyfDKx.webmanifest","assets/metamorphous-latin-400-normal-B8QJBOqa-B8QJBOqa.woff2","assets/michroma-latin-400-normal-4gS0VCia-4gS0VCia.woff2","assets/rye-latin-400-normal-CnIDrDaJ-CnIDrDaJ.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","./","manifest.webmanifest"]

self.addEventListener('install', e => {
  self.skipWaiting()
  // Skip the browser's own cache, so an update never mixes old files with new.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))))
})

self.addEventListener('activate', e => e.waitUntil((async () => {
  // Keep one older version, for a page that hasn't refreshed yet.
  const old = (await caches.keys()).filter(k => k.startsWith('lamplight-') && k !== CACHE)
  await Promise.all(old.slice(0, -1).map(k => caches.delete(k)))
  await self.clients.claim()
})()))

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith((async () => {
    const now = await caches.open(CACHE)
    const hit = e.request.mode === 'navigate' ? await now.match('./') : await now.match(e.request) ?? await caches.match(e.request)
    return hit ?? fetch(e.request)
  })())
})
