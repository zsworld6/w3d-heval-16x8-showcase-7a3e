const prefix=`vibe-draw:${self.registration.scope}:`;
const cacheName=prefix+'1';
const urls=['index.html','style.css','app.js','icons.js','campsite.js','persistence.js','../../../vendor/three/build/three.module.js',...['controls/OrbitControls','exporters/GLTFExporter','utils/TextureUtils','geometries/RoundedBoxGeometry'].map(path=>'../../../vendor/three/examples/jsm/'+path+'.js')].map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(cacheName);await cache.addAll(urls);await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{await Promise.all((await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==cacheName).map(key=>caches.delete(key)));await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const address=new URL(event.request.url);address.search='';
  const url=address.href===self.registration.scope?urls[0]:address.href;
  if(urls.includes(url))event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(url))||fetch(event.request)));
});
