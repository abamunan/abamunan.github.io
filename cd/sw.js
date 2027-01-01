const C='adda-v2.2.6', ADMIN='addaadm-v1', LIB='addalib-10.12.2', FONT='addafont-v1', G='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const FILES=['./','index.html','manifest.json','install.js','terms.html','guide.html','firebase-config.js','push-config.js','gif-config.js','e2ee.js','app.js','tips.js','emoji.js','emoji-data.js'];
const LIBS=[G+'app.js',G+'auth.js',G+'database.js'];
// app files are fetched fresh once per version; the Firebase library is reused across versions
self.oninstall=e=>e.waitUntil((async()=>{
  const c=await caches.open(C);
  await c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})));
  await c.add(new Request('icon-192.png',{cache:'reload'})).catch(()=>{}); // a missing picture must not stop the worker
  const lib=await caches.open(LIB);
  await Promise.all(LIBS.map(async u=>(await lib.match(u))||lib.add(u)));
  await skipWaiting();
})());
self.onactivate=e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('adda-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim()));
self.onfetch=e=>{
  const u=new URL(e.request.url);
  // phone share menu: keep the photo/link in 'share-v1' until the app is unlocked
  if(e.request.method==='POST'&&u.origin===location.origin&&u.pathname.endsWith('/share-target'))return e.respondWith((async()=>{
    try{
      const f=await e.request.formData(), photos=f.getAll('photos').filter(p=>p.size).slice(0,10);
      const [title,text,url]=['title','text','url'].map(k=>String(f.get(k)||'').trim());
      const msg=([text,text.includes(url)?'':url].filter(Boolean).join(' ')||(photos.length?'':title)).slice(0,2000);
      await caches.delete('share-v1'); const c=await caches.open('share-v1');
      await Promise.all(photos.map((p,i)=>c.put('./share/'+i,new Response(p))));
      await c.put('./share/meta',new Response(JSON.stringify({t:Date.now(),text:msg,n:photos.length})));
    }catch{}
    return Response.redirect('./',303);
  })());
  if(e.request.method!=='GET')return;
  const lib=u.href.startsWith('https://www.gstatic.com/firebasejs/'), font=u.host==='fonts.googleapis.com'||u.host==='fonts.gstatic.com';
  if(!lib&&!font&&u.origin!==location.origin)return;
  // admin page: its own cache, always the newest copy, the saved one only when offline
  if(u.origin===location.origin&&/\/admin(\.html|\.js)?$/.test(u.pathname))return e.respondWith((async()=>{
    const c=await caches.open(ADMIN);
    try{
      const r=await fetch(u.href,{cache:'no-cache'});
      if(r.ok)e.waitUntil(c.put(u.pathname,r.clone()).catch(()=>{}));
      return r;
    }catch(err){const hit=await c.match(u.pathname); if(hit)return hit; throw err}
  })());
  e.respondWith((async()=>{
    const c=await caches.open(lib?LIB:font?FONT:C);
    // ?chat=... still opens the saved page; font addresses differ only by their query
    const hit=await c.match(e.request,{ignoreSearch:!lib&&!font});
    if(hit&&!u.pathname.includes('/theme/'))return hit; // saved copy first: no waiting for the network
    const net=fetch(e.request).then(r=>{if(r.ok)e.waitUntil(c.put(e.request,r.clone()).catch(()=>{}));return r});
    if(!hit)return net;
    e.waitUntil(net.catch(()=>{})); return hit; // theme photo: show the saved one, refresh for next time
  })());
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
