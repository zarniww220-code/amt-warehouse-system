'use strict';
const CACHE_NAME='amt-user-pwa-v3';
const CACHE_PREFIX='amt-user-pwa-';
const APP_SHELL=['./user.html','./user-app.js','./manifest.webmanifest','./amt-user-icon.svg'];

self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
 event.waitUntil(
  caches.keys()
   .then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME).map(key=>caches.delete(key))))
   .then(()=>self.clients.claim())
 );
});

self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;

 // Network-first keeps installed PWAs up to date; cached app files remain available offline.
 event.respondWith(
  fetch(request).then(response=>{
   if(response.ok&&url.pathname.includes('/amt-warehouse-system/')){
    const copy=response.clone();
    event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.put(request,copy)));
   }
   return response;
  }).catch(async()=>{
   const cached=await caches.match(request);
   if(cached)return cached;
   if(request.mode==='navigate')return caches.match('./user.html');
   return Response.error();
  })
 );
});
