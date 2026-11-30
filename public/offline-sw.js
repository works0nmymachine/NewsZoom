const CACHE='nz-offline-shell-v3';
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/offline.html','/offline.js','/offline-sync.js'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('nz-offline-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(u.origin!==self.location.origin||e.request.method!=='GET')return;
 if(u.pathname==='/offline-sync.js'||u.pathname==='/offline.js'||u.pathname==='/offline.html'){e.respondWith(fetch(e.request).catch(()=>caches.match(u.pathname)));return;}
 if(e.request.mode==='navigate'&&!u.pathname.startsWith('/api/'))e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));
});
