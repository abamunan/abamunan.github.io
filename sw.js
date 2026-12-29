const C='adda-v36', G='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const FILES=['./','index.html','manifest.json','install.js','terms.html','guide.html','firebase-config.js','push-config.js','e2ee.js','app.js','emoji.js','emoji-data.js','icon-192.png',G+'app.js',G+'auth.js',G+'database.js'];
self.oninstall=e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>skipWaiting()));
self.onactivate=e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('adda-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim()));
self.onfetch=e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||(u.origin!==location.origin&&u.host!=='www.gstatic.com'))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy))}return r})
    .catch(()=>caches.match(e.request,{ignoreSearch:true})));
};
self.onpush=e=>e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{
  // every push must show a notification, or the browser (iPhone especially) can cancel the subscription
  const open=l.some(c=>c.url.startsWith(registration.scope)&&c.visibilityState==='visible');
  return registration.showNotification('Adda',{body:'New message',icon:'icon-192.png',tag:'adda',renotify:!open,silent:open});
}));
self.onnotificationclick=e=>{
  e.notification.close(); const chat=e.notification.data;
  e.waitUntil(clients.matchAll({type:'window'}).then(l=>{
    const w=l.find(c=>c.url.startsWith(registration.scope));
    if(!w)return clients.openWindow(chat?'./?chat='+encodeURIComponent(chat):'./');
    w.postMessage({chat}); return w.focus();
  }));
};
