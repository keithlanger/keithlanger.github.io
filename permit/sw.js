const scope = self.registration.scope;
const prefix = 'ohio-permit:'+scope+':';
const cacheName = prefix+'5486d58200255fd9';
const files = ["./assets/html2canvas.esm-QH1iLAAe.js","./assets/index-DXR0RQyk.js","./assets/index-DhW6itke.css","./assets/index.es-_hzpNF1a.js","./assets/purify.es-BKvm9NlY.js","./icons/192.png","./icons/512.png","./icons/apple.png","./icons/maskable.png","./index.html","./manifest.webmanifest"];
self.addEventListener('install', event => {
 event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files.map(f=>new Request(new URL(f,scope),{cache:'reload'})))));
});
self.addEventListener('activate', event => {
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
 const req=event.request; if(req.method!=='GET'||!req.url.startsWith(scope))return;
 const url=new URL(req.url);
 if(req.mode==='navigate'){
  event.respondWith(caches.open(cacheName).then(async cache=> (await cache.match(new URL('index.html',scope))) || fetch(req)));return;
 }
 event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(url.href))||fetch(req)));
});
