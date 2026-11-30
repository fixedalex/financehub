const CACHE='financehub-v041';
const root=new URL('./',self.location.href);
const assets=['./','./index.html','./manifest.json','./icon-192.png?v=02logo','./icon-512.png?v=02logo'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(assets.map(a=>new Request(new URL(a,root),{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('financehub-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return;e.respondWith((async()=>{const c=await caches.open(CACHE);try{const r=await fetch(e.request,{cache:'no-store'});if(r.ok){await c.put(e.request,r.clone());if(e.request.mode==='navigate')await c.put(new URL('index.html',root),r.clone());}return r;}catch{ return (await c.match(e.request))||(e.request.mode==='navigate'&&await c.match(new URL('index.html',root)))||Response.error();}})());});
