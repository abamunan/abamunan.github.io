import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getDatabase,ref,get,set,update,push,remove,onValue,onDisconnect,query,limitToLast,orderByChild,orderByKey,endBefore,endAt,serverTimestamp,increment} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import firebaseConfig from "./firebase-config.js";
import PUSH from "./push-config.js";
import {dropKeys,relock,loadKeys,saveKeys,pack,unpack,newKeys,unlock,chatKey,enc,dec,safetyCode} from "./e2ee.js";
import {openEmoji} from "./emoji.js";

// named app: its own login session, so signing out here does not sign out other apps on the site
const app=initializeApp(firebaseConfig,'adda'), auth=getAuth(app), db=getDatabase(app);
// encryption only works over https
if(location.protocol==='http:'&&!['localhost','127.0.0.1'].includes(location.hostname))location.replace('https:'+location.href.slice(5));
const $=id=>document.getElementById(id), R=p=>ref(db,p);
const key=e=>e.trim().toLowerCase().replaceAll('.',',');
const time=t=>t?new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';
let myKey, rawChats={}, raw=[], seq=0, cseq=0; const shared=new Map(), cuts=new Map();
let users={}, sent=new Set(), dirErr=false, pendingOpen=new URLSearchParams(location.search).get('chat'), atStart=false, loading=false, listening=false, contacts={}, reqs={}, online=false, blocked={}, prev=null, reg, rec, me, peer, cid, chats={}, msgs=[], seen=0, subs=[], rootSubs=[], typingTimer;
const fail=e=>alert(e.message);
// closed-app push: this device's address is saved in push/{uid}; the Worker sends to it
const pushOn=!!(PUSH.url&&PUSH.publicKey);
const deviceId=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
async function enablePush(){
  if(!pushOn||!me||!navigator.serviceWorker||window.Notification?.permission!=='granted')return;
  let step='subscribe';
  try{
    const sw=await navigator.serviceWorker.ready;
    const opt={userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(PUSH.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
    let s;
    try{s=await sw.pushManager.subscribe(opt)}
    catch{await (await sw.pushManager.getSubscription())?.unsubscribe();s=await sw.pushManager.subscribe(opt)} // key changed
    step='save';
    const id=await deviceId(s.endpoint), old=store('pushid_'+me.uid);
    await set(R(`push/${me.uid}/${id}`),s.endpoint);
    // drop this device's previous address, so dead ones do not fill the Worker's 10-address limit
    if(old&&old!==id)remove(R(`push/${me.uid}/${old}`)).catch(()=>{});
    store('pushid_'+me.uid,id);
    store('push',true);
  }catch(e){store('push',false);alert(`Closed-app notifications could not be turned on (${step}: ${e.name}: ${e.message}).`)}
}
async function disablePush(){
  store('push',false);
  try{
    const s=await reg?.pushManager?.getSubscription(); if(!s)return;
    remove(R(`push/${me.uid}/${await deviceId(s.endpoint)}`)).catch(()=>{});
    await s.unsubscribe();
  }catch{}
}
async function ping(to,g){
  if(!pushOn)return;
  try{if((await get(R(`mutes/${to}/${g||me.uid}`))).val())return}catch{}
  try{await fetch(PUSH.url,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({to,token:await me.getIdToken()})})}catch{}
}
const inApp=/FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(navigator.userAgent);
if(firebaseConfig.apiKey.startsWith('YOUR'))alert('Add your Firebase config in firebase-config.js');

$('signin').onclick=()=>{
  if(inApp)return alert('Google sign-in does not work inside this app. Open this page in Chrome or Safari.');
  signInWithPopup(auth,new GoogleAuthProvider()).catch(fail);
};
$('signout').onclick=async e=>{
  if(e.isTrusted&&!confirm('Sign out of Adda?'))return;
  // signing out always turns the lock back on for this device
  await dropKeys('open_'+me.uid).catch(()=>{}); store('open_'+me.uid,false);
  if(e.isTrusted)disk().then(()=>caches.delete('media-v1')).catch(()=>{});
  closeChat(); rootSubs.forEach(f=>f()); rootSubs=[]; watched.forEach(f=>f()); watched.clear();
  set(R('presence/'+me.uid),{online:false,last:serverTimestamp()}).catch(()=>{});
  await disablePush();
  for(const k of Object.keys(localStorage))if(/^adda_(m_|chats_|contacts_|names$)/.test(k))localStorage.removeItem(k);
  await signOut(auth);
};

onAuthStateChanged(auth,async user=>{
  me=user; $('login').hidden=!!user; $('app').hidden=!user;
  const splash=$('splash'); if(splash){splash.classList.add('done'); setTimeout(()=>splash.remove(),300)}
  if(!user)return;
  $('myname').textContent=user.displayName;
  shared.clear(); cuts.clear(); rawChats={}; users={}; sent=new Set(); dirErr=false;
  // check the invite first, so a person who is not invited gets a clear message
  try{
    if((await get(R('allowed/'+key(me.email)))).val()!==true)throw {code:'PERMISSION_DENIED'};
  }catch(e){
    if(/permission/i.test(e.code||e.message)){alert('Invite only. Ask the owner to add allowed/'+key(me.email)+' = true (boolean) in Firebase.');return $('signout').click()}
  }
  if(!await setupKeys())return $('signout').click();
  activeAt=Date.now();
  rootSubs.push(onValue(R(`users/${me.uid}/pub`),s=>{if(s.val()&&s.val()!==myKey.pub){alert('Your Adda password was reset on another device. Sign in again.');$('signout').click()}}));
  publish();
  enablePush();
  // warn this unlocked device if someone asks for a reset elsewhere
  rootSubs.push(onValue(R('resets/'+me.uid),s=>{if(s.val()&&confirm('A password reset was requested for your account. Cancel it?'))remove(R('resets/'+me.uid)).catch(fail)},()=>{}));
  chats={}; loadChats(store('chats_'+me.uid)||{}); prev=null; contacts=store('contacts_'+me.uid)||{}; reqs={}; listReady=false; drawList();
  rootSubs.push(onValue(R('contacts/'+me.uid),s=>{contacts=s.val()||{};listReady=true;store('contacts_'+me.uid,contacts);drawList()}));
  rootSubs.push(onValue(R('requests/'+me.uid),s=>{reqs=s.val()||{};drawList()}));
  rootSubs.push(onValue(R('blocks/'+me.uid),s=>{blocked=s.val()||{}}));
  rootSubs.push(onValue(R('directory'),s=>{users=s.val()||{};dirErr=false;drawList()},()=>{dirErr=true;drawList()}));
  setTimeout(()=>me&&sweep(),6000);
  rootSubs.push(onValue(R('hidden/'+me.uid),s=>{const h=Object.keys(s.val()||{});if(h.length){store('hidden',[...new Set([...(store('hidden')||[]),...h])]);draw()}},()=>{}));
  rootSubs.push(onValue(R('mutes/'+me.uid),s=>{const o=prefs();o.mute=s.val()||{};store('prefs_'+me.uid,o);drawList()},()=>{}));
  rootSubs.push(onValue(R('.info/connected'),s=>{
    online=!!s.val(); if(!online)return;
    const p=R('presence/'+me.uid);
    onDisconnect(p).set({online:false,last:serverTimestamp()})
      .then(()=>set(p,{online:!document.hidden,last:serverTimestamp()}));
    flush();
  }));
  rootSubs.push(onValue(R('chats/'+me.uid),s=>loadChats(online?s.val()||{}:{...rawChats,...s.val()},true)));
});

// writes the public entries others need to find this account; failures are shown, not hidden
async function publish(){
  const name=(me.displayName||'User').slice(0,60);
  try{
    await Promise.all([update(R('users/'+me.uid),{name}),set(R('emails/'+key(me.email)),me.uid)]);
    await set(R('directory/'+me.uid),{name,email:me.email});
  }catch{alert('Your profile was not saved, so friends cannot find you. Publish the new database.rules.json in Firebase, then reopen Adda.')}
}
// unsent messages are kept (already encrypted) until the server accepts them
const box=()=>store('out_'+me.uid)||{};
const unbox=id=>{const o=box();delete o[id];store('out_'+me.uid,o)};
async function deliver(id,o,retype){
  const {c,p,msg,voice,last}=o, g=isG(o.p)?Object.keys((await group(o.p))?.m||{}):null, now=serverTimestamp(), mine=`chats/${me.uid}/${p}`, theirs=`chats/${p}/${me.uid}`;
  sent.add(id);
  try{
    await update(ref(db),{
      [`messages/${c}/${id}`]:{...msg,time:now},
      ...(voice&&{[`audio/${c}/${id}`]:voice}),
      ...Object.fromEntries((g?g.map(u=>`chats/${u}/${p}`):[mine,theirs]).flatMap(x=>[[x+'/last',last],[x+'/time',now],
        ...((g?x!==`chats/${me.uid}/${p}`:x===theirs)?[[x+'/unread',increment(1)]]:[])]))
    });
    unbox(id); draw(); g?g.forEach(u=>u!==me.uid&&ping(u,p)):ping(p);
  }catch{
    unbox(id);sent.delete(id);draw();
    if(retype&&cid===c&&!$('text').value)$('text').value=retype; // give the typed text back
    alert('Message not sent.');
  }
}
// after a restart, send what was still waiting
async function flush(){
  for(const [id,o] of Object.entries(box())){
    if(sent.has(id)||o.pub!==myKey?.pub)continue;
    try{if((await get(R(`messages/${o.c}/${id}`))).exists()){unbox(id);continue}}catch{continue}
    deliver(id,o);
  }
}
const isG=u=>!!u&&u.startsWith('g_'), chatId=u=>isG(u)?u:[me.uid,u].sort().join('_'), meta={};
// group: groups/{gid} = {name, by, m:{uid:true}, k:{uid:group key wrapped with the creator pair key}}
const watched=new Map(), names=x=>Object.keys(x?.m||{}).map(u=>users[u]?.name||'').filter(Boolean).join(', ');
function gone(g){
  watched.get(g)?.(); watched.delete(g); delete meta[g]; delete chats[g]; shared.delete(g); store('g_'+g,null);
  if(peer===g)$('back').click();
  drawList();
}
// keeps name and members current; losing access means removed or deleted
function watch(g){
  if(watched.has(g))return; watched.set(g,()=>{});
  watched.set(g,onValue(R('groups/'+g),s=>{
    const x=s.val(); if(!x?.m?.[me.uid])return gone(g);
    meta[g]=x; store('g_'+g,x); if(peer===g){$('peer').textContent=x.name; $('status').textContent=names(x)} drawList();
  },()=>gone(g)));
}
const dropMember=(g,u)=>update(ref(db),{[`groups/${g}/m/${u}`]:null,[`groups/${g}/s/${meta[g].m[u]}`]:null,[`groups/${g}/k/${u}`]:null,[`chats/${u}/${g}`]:null});
async function addMember(g,u){
  const x=meta[g], used=Object.values(x.m), slot=[...'0123456789'].find(d=>!used.includes(d));
  if(!slot)return alert('A group can have at most 10 people.');
  const raw=await dec(await keyFor(me.uid),x.k[me.uid],`${g}|${me.uid}|k`,''), pk=await keyFor(u); if(!raw||!pk)throw 0;
  await update(ref(db),{[`groups/${g}/m/${u}`]:slot,[`groups/${g}/s/${slot}`]:u,[`groups/${g}/k/${u}`]:await enc(pk,raw,`${g}|${u}|k`)});
  await set(R(`chats/${u}/${g}/time`),serverTimestamp());
}
const deleteGroup=g=>update(ref(db),Object.fromEntries([`groups/${g}`,`messages/${g}`,`audio/${g}`,`themes/${g}`,...Object.keys(meta[g].m).map(u=>`chats/${u}/${g}`)].map(p=>[p,null])));
function groupInfo(g){
  const x=meta[g]; if(!x)return;
  const admin=x.by===me.uid, nm=u=>u===me.uid?'You':users[u]?.name||'Member';
  const act=(t,ic,fn)=>{const b=el('button','',t); b.dataset.ic=ic; b.onclick=async()=>{menu.close(); try{await fn()}catch{alert('Could not change the group. Publish the new database rules.')}}; return b};
  const kids=[];
  if(admin){const i=el('input'); i.value=x.name; i.maxLength=40; i.setAttribute('aria-label','Group name'); kids.push(i,act('Save name','check',()=>i.value.trim()&&set(R(`groups/${g}/name`),i.value.trim())))}
  for(const u of Object.keys(x.m)){
    const r=el('div','mem'); r.append(el('span','',nm(u)+(u===x.by?' (admin)':'')));
    if(admin&&u!==me.uid)r.append(act('Remove','x',()=>confirm('Remove '+nm(u)+'?')&&dropMember(g,u)));
    kids.push(r);
  }
  if(admin&&Object.keys(x.m).length<10)for(const u of Object.keys(contacts))if(!x.m[u])kids.push(act('Add '+nm(u),'group',()=>addMember(g,u)));
  kids.push(admin?act('Delete group','ban',()=>confirm('Delete this group and all its messages for everyone?')&&deleteGroup(g))
    :act('Leave group','logout',async()=>{if(confirm('Leave this group?')){await dropMember(g,me.uid);gone(g)}}), act('Close','x',()=>{}));
  menu.replaceChildren(...kids); menu.showModal();
}
async function group(g){
  watch(g);
  if(!meta[g]){try{meta[g]=(await get(R('groups/'+g))).val()}catch{} if(meta[g])store('g_'+g,meta[g]); else meta[g]=store('g_'+g)}
  return meta[g];
}
const aes=b=>crypto.subtle.importKey('raw',b,'AES-GCM',false,['encrypt','decrypt']);
async function groupKey(g){
  const x=await group(g), pk=x&&await keyFor(x.by), raw=pk&&await dec(pk,x.k[me.uid],`${g}|${me.uid}|k`,'');
  if(!raw){shared.delete(g);return null}
  return aes(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)));
}
async function createGroup(name,ids){
  const g='g_'+push(R('groups')).key, all=[me.uid,...ids], raw=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))), k={};
  for(const u of all){const pk=await keyFor(u); if(!pk)throw 0; k[u]=await enc(pk,raw,`${g}|${u}|k`)}
  await set(R('groups/'+g),{name,by:me.uid,m:Object.fromEntries(all.map((u,i)=>[u,String(i)])),s:Object.fromEntries(all.map((u,i)=>[i,u])),k});
  await update(ref(db),Object.fromEntries(all.map(u=>[`chats/${u}/${g}/time`,serverTimestamp()])));
}
$('grp').onclick=()=>{
  const name=el('input'); name.placeholder='Group name'; name.maxLength=40; name.setAttribute('aria-label',name.placeholder);
  const list=Object.keys(contacts).map(u=>{const l=el('label'),c=el('input');c.type='checkbox';c.value=u;l.append(c,users[u]?.name||'User');return l});
  const go=el('button','','Create group'), no=el('button','','Close'); go.dataset.ic='group'; no.dataset.ic='x'; no.onclick=()=>menu.close();
  go.onclick=async()=>{
    const ids=list.map(l=>l.firstChild).filter(c=>c.checked).map(c=>c.value);
    if(!name.value.trim()||!ids.length)return alert('Add a group name and at least one friend.');
    if(ids.length>9)return alert('A group can have at most 10 people.');
    menu.close(); try{await createGroup(name.value.trim(),ids)}catch{alert('Group not created. Publish the new database rules.')}
  };
  menu.replaceChildren(name,...list,go,no); menu.showModal();
};
function keyFor(u){
  if(!shared.has(u))shared.set(u,(async()=>{
    if(isG(u))return groupKey(u);
    let p=(store('pins')||{})[u];
    if(online||!p)try{
      const q=(await get(R(`users/${u}/pub`))).val();
      if(q&&q!==p){
        if(p&&!confirm(await getName(u)+': safety code changed (new device?). Trust the new one?'))return null;
        p=q; store('pins',{...store('pins'),[u]:p});
      }
    }catch{}
    if(!p){shared.delete(u);return null}
    return chatKey(myKey.priv,p,chatId(u));
  })());
  return shared.get(u);
}
// password screen; resolves to the typed password, "" for forgot, or null for cancel
const askPass=(create,msg)=>new Promise(done=>{
  const f=el('form','lock'), input=()=>{const i=el('input');i.type='password';i.required=true;i.minLength=8;i.autocomplete=create?'new-password':'current-password';return i};
  const a=input(), b=input(), end=v=>{f.remove();done(v)};
  a.placeholder=create?'New Adda password (8+ characters)':'Adda password'; b.placeholder='Type it again';
  const btn=(t,fn)=>{const x=el('button','',t);if(fn){x.type='button';x.onclick=fn}return x};
  f.append(el('b','',msg||(create?'Set a password for Adda':'Unlock Adda')),a,...(create?[b]:[]),btn(create?'Save':'Unlock'),
    ...(create?[]:[btn('Forgot password',()=>end(''))]),btn('Sign out',()=>end(null)));
  f.onsubmit=e=>{e.preventDefault();if(create&&a.value!==b.value){b.value='';b.placeholder='Did not match, type again';return}end(a.value)};
  document.body.append(f); a.focus();
});
// forgot password: a request is saved with server time, and reset opens 24 hours later (the rules enforce this)
const WAIT=864e5;
async function forgot(u){
  try{
    const at=(await get(R('resets/'+u))).val();
    if(!at){
      if(confirm('Request a password reset? You must wait 24 hours. After that your chats are cleared. Unlocking with the old password cancels the request.')){
        await set(R('resets/'+u),serverTimestamp()); alert('Reset requested. Come back after 24 hours.');
      }
      return false;
    }
    let offset=0; await new Promise(ok=>onValue(R('.info/serverTimeOffset'),s=>{offset=s.val()||0;ok()},{onlyOnce:true}));
    const left=at+WAIT-(Date.now()+offset);
    if(left>0){const m=Math.ceil(left/60000);alert(`Reset opens in ${Math.floor(m/60)}h ${m%60}m.`);return false}
    return confirm('Reset the password now? All your old chats will be cleared.');
  }catch{alert('Could not request a reset. Check your internet and database rules.');return false}
}
// asks until the password opens rec; {key}, '' for an allowed reset, null for cancel
async function openKeys(rec){
  let msg;
  for(;;){
    const pass=await askPass(false,msg);
    if(pass===null)return null;
    if(!pass){if(await forgot(me.uid))return '';msg='';continue}
    try{return {key:await unlock(rec,pass)}}catch{msg='Wrong password, try again'}
  }
}
// lock again after 10 minutes without any touch, click, key or scroll (on screen or in the background)
let activeAt=Date.now();
const idle=()=>{if(myKey&&me&&!store('open_'+me.uid)&&Date.now()-activeAt>600000){location.reload();return true}return false};
for(const t of ['pointerdown','keydown','input','wheel','touchmove'])addEventListener(t,()=>{if(!idle())activeAt=Date.now()},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)idle()});
setInterval(idle,30000);
// one password for all devices: the locked key is kept in vault/{uid}
async function setupKeys(){
  myKey=null;
  const u=me.uid, local=await loadKeys(u); let vault, pub, offline=false;
  try{[vault,pub]=(await Promise.all([get(R('vault/'+u)),get(R(`users/${u}/pub`))])).map(x=>x.val())}
  catch{offline=true}
  if(offline&&!local){alert('Could not set up encryption. Check your internet, invite and database rules.');return false}
  // app lock off: open with the key kept on this device, unless the password was reset elsewhere
  const open=await loadKeys('open_'+u).catch(()=>null);
  if(open&&(offline||(vault?.pub||pub)===open.pub)){myKey=open;store('open_'+u,true);return true}
  if(open)await dropKeys('open_'+u);
  store('open_'+u,false);
  // a key made by the old version exists only on its first device, until that device uploads it
  const rec=vault?unpack(vault):local&&(offline||!pub||pub===local.pub)?local:null;
  let reset=false;
  if(rec){
    const r=await openKeys(rec);
    if(r===null)return false;
    if(r){
      myKey=r.key;
      if(!offline)remove(R('resets/'+u)).catch(()=>{}); // the password is known, so drop any reset request
      if(!offline){await saveKeys(u,rec); if(!vault)await update(ref(db),{['vault/'+u]:pack(rec),[`users/${u}/pub`]:rec.pub})}
      return true;
    }
    reset=true;
  }else if(pub){
    if(!confirm('Your key is still only on your old device. Open Adda there once first. Or reset and lose all old messages?'))return false;
    if(!await forgot(u))return false;
    reset=true;
  }
  if(reset&&offline){alert('Connect to the internet to reset.');return false}
  const pass=await askPass(true);
  if(!pass)return false;
  const key=await newKeys(u,pass), made=await loadKeys(u);
  const data={['vault/'+u]:pack(made),[`users/${u}/pub`]:key.pub};
  if(reset){
    data[`users/${u}/since`]=serverTimestamp(); data['hidden/'+u]=null; data['resets/'+u]=null;
    for(const p of Object.keys((await get(R('chats/'+u))).val()||{}))data[`chats/${u}/${p}`]=null;
    for(const k of Object.keys(localStorage))if(/^adda_(m_|chats_|out_|hidden|since)/.test(k))localStorage.removeItem(k);
  }
  await update(ref(db),data);
  myKey=key; return true;
}
// time of a person's last reset: older messages can no longer be read, so they are not shown
function since(u){
  if(!cuts.has(u))cuts.set(u,(async()=>{
    let t=(store('since')||{})[u]||0;
    if(online)try{t=(await get(R(`users/${u}/since`))).val()||0;store('since',{...store('since'),[u]:t})}catch{cuts.delete(u)}
    return t;
  })());
  return cuts.get(u);
}
async function loadChats(data,alerting){
  rawChats=data; store('chats_'+me.uid,data);
  const n=++cseq, out={};
  for(const [u,c] of Object.entries(data))out[u]={...c,last:c.last?await dec(await keyFor(u),c.last,chatId(u),''):''};
  if(n!==cseq)return; chats=out;
  if(alerting){
    for(const [u,c] of Object.entries(chats))if(prev&&(c.unread||0)>(prev[u]||0)&&(document.hidden||u!==peer))notify(u,c);
    prev=Object.fromEntries(Object.entries(chats).map(([u,c])=>[u,c.unread||0]));
  }
  drawList();
}
// photos and voice expire after 45 days, everything after 90; no server, so members' apps clean up
const DAY=864e5, armed=()=>{let t=store('grace'); if(!t)store('grace',t=Date.now()+7*DAY); return Date.now()>t};
const expired=m=>Date.now()-m.time>45*DAY&&armed();
async function sweep(){
  if(!armed()||Date.now()-(store('swept')||0)<DAY)return;
  const now=Date.now(), spare=36e5;
  for(const u of [...Object.keys(contacts),...Object.keys(chats).filter(isG)]){
    const c=chatId(u);
    try{
      const s=await get(query(R('messages/'+c),orderByChild('time'),endAt(now-45*DAY-spare))), up={};
      s.forEach(x=>{const m=x.val(); if(m.a)up[`audio/${c}/${x.key}`]=null; if(m.time<now-90*DAY-spare)up[`messages/${c}/${x.key}`]=null});
      if(Object.keys(up).length)await update(ref(db),up);
    }catch{}
    if(chats[u]?.last&&chats[u].time<now-90*DAY)set(R(`chats/${me.uid}/${u}/last`),null).catch(()=>{});
  }
  store('swept',now);
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
async function exportChat(from,to,label){
  const c=cid, p=peer, title=$('peer').textContent, k=await keyFor(p), cut=Math.max(await since(me.uid),await since(p)), skip=store('hidden')||[];
  const list=[]; (await get(R('messages/'+c))).forEach(x=>{const m={...x.val(),id:x.key}; if(m.time>=Math.max(from,cut)&&m.time<=to&&!skip.includes(m.id))list.push(m)});
  const rows=[];
  for(const m of list.sort((x,y)=>x.time-y.time)){
    const tag=`${c}|${m.from}|${m.id}`, r=[]; let body;
    if(m.del)body='<i>Message deleted</i>';
    else if(m.a){
      const v=await get(R(`audio/${c}/${m.id}`)).then(s=>dec(k,s.val(),tag+'|a','')).catch(()=>'');
      body=!v.startsWith('data:')?'<i>File no longer available</i>':m.sec===-1?`<img src="${esc(v)}">`:`<audio controls src="${esc(v)}"></audio>`;
    }else body=esc(await dec(k,m.text,tag));
    for(const [u,x] of Object.entries(m.r||{}))r.push(await dec(k,x,`${c}|${u}|${m.id}|r`,''));
    rows.push(`<p><b>${esc(m.from===me.uid?'You':users[m.from]?.name||title)}</b> <small>${esc(new Date(m.time).toLocaleString())}</small><br>${body} ${esc(r.join(' '))}</p>`);
  }
  if(!rows.length)return false;
  const html=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>body{font:16px system-ui;max-width:640px;margin:auto;padding:16px}p{border-bottom:1px solid #ddd;padding-bottom:8px;white-space:pre-wrap}img,audio{max-width:100%}</style><h1>${esc(title)}</h1>${rows.join('')}`;
  const link=el('a'); link.href=URL.createObjectURL(new Blob([html],{type:'text/html'})); link.download=`adda-${title.replace(/[^\p{L}\p{N}]+/gu,'-')}-${label}.html`;
  document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  return true;
}
function exportMenu(){
  const b=(t,fn)=>{const x=el('button','',t); x.onclick=fn; return x};
  const a=el('input'), z=el('input'), note=el('div'); a.type=z.type='date'; a.setAttribute('aria-label','From date'); z.setAttribute('aria-label','To date'); note.setAttribute('role','status');
  const run=async(from,to,label)=>{note.textContent='Preparing…'; try{if(await exportChat(from,to,label))menu.close(); else note.textContent='No messages in this range.'}catch{note.textContent='Export failed. Check your internet and try again.'}};
  menu.replaceChildren(...[10,15,30].map(n=>b(`Last ${n} days`,()=>run(Date.now()-n*DAY,Date.now()+DAY,n+'-days'))),b('Everything',()=>run(0,Date.now()+DAY,'all')),a,z,
    b('Export custom dates',()=>{if(!a.value||!z.value||a.value>z.value)return note.textContent='Pick a From and To date.'; run(+new Date(a.value+'T00:00'),+new Date(z.value+'T23:59:59'),a.value+'_'+z.value)}),note,b('Close',()=>menu.close()));
  menu.showModal();
}
async function show(){
  if(!peer)return;
  const c=cid, n=++seq, k=await keyFor(peer), cut=Math.max(await since(me.uid),await since(peer));
  const out=await Promise.all(raw.filter(m=>!cut||m.time>=cut).map(async m=>{
    const a=`${c}|${m.from}|${m.id}`, r={};
    for(const [u,x] of Object.entries(m.r||{}))r[u]=await dec(k,x,`${c}|${u}|${m.id}|r`,'');
    return {...m,text:await dec(k,m.text,a),r};
  }));
  if(n===seq&&c===cid){chatReady=heard;msgs=out;draw()}
}
const fresh=new Set(); // names fetched since this page opened
async function getName(uid){
  if(isG(uid))return (await group(uid))?.name||'Group';
  if(users[uid]?.name)return users[uid].name;
  let n=(store('names')||{})[uid];
  if(!n||(online&&!fresh.has(uid)))try{n=(await get(R(`users/${uid}/name`))).val()||'User';fresh.add(uid);store('names',{...store('names'),[uid]:n})}catch{}
  return n||'User';
}
async function notify(u,c){
  if(prefs().mute[u])return;
  if(pushOn&&store('push'))return; // the service worker shows it
  if(window.Notification?.permission!=='granted'||!reg)return;
  reg.showNotification(await getName(u),{body:'New message',icon:'icon-192.png',tag:u,renotify:true,data:u});
}
let listSeq=0;
function filterList(){
  const q=$('find').value.trim().toLowerCase();
  for(const r of $('list').children)r.hidden=!!q&&(!r.classList.contains('row')||!r.textContent.toLowerCase().includes(q));
}
function row(uid,name,sub,onclick){
  const b=el('button','row'), s=el('span'); b.dataset.i=[...name][0].toUpperCase();
  s.append(el('b','',name),sub||''); b.append(s); b.onclick=onclick; return b;
}
async function drawList(){
  const n=++listSeq;
  const pr=prefs(), items=[...Object.keys(contacts),...Object.keys(chats).filter(isG)].map(u=>[u,chats[u]||{}]).sort((a,b)=>(!!pr.pin[b[0]]-!!pr.pin[a[0]])||(b[1].time||0)-(a[1].time||0));
  const rows=await Promise.all(items.map(async([uid,c])=>{
    const name=await getName(uid), b=row(uid,name,c.last,()=>openChat(uid,name));
    if(uid===peer)b.classList.add('on');
    const tags=[pr.pin[uid]&&'pin',pr.mute[uid]&&'belloff'].filter(Boolean); if(tags.length){const u=el('u'); for(const n of tags){const t=el('span'); t.dataset.ic=n; u.append(t)} b.append(u)}
    if(c.unread&&uid!==peer)b.append(el('em','',String(c.unread)));
    return b;
  }));
  if(n!==listSeq)return; // a newer draw is on its way
  const asks=Object.entries(reqs).map(([u,r])=>{
    const d=el('div','row'), t=el('span'); t.append(el('b','',r.name),r.email);
    const y=el('button','','Accept'), x=el('button'); x.dataset.ic='x'; x.setAttribute('aria-label','Decline');
    y.onclick=()=>accept(u); x.setAttribute('aria-label','Decline'); x.onclick=()=>remove(R(`requests/${me.uid}/${u}`));
    d.append(t,y,x); return d;
  });
  const others=Object.entries(users).filter(([u])=>u!==me.uid&&!contacts[u]&&!reqs[u])
    .sort((a,b)=>a[1].name.localeCompare(b[1].name))
    .map(([u,x])=>{
      const b=row(u,x.name,x.email,()=>request(u));
      b.append(el('em','',sent.has('req_'+u)?'Sent':'Add'));
      return b;
    });
  const note=dirErr?'People list is off. Publish the new database.rules.json in Firebase.'
    :!rows.length&&!asks.length&&!others.length?'Nobody else yet. Friends appear here after they sign in once.':'';
  if(!listShown&&rows.length){listShown=true;rows.forEach((r,i)=>{r.classList.add('new');r.style.animationDelay=Math.min(i,8)*35+'ms'})}
  if(!listReady&&!rows.length&&!asks.length)return $('list').replaceChildren(...skeleton(5));
  $('list').replaceChildren(...asks,...rows,...(others.length?[el('div','head','People on Adda'),...others]:[]),...(note?[el('div','head',note)]:[]));
  filterList();
  if(pendingOpen&&contacts[pendingOpen]){const u=pendingOpen;pendingOpen=null;history.replaceState(null,'',location.pathname);openChat(u,await getName(u))}
}

async function request(uid){
  if(contacts[uid])return openChat(uid,await getName(uid));
  if(reqs[uid])return accept(uid);
  if(sent.has('req_'+uid))return alert('Request already sent. Wait for your friend to accept.');
  try{
    await set(R(`requests/${uid}/${me.uid}`),{email:me.email,name:(me.displayName||'User').slice(0,60),time:serverTimestamp()});
    sent.add('req_'+uid); drawList(); alert('Request sent. The chat starts after your friend accepts.');
  }catch{alert('Could not send the request.')}
}
const accept=u=>update(ref(db),{[`contacts/${me.uid}/${u}`]:true,[`contacts/${u}/${me.uid}`]:true,[`requests/${me.uid}/${u}`]:null}).catch(fail);
$('add').onsubmit=async e=>{
  e.preventDefault();
  const add=$('add').querySelector('button'); if(add.disabled)return; add.disabled=true; add.textContent='Adding…';
  try{
    const uid=(await get(R('emails/'+key($('email').value)))).val();
    if(!uid)return alert('Not found. Ask your friend to sign in and set the Adda password once.');
    if(uid===me.uid)return alert('That is your own email.');
    await request(uid); $('email').value='';
  }catch{alert('Could not search. Check your internet and database rules.')}
  finally{add.disabled=false; add.textContent='Add'}
};

const drafts=new Map(); // unsent text per chat, memory only
function closeChat(){
  if(cid)edit?drafts.delete(cid):drafts.set(cid,$('text').value);
  const s=document.getElementById('sbar'); if(s){s.hidden=true;s.firstChild.value=''}
  if(rec)rec.stop(), rec.cancelled=true;
  if(cid)remove(R(`typing/${cid}/${me.uid}`));
  cancel(); term=''; flash=seek=null; listening=false; clearTimeout(typingTimer); typingAt=0; players.forEach(a=>a.pause()); players.clear(); photos.clear(); viewer.close(); menu.close(); subs.forEach(f=>f()); subs=[]; peer=cid=null; chatTheme={}; if(editing){editing=null;$('theme').close()} applyTheme(); msgs=[]; raw=[]; seen=0;
  $('msgs').replaceChildren(); $('send').hidden=true; $('text').value='';
  $('peer').textContent='Select a chat'; $('status').textContent='';
  $('app').classList.remove('open');
}
// the phone's back button returns to the chat list
$('back').onclick=()=>history.state?.chat?history.back():(closeChat(),drawList());
addEventListener('popstate',()=>{if(peer){closeChat();drawList()}});

function openChat(uid,name){
  closeChat(); peer=uid; cid=chatId(uid);
  const key='th_'+cid; chatTheme=store(key)||{}; applyTheme();
  subs.push(onValue(R('themes/'+cid),s=>{chatTheme=s.val()||{};store(key,chatTheme);applyTheme()},()=>{})); atStart=loading=false; $('text').value=drafts.get(cid)||'';
  history[history.state?.chat?'replaceState':'pushState']({chat:1},'');
  $('app').classList.add('open'); $('send').hidden=false; $('peer').textContent=name; $('safety').hidden=$('block').hidden=isG(uid); if(isG(uid))group(uid).then(()=>peer===uid&&status0());
  onDisconnect(R(`typing/${cid}/${me.uid}`)).remove();
  let pres={}, typing=false; var status0=()=>status();
  const status=()=>{$('status').classList.toggle('typing',typing);$('status').textContent=isG(uid)?Object.keys(meta[uid]?.m||{}).map(u=>users[u]?.name||'').join(', '):typing?'typing…':pres.online?'online':pres.last?'last seen '+when(pres.last):''};
  raw=(store('m_'+cid)||[]).slice(online?-30:-100); msgs=[]; heard=chatReady=false; draw(); shared.delete(uid); cuts.delete(uid); show();
  subs=[...subs,
    onValue(R('presence/'+uid),s=>{pres=s.val()||{};status()}),
    onValue(R(`typing/${cid}/${uid}`),s=>{typing=!!s.val();status()}),
    onValue(R(`seen/${cid}/${uid}`),s=>{seen=s.val()||0;draw()}),
    ()=>unsubMsgs?.()
  ];
  listen();
  drawList(); if(matchMedia('(pointer:fine)').matches)$('text').focus();
}

let unsubMsgs=null;
const PAGE=30, snap=s=>{const a=[];s.forEach(c=>{a.push({...c.val(),id:c.key})});return a};
const merge=a=>[...new Map(a.map(m=>[m.id,m])).values()].sort((x,y)=>x.id<y.id?-1:1);
function listen(){
  unsubMsgs?.();
  unsubMsgs=onValue(query(R('messages/'+cid),limitToLast(PAGE)),s=>{
    const got=snap(s), join=listening&&raw.some(m=>m.id===got[0]?.id); if(!join)atStart=got.length<PAGE; // no overlap after a reconnect: start again, so there is no hole
    // keep older pages, and messages pushed out of the newest 30 while the chat is open
    raw=!online?merge([...raw,...got]):join?merge([...raw.filter(m=>m.id<got[0].id),...got]):got;
    heard=true; listening=true; store('m_'+cid,raw.slice(-100)); show().then(markRead);
  },fail);
}
// downloads only the page before the oldest loaded message; stays live until the chat closes
function more(size=PAGE){
  const c=cid, before=raw[0]?.id; if(!before||loading)return;
  loading=true; let first=true;
  subs.push(onValue(query(R('messages/'+c),orderByKey(),endBefore(before),limitToLast(size)),s=>{
    if(c!==cid)return;
    const got=snap(s), box=$('msgs'), gap=box.scrollHeight-box.scrollTop, was=first;
    if(first){first=false;loading=false;atStart=got.length<size}
    raw=merge([...raw,...got]);
    show().then(()=>{if(was){box.scrollTop=box.scrollHeight-gap;if(seek)jump(seek)}});
  },()=>{loading=false;seek=null;alert('Could not load. Check your internet.')}));
}
const when=t=>{
  const d=new Date(t).toDateString(), y=new Date(Date.now()-864e5).toDateString();
  return d===new Date().toDateString()?time(t):d===y?'yesterday '+time(t):new Date(t).toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'});
};
const players=new Map(); // message id -> audio element, kept across redraws
let reply=null, edit=null, term='';
// jumping from a reply quote to the original message
let flash=null, seek=null;
const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const bubble=id=>$('msgs').querySelector(`.m[data-id="${id}"]`);
const centre=t=>t.scrollIntoView({block:'center',behavior:calm()?'auto':'smooth'});
function jump(id){
  if(term&&msgs.some(x=>x.id===id))closeSearch();
  let t=bubble(id);
  if(t){seek=null;flash={id,at:Date.now()};t.classList.remove('flash');t.style.animationDelay='';void t.offsetWidth;t.classList.add('flash');return centre(t)}
  // not on screen yet: load older messages until it appears
  if(!raw.some(x=>x.id===id)&&!atStart&&online){
    if(!seek)alert('Finding the message…');
    seek=id; return more(200);
  }
  seek=null; alert(online?'That message is no longer here':'Go online to load older messages');
}
const store=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage['adda_'+k]||'null');localStorage['adda_'+k]=JSON.stringify(v)}catch{return null}};
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
// draw() rebuilds every bubble, so remember when each new one arrived
const born=new Map(); let animFor=null, newest=0, listShown=false;
// photos travel like voice messages (encrypted, in audio/), marked with sec -1
const photos=new Map(), viewer=el('dialog'), big=el('img'), menu=el('dialog');
viewer.id='viewer'; menu.id='menu'; big.alt='Photo'; viewer.append(big); document.body.append(viewer,menu);
viewer.onclick=()=>viewer.close();
function fill(i,v){
  const l=$('msgs'), end=l.scrollHeight-l.scrollTop-l.clientHeight<200;
  i.onload=()=>{if(end)l.scrollTop=l.scrollHeight}; i.src=v;
  i.onclick=e=>{e.stopPropagation();big.src=v;viewer.showModal()};
}
// photos and voice download only on tap, then stay on this device, still encrypted
const disk=async()=>caches.open('media-v1'), mkey=(c,id)=>`./media/${c}/${id}`;
const drop=(c,id)=>disk().then(d=>d.delete(mkey(c,id))).catch(()=>{});
function media(m){
  let w=photos.get(m.id); if(w)return w;
  const pic=m.sec===-1, c=cid, p=peer, label=pic?'Download photo':`Download voice ${m.sec||''}s`;
  const b=el('button','dl',label); b.dataset.ic='down'; w=el('span','media'); w.append(b); photos.set(m.id,w);
  const load=async net=>{
    b.disabled=true;
    try{
      const d=await disk().catch(()=>null), hit=await d?.match(mkey(c,m.id));
      if(hit||net){
        if(!hit)b.textContent='Downloading…';
        const x=hit?await hit.text():(await get(R(`audio/${c}/${m.id}`))).val();
        const v=await dec(await keyFor(p),x,`${c}|${m.from}|${m.id}|a`,'');
        if(!(pic?/^data:image\/(jpeg|webp);base64,/:/^data:audio\//).test(v))throw 0;
        if(!hit)d?.put(mkey(c,m.id),new Response(x)).catch(()=>{});
        if(pic){const i=el('img','ph');i.alt='Photo';fill(i,v);w.replaceChildren(i)}
        else{const a=new Audio(v);a.controls=true;a.onclick=e=>e.stopPropagation();players.set(m.id,a);w.replaceChildren(a)}
        return;
      }
    }catch{if(net)alert('Download failed. Check your internet.')}
    b.disabled=false; b.textContent=label;
  };
  b.onclick=e=>{e.stopPropagation();load(true)};
  load(false);
  return w;
}
$('cam').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0], chat=cid; e.target.value=''; if(!f||!chat)return;
  try{
    const img=await createImageBitmap(f); let v, side=1024;
    do{
      const k=Math.min(1,side/Math.max(img.width,img.height)), cv=el('canvas');
      cv.width=Math.round(img.width*k)||1; cv.height=Math.round(img.height*k)||1;
      const g=cv.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height); g.drawImage(img,0,0,cv.width,cv.height);
      v=cv.toDataURL('image/webp',.65); if(!v.startsWith('data:image/webp'))v=cv.toDataURL('image/jpeg',.6); side*=.8;
    }while(v.length>110000);
    if(chat===cid)post('Photo',v,-1);
  }catch{alert('This photo could not be opened.')}
};
// pin is per device; mute is also saved online so the sender's app can skip the push
const prefs=()=>({pin:{},mute:{},...store('prefs_'+me.uid)});
function toggle(key,p){
  const o=prefs(), on=!o[key][p]; if(on)o[key][p]=true; else delete o[key][p];
  store('prefs_'+me.uid,o); drawList();
  if(key==='mute')set(R(`mutes/${me.uid}/${p}`),on||null).catch(()=>alert('Mute not saved online. Publish the new database rules.'));
}
$('more').onclick=()=>{
  const p=peer; if(!p)return; const o=prefs();
  const item=(t,fn,ic)=>{const x=el('button','',t);x.dataset.ic=ic||'x';x.onclick=()=>{menu.close();fn?.()};return x};
  const d=item('Block',()=>$('block').click(),'ban'); d.className='danger'; if(blocked[p])d.textContent='Unblock';
  menu.replaceChildren(item('Search messages',()=>$('search').click(),'search'),item(o.pin[p]?'Unpin chat':'Pin chat',()=>toggle('pin',p),'pin'),item(o.mute[p]?'Unmute':'Mute notifications',()=>toggle('mute',p),o.mute[p]?'bell':'belloff'),item('Export chat',exportMenu,'down'),item('Chat theme',()=>openTheme(cid),'palette'),...(isG(p)?[item('Group info',()=>groupInfo(p),'group')]:[item('Safety code',()=>$('safety').click(),'shield'),d]),item('Close'));
  menu.showModal();
};
// placeholders while Firebase is still sending data
let listReady=false, heard=false, chatReady=false;
const skeleton=n=>[...Array.from({length:n},()=>el('div','sk')),el('p','slow','Waiting for connection…')];
function draw(){
  if(animFor!==cid){born.clear();animFor=cid;newest=0}
  const now=Date.now();
  const box=$('msgs'), atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80, top=box.scrollTop, out=store('out_'+me?.uid)||{};
  const hidden=store('hidden')||[]; let day='';
  box.replaceChildren();
  if(peer&&!msgs.length&&!chatReady&&!term)box.append(...skeleton(5));
  if(listening&&!atStart&&online&&raw.length&&!term){const o=el('button','older',loading?'Loading…':'Load more');o.disabled=loading;o.onclick=()=>{o.disabled=true;o.textContent='Loading…';more()};box.append(o)}
  for(const m of msgs){
    if(hidden.includes(m.id)||(term&&!m.text.toLowerCase().includes(term)))continue;
    const d=new Date(m.time).toDateString();
    if(d!==day){day=d;box.append(el('div','day',d===new Date().toDateString()?'Today':d))}
    const mine=m.from===me.uid, rx=Object.values(m.r||{}).filter(Boolean);
    const b=el('div','m'+(mine?' me':'')+(rx.length?' gap':''));
    if(newest&&m.time>newest&&!born.has(m.id))born.set(m.id,now);
    const age=now-born.get(m.id); if(age<260){b.classList.add('new');b.style.animationDelay=-age+'ms'}
    b.dataset.id=m.id; b.tabIndex=0;
    if(isG(peer)&&m.from!==me.uid)b.append(el('b','who',users[m.from]?.name||'Member')); b.setAttribute('aria-haspopup','dialog');
    b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();actions(m)}};
    if(m.replyTo&&!m.del){const o=msgs.find(x=>x.id===m.replyTo);const q=el('span','q',!o?'Earlier message':o.del?'Deleted message':o.text);b.append(q);
      q.onclick=e=>{e.stopPropagation();jump(m.replyTo)}}
    if(m.a&&(m.del||expired(m)))drop(cid,m.id);
    if(m.a&&!m.del&&expired(m))b.append(el('i','',m.sec===-1?'Photo deleted after 45 days':'Voice deleted after 45 days'));
    else if(m.a&&!m.del)b.append(media(m));
    else b.append(m.del?'This message was deleted':m.text);
    b.append(el('i','',(m.edited&&!m.del?'edited ':'')+time(m.time)));
    if(mine){const read=!out[m.id]&&m.time<=seen, st=el('span',read?'st tick':'st'); st.dataset.ic=out[m.id]?'clock':read?'checks':'check'; st.setAttribute('role','img'); st.setAttribute('aria-label',out[m.id]?'Sending':read?'Seen':'Sent'); b.append(st)}
    if(rx.length)b.append(el('span','rx',[...new Set(rx)].join('')+(rx.length>1?' '+rx.length:'')));
    let x=0,y=0,dx=0,swipe=null;
    b.ontouchstart=e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;dx=0;swipe=null};
    b.ontouchmove=e=>{
      const mx=e.touches[0].clientX-x, my=e.touches[0].clientY-y;
      if(swipe===null&&Math.hypot(mx,my)>8)swipe=mx>Math.abs(my)*1.5;
      if(!swipe)return;
      dx=mx; b.style.transition='none'; b.style.translate=Math.max(0,Math.min(dx-8,60))+'px';
    };
    b.ontouchend=b.ontouchcancel=e=>{b.style.transition=b.style.translate='';if(e.type==='touchend'&&dx>55&&!m.del)startReply(m);dx=0};
    if(flash?.id===m.id&&Date.now()-flash.at<1600){b.classList.add('flash');b.style.animationDelay=flash.at-Date.now()+'ms'}
    b.onclick=()=>{if(!String(getSelection()))actions(m)};
    b.oncontextmenu=e=>{e.preventDefault();actions(m)};
    box.append(b);
  }
  newest=msgs.reduce((t,x)=>Math.max(t,x.time),newest);
  box.scrollTop=atBottom?box.scrollHeight:top;
  // a redraw stops a smooth scroll, so carry on towards the target
  if(flash&&Date.now()-flash.at<900){box.scrollTop=top;const t=bubble(flash.id);if(t)centre(t)}
}
function cancel(){if(edit)$('text').value='';reply=edit=null;$('bar').hidden=true}
function showBar(t){
  const box=$('msgs'), atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;
  $('bar').hidden=false;$('bar').firstChild.textContent=t;$('text').focus({preventScroll:true});
  if(atBottom)box.scrollTop=box.scrollHeight; // the bar must not cover the last message
}
function startReply(m){cancel();reply=m;showBar('Reply: '+m.text)}
async function preview(m,plain){
  if(isG(peer))return;
  if(msgs.at(-1)?.id!==m.id)return;
  const c=cid, p=peer, text=await enc(await keyFor(p),plain,c);
  update(ref(db),{[`chats/${me.uid}/${p}/last`]:text,[`chats/${p}/${me.uid}/last`]:text}).catch(fail);
}
function actions(m){
  const path=`messages/${cid}/${m.id}`, mine=m.from===me.uid, list=[];
  if(!m.del){
    list.push(['Reply',()=>startReply(m)]);
    if(!m.a)list.push(['Copy',()=>navigator.clipboard.writeText(m.text).then(()=>alert('Copied'))]);
    if(mine&&!m.a)list.push(['Edit',()=>{cancel();edit=m;$('text').value=m.text;showBar('Editing')}]);
    if(mine)list.push(['Delete for everyone',()=>{if(!confirm('Delete this message for everyone?'))return;update(ref(db),{[path+'/text']:'',[path+'/del']:true,[path+'/replyTo']:null,[path+'/r']:null,[`audio/${cid}/${m.id}`]:null}).catch(fail);preview(m,'Message deleted')}]);
  }
  list.push(['Delete for me',()=>{store('hidden',[...(store('hidden')||[]),m.id]);set(R(`hidden/${me.uid}/${m.id}`),true).catch(()=>{});draw()}]);
  if(m.del){
    const s=$('sheet'), main=el('div','ep-main'), foot=el('div','ep-foot'), row=el('div','ep-actions');
    const btn=(cls,label,fn)=>{const b=el('button',cls,label);b.onclick=()=>{s.close();fn?.()};return b};
    row.append(...list.map(([label,fn])=>btn('',label,fn))); foot.append(row,btn('ep-close','Close'));
    s.replaceChildren(main,foot); return s.showModal();
  }
  // the popup stays on this message even if the chat changes underneath
  const c=cid, p=peer, my=m.r?.[me.uid];
  openEmoji($('sheet'),{current:my,actions:list,pick:async e=>{
    try{await set(R(`${path}/r/${me.uid}`),my===e?null:await enc(await keyFor(p),e,`${c}|${me.uid}|${m.id}|r`))}catch(x){fail(x)}
  }});
}
$('cancel').onclick=cancel;
$('sheet').addEventListener('close',()=>{if(peer&&matchMedia('(pointer:fine)').matches)$('text').focus()});
const sbar=el('div'), sq=el('input'), sx=el('button'); sbar.id='sbar'; sx.dataset.ic='x'; sbar.hidden=true;
sq.type='search'; sq.placeholder='Search in this chat'; sq.setAttribute('aria-label',sq.placeholder); sx.setAttribute('aria-label','Close search'); sbar.append(sq,sx); $('msgs').before(sbar);
function closeSearch(){sbar.hidden=true;sq.value='';if(term){term='';draw()}}
sq.oninput=()=>{term=sq.value.trim().toLowerCase();draw()}; sx.onclick=closeSearch;
$('search').onclick=()=>{if(!peer)return;if(!sbar.hidden)return closeSearch();sbar.hidden=false;sq.focus()};
$('find').oninput=filterList;

