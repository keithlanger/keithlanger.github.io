const FILES = {"index.html":"9d1244e4526f","manifest.webmanifest":"70c4c3e68b3b","icons/apple-touch-icon.png":"b94c648b7aa8","icons/icon-192.png":"7eb32f6ad7c6","icons/icon-512.png":"e99825a537bc","icons/maskable-512.png":"391b199a1df8","voices/ep1.js":"fb703c25a7ea","voices/ep10.js":"982d2459f894","voices/ep11.js":"fe9da9adf67b","voices/ep12.js":"60979ffa6b64","voices/ep13.js":"64e2b53899ac","voices/ep14.js":"804368e30d9a","voices/ep15.js":"ff89f49ac1d9","voices/ep16.js":"42160ec43514","voices/ep17.js":"b69498f9e0d1","voices/ep18.js":"6e4a83b73c88","voices/ep19.js":"28ce805f2721","voices/ep2.js":"017f162987e5","voices/ep20.js":"7df89ace0ca6","voices/ep21.js":"5f40b30c0a29","voices/ep22.js":"87425193b08b","voices/ep23.js":"98ffe1115fc9","voices/ep24.js":"009acc8cdf80","voices/ep25.js":"2264d1f01676","voices/ep26.js":"e64370adf63c","voices/ep27.js":"be2582d67e0f","voices/ep28.js":"3cbc44107c15","voices/ep29.js":"5d26926b930c","voices/ep3.js":"f411ed6b13da","voices/ep30.js":"fdf3ec024b38","voices/ep31.js":"30b9413e8c47","voices/ep32.js":"d6f1a989f09f","voices/ep33.js":"5e43d417240d","voices/ep34.js":"15cadd49bac3","voices/ep35.js":"b4e6e6f3ed5b","voices/ep36.js":"c65ca901064a","voices/ep37.js":"6224142edbb3","voices/ep38.js":"6e37f122af62","voices/ep39.js":"090165089613","voices/ep4.js":"57559c64cadf","voices/ep40.js":"ec17f683b0cf","voices/ep41.js":"58081e0a5280","voices/ep42.js":"bb8c4946dbc9","voices/ep5.js":"6c989d30b9fd","voices/ep6.js":"77e84cfea5a2","voices/ep7.js":"e12b2593e6e5","voices/ep8.js":"80dc93014c15","voices/ep9.js":"5c33193ae8eb"}
// Service worker. The build puts FILES ({ path: fingerprint }) above this line.
const CACHE = 'soggy-court'
const key = (name) => new URL(`${name}?v=${FILES[name]}`, self.registration.scope).href

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  await Promise.all(Object.keys(FILES).map(async (name) => {
    if (await cache.match(key(name))) return
    let res = await fetch(new URL(name, self.registration.scope), { cache: 'reload' })
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    if (res.redirected) res = new Response(res.body, res) // a redirected reply can't open a page
    await cache.put(key(name), res)
  }))
  await self.skipWaiting() // take over now instead of waiting for every tab to close
})()))

// Drop the old version's files. A page still open on it gets anything it needs from the network.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), keep = new Set(Object.keys(FILES).map(key))
  await Promise.all((await cache.keys()).filter((r) => !keep.has(r.url)).map((r) => cache.delete(r)))
  await self.clients.claim()
})()))

self.addEventListener('fetch', (e) => {
  const url = e.request.url.split(/[?#]/)[0], scope = self.registration.scope
  if (e.request.method !== 'GET' || !url.startsWith(scope)) return
  const name = url.slice(scope.length) || 'index.html'
  if (!Object.hasOwn(FILES, name)) return
  const saved = () => caches.match(key(name))
  // The page itself comes from the network when there is one, so a normal refresh shows new episodes.
  if (name === 'index.html') return e.respondWith(fetch(url, { cache: 'no-cache' }).then(async (res) => {
    if (!res.ok) return (await saved()) || res
    return res.redirected ? new Response(res.body, res) : res
  }).catch(saved))
  e.respondWith(saved().then((hit) => hit || fetch(e.request)))
})
