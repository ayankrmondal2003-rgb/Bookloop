// Keeps a copy of the app's own files so an installed BookLoop can open on a weak connection.
// Listings, photos, messages and accounts are never stored here.
const CACHE='bookloop-shell-1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name!==CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')||url.pathname==='/catalog.json') return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try {
      const fresh=await fetch(event.request);
      if(fresh.ok) event.waitUntil(cache.put(url.origin+url.pathname,fresh.clone()));
      return fresh;
    } catch(error) {
      const saved=await cache.match(url.origin+url.pathname);
      if(saved) return saved;
      throw error;
    }
  })());
});