const root=document.documentElement;
// a chat theme lives in themes/{cid} and replaces both people's default inside that chat
let chatTheme={}, editing=null;
const hex=/^#[0-9a-f]{6}$/i, allowed={live:/^(off|aurora|stars|bubbles|snow|hearts)$/,photo:/^theme\/[\w%.~!*'()-]+\.(jpe?g|png)$/i,top:hex,me:hex,wall:hex,acc:hex};
function current(){
  const own=store('theme')||{}, set_=Object.entries(chatTheme).filter(([k,v])=>allowed[k]?.test(v));
  if(!cid||!set_.length)return own;
  return {mode:own.mode,...Object.fromEntries(set_.map(([k,v])=>[hex.test(v)?'--'+k:k,v]))};
}
function setTheme(key,val){
  if(editing)return set(R(`themes/${editing}/${key}`),val||null).catch(()=>{$('pmsg').textContent='Not saved. Publish the new database rules.'});
  const t={...store('theme')}, k=hex.test(val)?'--'+key:key;
  if(val)t[k]=val; else delete t[k];
  store('theme',t); applyTheme();
}
function openTheme(c){
  editing=c; $('tfor').textContent=c?'This chat: both of you see it':'Default theme: only you'; $('pmsg').textContent='';
  applyTheme(); $('theme').showModal();
}
const bg=el('div'); bg.id='bg'; document.querySelector('main').append(bg);
function live(kind){
  if((root.dataset.live||'')===kind)return;
  if(kind)root.dataset.live=kind; else delete root.dataset.live;
  const mark={bubbles:'',snow:'',hearts:''};
  bg.replaceChildren(...(kind in mark?Array.from({length:16},()=>{
    const s=el('span','',mark[kind]);
    s.style.cssText=`left:${Math.random()*100}%;--s:${8+Math.random()*16}px;animation-duration:${9+Math.random()*10}s;animation-delay:${-Math.random()*19}s`;
    return s;
  }):[]));
}
function applyTheme(){
  const t=current();
  root.removeAttribute('style'); root.dataset.mode=t.mode||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  for(const i of document.querySelectorAll('[data-var]')){
    const v=i.dataset.var; if(t[v])root.style.setProperty(v,t[v]);
    i.value=t[v]||getComputedStyle(root).getPropertyValue(v).trim();
  }
  if(t.photo){root.dataset.photo='1';root.style.setProperty('--photo',`url("${new URL(t.photo,location.href).href}")`)}else delete root.dataset.photo;
  const kind=t.live==='off'?'':t.live||''; live(kind);
  for(const b of document.querySelectorAll('[data-live-set]'))b.setAttribute('aria-pressed',b.dataset.liveSet===kind);
}
for(const i of document.querySelectorAll('[data-var]')){const save=()=>setTheme(i.dataset.var.slice(2),i.value); i.oninput=()=>{if(!editing)save()}; i.onchange=save}
for(const b of document.querySelectorAll('[data-mode]'))if(b.tagName==='BUTTON')b.onclick=()=>{const {photo,live}=store('theme')||{};store('theme',{mode:b.dataset.mode,photo,live});applyTheme()};
for(const b of document.querySelectorAll('[data-live-set]'))b.onclick=()=>setTheme('live',b.dataset.liveSet||(editing?'off':''));
// the old theme is replaced only after theme/<name> has really loaded
$('papply').onclick=async()=>{
  const name=$('pname').value.trim().replace(/\.(jpe?g|png)$/i,''), msg=$('pmsg');
  if(!name||/[\/\\?#%]|\.\./.test(name))return msg.textContent='Write only the photo name.';
  msg.textContent='Checking…'; const target=editing;
  for(const ext of ['jpg','png','jpeg','JPG','PNG','JPEG']){
    const path=`theme/${encodeURIComponent(name)}.${ext}`;
    if(await new Promise(done=>{const i=new Image();i.onload=()=>done(true);i.onerror=()=>done(false);i.src=path})){
      if(editing!==target)return; setTheme('photo',path);return msg.textContent='Photo theme set';
    }
  }
  msg.textContent=`theme/${name} not found. Your old theme stays.`;
};
$('pclear').onclick=()=>{setTheme('photo','');$('pmsg').textContent=''};
$('themebtn').onclick=()=>openTheme(null);
$('menubtn').onclick=()=>$('home').showModal();
$('home').addEventListener('click',e=>{if(e.target.closest('button,a'))$('home').close()});
// same key, new password: nothing is lost
$('passbtn').onclick=()=>{
  const inp=(t,ac)=>{const i=el('input');i.type='password';i.placeholder=t;i.autocomplete=ac;i.setAttribute('aria-label',t);return i};
  const old=inp('Current password','current-password'), a=inp('New password (8+ characters)','new-password'), b=inp('New password again','new-password');
  const note=el('p'), go=el('button','','Change password'), no=el('button','','Cancel'); note.setAttribute('role','alert');
  no.onclick=()=>menu.close();
  go.onclick=async()=>{
    if(!online)return note.textContent='Connect to the internet first.';
    if(a.value.length<8)return note.textContent='Use at least 8 characters.';
    if(a.value!==b.value)return note.textContent='The new passwords do not match.';
    go.disabled=true; note.textContent='Changing…';
    let rec;
    try{rec=await relock(unpack((await get(R('vault/'+me.uid))).val()),old.value,a.value)}
    catch{go.disabled=false;return note.textContent='Current password is wrong, or the connection failed.'}
    try{await set(R('vault/'+me.uid),pack(rec));await saveKeys(me.uid,rec);menu.close();alert('Password changed.')}
    catch{go.disabled=false;note.textContent='Not saved. Publish the new database.rules.json, then try again.'}
  };
  menu.replaceChildren(old,a,b,note,go,no); menu.showModal();
};
// app lock on or off, for this account on this device; both directions need the password
const lockLabel=()=>{const off=store('open_'+me.uid);$('lockbtn').textContent='App lock: '+(off?'Off':'On');$('lockbtn').dataset.ic=off?'unlock':'lock'};
$('menubtn').addEventListener('click',lockLabel);
$('lockbtn').onclick=()=>{
  const u=me.uid, off=store('open_'+u), pass=el('input'), note=el('p'), go=el('button','',off?'Turn lock on':'Turn lock off'), no=el('button','','Cancel');
  pass.type='password'; pass.placeholder='Adda password'; pass.autocomplete='current-password'; pass.setAttribute('aria-label',pass.placeholder); note.setAttribute('role','alert');
  pass.onkeydown=e=>{if(e.key==='Enter')go.click()};
  no.onclick=()=>menu.close();
  go.onclick=async()=>{
    if(go.disabled)return;
    go.disabled=true; note.textContent='Checking…';
    let rec,key;
    try{
      const v=online?(await get(R('vault/'+u))).val():null;
      rec=v?unpack(v):await loadKeys(u); key=await unlock(rec,pass.value);
    }catch{go.disabled=false;return note.textContent='Wrong password, or the connection failed.'}
    try{
      await saveKeys(u,rec);
      if(off)await dropKeys('open_'+u); else await saveKeys('open_'+u,key);
      store('open_'+u,!off); menu.close();
      alert(off?'Lock on. The password is needed next time.':'Lock off. Adda now opens without the password here.');
    }catch{go.disabled=false;note.textContent='This browser could not save the setting.'}
  };
  const info=el('p','',off?'Adda will ask for your password every time it opens.':'Adda will open on this device without a password. Anyone who has your unlocked phone can read your chats.');
  menu.replaceChildren(info,pass,note,go,no); menu.showModal(); pass.focus();
};
$('done').onclick=()=>$('theme').close();
$('reset').onclick=()=>{if(editing)return set(R('themes/'+editing),null).catch(()=>{});store('theme',{});applyTheme()};
applyTheme();

function markRead(){
  const last=msgs.at(-1);
  if(!peer||document.hidden||!last||last.from===me.uid)return;
  if(!blocked[peer]&&!isG(peer))set(R(`seen/${cid}/${me.uid}`),serverTimestamp());
  update(R(`chats/${me.uid}/${peer}`),{unread:0});
}
document.addEventListener('visibilitychange',markRead);
document.addEventListener('visibilitychange',()=>{if(me&&online)set(R('presence/'+me.uid),{online:!document.hidden,last:serverTimestamp()}).catch(()=>{})});

let typingAt=0;
$('text').oninput=()=>{
  if(!cid||blocked[peer])return;
  const t=R(`typing/${cid}/${me.uid}`);
  if(Date.now()-typingAt>1000){typingAt=Date.now();set(t,true).catch(()=>{})}
  clearTimeout(typingTimer);
  typingTimer=setTimeout(()=>{typingAt=0;remove(t).catch(()=>{})},1500);
};
// keep the phone keyboard open after Send
$('send').querySelector('button:last-child').onpointerdown=e=>e.preventDefault();

$('send').onsubmit=e=>{
  e.preventDefault();
  const text=$('text').value.trim(); if(!text)return;
  if(edit){
    const m=edit, path=`messages/${cid}/${m.id}`, a=`${cid}|${me.uid}|${m.id}`, key=keyFor(peer);
    preview(m,text.slice(0,60)); cancel();
    key.then(async k=>update(R(path),{text:await enc(k,text,a),edited:true})).catch(fail); return;
  }
  $('text').value=''; clearTimeout(typingTimer); typingAt=0; remove(R(`typing/${cid}/${me.uid}`)).catch(()=>{}); post(text);
};
async function post(text,audio,sec){
  if(blocked[peer])return alert('Unblock this person first.');
  const p=peer, c=cid, replyTo=reply?.id; cancel();
  const k=await keyFor(p);
  if(!k){if(!audio)$('text').value=text;return alert('No secure key yet. Your friend must open the new version once.')}
  const id=push(R('messages/'+c)).key, a=`${c}|${me.uid}|${id}`;
  const [body,last,voice]=await Promise.all([enc(k,text,a),enc(k,text.slice(0,60),c),audio?enc(k,audio,a+'|a'):null]);
  const o={c,p,pub:myKey.pub,last,voice,msg:{from:me.uid,text:body,...(replyTo&&{replyTo}),...(voice&&{a:true,sec})}};
  store('out_'+me.uid,{...box(),[id]:o});
  if(voice)await disk().then(d=>d.put(mkey(c,id),new Response(voice))).catch(()=>{});
  deliver(id,o,audio?'':text);
  $('msgs').scrollTop=$('msgs').scrollHeight;
}
$('mic').onclick=async()=>{
  if(rec)return rec.stop();
  try{
    const chat=cid, stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const type=['audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const r=rec=new MediaRecorder(stream,{mimeType:type,audioBitsPerSecond:24000}), parts=[], start=Date.now();
    const stop=setTimeout(()=>r.state!=='inactive'&&r.stop(),30000);
    r.ondataavailable=e=>parts.push(e.data);
    r.onstop=()=>{
      clearTimeout(stop); stream.getTracks().forEach(t=>t.stop()); rec=null; $('mic').dataset.ic='mic';
      if(r.cancelled||cid!==chat)return;
      const f=new FileReader();
      f.onload=()=>{if(cid===chat)post('Voice message',f.result,Math.round((Date.now()-start)/1000))};
      f.readAsDataURL(new Blob(parts,{type:type||'audio/webm'}));
    };
    r.start(); $('mic').dataset.ic='stop';
  }catch{alert('Microphone is not available.')}
};
$('safety').onclick=async()=>{
  if(!peer)return; await keyFor(peer); const p=(store('pins')||{})[peer];
  alert(p?'Safety code (compare face to face with your friend):\n\n'+await safetyCode(myKey.pub,p):'Your friend has not opened the new version yet.');
};
$('block').onclick=()=>{
  if(!peer)return;
  const on=!blocked[peer];
  if(confirm(on?'Block this person?':'Unblock this person?'))set(R(`blocks/${me.uid}/${peer}`),on||null).catch(fail);
};
$('bell').onclick=async()=>{
  if(!window.Notification)return alert('On iPhone, add the app to Home Screen first.');
  const ok=await Notification.requestPermission()==='granted';
  alert(ok?'Notifications on':'Notifications are blocked in browser settings');
  if(ok)await enablePush();
};
if(navigator.serviceWorker){
  navigator.serviceWorker.addEventListener('message',async e=>{const u=e.data?.chat;if(u&&me&&contacts[u])openChat(u,await getName(u))});
  navigator.serviceWorker.register('sw.js');navigator.serviceWorker.ready.then(r=>reg=r)}

// UX: jump to latest, keyboard shortcuts, tap outside to close
const down=el('button'), dock=el('div'); down.dataset.ic='down'; dock.id='dock'; down.id='down'; down.type='button'; down.hidden=true;
down.setAttribute('aria-label','Jump to latest message'); dock.append(down); $('msgs').after(dock);
down.onclick=()=>$('msgs').scrollTo({top:$('msgs').scrollHeight,behavior:'smooth'});
$('msgs').addEventListener('scroll',()=>{const m=$('msgs');down.hidden=m.scrollHeight-m.scrollTop-m.clientHeight<200},{passive:true});
addEventListener('keydown',e=>{
  if($('app').hidden||document.querySelector('dialog[open],.lock:not([hidden])'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(matchMedia('(max-width:700px)').matches&&peer)$('back').click();setTimeout(()=>$('find').focus(),50)}
  else if(e.key==='Escape'){if(!sbar.hidden)closeSearch();else if(!$('bar').hidden)cancel();else if(peer)$('back').click()}
});
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{
  const r=d.getBoundingClientRect();
  if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
});

// toasts replace blocking pop-ups; the safety code stays a dialog so it can be read
function alert(msg){
  if(String(msg).startsWith('Safety code'))return window.alert(msg);
  const t=document.createElement('div'); t.className='toast'; t.setAttribute('role','status'); t.textContent=msg;
  t.onclick=()=>t.remove(); document.querySelector('.toast')?.remove(); document.body.append(t);
  setTimeout(()=>t.remove(),Math.max(3000,String(msg).length*80));
}
addEventListener('offline',()=>alert('You are offline. Messages will send when you reconnect.'));
addEventListener('online',()=>alert('Back online'));
