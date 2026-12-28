const CACHE='travel-wallet-v2-protected-20261228-'+self.registration.scope;
const ASSETS=['./','./index.html','./storage.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable.png','./example-personal.png','./example-shared.png','./travel-report-personal-example.pdf','./travel-report-shared-example.pdf'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('travel-wallet-')&&k.endsWith('-'+self.registration.scope)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(r.mode==='navigate')event.respondWith(fetch(r).then(async response=>{if(response.ok){const c=await caches.open(CACHE);await c.put('./index.html',response.clone());}return response;}).catch(async()=>{const c=await caches.open(CACHE);return (await c.match('./index.html'))||Response.error();}));
 else if(ASSETS.some(a=>new URL(a,self.registration.scope).href===u.href))event.respondWith(caches.open(CACHE).then(async c=>(await c.match(r))||fetch(r)));
});
