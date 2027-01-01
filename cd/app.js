import GIF from './gif-config.js';
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getDatabase,ref,get,set,update,push,remove,onValue,onDisconnect,query,limitToLast,orderByChild,orderByKey,startAt,endBefore,endAt,serverTimestamp,increment} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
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
let shareSeen=false, users={}, sent=new Set(), dirErr=false, pendingOpen=new URLSearchParams(location.search).get('chat'), atStart=false, loading=false, listening=false, contacts={}, reqs={}, online=false, blocked={}, prev=null, reg, rec, me, peer, cid, chats={}, msgs=[], seen=0, got_=0, subs=[], rootSubs=[], typingTimer;
const fail=e=>alert(e.message);
// slow network (2G/3G or data saver; where the browser does not say, a chat that took over 5 s): load less
let lagged=false, told=false, live=30;
const tapped=new Set(); // GIFs asked for on a slow network
function slow(){const n=navigator.connection; return lagged||!!n&&(n.saveData||/[23]g/.test(n.effectiveType))}
// closed-app push: this device's address is saved in push/{uid}; the Worker sends to it
const pushOn=!!(PUSH.url&&PUSH.publicKey);
const deviceId=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
// A push address needs a worker that is running. The registration can still be installing, or have been
// removed since `serviceWorker.ready` first answered, so ask again every time.
async function liveWorker(wait=30000){
  const r=await navigator.serviceWorker.register('sw.js'); // the existing one, or a new one if it was removed
  const w=r.active?null:r.installing||r.waiting;
  if(w)await new Promise((ok,no)=>{
    const t=setTimeout(no,wait,Error('the app is still downloading, try again in a minute'));
    const check=()=>{
      if(w.state==='activating'||w.state==='activated')ok();
      else if(w.state==='redundant')no(Error('the app files did not download, check your internet and reload'));
      else return;
      clearTimeout(t);
    };
    w.addEventListener('statechange',check); check();
  });
  return r;
}
async function enablePush(){
  if(!pushOn||!me||store('notifyoff')||!navigator.serviceWorker||window.Notification?.permission!=='granted')return;
  let step='service worker';
  try{
    const sw=await liveWorker();
    step='subscribe';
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
let forced=false; // set when the admin signs this account out
$('signout').onclick=async e=>{
  if(e.isTrusted&&!confirm('Sign out of Adda?'))return;
  // signing out always turns the lock back on for this device
  await dropKeys('open_'+me.uid).catch(()=>{}); store('open_'+me.uid,false);
  if(e.isTrusted||forced)await Promise.all([caches.delete('media-v1'),caches.delete('share-v1')]).catch(()=>{});
  forced=false;
  closeChat(); rootSubs.forEach(f=>f()); rootSubs=[]; watched.forEach(f=>f()); watched.clear();
  set(R('presence/'+me.uid),{online:false,last:serverTimestamp()}).catch(()=>{});
  await disablePush();
  for(const k of Object.keys(localStorage))if(/^adda_(m_|chats_|lp_|contacts_|names$|dp_|tp_)/.test(k))localStorage.removeItem(k);
  await cacheClear();
  $('notice')?.remove();
  await signOut(auth);
};

// the splash (or the sign-in screen) stays until the next screen is ready
function ready(){
  $('login').hidden=!!me; $('app').hidden=!me;
  if(!me)document.title='Adda';
  const splash=$('splash'); if(splash&&!splash.classList.contains('done')){splash.classList.add('done'); setTimeout(()=>splash.remove(),300)}
}
// maintenance switch from the admin page; readable without sign-in, so it also covers the login screen
onValue(R('config/maintenance'),s=>{if(s.val()===true)location.replace('404.html')},()=>{});
onAuthStateChanged(auth,async user=>{
  me=user;
  if(!user)return ready();
  $('myname').textContent=myName||user.displayName;
  shared.clear(); cuts.clear(); lrows.clear(); rawChats={}; users={}; sent=new Set(); dirErr=false;
  // ask for the saved key while the invite is checked, so start-up waits for one round trip less
  const early=Promise.all([get(R('vault/'+user.uid)),get(R(`users/${user.uid}/pub`))]); early.catch(()=>{});
  // check the invite first, so a person who is not invited gets a clear message
  try{
    if((await get(R('allowed/'+key(me.email)))).val()!==true)throw {code:'PERMISSION_DENIED'};
  }catch(e){
    if(/permission/i.test(e.code||e.message)){alert('Invite only. Ask the owner to add allowed/'+key(me.email)+' = true (boolean) in Firebase.');return $('signout').click()}
  }
  const until=(await get(R('ban/'+key(me.email))).catch(()=>null))?.val();
  if(until>Date.now()){alert('Your account is paused until '+new Date(until).toLocaleString());return $('signout').click()}
  let opened;
  try{opened=await setupKeys(early)}catch{ready(); return alert('Could not open Adda. Check your internet and reopen it.')}
  if(!opened)return $('signout').click();
  ready();
  activeAt=Date.now();
  rootSubs.push(onValue(R(`users/${me.uid}/pub`),s=>{if(s.val()&&s.val()!==myKey.pub){alert('Your Adda password was reset on another device. Sign in again.');$('signout').click()}}));
  publish();
  enablePush();
  saveDevice().catch(()=>{});
  // owner controls: announcement and remote sign-out
  privacy=store('privacy_'+me.uid)||{};
  rootSubs.push(onValue(R('privacy/'+me.uid),v=>{privacy=v.val()||{};store('privacy_'+me.uid,privacy)},()=>{}));
  rootSubs.push(onValue(R('config/notes'),v=>{notes=v.val()||{};banner()},()=>{}));
  rootSubs.push(onValue(R('signout/'+me.uid),s=>{if(s.val()>Date.parse(user.metadata.lastSignInTime)){forced=true;$('signout').click()}},()=>{}));
  // warn this unlocked device if someone asks for a reset elsewhere
  rootSubs.push(onValue(R('resets/'+me.uid),s=>{if(s.val()&&confirm('A password reset was requested for your account. Cancel it?'))remove(R('resets/'+me.uid)).catch(fail)},()=>{}));
  chats={}; loadChats(store('chats_'+me.uid)||{}); prev=null; contacts=store('contacts_'+me.uid)||{}; reqs={}; listReady=false; drawList();
  rootSubs.push(onValue(R('contacts/'+me.uid),s=>{contacts=s.val()||{};listReady=true;store('contacts_'+me.uid,contacts);drawList()}));
  rootSubs.push(onValue(R('requests/'+me.uid),s=>{reqs=s.val()||{};drawList()}));
  rootSubs.push(onValue(R('blocks/'+me.uid),s=>{blocked=s.val()||{};tabCount()}));
  rootSubs.push(onValue(R('directory'),s=>{users=s.val()||{};dirErr=false;drawList()},()=>{dirErr=true;drawList()}));
  setTimeout(()=>{if(me){sweep();trim()}},6000);
  rootSubs.push(onValue(R('hidden/'+me.uid),s=>{const h=Object.keys(s.val()||{});if(h.length){store('hidden',[...new Set([...(store('hidden')||[]),...h])]);draw()}},()=>{}));
  rootSubs.push(onValue(R('cleared/'+me.uid),s=>{if(!clearing)for(const [c,t] of Object.entries(s.val()||{}))if(wiped()[c]!==t)wipe(c,t)},()=>{}));
  rootSubs.push(onValue(R('mutes/'+me.uid),s=>{const o=prefs();o.mute=s.val()||{};store('prefs_'+me.uid,o);drawList()},()=>{}));
  rootSubs.push(onValue(R('.info/connected'),s=>{
    online=!!s.val(); if(!online)return;
    presence(!document.hidden);
    flush();
  }));
  rootSubs.push(onValue(R('chats/'+me.uid),s=>loadChats(online?s.val()||{}:{...rawChats,...s.val()},true)));
});

let myName=''; // chosen in the menu; the Google name is only the first default
// writes the public entries others need to find this account; failures are shown, not hidden
async function publish(){
  try{
    const name=(await get(R('users/'+me.uid+'/name'))).val()||(me.displayName||'User').slice(0,60);
    myName=name; $('myname').textContent=name;
    await Promise.all([update(R('users/'+me.uid),{name}),set(R('emails/'+key(me.email)),me.uid)]);
    await update(R('directory/'+me.uid),{name,email:me.email}); // update keeps the photo
  }catch{alert('Your profile was not saved, so friends cannot find you. Publish the new database.rules.json in Firebase, then reopen Adda.')}
}
// unsent messages are kept (already encrypted) until the server accepts them
const box=()=>store('out_'+me.uid)||{};
const unbox=id=>{const o=box();delete o[id];store('out_'+me.uid,o)};
async function deliver(id,o,retype){
  const {c,p,msg,voice,last}=o, g=isG(o.p)?Object.keys((await group(o.p))?.m||{}):null, now=serverTimestamp(), mine=`chats/${me.uid}/${p}`, theirs=`chats/${p}/${me.uid}`;
  sent.add(id);
  const last_=store('th_'+c); let t=(last_||{}).timer;
  // do not hold the message back for the timer: after 1.5 s use the one last seen on this device
  try{const ask=get(R(`themes/${c}/timer`)).then(s=>s.val()); t=await(last_?Promise.race([ask,new Promise(r=>setTimeout(r,1500,t))]):ask)}catch{}
  const x=t==null?{}:{x:+t};
  try{
    await update(ref(db),{
      [`messages/${c}/${id}`]:{...msg,...x,time:now},
      ...(voice&&{[`audio/${c}/${id}`]:voice}),
      ...Object.fromEntries((g?g.map(u=>`chats/${u}/${p}`):[mine,theirs]).flatMap(x=>[[x+'/last',t==null?last:null],[x+'/time',now],
        ...((g?x!==`chats/${me.uid}/${p}`:x===theirs)?[[x+'/unread',increment(1)]]:[])]))
    });
    countUsage(id,msg,voice);
    unbox(id); draw(); g?g.forEach(u=>u!==me.uid&&ping(u,p)):ping(p);
  }catch{
    unbox(id);sent.delete(id);draw();
    if(retype&&cid===c&&!$('text').value)$('text').value=retype; // give the typed text back
    alert('Message not sent.');
  }
}
// sizes only, per day, for the admin storage estimate; the day that just left the 90-day window is removed
function countUsage(id,msg,voice){
  const day=Math.floor(Date.now()/864e5);
  update(R('usage/'+me.uid),{[day+'/t']:increment(JSON.stringify(msg).length+id.length+40),[day+'/m']:increment(voice?voice.length:0),[day-91]:null}).catch(()=>{});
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
  // close at once: this can run more than once, and a second history.back() would leave the app
  if(peer===g){const back=history.state?.chat; closeChat(); if(back)history.back()}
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
// device name for the admin page: the browser gives a model only on some phones
async function saveDevice(){
  const ua=navigator.userAgent, find=l=>l.find(([r])=>r.test(ua))?.[1];
  const model=(await navigator.userAgentData?.getHighEntropyValues(['model']).catch(()=>null))?.model;
  const os=find([[/iPhone/,'iPhone'],[/iPad/,'iPad'],[/Android/,'Android'],[/Windows/,'Windows'],[/CrOS/,'ChromeOS'],[/Mac/,'Mac'],[/Linux/,'Linux']])||'Unknown';
  const br=find([[/Edg/,'Edge'],[/OPR/,'Opera'],[/SamsungBrowser/,'Samsung Internet'],[/Firefox|FxiOS/,'Firefox'],[/Chrome|CriOS/,'Chrome'],[/Safari/,'Safari']])||'browser';
  let id=localStorage.getItem('adda_device');
  if(!id){id=push(R('devices/'+me.uid)).key;localStorage.setItem('adda_device',id)}
  await set(R(`devices/${me.uid}/${id}`),{n:[model,os,br].filter(Boolean).join(', ').slice(0,80),t:serverTimestamp()});
}
const dropMember=(g,u)=>update(ref(db),{[`groups/${g}/m/${u}`]:null,[`groups/${g}/s/${meta[g].m[u]}`]:null,[`groups/${g}/k/${u}`]:null,[`chats/${u}/${g}`]:null});
async function addMember(g,u){
  const x=meta[g], used=Object.values(x.m), slot=[...'0123456789'].find(d=>!used.includes(d));
  if(!slot)return alert('A group can have at most 10 people.');
  const raw=await dec(await keyFor(me.uid),x.k[me.uid],`${g}|${me.uid}|k`,''), pk=await keyFor(u); if(!raw||!pk)throw 0;
  await update(ref(db),{[`groups/${g}/m/${u}`]:slot,[`groups/${g}/s/${slot}`]:u,[`groups/${g}/k/${u}`]:await enc(pk,raw,`${g}|${u}|k`)});
  await set(R(`chats/${u}/${g}/time`),serverTimestamp());
}
const deleteGroup=g=>update(ref(db),Object.fromEntries([`groups/${g}`,`messages/${g}`,`audio/${g}`,`themes/${g}`,`themepic/${g}`,...Object.keys(meta[g].m).map(u=>`chats/${u}/${g}`)].map(p=>[p,null])));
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
  menu.replaceChildren(title(x.name),...kids); menu.showModal();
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
  menu.replaceChildren(title('New group'),name,...list,go,no); menu.showModal();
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
  ready(); document.body.append(f); a.focus();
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
async function setupKeys(early){
  myKey=null;
  const u=me.uid, local=await loadKeys(u); let vault, pub, offline=false;
  try{[vault,pub]=(await early).map(x=>x.val())}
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
    for(const k of Object.keys(localStorage))if(/^adda_(m_|chats_|lp_|out_|hidden|since)/.test(k))localStorage.removeItem(k);
    await cacheClear();
  }
  await update(ref(db),data);
  myKey=key; return true;
}
// "delete history": cleared/{me}/{cid} is a server time; the rules never serve older messages to this account again
let clearing=false;
const wkey=()=>'cleared_'+me.uid, wiped=()=>store(wkey())||{};
async function clearedAt(c){
  if(online)try{const t=(await get(R(`cleared/${me.uid}/${c}`))).val(); if(t)store(wkey(),{...wiped(),[c]:t})}catch{}
  return wiped()[c]||0;
}
// remove this device's copies too
async function wipe(c,t){
  store(wkey(),{...wiped(),[c]:t}); drafts.delete(c); localStorage.removeItem('adda_m_'+c);
  await flushSave();
  await cachePut(c,((await cacheGet(c))||[]).filter(m=>m.time>t));
  await disk().then(async d=>{for(const r of await d.keys())if(r.url.includes(`/media/${c}/`))await d.delete(r)}).catch(()=>{});
  if(cid===c)openChat(peer,$('peer').textContent);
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
async function lastText(u,m){
  if(!m)return '';
  if(m.del)return 'Message deleted';
  if(faded(m))return '';
  const t=m.text?await dec(await keyFor(u),m.text,`${chatId(u)}|${m.from}|${m.id}`,''):'';
  return label(t).slice(0,60)||(m.a?m.sec===-1?'Photo':'Voice message':'');
}
// remember (still encrypted) the last message shown in the open chat, for the chat list
function syncPreview(hidden){
  if(!peer||!(msgs.length||chatReady&&online))return;
  const seenLast=[...msgs].reverse().find(m=>!hidden.includes(m.id)), m=seenLast&&raw.find(x=>x.id===seenLast.id);
  const all=store('lp_'+me.uid)||{}, next={upto:msgs.reduce((t,x)=>Math.max(t,x.time),0),src:rawChats[peer]?.last||'',
    m:m?{id:m.id,from:m.from,text:m.text,del:m.del,a:m.a,sec:m.sec}:null};
  if(JSON.stringify(all[peer])===JSON.stringify(next))return;
  all[peer]=next; store('lp_'+me.uid,all); loadChats(rawChats);
}
const toldAt={}; // newest message time already reported as delivered, per chat
function markDelivered(data){
  for(const [u,c] of Object.entries(data)){
    const id=me.uid+'|'+u;
    if(isG(u)||blocked[u]||!c.unread||!(c.time>(toldAt[id]||0)))continue;
    toldAt[id]=c.time;
    set(R(`delivered/${chatId(u)}/${me.uid}`),serverTimestamp()).catch(()=>{delete toldAt[id]});
  }
}
async function loadChats(data,alerting){
  if(alerting)markDelivered(data);
  rawChats=data; store('chats_'+me.uid,data);
  const n=++cseq, out={}, mine=store('lp_'+me.uid)||{};
  for(const [u,c] of Object.entries(data)){
    // what this device really shows last in the chat wins until the server has something newer
    const p=mine[u], local=p&&(c.time||0)<=p.upto&&(c.last||'')===p.src;
    out[u]={...c,last:local?await lastText(u,p.m):c.last?await dec(await keyFor(u),c.last,chatId(u),''):''};
  }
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
  if(!armed()||slow()||Date.now()-(store('swept')||0)<DAY)return; // on a slow network it runs another time
  const now=Date.now(), spare=36e5;
  for(const u of [...Object.keys(contacts),...Object.keys(chats).filter(isG)]){
    const c=chatId(u);
    try{
      // after a delete, only messages past 90 days may still be listed (to remove them)
      const age=await clearedAt(c)?90:45, s=await get(query(R('messages/'+c),orderByChild('time'),endAt(now-age*DAY-spare))), up={};
      s.forEach(x=>{const m=x.val(); if(m.a)up[`audio/${c}/${x.key}`]=null; if(m.time<now-90*DAY-spare)up[`messages/${c}/${x.key}`]=null});
      if(Object.keys(up).length)await update(ref(db),up);
    }catch{}
    if(chats[u]?.last&&chats[u].time<now-90*DAY)set(R(`chats/${me.uid}/${u}/last`),null).catch(()=>{});
  }
  store('swept',now);
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const exportCss=`:root{color-scheme:light dark;--bg:#eef0f6;--card:#fff;--ink:#171a2b;--soft:#565b73;--me:#dfe4ff;--top:#232b5c;--link:#2b3fb0;--line:#d8dbe8}
@media(prefers-color-scheme:dark){:root{--bg:#0f111c;--card:#1c1f30;--ink:#eceefa;--soft:#a9adc6;--me:#2c356e;--top:#1c2147;--link:#aebcff;--line:#30344b}}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Times New Roman",Tinos,"Hind Siliguri",system-ui,sans-serif}
header{position:sticky;top:0;z-index:2;background:var(--top);color:#fff;padding:12px 16px;padding-top:max(12px,env(safe-area-inset-top))}
header div{max-width:720px;margin:auto;display:flex;align-items:center;gap:12px}header img{width:48px;height:48px;border-radius:50%;object-fit:cover}
h1{margin:0;font-size:17px}header small{display:block;opacity:.85}main{max-width:720px;margin:auto;padding:12px}
h2{width:max-content;margin:20px auto 12px;padding:2px 12px;border-radius:12px;background:var(--card);color:var(--soft);font-size:12px}
article{display:flex;flex-direction:column;align-items:flex-start;margin:8px 0;scroll-margin-top:88px}article.me{align-items:flex-end}
.b{max-width:85%;min-width:120px;background:var(--card);border-radius:4px 16px 16px 16px;padding:6px 10px;overflow-wrap:anywhere;box-shadow:0 1px 2px #0002}
.me .b{background:var(--me);border-radius:16px 4px 16px 16px}.who{display:block;font-size:12px;color:var(--link)}.t{white-space:pre-wrap}
a{color:var(--link)}.q{display:block;margin-bottom:4px;padding:4px 8px;border-left:3px solid var(--link);border-radius:8px;background:#8882;color:var(--soft);font-size:13px;text-decoration:none}
.q b{display:block;color:var(--link)}time{display:block;text-align:right;font-size:11px;color:var(--soft)}i{color:var(--soft)}
.r{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.r span{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:0 8px;font-size:12px}
.z{display:block;cursor:zoom-in}.z input{position:absolute;opacity:0;width:1px;height:1px}.z img,.gif{display:block;max-width:100%;width:280px;border-radius:12px}
.z input:focus-visible+img{outline:3px solid var(--link)}.z:has(:checked){position:fixed;inset:0;z-index:5;background:#000e;display:grid;place-items:center;cursor:zoom-out}
.z:has(:checked) img{width:auto;max-width:96vw;max-height:94vh}audio{display:block;width:260px;max-width:100%}
section{background:var(--card);border-radius:16px;padding:8px 16px}section p{display:flex;justify-content:space-between;gap:12px;margin:4px 0}
footer{text-align:center;color:var(--soft);font-size:12px;padding:16px}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}@media print{header{position:static}article{break-inside:avoid}}`;
// message text as safe HTML; web links can be tapped
// links with or without http: plain text and links by turns, as [text, address or '']
const LINK=/((?:https?:\/\/|www\.)[^\s<>"]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|edu|gov|io|me|bd|co|info|app|dev|ai|xyz|be|uk|au)(?![a-z0-9.-]*[a-z0-9@-])(?:[\/?#][^\s<>"]*)?)/i;
function links(text){
  const out=[]; let before='';
  String(text).split(LINK).forEach((p,i)=>{
    // a domain that follows @ or a letter is part of an email address or a longer word
    if(!(i%2)||/[\p{L}\p{N}@._-]$/u.test(before))out.push([p,'']);
    else{const u=p.replace(/[).,!?।]+$/,''); out.push([u,/^https?:/i.test(u)?u:'https://'+u],[p.slice(u.length),''])}
    before+=p;
  });
  return out.filter(x=>x[0]);
}
const linked=t=>links(t).map(([x,u])=>u?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(x)}</a>`:esc(x)).join('');
// 3 exports per 24 hours: each uses one slot in exports/{uid}; the rules free a slot after a day
async function exportSlot(){
  if(!online)throw 0;
  await get(R('exports/'+me.uid)); // fails here if the new rules are not published
  for(const n of [1,2,3])try{
    await set(R(`exports/${me.uid}/${n}`),serverTimestamp());
    set(push(R('exportlog/'+me.uid)),{t:serverTimestamp(),c:cid}).catch(()=>{}); // history for the admin page
    return;
  }catch{}
  throw 'limit';
}
// the device cache keeps 90 days; a push key starts with its creation time
const KEYCHARS='-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz', pushTime=id=>[...id.slice(0,8)].reduce((t,c)=>t*64+KEYCHARS.indexOf(c),0);
async function trim(){
  if(!armed())return;
  const old=Date.now()-90*DAY;
  for(const k of await cacheRun('readonly',s=>s.getAllKeys()).catch(()=>[])){
    if(!k.startsWith(me.uid+'|'))continue;
    const c=k.slice(me.uid.length+1), a=(await cacheGet(c))||[], kept=a.filter(m=>!(m.time<old));
    if(kept.length<a.length)await cachePut(c,kept);
  }
  await disk().then(async d=>{for(const r of await d.keys())if(pushTime(r.url.split('/').pop())<old)await d.delete(r)}).catch(()=>{});
}
async function exportChat(from,to,label){
  const c=cid, p=peer, title=$('peer').textContent, dp=$('peer').dataset.full, k=await keyFor(p), cut=Math.max(await since(me.uid),await since(p)), skip=[...(store('hidden')||[]),...Object.keys((await get(R('hidden/'+me.uid))).val()||{})];
  const all=new Map(), cl=await clearedAt(c); (await get(cl?query(R('messages/'+c),orderByChild('time'),startAt(cl+1)):R('messages/'+c))).forEach(x=>{const m={...x.val(),id:x.key}; if(m.time>=cut&&!skip.includes(m.id))all.set(m.id,m)});
  const list=[...all.values()].filter(m=>m.time>=from&&m.time<=to&&m.x===undefined).sort((x,y)=>x.time-y.time);
  if(!list.length)return false;
  await exportSlot();
  const inside=new Set(list.map(m=>m.id)), ids=[...new Set(list.flatMap(m=>[m.from,...Object.keys(m.r||{}),all.get(m.replyTo)?.from]).filter(Boolean))];
  const names=new Map(await Promise.all(ids.map(async u=>[u,u===me.uid?'You':isG(p)?await getName(u):title])));
  const tagOf=m=>`${c}|${m.from}|${m.id}`;
  const short=async m=>{
    if(!m)return 'Earlier message'; if(m.del)return 'Deleted message'; if(m.a)return m.sec===-1?'Photo':'Voice message';
    const t=plain(await dec(k,m.text,tagOf(m))); return t.length>90?t.slice(0,90)+'…':t;
  };
  const rows=[], who=new Map(); let day='', photos=0, voices=0, links=0, reacts=0;
  for(const [n,m] of list.entries()){
    const d=new Date(m.time), dayName=d.toLocaleDateString([], {day:'numeric',month:'long',year:'numeric'});
    if(dayName!==day){day=dayName; rows.push(`<h2>${esc(day)}</h2>`)}
    who.set(m.from,(who.get(m.from)||0)+1);
    let body;
    if(m.del)body='<i>Message deleted</i>';
    else if(m.a){
      m.sec===-1?photos++:voices++;
      const v=await get(R(`audio/${c}/${m.id}`)).then(s=>dec(k,s.val(),tagOf(m)+'|a','')).catch(()=>'');
      body=!v.startsWith('data:')?'<i>File no longer available</i>':m.sec===-1?`<label class="z"><input type="checkbox" aria-label="Enlarge photo"><img src="${esc(v)}" alt="Photo"></label>`:`<small>Voice message${m.sec?`, ${Number(m.sec)}s`:''}</small><audio controls preload="metadata" src="${esc(v)}"></audio>`;
    }else{
      const t=await dec(k,m.text,tagOf(m));
      links+=(t.match(/https?:\/\/[^\s<>"]+/g)||[]).length;
      body=gifUrl(t)?`<a href="${esc(t)}" target="_blank" rel="noopener noreferrer"><img class="gif" src="${esc(t)}" alt="GIF (needs internet)"></a>`:`<span class="t">${linked(t)}</span>`;
    }
    let quote='';
    if(m.replyTo&&!m.del){
      const o=all.get(m.replyTo), inner=`<b>${esc(o?names.get(o.from):'Reply')}</b>${esc(await short(o))}`;
      quote=o&&inside.has(o.id)?`<a class="q" href="#m${list.findIndex(x=>x.id===o.id)}">${inner}</a>`:`<span class="q">${inner}</span>`;
    }
    const rx=[];
    for(const [u,x] of Object.entries(m.r||{})){const e=await dec(k,x,`${c}|${u}|${m.id}|r`,''); if(e)reacts++,rx.push(`<span>${esc(e)} ${esc(names.get(u))}</span>`)}
    const mine=m.from===me.uid;
    rows.push(`<article id="m${n}"${mine?' class="me"':''}><div class="b"><b class="who">${esc(names.get(m.from))}</b>${quote}${body}<time>${m.edited?'Edited, ':''}${esc(d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}))}</time></div>${rx.length?`<div class="r">${rx.join('')}</div>`:''}</article>`);
  }
  const date=t=>new Date(t).toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'});
  const html=`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https://static.klipy.com; media-src data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><style>${exportCss}</style></head><body><header><div>${dp?`<img src="${esc(dp)}" alt="">`:''}<span><h1>${esc(title)}</h1><small>${list.length} messages, ${esc(date(list[0].time))} to ${esc(date(list.at(-1).time))}</small></span></div></header><main><section>${[['Messages',list.length],...[...who].map(([u,n])=>['From '+names.get(u),n]),['Photos',photos],['Voice messages',voices],['Links',links],['Reactions',reacts]].map(([t,n])=>`<p><span>${esc(t)}</span><b>${n}</b></p>`).join('')}</section>${rows.join('')}</main><footer>Exported from Adda on ${esc(new Date().toLocaleString())}</footer></body></html>`;
  const link=el('a'); link.href=URL.createObjectURL(new Blob([html],{type:'text/html'})); link.download=`adda-${title.replace(/[^\p{L}\p{M}\p{N}]+/gu,'-')}-${label}.html`;
  document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  return true;
}
function exportMenu(){
  const b=(t,fn)=>{const x=el('button','',t); x.onclick=fn; return x};
  const a=el('input'), z=el('input'), note=el('div'); a.type=z.type='date'; a.setAttribute('aria-label','From date'); z.setAttribute('aria-label','To date'); note.setAttribute('role','status');
  const run=async(from,to,label)=>{note.textContent='Preparing…'; try{if(await exportChat(from,to,label))menu.close(); else note.textContent='No messages in this range.'}catch(e){note.textContent=e==='limit'?'Limit reached: 3 exports in 24 hours. Try again later.':'Export failed. Check your internet and try again.'}};
  menu.replaceChildren(title('Export chat'),...[10,15,30].map(n=>b(`Last ${n} days`,()=>run(Date.now()-n*DAY,Date.now()+DAY,n+'-days'))),b('Everything',()=>run(0,Date.now()+DAY,'all')),a,z,
    b('Export custom dates',()=>{if(!a.value||!z.value||a.value>z.value)return note.textContent='Pick a From and To date.'; run(+new Date(a.value+'T00:00'),+new Date(z.value+'T23:59:59'),a.value+'_'+z.value)}),note,b('Close',()=>menu.close()));
  menu.showModal();
}
const opened=new WeakMap(); // per key: ciphertext to text
const decOnce=async(k,x,tag)=>{
  if(!k)return dec(k,x,tag);
  if(!opened.has(k))opened.set(k,new Map());
  const m=opened.get(k), id=tag+'|'+x; if(m.has(id))return m.get(id);
  const t=await dec(k,x,tag); if(t!=='Cannot decrypt')m.set(id,t); return t;
};
// quick: show the saved copy with what this device already knows, without waiting for the server
async function show(quick){
  if(!peer)return;
  const c=cid, pin=(store('pins')||{})[peer], cached=store('since')||{};
  if(quick&&(isG(peer)||!pin))return;
  const n=++seq, k=quick?await chatKey(myKey.priv,pin,c):await keyFor(peer), cut=quick?Math.max(cached[me.uid]||0,cached[peer]||0):Math.max(await since(me.uid),await since(peer));
  const out=await Promise.all(raw.filter(m=>!cut||m.time>=cut).map(async m=>{
    const a=`${c}|${m.from}|${m.id}`, r={};
    for(const [u,x] of Object.entries(m.r||{}))r[u]=await dec(k,x,`${c}|${u}|${m.id}|r`,'');
    return {...m,text:await decOnce(k,m.text,a),r};
  }));
  if(n===seq&&c===cid){chatReady=heard;msgs=out.filter(m=>!faded(m));draw()}
}
const fresh=new Set(); // names fetched since this page opened
// send a photo or link received from the phone's share menu
async function showShare(){
  const c=await caches.open('share-v1'), r=await c.match('./share/meta'); if(!r)return;
  const o=await r.json(), pics=[];
  for(let i=0;i<o.n;i++)try{pics.push(await shrink(await(await c.match('./share/'+i)).blob()))}catch{}
  await caches.delete('share-v1');
  if(Date.now()-o.t>9e5)return; // older than 15 minutes
  if(!pics.length&&!o.text)return alert('Only photos and links can be shared to Adda.');
  const ids=[...Object.keys(contacts),...Object.keys(chats).filter(isG)];
  const list=await Promise.all(ids.map(async u=>{const l=el('label'),x=el('input');x.type='checkbox';x.value=u;l.append(x,await getName(u));return l}));
  // default chats for sharing from other apps: ticked in advance, listed first; Send is still needed
  const def=store('share_'+me.uid)||[], keepl=el('label'), keepx=el('input'); keepx.type='checkbox'; keepx.checked=def.length>0; keepl.append(keepx,'Use these as default next time');
  for(const l of list)l.firstChild.checked=def.includes(l.firstChild.value);
  list.sort((a,b)=>b.firstChild.checked-a.firstChild.checked);
  const t=el('input'); t.value=o.text; t.maxLength=2000; t.placeholder='Add a message'; t.setAttribute('aria-label','Message');
  const imgs=pics.map((v,i)=>{const p=el('img','shared');p.src=v;p.alt='Photo '+(i+1);return p});
  const go=el('button','','Send'), no=el('button','','Cancel'); go.dataset.ic='check'; no.dataset.ic='x'; no.onclick=()=>menu.close();
  go.onclick=async()=>{
    const to=list.map(l=>l.firstChild).filter(x=>x.checked).map(x=>x.value), text=t.value.trim();
    if(!to.length)return alert('Choose at least one friend.');
    if(!pics.length&&!text)return alert('Nothing to send.');
    store('share_'+me.uid,keepx.checked?to:null);
    menu.close();
    try{
      if(to.length===1)openChat(to[0],await getName(to[0]));
      for(const u of to){for(const v of pics)await post('Photo',v,-1,u); if(text)await post(text,undefined,undefined,u)}
      if(to.length>1)alert('Sending to '+to.length+' chats.');
    }catch{alert('Message not sent.')}
  };
  menu.replaceChildren(title('Send to'),...imgs,t,...(list.length?list:[el('p','','No friends yet.')]),...(list.length?[keepl]:[]),go,no); menu.showModal();
}
// reel / video links that can play inside the app; the other site loads only after a tap
function reelOf(text){
  for(const raw of String(text).match(/https?:\/\/[^\s<>"]+/g)||[]){
    let u,x; try{u=new URL(raw.replace(/[).,!?]+$/,''))}catch{continue}
    const h=u.hostname.replace(/^(www|m|web)\./,''), p=u.pathname, url=u.href.replace(/^http:/,'https:');
    if(h==='instagram.com'&&(x=p.match(/\/(reels?|p|tv)\/([\w-]+)/)))return {n:'Instagram',url,src:`https://www.instagram.com/${x[1]==='reels'?'reel':x[1]}/${x[2]}/embed/`};
    const y=h==='youtu.be'?p.slice(1):h==='youtube.com'?u.searchParams.get('v')||p.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1]:'';
    if(y&&/^[\w-]{11}$/.test(y))return {n:'YouTube',url,wide:!p.startsWith('/shorts/'),src:`https://www.youtube-nocookie.com/embed/${y}?autoplay=1&mute=1&playsinline=1`};
    if(h==='tiktok.com'&&(x=p.match(/\/video\/(\d+)/)))return {n:'TikTok',url,src:`https://www.tiktok.com/player/v1/${x[1]}?autoplay=1`};
    if(h==='fb.watch'||h==='facebook.com'&&/^\/(reel|watch|share\/[rv])\b|\/videos\//.test(p))return {n:'Facebook',url,src:`https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&width=360&href=${encodeURIComponent(url)}`};
  }
}
// Facebook's player does not take share links: these open on Facebook
const outside=v=>v.n==='Facebook'&&new URL(v.url).pathname.startsWith('/share/');
function reelButton(v){
  const x=el('button','playreel',(outside(v)?'Open ':'Play ')+v.n+' video'); x.type='button'; x.dataset.ic='play';
  x.onclick=e=>{if(sel)return; e.stopPropagation(); if(outside(v))window.open(v.url,'_blank','noopener,noreferrer'); else openReel(v)}; x.onkeydown=e=>e.stopPropagation();
  return x;
}
function openReel(v){
  const f=el('iframe'); f.title=v.n+' video'; f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen'; f.referrerPolicy='strict-origin-when-cross-origin';
  // Instagram's frame may open its own links (the person asked for this); other players cannot
  f.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation'+(v.n==='Instagram'?' allow-popups allow-popups-to-escape-sandbox allow-forms':'')); f.src=v.src;
  const a=el('a','','Open in '+v.n), no=el('button','','Close'), row=el('div');
  a.href=v.url; a.target='_blank'; a.rel='noopener noreferrer'; no.dataset.ic='x'; no.onclick=()=>reel.close(); row.append(a,no);
  reel.classList.toggle('wide',!!v.wide); reel.replaceChildren(f,row); reel.showModal();
}
// GIFs and stickers come from KLIPY; the chosen link is sent encrypted like any message
function gifUrl(t){return /^https:\/\/static\.klipy\.com\/[^\s"<>]+\.(gif|webp)$/.test(t||'')}
function label(t){return gifUrl(t)?'GIF':t}
const plain=label;
function openGifs(kind){
  if(!GIF.key)return alert('GIF is off: add a free KLIPY key in gif-config.js.');
  const chat=cid, q=el('input'), grid=el('div','gifs'), no=el('button','','Close'); let timer, n=0, id=store('gifid');
  if(!id)store('gifid',id=crypto.randomUUID());
  q.type='search'; q.placeholder='Search KLIPY'; q.setAttribute('aria-label',q.placeholder);
  const load=async()=>{
    const turn=++n, s=q.value.trim(); grid.textContent='Loading…';
    try{
      const r=await(await fetch(`https://api.klipy.com/api/v1/${GIF.key}/${kind}/${s?'search':'trending'}?per_page=24&customer_id=${id}&q=${encodeURIComponent(s)}`)).json();
      if(turn!==n)return; grid.textContent='';
      for(const g of r.data.data){
        const f=g.file, small=f?.sm?.webp?.url||f?.sm?.gif?.url, big=f?.md?.webp?.url||f?.md?.gif?.url||small; if(!small)continue;
        const x=el('button'), i=el('img'); x.type='button'; i.src=small; i.alt=g.title||'GIF'; i.loading='lazy'; x.append(i);
        x.onclick=()=>{menu.close(); if(cid===chat)post(big)}; grid.append(x);
      }
      if(!grid.firstChild)grid.textContent='Nothing found';
    }catch{if(turn===n)grid.textContent='Could not load. Check the internet and the key.'}
  };
  q.oninput=()=>{clearTimeout(timer);timer=setTimeout(load,400)}; no.onclick=()=>menu.close();
  grid.tabIndex=-1; grid.autofocus=true; // no keyboard until the search box is tapped
  menu.replaceChildren(q,grid,el('small','','Powered by KLIPY'),no); menu.showModal(); load();
}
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
  if(!store('notifyoff'))reg.showNotification(await getName(u),{body:'New message',icon:'icon-192.png',tag:u,renotify:true,data:u});
}
let listSeq=0;
function filterList(){
  const q=$('find').value.trim().toLowerCase();
  for(const r of $('list').children)r.hidden=!!q&&!r.dataset.keep&&(!r.classList.contains('row')||!r.textContent.toLowerCase().includes(q));
}
const AVATARS=['#4352c4','#0f7a6c','#a8456b','#9a5b13','#6b4fb3','#1f6f99','#a3483b','#4d7a2a'];
const tint=n=>AVATARS[[...n].reduce((h,c)=>(h*31+c.codePointAt(0))>>>0,0)%AVATARS.length];
// short time for the chat list: clock today, then "Yesterday", then the date
function listTime(t){
  if(!t)return '';
  const d=new Date(t), y=new Date(); y.setDate(y.getDate()-1);
  if(d.toDateString()===new Date().toDateString())return time(t);
  return d.toDateString()===y.toDateString()?'Yesterday':d.toLocaleDateString([],{day:'numeric',month:'short'});
}
function fillRow(b,name,sub){
  b.style.setProperty('--av',tint(name));
  const s=el('span'); b.dataset.i=[...name][0].toUpperCase();
  s.append(el('b','',name),sub||''); b.replaceChildren(s); return b;
}
// list rows by key; an element stays until its key is gone, so focus and animations survive updates
const lrows=new Map();
// profile photo: the picture is in dp/{uid} (invited users only); directory/{uid}/photo is its version
const DP=/^\d{13}$/, pics=new Map(), got=new Map(); // got: kept in memory if the device storage is full
// a picture is read once per version, then taken from this device
function pic(key,path,v){
  const c=store(key); if(c?.v===v)return Promise.resolve(c.d);
  const id=key+v;
  if(!pics.has(id))pics.set(id,get(R(path)).then(s=>{const d=s.val(); if(!/^data:image\/(webp|jpeg);base64,[\w+\/=]+$/.test(d||''))throw 0; got.set(id,d); store(key,{v,d}); return d}).catch(()=>{pics.delete(id); return ''}));
  return pics.get(id);
}
// any size of photo is cut to a sharp 192px square once; upright photos keep more of the top (the face)
const thumbs=new Map();
function thumb(url){
  if(!thumbs.has(url))thumbs.set(url,new Promise((ok,no)=>{
    const img=new Image(); img.onerror=no;
    img.onload=()=>{
      let w=Math.min(img.naturalWidth,img.naturalHeight), src=img, x=(img.naturalWidth-w)/2, y=(img.naturalHeight-w)*.25;
      const draw=n=>{const c=document.createElement('canvas'); c.width=c.height=n; const g=c.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(src,x,y,w,w,0,0,n,n); return c};
      while(w>384){const n=Math.ceil(w/2); src=draw(n); w=n; x=y=0} // halving keeps detail
      ok(draw(192).toDataURL('image/webp',.92));
    };
    img.src=url;
  }).catch(()=>{thumbs.delete(url); return url}));
  return thumbs.get(url);
}
function face(e,uid){
  const f=users[uid]?.photo, ok=typeof f==='string'&&DP.test(f), tag=ok?uid+f:'';
  e.classList.toggle('dp',ok);
  if(e.id==='peer'){e.tabIndex=ok?0:-1; if(ok){e.setAttribute('role','button'); e.title='View photo'}else{e.removeAttribute('role'); e.removeAttribute('title')}}
  if((e.dataset.tag||'')===tag)return;
  e.dataset.tag=tag; delete e.dataset.full; e.style.removeProperty('--dp');
  if(ok)pic('dp_'+uid,'dp/'+uid,f).then(async d=>{
    if(!d||e.dataset.tag!==tag){if(!d&&e.dataset.tag===tag)delete e.dataset.tag; return}
    e.dataset.full=d; const small=await thumb(d); if(e.dataset.tag===tag)e.style.setProperty('--dp',`url("${small}")`);
  });
}
let newChat=false; // People on Adda is behind the New chat row
// "typing…" under the name in the chat list (one-to-one)
const tsubs=new Set(), typers=new Set();
function watchTyping(u){
  if(tsubs.has(u))return; tsubs.add(u);
  const off=onValue(R(`typing/${chatId(u)}/${u}`),s=>{
    if(!!s.val()===typers.has(u))return;
    s.val()?typers.add(u):typers.delete(u); drawList();
  },()=>{tsubs.delete(u);typers.delete(u)});
  rootSubs.push(()=>{off();tsubs.delete(u);typers.delete(u)});
}
// tab name shows the unread message count, e.g. "Adda (3)"; muted and blocked chats are not counted
function tabCount(){
  const mute=prefs().mute, n=[...Object.keys(contacts),...Object.keys(chats).filter(isG)]
    .filter(u=>!mute[u]&&!blocked[u]&&(u!==peer||document.hidden))
    .reduce((t,u)=>t+(chats[u]?.unread||0),0);
  document.title=n?`Adda (${n})`:'Adda';
}
async function drawList(){
  tabCount();
  const n=++listSeq;
  const pr=prefs(), items=[...Object.keys(contacts),...Object.keys(chats).filter(isG)].map(u=>[u,chats[u]||{}]).sort((a,b)=>(!!pr.pin[b[0]]-!!pr.pin[a[0]])||(b[1].time||0)-(a[1].time||0));
  const found=await Promise.all(items.map(([uid])=>{if(!isG(uid))watchTyping(uid); return getName(uid)}));
  if(n!==listSeq)return; // a newer draw is on its way
  const rows=items.map(([uid,c],i)=>{
    const name=found[i], typing=typers.has(uid), sub=typing?'typing…':c.last, active=uid===peer, unread=!active&&c.unread||0;
    const tags=[pr.pin[uid]&&'pin',pr.mute[uid]&&'belloff'].filter(Boolean);
    return keep(lrows,'u:'+uid,JSON.stringify([name,sub,typing,active,unread,tags,users[uid]?.photo,listTime(c.time)]),()=>{
      const b=el('button','row'); b.dataset.u=uid; b.onanimationend=settle; return b;
    },b=>{
      fillRow(b,name,sub); face(b,uid); b.onclick=()=>openChat(uid,name);
      if(c.time)b.querySelector('b').append(el('time','',listTime(c.time)));
      b.classList.toggle('typing',typing); b.classList.toggle('on',active); b.classList.toggle('unread',!!unread);
      if(tags.length){const u=el('u'); for(const x of tags){const t=el('span'); t.dataset.ic=x; u.append(t)} b.append(u)}
      if(unread)b.append(el('em','',String(unread)));
    });
  });
  const asks=Object.entries(reqs).map(([u,r])=>keep(lrows,'ask:'+u,JSON.stringify([r.name,r.email]),()=>el('div','row'),d=>{
    const t=el('span'); t.append(el('b','',r.name),r.email);
    const y=el('button','','Accept'), x=el('button'); x.dataset.ic='x'; x.setAttribute('aria-label','Decline');
    y.onclick=()=>accept(u); x.onclick=()=>remove(R(`requests/${me.uid}/${u}`));
    d.replaceChildren(t,y,x);
  }));
  const note=dirErr?'Names are off. Publish the new database.rules.json in Firebase.'
    :listReady&&!rows.length&&!asks.length?'No chats yet. Type a friend’s full Gmail above and tap Add.':'';
  if(!listShown&&rows.length){listShown=true;rows.forEach((r,i)=>{r.classList.add('new');r.style.animationDelay=Math.min(i,8)*35+'ms'})}
  if(!listReady&&!rows.length&&!asks.length)return sync($('list'),keep(lrows,'sk',0,()=>skeleton(5)));
  const heading=t=>keep(lrows,'head:'+t,0,()=>el('div','head',t));
  const nav=(k,i,name,sub,go)=>keep(lrows,k,0,()=>{const b=el('button','row'); fillRow(b,name,sub); b.style.removeProperty('--av'); b.dataset.i=i; b.onclick=go; return b});
  const view=[...asks,...rows];
  sync($('list'),[...view,...(note?[heading(note)]:[])]);
  if(!csel)for(const r of rows){r.classList.remove('sel'); r.removeAttribute('aria-pressed')}
  filterList(); cpaint(); face($('peer'),peer);
  $('myname').dataset.i=[...$('myname').textContent||'?'][0].toUpperCase(); $('myname').style.setProperty('--av',tint($('myname').textContent)); face($('myname'),me.uid);
  if(listReady&&!shareSeen){shareSeen=true;showShare().catch(()=>{})}
  if(pendingOpen&&contacts[pendingOpen]){const u=pendingOpen;pendingOpen=null;history.replaceState(null,'',location.pathname);openChat(u,await getName(u))}
}

async function request(uid){
  if(contacts[uid])return openChat(uid,await getName(uid));
  if(reqs[uid])return accept(uid);
  if(sent.has('req_'+uid))return alert('Request already sent. Wait for your friend to accept.');
  try{
    await set(R(`requests/${uid}/${me.uid}`),{email:me.email,name:myName||(me.displayName||'User').slice(0,60),time:serverTimestamp()});
    sent.add('req_'+uid); drawList(); alert('Request sent. The chat starts after your friend accepts.');
  }catch{alert('Could not send the request.')}
}
const accept=u=>update(ref(db),{[`contacts/${me.uid}/${u}`]:true,[`contacts/${u}/${me.uid}`]:true,[`requests/${me.uid}/${u}`]:null}).catch(fail);
$('add').onsubmit=async e=>{
  e.preventDefault();
  const add=$('add').querySelector('button'); if(!$('email').value||add.disabled)return; add.disabled=true; add.textContent='Adding…';
  try{
    const uid=(await get(R('emails/'+key($('email').value)))).val();
    if(!uid)return alert('Not found. Ask your friend to sign in and set the Adda password once.');
    if(uid===me.uid)return alert('That is your own email.');
    await request(uid); $('find').value=''; $('find').oninput();
  }catch{alert('Could not search. Check your internet and database rules.')}
  finally{add.disabled=false; add.textContent='Add'}
};

const drafts=new Map(); // unsent text per chat, memory only
// "Typing…" bubble, bottom left of the open chat
function showTyping(on){
  const s=document.querySelector('#typer>span'), m=$('msgs'); if(!s||s.hidden!==on)return;
  const end=m.scrollHeight-m.scrollTop-m.clientHeight<80;
  s.hidden=!on; if(end)m.scrollTop=m.scrollHeight; // the bubble must not cover the last message
}
function closeChat(){
  showTyping(false);
  if(cid)edit?drafts.delete(cid):drafts.set(cid,$('text').value);
  const s=document.getElementById('sbar'); if(s){s.hidden=true;s.firstChild.value=''}
  if(rec)rec.stop(), rec.cancelled=true;
  if(cid)remove(R(`typing/${cid}/${me.uid}`)).catch(()=>{}); // denied once a group is left or deleted
  purge(true); flushSave(); stopSel(); cancel(); term=''; flash=seek=null; listening=false; clearTimeout(typingTimer); typingAt=0; players.forEach(a=>a.pause()); players.clear(); photos.clear(); viewer.close(); menu.close(); reel.close(); subs.forEach(f=>f()); subs=[]; peer=cid=null; chatTheme={}; got_=0; if(editing){editing=null;$('theme').close()} applyTheme(); msgs=[]; raw=[]; seen=0; got_=0;
  shown.clear(); from=null; $('msgs').replaceChildren(); $('send').hidden=true; $('text').value='';
  $('peer').textContent='Select a chat'; face($('peer')); $('status').textContent='';
  $('app').classList.remove('open');
}
// the phone's back button returns to the chat list
$('back').onclick=()=>history.state?.chat?history.back():(closeChat(),drawList());
addEventListener('popstate',()=>{newChat=!!history.state?.people; if(peer&&!history.state?.chat)closeChat(); drawList()});

function openChat(uid,name){
  closeChat(); peer=uid; cid=chatId(uid);
  const key='th_'+cid; chatTheme=store(key)||{}; applyTheme();
  subs.push(onValue(R('themes/'+cid),s=>{chatTheme=s.val()||{};store(key,chatTheme);applyTheme();paintPin();markRead()},()=>{})); atStart=loading=false; $('text').value=drafts.get(cid)||'';
  history[history.state?.chat?'replaceState':'pushState']({...history.state,chat:1},'');
  $('app').classList.add('open'); $('send').hidden=false; $('peer').textContent=name; face($('peer'),uid); $('safety').hidden=$('block').hidden=isG(uid); if(isG(uid))group(uid).then(()=>peer===uid&&status0());
  onDisconnect(R(`typing/${cid}/${me.uid}`)).remove();
  let pres={}, typing=false; var status0=()=>status();
  const status=()=>{showTyping(typing);$('status').classList.toggle('typing',typing);$('status').textContent=isG(uid)?Object.keys(meta[uid]?.m||{}).map(u=>users[u]?.name||'').join(', '):typing?'typing…':pres.online?'online':pres.last?'last seen '+when(pres.last):''};
  raw=[]; stash=[]; msgs=[]; heard=chatReady=false; draw(); shared.delete(uid); cuts.delete(uid);
  subs=[...subs,
    onValue(R('presence/'+uid),s=>{pres=s.val()||{};status()},()=>{pres={};status()}),
    onValue(R(`typing/${cid}/${uid}`),s=>{typing=!!s.val();status()}),
    onValue(R(`seen/${cid}/${uid}`),s=>{seen=s.val()||0;ticks()}),
    onValue(R(`delivered/${cid}/${uid}`),s=>{got_=s.val()||0;ticks()},()=>{}),
    ()=>unsubMsgs?.()
  ];
  restore();
  drawList(); if(matchMedia('(pointer:fine)').matches)$('text').focus();
}

let unsubMsgs=null, pages=0;
// messages kept on this device (still encrypted, as Firebase sends them) in IndexedDB
let cacheDb;
const cacheRun=async(mode,fn)=>{
  cacheDb??=new Promise((ok,no)=>{const r=indexedDB.open('adda-cache',1);r.onupgradeneeded=()=>r.result.createObjectStore('chat');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  const t=(await cacheDb).transaction('chat',mode), q=fn(t.objectStore('chat'));
  return new Promise((ok,no)=>{t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)});
};
const cacheGet=c=>cacheRun('readonly',s=>s.get(me.uid+'|'+c)).catch(()=>null);
const cachePut=(c,a)=>cacheRun('readwrite',s=>s.put(a,me.uid+'|'+c)).catch(()=>{});
const cacheClear=()=>pending.clear()||cacheRun('readwrite',s=>s.clear()).catch(()=>{});
let stash=[]; // saved messages that do not yet connect to the newest ones; "Load more" joins them
const pending=new Map(); let saveTimer;
const flushSave=()=>{clearTimeout(saveTimer);saveTimer=0;const all=[...pending];pending.clear();return Promise.all(all.map(([c,a])=>cachePut(c,merge(a))))};
const save=()=>{pending.set(cid,[...stash,...raw]);saveTimer||=setTimeout(flushSave,1500)};
addEventListener('pagehide',flushSave); document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSave()});
async function restore(){
  await flushSave();
  const c=cid, old=store('m_'+c)||[], kept=(await cacheGet(c))||[];
  let cl=wiped()[c]||0;
  if(c!==cid)return;
  followed.clear();
  raw=merge([...old,...kept,...raw]).filter(m=>!(m.time<=cl)).filter(m=>!(m.time<Date.now()-90*DAY&&armed()));
  localStorage.removeItem('adda_m_'+c);
  if(raw.length){save();await show(true)}
  cl=await clearedAt(c);
  if(c!==cid)return;
  raw=raw.filter(m=>!(m.time<=cl));
  if(raw.length)show();
  listen();
}
const followed=new Set();
// a saved message outside the live window is followed once the user acts on it
function follow(id){
  const c=cid;
  subs.push(onValue(R(`messages/${c}/${id}`),s=>{
    if(c!==cid||!online)return;
    const v=s.val();
    raw=v?merge([...raw,{...v,id}]):raw.filter(m=>m.id!==id);
    save(); show();
  },()=>{}));
}
const PAGE=30, MORE=100, snap=s=>{const a=[];s.forEach(c=>{a.push({...c.val(),id:c.key})});return a};
const merge=a=>[...new Map(a.map(m=>[m.id,m])).values()].sort((x,y)=>x.id<y.id?-1:1);
function listen(){
  unsubMsgs?.();
  const cl=wiped()[cid]||0, t0=Date.now(); let first=true;
  live=slow()?10:PAGE;
  if(slow()&&!told){told=true;alert('Slow network: loading fewer messages. Older ones can be loaded from the top.')}
  unsubMsgs=onValue(query(R('messages/'+cid),...(cl?[orderByChild('time'),startAt(cl+1)]:[]),limitToLast(live)),s=>{
    if(first){first=false;lagged=Date.now()-t0>5000}
    const got=merge(snap(s)), join=raw.some(m=>m.id===got[0]?.id), whole=got.length<live;
    if(!listening||!join)atStart=whole;
    // no overlap with what we have: set it aside, so that there is no hole in the chat
    if(online&&whole)stash=[]; else if(online&&!join)stash=merge([...stash,...raw]);
    // keep older pages, and messages pushed out of the newest 30 while the chat is open
    raw=!online?merge([...raw,...got]):join&&!whole?merge([...raw.filter(m=>m.id<got[0].id),...got]):got;
    heard=true; listening=true; save(); show().then(markRead);
  },fail);
}
// downloads only the page before the oldest loaded message; stays live until the chat closes
function more(size=slow()?20:MORE){
  const c=cid, before=raw[0]?.id, cl=wiped()[c]||0; if(!before||loading)return;
  loading=true; from=''; let first=true; const page=++pages;
  subs.push(onValue(query(R('messages/'+c),...(cl?[orderByChild('time'),startAt(cl+1),endBefore(raw[0].time,before)]:[orderByKey(),endBefore(before)]),limitToLast(size)),s=>{
    if(c!==cid)return;
    const got=snap(s), box=$('msgs'), gap=box.scrollHeight-box.scrollTop, was=first;
    if(first){first=false;loading=false}
    if(page===pages)atStart=got.length<size; // a first answer can be partial
    raw=merge([...raw,...got]);
    if(stash.length&&(atStart||raw[0]?.id<=stash.at(-1).id)){
      if(!atStart)raw=merge([...stash,...raw]); // reached the saved messages: show them without downloading
      stash=[];
    }
    save(); show().then(()=>{if(was){box.scrollTop=box.scrollHeight-gap;if(seek)jump(seek)}});
  },()=>{loading=false;seek=null;alert('Could not load. Check your internet.')}));
}
const when=t=>{
  const d=new Date(t).toDateString(), y=new Date(Date.now()-864e5).toDateString();
  return d===new Date().toDateString()?time(t):d===y?'yesterday '+time(t):new Date(t).toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'});
};
const players=new Map(); // message id -> audio element, kept across redraws
let reply=null, edit=null, term='';
let sel=null; // ids of selected messages; null when not selecting
// jumping from a reply quote to the original message
let flash=null, seek=null;
const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const bubble=id=>$('msgs').querySelector(`.m[data-id="${id}"]`);
const centre=t=>t.scrollIntoView({block:'center',behavior:calm()?'auto':'smooth'});
function jump(id){
  if(term&&msgs.some(x=>x.id===id))closeSearch();
  if(from&&id<from&&msgs.some(x=>x.id===id)){from=id;draw()}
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
// when each new bubble arrived, so only those pop in
const born=new Map(); let animFor=null, newest=0, listShown=false;
// bubbles and day labels of the open chat, by key
const shown=new Map(), older=el('button','older');
const STEP=100; let from=null; // oldest message id on screen ('' = all loaded)
older.onclick=()=>{
  const seen_=msgs.filter(m=>from&&m.id<from);
  if(seen_.length){ // already on this device: show the next 100 at once
    const box=$('msgs'), gap=box.scrollHeight-box.scrollTop;
    from=seen_.length>STEP?seen_.at(-STEP).id:''; draw(); box.scrollTop=box.scrollHeight-gap; return;
  }
  older.disabled=true; older.textContent='Loading…'; more();
};
// a dialog opens with focus on its title, not its first button
const title=t=>{const b=el('b','dtitle',t); b.tabIndex=-1; b.autofocus=true; return b};
// same element for the same key; set() runs only when what it shows (sig) has changed
function keep(map,k,sig,make,set){
  let x=map.get(k); if(!x)map.set(k,x={node:make()});
  if(x.sig!==sig){x.sig=sig; set?.(x.node)}
  return x.node;
}
// puts exactly these nodes in box, in this order, without touching the ones already in place
function sync(box,nodes){
  const focused=document.activeElement, stay=new Set(nodes);
  for(const c of [...box.children])if(!stay.has(c))c.remove();
  nodes.forEach((n,i)=>{if(box.children[i]!==n)box.insertBefore(n,box.children[i]||null)});
  // moving an element drops its focus
  if(focused!==document.activeElement&&focused!==box&&box.contains(focused))focused.focus({preventScroll:true});
}
// an entry animation is dropped once it has run, or moving the element would play it again
function settle(e){if(e.target===this){this.classList.remove('new','flash'); this.style.animationDelay=''}}
// photos travel like voice messages (encrypted, in audio/), marked with sec -1
const photos=new Map(), viewer=el('dialog'), big=el('img'), menu=el('dialog');
const reel=el('dialog'); reel.id='reel'; reel.onclose=()=>reel.replaceChildren(); document.body.append(reel); // emptying it stops the video
viewer.id='viewer'; menu.id='menu'; big.alt='Photo'; viewer.append(big); document.body.append(viewer,menu);
viewer.onclick=()=>viewer.close();
$('peer').onclick=()=>{const u=$('peer').dataset.full; if(u){big.src=u; viewer.showModal()}};
$('peer').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault(); $('peer').click()}};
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
async function shrink(f){
    const img=await createImageBitmap(f); let v, side=1024;
    do{
      const k=Math.min(1,side/Math.max(img.width,img.height)), cv=el('canvas');
      cv.width=Math.round(img.width*k)||1; cv.height=Math.round(img.height*k)||1;
      const g=cv.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height); g.drawImage(img,0,0,cv.width,cv.height);
      v=cv.toDataURL('image/webp',.65); if(!v.startsWith('data:image/webp'))v=cv.toDataURL('image/jpeg',.6); side*=.8;
    }while(v.length>110000);
    return v;
}
$('file').onchange=async e=>{
  const f=e.target.files[0], chat=cid; e.target.value=''; if(!f||!chat)return;
  try{
    const v=await shrink(f);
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
  const group=el('div','group'); group.append(item('Select messages',()=>startSel(),'check'),item('Search messages',()=>$('search').click(),'search'),item(o.mute[p]?'Unmute':'Mute notifications',()=>toggle('mute',p),o.mute[p]?'bell':'belloff'),item('Privacy',privacyMenu,'shield'),item('Disappearing messages',timerMenu,'clock'),item('Export chat',exportMenu,'down'),item('Report chat',reportMenu,'ban'),item('Chat theme',()=>openTheme(cid),'palette'),isG(p)?item('Group info',()=>groupInfo(p),'group'):item('Safety code',()=>$('safety').click(),'shield'));
  menu.replaceChildren(title('Chat options'),group,...(isG(p)?[]:[d]),item('Close'));
  menu.showModal();
};
// placeholders while Firebase is still sending data
let listReady=false, heard=false, chatReady=false;
const skeleton=n=>[...Array.from({length:n},()=>el('div','sk')),el('p','slow','Waiting for connection…')];
function tick(b,m,out){
  const state=out[m.id]?'clock':m.time<=seen?'seen':m.time<=got_?'delivered':'sent', st=b.querySelector(':scope>.st');
  if(st&&st.dataset.state!==state){st.dataset.state=state; st.dataset.ic={clock:'clock',sent:'check',delivered:'checks',seen:'checks'}[state]; st.classList.toggle('tick',state==='seen'); st.setAttribute('aria-label',{clock:'Sending',sent:'Sent',delivered:'Delivered',seen:'Seen'}[state])}
}
function ticks(){
  const out=store('out_'+me?.uid)||{};
  for(const m of msgs){const x=m.from===me.uid&&shown.get(m.id); if(x)tick(x.node,m,out)}
}
function draw(){
  paintPin();
  if(animFor!==cid){born.clear();animFor=cid;newest=0}
  const now=Date.now();
  const box=$('msgs'), atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80, top=box.scrollTop, out=store('out_'+me?.uid)||{};
  const hidden=store('hidden')||[], nodes=[]; let day='';
  if(peer&&!msgs.length&&!chatReady&&!term)nodes.push(...keep(shown,'sk',0,()=>skeleton(5)));
  if(from===null&&msgs.length){const v=msgs.filter(m=>!hidden.includes(m.id)); from=v.length>STEP?v.at(-STEP).id:''}
  if(atBottom&&!term&&!sel&&!seek&&from!==null&&lastFor===cid&&msgs.at(-1)?.id>lastId){
    const v=msgs.filter(m=>!hidden.includes(m.id)); if(v.length>150&&v.at(-150).id>from)from=v.at(-STEP).id;
  }
  const held=!!from&&msgs.some(m=>m.id<from&&!hidden.includes(m.id));
  if(!term&&raw.length&&(held||listening&&!atStart&&online)){older.disabled=loading&&!held; older.textContent=loading&&!held?'Loading…':'Load more'; nodes.push(older)}
  for(const m of msgs){
    if(hidden.includes(m.id)||(term?!m.text.toLowerCase().includes(term):from&&m.id<from))continue;
    const d=new Date(m.time).toDateString();
    if(d!==day){day=d; const t=d===new Date().toDateString()?'Today':d; nodes.push(keep(shown,'day:'+d,t,()=>el('div','day'),x=>x.textContent=t))}
    const mine=m.from===me.uid, who=isG(peer)&&!mine?users[m.from]?.name||'Member':'', lapsed=!!m.a&&!m.del&&expired(m);
    const o=m.replyTo&&!m.del?msgs.find(x=>x.id===m.replyTo):null, quote=m.replyTo&&!m.del?!o?'Earlier message':o.del?'Deleted message':label(o.text):null;
    if(newest&&m.time>newest&&!born.has(m.id))born.set(m.id,now);
    // everything the bubble shows or its handlers use, except the tick, which is updated in place below
    const b=keep(shown,m.id,JSON.stringify([m,who,quote,lapsed]),()=>{
      const b=el('div'); b.dataset.id=m.id; b.tabIndex=0; b.setAttribute('aria-haspopup','dialog'); b.onanimationend=settle;
      const age=now-born.get(m.id); if(age<260){b.classList.add('new');b.style.animationDelay=-age+'ms'}
      return b;
    },b=>fillBubble(b,m,who,quote,lapsed));
    if(mine)tick(b,m,out);
    if(!sel)b.removeAttribute('aria-pressed');
    const last=nodes[nodes.length-1];
    b.classList.toggle('join',!!last&&last.dataset.from===m.from&&m.time-last.dataset.at<300000);
    b.dataset.from=m.from; b.dataset.at=m.time;
    nodes.push(b);
  }
  sync(box,nodes);
  if(lastFor!==cid){lastFor=cid;lastId='';unread=0}
  const fresh_=lastId?msgs.filter(x=>x.id>lastId&&x.from!==me.uid).length:0;
  if(msgs.length&&msgs.at(-1).id>lastId)lastId=msgs.at(-1).id;
  unread=atBottom?0:unread+fresh_;
  newest=msgs.reduce((t,x)=>Math.max(t,x.time),newest);
  paint();
  // setting an unchanged position would still stop a finger scroll
  const to=atBottom?box.scrollHeight-box.clientHeight:top;
  if(Math.abs(box.scrollTop-to)>1)box.scrollTop=to;
  // a redraw stops a smooth scroll, so carry on towards the target
  popup();
  syncPreview(hidden);
  if(flash&&Date.now()-flash.at<900){box.scrollTop=top;const t=bubble(flash.id);if(t)centre(t)}
}
// (re)builds what is inside one bubble; the bubble element itself stays
function fillBubble(b,m,who,quote,lapsed){
  const mine=m.from===me.uid, rx=Object.values(m.r||{}).filter(Boolean), gif=b.querySelector(':scope>img.gif');
  b.classList.add('m'); b.classList.toggle('me',mine); b.classList.toggle('gap',!!rx.length);
  b.replaceChildren();
  if(who)b.append(el('b','who',who));
  b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();actions(m)}};
  if(quote!==null){const q=el('span','q');q.append(el('span','',quote));b.append(q); q.onclick=e=>{e.stopPropagation();jump(m.replyTo)}}
  if(m.a&&(m.del||lapsed))drop(cid,m.id);
  if(lapsed)b.append(el('i','',m.sec===-1?'Photo deleted after 45 days':'Voice deleted after 45 days'));
  else if(m.a&&!m.del)b.append(media(m));
  else if(!m.del&&gifUrl(m.text)){
    const img=()=>{const g=el('img','gif');g.alt='GIF';g.loading='lazy';g.src=m.text;return g};
    if(gif?.getAttribute('src')===m.text)b.append(gif);
    else if(mine||!slow()||tapped.has(m.text))b.append(img());
    else{ // slow network: someone else's GIF waits for a tap
      const t=el('button','dl','Load GIF'); t.type='button'; t.dataset.ic='down';
      t.onclick=e=>{e.stopPropagation();tapped.add(m.text);t.replaceWith(img())}; b.append(t);
    }
  }
  else if(m.del)b.append('This message was deleted');
  else{
    // the playable link becomes the card (Copy still copies it); other links are cut short
    const v=reelOf(m.text); let hid=false;
    for(const [p,u] of links(m.text)){
      if(!u){b.append(p); continue}
      if(v&&!hid&&reelOf(u)?.url===v.url){hid=true; continue}
      const a=el('a','url',p); a.href=u; a.target='_blank'; a.rel='noopener noreferrer';
      // open the link, not the message menu; while selecting, a tap only selects
      a.onclick=e=>{if(sel)e.preventDefault(); else e.stopPropagation()}; a.onkeydown=e=>e.stopPropagation();
      b.append(a);
    }
    if(v)b.append(reelButton(v));
  }
  if(mine){const st=el('span','st'); st.setAttribute('role','img'); b.append(st)}
  b.append(el('i','tm',(m.edited&&!m.del?'edited ':'')+time(m.time)));
  if(rx.length)b.append(el('span','rx',[...new Set(rx)].join('')+(rx.length>1?' '+rx.length:'')));
  let x=0,y=0,dx=0,swipe=null;
  b.ontouchstart=e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;dx=0;swipe=null};
  b.ontouchmove=e=>{
    if(sel)return;
    const mx=e.touches[0].clientX-x, my=e.touches[0].clientY-y;
    if(swipe===null&&Math.hypot(mx,my)>8)swipe=mx>Math.abs(my)*1.5;
    if(!swipe)return;
    dx=mx; b.style.transition='none'; b.style.translate=Math.max(0,Math.min(dx-8,60))+'px';
  };
  b.ontouchend=b.ontouchcancel=e=>{b.style.transition=b.style.translate='';if(!sel&&e.type==='touchend'&&dx>55&&!m.del)startReply(m);dx=0};
  if(flash?.id===m.id&&Date.now()-flash.at<1600){b.classList.add('flash');b.style.animationDelay=flash.at-Date.now()+'ms'}
  b.onclick=()=>{if(!String(getSelection()))actions(m)};
  b.oncontextmenu=e=>{e.preventDefault();actions(m)};
}
function cancel(){if(edit)$('text').value='';reply=edit=null;$('bar').hidden=true}
function showBar(title,text){
  const box=$('msgs'), atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;
  $('bar').hidden=false;$('bar').firstChild.replaceChildren(el('b','',title),el('small','',text));
  // straight to the keyboard: close the menu first, and refocus in case the keyboard was only hidden
  if($('sheet').open)$('sheet').close();
  const t=$('text'); t.blur(); t.focus({preventScroll:true}); t.setSelectionRange(t.value.length,t.value.length);
  if(atBottom)box.scrollTop=box.scrollHeight; // the bar must not cover the last message
}
function startReply(m){cancel();reply=m;showBar('Replying to '+(m.from===me.uid?'yourself':isG(peer)?users[m.from]?.name||'Member':$('peer').textContent),label(m.text))}
async function preview(m,plain){
  if(isG(peer))return;
  if(msgs.at(-1)?.id!==m.id)return;
  const c=cid, p=peer, text=await enc(await keyFor(p),plain,c);
  update(ref(db),{[`chats/${me.uid}/${p}/last`]:text,[`chats/${p}/${me.uid}/last`]:text}).catch(fail);
}
function actions(m){
  if(sel)return pick(m.id);
  if(online&&!followed.has(m.id)&&raw.findIndex(x=>x.id===m.id)<raw.length-live){followed.add(m.id);follow(m.id)}
  const path=`messages/${cid}/${m.id}`, mine=m.from===me.uid, list=[];
  if(!m.del){
    list.push(['Reply',()=>startReply(m)]);
    if(!m.a)list.push(['Copy',()=>navigator.clipboard.writeText(m.text).then(()=>alert('Copied'))]);
    if(mine&&!m.a&&!gifUrl(m.text))list.push(['Edit',()=>{cancel();edit=m;$('text').value=m.text;showBar('Editing message',label(m.text))}]);
    if(!mine)list.push(['Report',()=>confirm('Send this message to the app owner? The owner will be able to read it.')&&set(push(R('reports')),{by:me.uid,uid:m.from,text:m.a?'[photo or voice, not attached]':String(m.text).slice(0,2000),t:serverTimestamp()}).then(()=>alert('Reported')).catch(fail)]);
    if(mine)list.push(['Delete for everyone',()=>{if(!confirm('Delete this message for everyone?'))return;update(ref(db),{[path+'/text']:'',[path+'/del']:true,[path+'/replyTo']:null,[path+'/r']:null,[`audio/${cid}/${m.id}`]:null}).catch(fail);preview(m,'Message deleted')}]);
  }
  if(!m.del&&m.x===undefined){
    const on=chatTheme.pin===m.id;
    list.push(['Forward',()=>forward(m)],[on?'Unpin':'Pin',()=>update(R('themes/'+cid),{pin:on?null:m.id}).catch(fail)]);
  }
  list.push(['Select',()=>startSel(m.id)]);
  list.push(['Delete for me',()=>{store('hidden',[...(store('hidden')||[]),m.id]);set(R(`hidden/${me.uid}/${m.id}`),true).catch(()=>{});draw()}]);
  if(m.del){
    const s=$('sheet'), main=el('div','ep-main'), foot=el('div','ep-foot'), row=el('div','ep-actions');
    const btn=(cls,label,fn)=>{const b=el('button',cls,label);b.onclick=()=>{s.close();fn?.()};return b};
    main.append(title('Deleted message')); row.append(...list.map(([label,fn])=>btn('',label,fn))); foot.append(row,btn('ep-close','Close'));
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
// one box: filters the list, and offers Add once the text looks like an email
$('find').oninput=()=>{
  const v=$('find').value.trim(), mail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  $('email').value=mail?v:''; $('add').querySelector('button').hidden=!mail; filterList(); drawList();
};

const root=document.documentElement;
// a chat theme lives in themes/{cid} and replaces both people's default inside that chat
let chatTheme={}, editing=null, custom=false;
const COLOURS=['top','me','wall','acc','c1','t1','c2','t2'];
const hex=/^#[0-9a-f]{6}$/i, allowed={live:/^(off|aurora|stars|bubbles|snow|hearts|rain|fireflies|leaves)$/,photo:/^(p\d{13}|off|data:image\/(webp|jpeg);base64,[\w+\/=]+)$/,top:hex,me:hex,wall:hex,acc:hex,c1:hex,t1:hex,c2:hex,t2:hex};
function current(){
  const own=store('theme')||{}, set_=Object.entries(chatTheme).filter(([k,v])=>allowed[k]?.test(v));
  if(!cid||!set_.length)return own;
  const t={mode:own.mode,...Object.fromEntries(set_.map(([k,v])=>[hex.test(v)?'--'+k:k,v]))};
  const first=cid.startsWith(me.uid+'_'), mine=first?'1':'2', theirs=first?'2':'1';
  for(const [from,to] of [['--c'+mine,'--me'],['--t'+mine,'--meink'],['--c'+theirs,'--them'],['--t'+theirs,'--themink']])if(t[from])t[to]=t[from];
  if(!t.live&&own.live)t.live=own.live; // chat colours keep your own live background
  return t;
}
function setTheme(key,val){
  if(editing)return set(R(`themes/${editing}/${key}`),val||null).catch(()=>{$('pmsg').textContent='Not saved. Publish the new database rules.'});
  const t={...store('theme')}, k=hex.test(val)?'--'+key:key;
  if(val)t[k]=val; else delete t[k];
  store('theme',t); applyTheme();
}
function openTheme(c){
  editing=c; $('tfor').textContent=c?'This chat: both of you see it':'Default theme: only you'; $('pmsg').textContent='';
  // open on "Customise" when this theme already has its own colours or background
  const t=c?chatTheme:store('theme')||{};
  custom=!!(t.photo&&t.photo!=='off'||COLOURS.some(k=>t[k]||t['--'+k]));
  applyTheme(); $('theme').showModal();
}
const bg=el('div'); bg.id='bg'; document.querySelector('main').append(bg);
function liveBg(kind){
  if((root.dataset.live||'')===kind)return;
  if(kind)root.dataset.live=kind; else delete root.dataset.live;
  const mark={bubbles:'',snow:'',hearts:'',rain:'',fireflies:'',leaves:''};
  bg.replaceChildren(...(kind in mark?Array.from({length:Math.ceil((kind==='snow'?70:kind==='rain'?40:16)*(navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4?.4:1))},()=>{
    const s=el('span','',mark[kind]);
    s.style.cssText=`left:${Math.random()*100}%;--s:${8+Math.random()*16}px;animation-duration:${9+Math.random()*10}s;animation-delay:${-Math.random()*19}s`;
    return s;
  }):[]));
}
function lum(h){
  const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(h.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  return .2126*r+.7152*g+.0722*b;
}
function applyTheme(){
  const t=current();
  const keep=[...root.style].filter(p=>p.startsWith('--s-')).map(p=>[p,root.style.getPropertyValue(p)]); // text sizes outlive a theme change
  root.removeAttribute('style'); for(const [p,v] of keep)root.style.setProperty(p,v); root.dataset.mode=t.mode||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  for(const i of document.querySelectorAll('[data-var]')){
    const v=i.dataset.var; if(t[v])root.style.setProperty(v,t[v]);
    i.value=t[v]||getComputedStyle(root).getPropertyValue(v).trim();
  }
  let photo=allowed.photo.test(t.photo||'')&&t.photo!=='off'?t.photo:'';
  if(photo[0]==='p'){ // shared chat photo: themepic/{cid}
    const c=cid, v=photo.slice(1), have=store('tp_'+c); photo=have?.v===v?have.d:got.get('tp_'+c+v)||'';
    if(!photo)pic('tp_'+c,'themepic/'+c,v).then(d=>{if(d&&cid===c)applyTheme()});
  }
  if(photo){root.dataset.photo='1';root.style.setProperty('--photo',`url("${photo}")`)}else delete root.dataset.photo;
  for(const b of document.querySelectorAll('button[data-mode]'))b.setAttribute('aria-pressed',!custom&&b.dataset.mode===root.dataset.mode);
  $('custom').hidden=!custom; $('cust').setAttribute('aria-pressed',custom);
  // custom bubble or wallpaper colour: black or white text, whichever reads better
  for(const [v,ink] of [['--me','--meink'],['--wall','--onwall'],['--acc','--onacc'],['--top','--ontop']])if(hex.test(t[v]||'')){
    const c=lum(t[v])>.179?'#000000':'#ffffff';
    root.style.setProperty(ink,c);
    // blue for "seen", light or dark to suit the box
    if(v==='--me')root.style.setProperty('--tick',c==='#ffffff'?'#7fdcff':'#005fcc');
  }
  // each person's own box and text colour in a one-to-one chat
  for(const [v,flag] of [['--me','mine'],['--them','them']]){
    const box=hex.test(t[v]||''), ink=v+'ink', text=hex.test(t[ink]||'');
    if(box&&v==='--them'){root.style.setProperty(v,t[v]); root.style.setProperty(ink,lum(t[v])>.179?'#000000':'#ffffff')}
    if(text)root.style.setProperty(ink,t[ink]);
    if(box||text)root.dataset[flag]='1'; else delete root.dataset[flag];
  }
  const pair=!!editing&&!isG(peer); $('pair').hidden=!pair; document.querySelector('[data-var="--me"]').parentElement.hidden=pair;
  if(pair){
    const short=$('peer').textContent.split(' ')[0]; $('theirbox').textContent=short+' box'; $('theirink').textContent=short+' text';
    const css=getComputedStyle(root), six=c=>{c=c.trim();return c.length===4?'#'+[...c.slice(1)].map(x=>x+x).join(''):hex.test(c)?c:'#000000'};
    for(const i of document.querySelectorAll('[data-pair]'))i.value=six(css.getPropertyValue(i.dataset.pair)||css.getPropertyValue(i.dataset.else));
  }
  document.querySelector('meta[name="theme-color"]').content=getComputedStyle(root).getPropertyValue('--top').trim();
  if(hex.test(t['--wall']||''))root.dataset.wall='1'; else delete root.dataset.wall;
  const kind=t.live==='off'?'':t.live||''; liveBg(kind); // drawn over the wallpaper colour or photo
  for(const b of document.querySelectorAll('[data-live-set]'))b.setAttribute('aria-pressed',b.dataset.liveSet===kind);
}
for(const i of document.querySelectorAll('[data-var]')){const save=()=>setTheme(i.dataset.var.slice(2),i.value); i.oninput=()=>{if(!editing)save()}; i.onchange=save}
for(const i of document.querySelectorAll('[data-pair]'))i.onchange=()=>{
  const mine=editing.startsWith(me.uid+'_')?'1':'2', who=i.dataset.who==='me'?mine:mine==='1'?'2':'1';
  setTheme(i.dataset.kind+who,i.value);
};
$('cust').onclick=()=>{custom=true;applyTheme()};
// Light or Dark: back to the plain colours; a photo and live background stay
for(const b of document.querySelectorAll('[data-mode]'))if(b.tagName==='BUTTON')b.onclick=()=>{
  custom=false;
  const own={...store('theme'),mode:b.dataset.mode};
  if(!editing)for(const k of COLOURS)delete own['--'+k];
  store('theme',own);
  if(editing&&COLOURS.some(k=>chatTheme[k]))update(R('themes/'+editing),Object.fromEntries(COLOURS.map(k=>[k,null]))).catch(()=>{$('pmsg').textContent='Not saved. Check your internet.'});
  applyTheme();
};
// the live effect plays on top of any wallpaper: colour or photo
for(const b of document.querySelectorAll('[data-live-set]'))b.onclick=()=>{
  setTheme('live',b.dataset.liveSet||(editing?'off':''));
  if(!editing&&cid&&chatTheme.live)$('pmsg').textContent='This chat has its own live background. Change it from the chat menu.';
};
// a picked picture is made small before it is kept
async function fit(file,side,max,square){
  const img=await createImageBitmap(file); let v;
  do{
    const w=square?Math.min(img.width,img.height):img.width, h=square?w:img.height;
    const k=Math.min(1,side/Math.max(w,h)), cv=el('canvas'); cv.width=Math.round(w*k)||1; cv.height=Math.round(h*k)||1;
    const g=cv.getContext('2d'); g.imageSmoothingQuality='high'; g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height);
    g.drawImage(img,(img.width-w)/2,(img.height-h)*(square?.25:.5),w,h,0,0,cv.width,cv.height);
    v=cv.toDataURL('image/webp',.82); if(!v.startsWith('data:image/webp'))v=cv.toDataURL('image/jpeg',.82); side*=.85;
  }while(v.length>max);
  return v;
}
$('papply').onclick=()=>$('pfile').click();
$('pfile').onchange=async e=>{
  const file=e.target.files[0], target=editing, msg=$('pmsg'); e.target.value=''; if(!file)return;
  msg.textContent='Saving…';
  try{
    const d=await fit(file,1280,450000);
    if(target){
      const v=String(Date.now());
      await update(ref(db),{['themepic/'+target]:d,[`themes/${target}/photo`]:'p'+v}); store('tp_'+target,{v,d}); applyTheme();
    }else{
      setTheme('photo',d); if(store('theme')?.photo!==d)throw 0;
    }
    msg.textContent='Photo theme set';
  }catch{msg.textContent='Photo not saved. Publish the new database.rules.json, check your internet and try another photo.'}
};
$('pclear').onclick=()=>{
  if(editing)update(ref(db),{['themepic/'+editing]:null,[`themes/${editing}/photo`]:null}).catch(()=>{$('pmsg').textContent='Not removed. Check your internet.'});
  else setTheme('photo','');
  $('pmsg').textContent='';
};
$('themebtn').onclick=()=>openTheme(null);
$('myname').onclick=()=>$('dpbtn').click();
$('myname').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('dpbtn').click()}};
$('dpbtn').onclick=()=>{
  $('home').close();
  const i=el('input'), note=el('div'), go=el('button','','Choose photo'), rm=el('button','','Remove photo'), no=el('button','','Cancel');
  i.type='file'; i.accept='image/*'; i.hidden=true; note.setAttribute('role','status');
  const save=async d=>{
    const v=String(Date.now());
    await update(ref(db),{['dp/'+me.uid]:d,['directory/'+me.uid+'/photo']:d?v:null});
    store('dp_'+me.uid,d?{v,d}:null); menu.close();
  };
  const run=async job=>{
    go.disabled=rm.disabled=true; note.textContent='Saving…';
    try{await job()}catch{note.textContent='Photo not saved. Publish the new database.rules.json and check your internet.'}
    go.disabled=rm.disabled=false;
  };
  go.onclick=()=>i.click(); i.onchange=()=>{const f=i.files[0]; i.value=''; if(f)run(async()=>save(await fit(f,512,150000,true)))};
  rm.onclick=()=>run(()=>save(null)); no.onclick=()=>menu.close();
  menu.replaceChildren(title('Profile photo'),i,note,go,rm,no); menu.showModal();
};
$('namebtn').onclick=()=>{
  $('home').close();
  const i=el('input'), note=el('div'), go=el('button','','Save name'), no=el('button','','Cancel');
  i.value=myName||$('myname').textContent; i.maxLength=60; i.setAttribute('aria-label','Your name'); note.setAttribute('role','status');
  go.onclick=async()=>{
    const name=i.value.trim(); if(!name)return note.textContent='Type a name.';
    go.disabled=true;
    try{await update(ref(db),{['users/'+me.uid+'/name']:name,['directory/'+me.uid+'/name']:name}); myName=name; $('myname').textContent=name; menu.close()}
    catch{note.textContent='Name not saved. Check your internet and try again.'; go.disabled=false}
  };
  no.onclick=()=>menu.close();
  menu.replaceChildren(title('Change name'),i,note,go,no); menu.showModal();
};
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
$('reset').onclick=()=>{if(editing)return update(ref(db),{...Object.fromEntries(['live','photo','top','me','wall','acc',...COLOURS].map(k=>[`themes/${editing}/${k}`,null])),['themepic/'+editing]:null}).catch(()=>{});store('theme',{});applyTheme()};
applyTheme();

function markRead(){
  const last=msgs.at(-1);
  if(!peer||document.hidden||!last||last.from===me.uid)return;
  if(seenOn()&&!blocked[peer]&&!isG(peer))set(R(`seen/${cid}/${me.uid}`),serverTimestamp());
  update(R(`chats/${me.uid}/${peer}`),{unread:0});
}
document.addEventListener('visibilitychange',markRead);
document.addEventListener('visibilitychange',()=>{if(me&&online)presence(!document.hidden)});

let typingAt=0;
// the message box grows up to three lines, then scrolls. Computer: Enter sends, Shift+Enter is a new line. Phone: Enter is a new line
const box3=$('text'), own=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
const grow=()=>{
  const list=$('msgs'), low=list.scrollHeight-list.scrollTop-list.clientHeight<80;
  const lh=parseFloat(getComputedStyle(box3).lineHeight)||23; box3.style.height=lh+'px'; if(box3.scrollHeight>Math.ceil(lh))box3.style.height=Math.min(box3.scrollHeight,lh*(matchMedia('(pointer:coarse)').matches?4:3))+'px'; // 4 lines on a phone, 3 on a computer
  if(low)list.scrollTop=list.scrollHeight;
};
Object.defineProperty(box3,'value',{get(){return own.get.call(this)},set(v){own.set.call(this,v); requestAnimationFrame(grow)}}); // drafts, edit and send too
box3.addEventListener('input',grow); addEventListener('resize',grow);
box3.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&(e.ctrlKey||e.metaKey||!e.shiftKey&&matchMedia('(any-hover:hover) and (any-pointer:fine)').matches)){e.preventDefault(); $('send').requestSubmit()}});
$('text').oninput=()=>{
  if(!cid||blocked[peer])return;
  const t=R(`typing/${cid}/${me.uid}`);
  if(!priv().typing&&Date.now()-typingAt>1000){typingAt=Date.now();set(t,true).catch(()=>{})}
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
async function post(text,audio,sec,to){
  if(blocked[to||peer])return alert('Unblock this person first.');
  const p=to||peer, c=to?chatId(to):cid, replyTo=to?undefined:reply?.id; if(!to)cancel();
  const k=await keyFor(p);
  if(!k){if(!audio&&!to)$('text').value=text;return alert('No secure key yet. Your friend must open the new version once.')}
  const id=push(R('messages/'+c)).key, a=`${c}|${me.uid}|${id}`;
  const [body,last,voice]=await Promise.all([enc(k,text,a),enc(k,label(text).slice(0,60),c),audio?enc(k,audio,a+'|a'):null]);
  const o={c,p,pub:myKey.pub,last,voice,msg:{from:me.uid,text:body,...(replyTo&&{replyTo}),...(voice&&{a:true,sec})}};
  store('out_'+me.uid,{...box(),[id]:o});
  if(voice)await disk().then(d=>d.put(mkey(c,id),new Response(voice))).catch(()=>{});
  deliver(id,o,audio||to?'':text);
  $('msgs').scrollTop=$('msgs').scrollHeight;
}
$('emo').onclick=()=>openEmoji($('sheet'),{keep:true,actions:[['GIF',()=>openGifs('gifs')],['Stickers',()=>openGifs('stickers')]],pick:e=>{
  const t=$('text'); if(t.value.length+e.length>2000)return;
  t.setRangeText(e,t.selectionStart,t.selectionEnd,'end'); t.dispatchEvent(new Event('input'));
}});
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
// notification and privacy panel; these choices are saved on this device
let notes={};
let privacy={}; // what is hidden from each chat
const priv=(u=peer)=>privacy[u]||{};
// disappearing chats always send seen ticks, whatever the saved privacy choice says
const seenOn=()=>chatTheme.timer!=null||!priv().seen;
function privacyMenu(){
  const p=peer,c=cid; if(!p)return;
  const g=el('div','group');
  for(const [k,t] of [['last','Show my last seen and online'],['seen','Send seen ticks'],['typing','Show when I am typing']].slice(isG(p)?2:0)){
    const on=!priv(p)[k], b=el('button','',t+': '+(on?'On':'Off')); b.dataset.ic='shield'; b.setAttribute('aria-pressed',on);
    b.onclick=()=>{
      set(R(`privacy/${me.uid}/${p}/${k}`),on||null).catch(()=>alert('Not saved. Publish the new database rules.'));
      if(k==='typing'&&on)remove(R(`typing/${c}/${me.uid}`)).catch(()=>{});
      privacyMenu();
    };
    if(k==='seen'&&chatTheme.timer!=null){b.textContent=t+': On (disappearing is on)'; b.disabled=true; b.setAttribute('aria-pressed',true)}
    g.append(b);
  }
  const close=el('button','','Close'); close.dataset.ic='x'; close.onclick=()=>menu.close();
  menu.replaceChildren(title('Privacy in this chat'),g,close);
  if(!menu.open)menu.showModal();
}
const noteList=()=>Object.entries(notes).sort((a,b)=>b[1].t-a[1].t);
function presence(on){
  const p=R('presence/'+me.uid);
  return onDisconnect(p).set({online:false,last:serverTimestamp()}).then(()=>set(p,{online:on,last:serverTimestamp()})).catch(()=>{});
}
function banner(){
  const [id,n]=noteList()[0]||[], tag=n&&id+':'+(n.edited||n.t), old=$('notice');
  if(old){if(old.dataset.tag===tag)return; old.remove()}
  if(!n||document.hidden||store('note_'+me.uid)===tag)return;
  store('note_'+me.uid,tag); // pops up once, however it gets closed
  const d=el('dialog'), head=el('div','nhead'), ic=el('span'), h=el('b','','Announcement'), ok=el('button','','Got it');
  d.id='notice'; d.dataset.tag=tag; ic.dataset.ic='bell'; h.id='ntitle'; d.setAttribute('aria-labelledby',h.id);
  head.append(ic,h,el('small','',new Date(n.t).toLocaleString()));
  ok.onclick=()=>d.close(); d.onclose=()=>d.remove();
  d.append(head,el('p','',n.text),ok); document.body.append(d); d.showModal();
}
// an announcement that arrived while the app was in the background pops up on return
document.addEventListener('visibilitychange',()=>{if(me&&!document.hidden)banner()});
function panel(){
  const item=(t,on,fn,ic)=>{const b=el('button','',t+': '+(on?'On':'Off'));b.dataset.ic=ic;b.setAttribute('aria-pressed',on);b.onclick=async()=>{await fn();panel()};return b};
  const alerts=!store('notifyoff')&&window.Notification?.permission==='granted';
  const g=el('div','group'); g.append(item('All notifications',alerts,async()=>{
    if(alerts){store('notifyoff',true);return disablePush()}
    if(!window.Notification)return alert('On iPhone, add the app to Home Screen first.');
    if(await Notification.requestPermission()!=='granted')return alert('Notifications are blocked in browser settings');
    store('notifyoff',false); await enablePush();
  },'bell'));
  const list=noteList().map(([,n])=>{const e=el('p','',n.text+'\n'+new Date(n.t).toLocaleString()+(n.edited?' (edited)':''));e.style.whiteSpace='pre-wrap';return e});
  const close=el('button','','Close'); close.dataset.ic='x'; close.onclick=()=>menu.close();
  menu.replaceChildren(title('Notifications'),g,title('Announcements'),...(list.length?list:[el('p','','None yet')]),close);
  if(!menu.open)menu.showModal();
}
$('bell').onclick=panel;
// sends readable copies of the chosen messages to the owner
function reportMenu(){
  const c=cid,p=peer;
  const b=(t,fn)=>{const x=el('button','',t);x.dataset.ic='ban';x.onclick=fn;return x};
  const show=(head,buttons)=>{const g=el('div','group');g.append(...buttons);const no=b('Cancel',()=>menu.close());menu.replaceChildren(title(head),g,no);if(!menu.open)menu.showModal()};
  show('Why are you reporting?',['Spam','Harassment or threat','Inappropriate content','Other'].map(why=>b(why,()=>
    show('What should the owner see?',[[5,'Last 5 messages'],[50,'Last 50 messages'],[0,'Whole conversation']].map(([n,t])=>b(t,()=>{
      menu.close();
      const more=prompt('Add a note (optional)'); if(more===null)return;
      if(confirm('The owner will be able to read: '+t.toLowerCase()+'. Send report?'))sendReport(c,p,n,why,more.slice(0,500)).then(()=>alert('Report sent')).catch(()=>alert('Report not sent. Check your internet and try again.'));
    }))))));
}
async function sendReport(c,p,n,why,more){
  const k=await keyFor(p), q=[orderByChild('time'),startAt((await clearedAt(c))+1),...(n?[limitToLast(n)]:[])];
  const skip=new Set([...(store('hidden')||[]),...Object.keys((await get(R('hidden/'+me.uid))).val()||{})]); // deleted for me is never sent
  const list=[]; (await get(query(R('messages/'+c),...q))).forEach(x=>{if(!skip.has(x.key))list.push({...x.val(),id:x.key})});
  if(!list.length)throw 0;
  const names={}; for(const m of list)names[m.from]??=m.from===me.uid?'Reporter':await getName(m.from);
  const lines=await Promise.all(list.map(async m=>`[${new Date(m.time).toLocaleString()}] ${names[m.from]}: ${m.del?'(deleted)':m.a?'(photo or voice, not attached)':await dec(k,m.text,`${c}|${m.from}|${m.id}`)}`));
  await set(push(R('reports')),{by:me.uid,uid:p,reason:why,note:more,n:list.length,text:lines.join('\n').slice(-200000),t:serverTimestamp()});
}
if(navigator.serviceWorker){
  navigator.serviceWorker.addEventListener('message',async e=>{const u=e.data?.chat;if(u&&me&&contacts[u])openChat(u,await getName(u))});
  navigator.serviceWorker.register('sw.js').then(r=>document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})}),()=>{});
  navigator.serviceWorker.ready.then(r=>reg=r);
  // installed app: ask the browser not to throw the saved files away when storage is low
  if(matchMedia('(display-mode: standalone)').matches)navigator.storage?.persist?.()}

// text sizes chosen on this device only (localStorage), in .5px steps
{
  const root=document.documentElement.style, sz=(()=>{try{return JSON.parse(localStorage.adda_size)||{}}catch{return {}}})();
  const d=el('dialog'), rows={}, title=el('b','dtitle','Text size'); d.id='sizes'; d.setAttribute('aria-label','Text size');
  title.tabIndex=-1; title.autofocus=true; d.append(title,el('small','','Saved on this device only'));
  const size=(k,v,save=true)=>{
    v=Math.min(6,Math.max(-4,Math.round(v*2)/2||0)); sz[k]=v; root.setProperty('--s-'+k,v+'px');
    rows[k].range.value=v; rows[k].out.textContent=`You: ${rows[k].base+v}px${v?'':' (default)'}`; $('text').style.height='';
    if(save)try{localStorage.adda_size=JSON.stringify(sz)}catch{}
  };
  // ideal: WhatsApp values are from a replica, https://codepen.io/swaibu/pen/QxJjwN (WhatsApp publishes none);
  // 16px is the base size in the UI UX Pro Max rules
  const touch=matchMedia('(pointer:coarse)').matches;
  for(const [k,name,base,ideal] of [['msg','Messages',touch?18.25:17,'15px (WhatsApp copy)'],['head','Header',18,'17px (WhatsApp copy)'],['box','Text box',touch?19:17,'16px (general rule)'],['list','Chat list',18,'16px (general rule)'],['menu','Menu',15,'16px (general rule)']]){
    const row=el('div','srow'), label=el('b','',name), out=el('output'), range=el('input');
    const step=(t,by,say)=>{const b=el('button','',t); b.type='button'; b.setAttribute('aria-label',`${name}: ${say}`); b.onclick=()=>size(k,sz[k]+by); return b};
    label.style.fontSize=`calc(${base}px + var(--s-${k},0px))`; // the name previews its own size
    range.type='range'; range.min=-4; range.max=6; range.step=.5; range.setAttribute('aria-label',name+' size'); range.oninput=()=>size(k,range.value);
    rows[k]={range,out,base}; row.append(label,out,step('−',-.5,'smaller'),range,step('+',.5,'bigger')); row.append(el('small','','Ideal: '+ideal)); d.append(row); size(k,sz[k],false);
  }
  const reset=el('button','','Reset'), done=el('button','','Done'), end=el('div'), btn=el('button','','Text size');
  reset.type=done.type=btn.type='button'; reset.onclick=()=>Object.keys(rows).forEach(k=>size(k,0)); done.onclick=()=>d.close();
  end.append(reset,done); d.append(end); document.body.append(d);
  btn.className=$('themebtn').className; btn.dataset.ic='size'; btn.onclick=()=>{$('home').close();d.showModal()}; $('themebtn').after(btn);
}

// UX: jump to latest, keyboard shortcuts, tap outside to close
const down=el('button'), dock=el('div'); down.dataset.ic='down'; dock.id='dock'; down.id='down'; down.type='button'; down.hidden=true;
down.setAttribute('aria-label','Jump to latest message'); 
const typer=el('div'), tip=el('span','','Typing'); typer.id='typer'; typer.setAttribute('role','status'); tip.hidden=true;
for(let i=0;i<3;i++){const d=el('i','','.');d.setAttribute('aria-hidden','true');tip.append(d)}
typer.append(tip); dock.append(typer,down); $('msgs').after(dock);
down.onclick=()=>$('msgs').scrollTo({top:$('msgs').scrollHeight,behavior:'smooth'});
const count=el('span'); down.append(count);
let lastId='', lastFor=null, unread=0;
function popup(){
  const m=$('msgs'), far=m.scrollHeight-m.scrollTop-m.clientHeight;
  if(far<80)unread=0;
  down.hidden=!unread&&far<200; down.classList.toggle('has',!!unread);
  count.textContent=unread?`${unread} new message${unread>1?'s':''}`:'';
  down.setAttribute('aria-label',unread?count.textContent+', jump to latest':'Jump to latest message');
}
$('msgs').addEventListener('scroll',popup,{passive:true});
addEventListener('keydown',e=>{
  if($('app').hidden||document.querySelector('dialog[open],.lock:not([hidden])'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(matchMedia('(max-width:700px)').matches&&peer)$('back').click();setTimeout(()=>$('find').focus(),50)}
  else if(e.key==='Escape'){if(csel){stopC();return}if(sel)stopSel();else if(!sbar.hidden)closeSearch();else if(!$('bar').hidden)cancel();else if(peer)$('back').click()}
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

// select many messages: long press (touch) or drag (mouse, or the circles), then delete together
const pbar=el('div'), pcount=el('b'), pall=el('button','','Select all'), pdel=el('button','danger','Delete'), px=el('button');
pbar.id='pbar'; pbar.hidden=true; px.dataset.ic='x'; px.setAttribute('aria-label','Cancel selection'); pcount.setAttribute('aria-live','polite');
for(const b of [px,pall,pdel])b.type='button';
pbar.append(px,pcount,pall,pdel); $('msgs').before(pbar);
const rows=()=>[...$('msgs').querySelectorAll('.m')];
function paint(){
  const main=$('msgs').parentElement; main.classList.toggle('picking',!!sel); pbar.hidden=!sel; if(!sel)return;
  const all=rows(); for(const b of all){const on=sel.has(b.dataset.id);b.classList.toggle('sel',on);b.setAttribute('aria-pressed',on)}
  pcount.textContent=sel.size+' selected'; pdel.disabled=!sel.size;
  pall.textContent=all.length&&all.every(b=>sel.has(b.dataset.id))?'Clear all':'Select all';
}
function startSel(id){if(!peer)return;cancel();if(from){const m=$('msgs'),gap=m.scrollHeight-m.scrollTop;from='';draw();m.scrollTop=m.scrollHeight-gap}sel=new Set(id?[id]:[]);paint()}
function stopSel(){sel=drag=null;paint();for(const b of rows())b.removeAttribute('aria-pressed')}
function pick(id){sel.has(id)?sel.delete(id):sel.add(id);paint()}
px.onclick=stopSel;
pall.onclick=()=>{const all=rows(), every=all.every(b=>sel.has(b.dataset.id));sel=new Set(every?[]:all.map(b=>b.dataset.id));paint()};
pdel.onclick=()=>{
  const list=msgs.filter(m=>sel.has(m.id)); if(!list.length)return;
  const c=cid, s=$('sheet'), main=el('div','ep-main'), foot=el('div','ep-foot'), row=el('div','ep-actions');
  const btn=(cls,label,fn)=>{const b=el('button',cls,label);b.onclick=()=>{s.close();fn?.()};return b};
  row.append(btn('','Delete for me',()=>{
    if(c!==cid)return;
    store('hidden',[...(store('hidden')||[]),...list.map(m=>m.id)]);
    update(ref(db),Object.fromEntries(list.map(m=>[`hidden/${me.uid}/${m.id}`,true]))).catch(()=>{});
    stopSel();draw();
  }));
  // only when every selected message is your own
  if(list.every(m=>m.from===me.uid&&!m.del))row.append(btn('danger','Delete for everyone',()=>{
    if(c!==cid)return;
    const data={};
    for(const m of list){const p=`messages/${c}/${m.id}`;Object.assign(data,{[p+'/text']:'',[p+'/del']:true,[p+'/replyTo']:null,[p+'/r']:null,[`audio/${c}/${m.id}`]:null})}
    update(ref(db),data).catch(fail);
    const last=list.find(m=>m.id===msgs.at(-1)?.id); if(last)preview(last,'Message deleted');
    stopSel();
  }));
  main.append(title(`Delete ${list.length} message${list.length>1?'s':''}?`));
  foot.append(row,btn('ep-close','Cancel')); s.replaceChildren(main,foot); s.showModal();
};
let drag=null, hold=0, skip=false, touch=false;
function begin(id){
  drag={id,base:new Set(sel),on:!sel.has(id),x:0,y:0,timer:setInterval(()=>{
    if(!drag){return}
    const box=$('msgs'), r=box.getBoundingClientRect(), v=drag.y&&(drag.y<r.top+48?-10:drag.y>r.bottom-48?10:0);
    if(v){box.scrollTop+=v;extend(drag.x,drag.y)}
  },30)};
  skip=true; extend();
}
function extend(x,y){
  const all=rows(), a=all.findIndex(b=>b.dataset.id===drag.id); let i=a;
  if(y!==undefined){ // the last message that starts above the pointer
    drag.x=x;drag.y=y; i=0; all.forEach((b,n)=>{if(b.getBoundingClientRect().top<=y)i=n});
  }
  if(a<0)return;
  sel=new Set(drag.base);
  for(const b of all.slice(Math.min(a,i),Math.max(a,i)+1))drag.on?sel.add(b.dataset.id):sel.delete(b.dataset.id);
  paint();
}
const release=()=>{clearTimeout(hold);if(drag)clearInterval(drag.timer);drag=null};
$('msgs').addEventListener('pointerdown',e=>{
  release(); skip=false; touch=e.pointerType!=='mouse';
  const b=e.target.closest('.m'); if(!b||e.button)return;
  const x=e.clientX, y=e.clientY, id=b.dataset.id;
  if(sel&&(!touch||x-$('msgs').getBoundingClientRect().left<56)){
    let moved=false;
    const first=ev=>{if(!moved&&Math.hypot(ev.clientX-x,ev.clientY-y)>6){moved=true;begin(id);extend(ev.clientX,ev.clientY)}};
    addEventListener('pointermove',first);
    for(const t of ['pointerup','pointercancel'])addEventListener(t,()=>removeEventListener('pointermove',first),{once:true});
  }else if(touch){
    const move=ev=>{if(!drag&&Math.hypot(ev.clientX-x,ev.clientY-y)>8)clearTimeout(hold)};
    addEventListener('pointermove',move);
    for(const t of ['pointerup','pointercancel'])addEventListener(t,()=>{clearTimeout(hold);removeEventListener('pointermove',move)},{once:true});
    hold=setTimeout(()=>{if(!sel)startSel();navigator.vibrate?.(20);begin(id)},400);
  }
});
addEventListener('pointermove',e=>{if(drag)extend(e.clientX,e.clientY)});
addEventListener('pointerup',release); addEventListener('pointercancel',release);
$('msgs').addEventListener('touchmove',e=>{if(drag||(sel&&e.touches[0].clientX-$('msgs').getBoundingClientRect().left<56))e.preventDefault()},{passive:false});
// while selecting, a tap only selects
$('msgs').addEventListener('click',e=>{
  const b=e.target.closest('.m'); if(!b||(!sel&&!skip))return;
  e.stopPropagation();e.preventDefault(); if(skip){skip=false;return} pick(b.dataset.id);
},true);
$('msgs').addEventListener('contextmenu',e=>{if(touch||sel){e.preventDefault();e.stopPropagation()}},true);

// chat list: select many chats and clear their history for me; friends and groups stay
let csel=null, cdrag=null, chold=0, cskip=false;
const cbar=el('div'), ccount=el('b'), call=el('button','','Select all'), cpin=el('button','','Pin'), cdel=el('button','danger','Delete'), cx=el('button');
cbar.id='cbar'; cbar.className='selbar'; cbar.hidden=true; cx.dataset.ic='x'; cx.setAttribute('aria-label','Cancel selection'); ccount.setAttribute('aria-live','polite');
for(const b of [cx,call,cpin,cdel])b.type='button';
cbar.append(cx,ccount,call,cpin,cdel); $('list').before(cbar);
const crows=()=>[...$('list').querySelectorAll('.row[data-u]')].filter(r=>!r.hidden);
function cpaint(){
  $('list').classList.toggle('picking',!!csel); cbar.hidden=!csel; if(!csel)return;
  const all=crows(); for(const r of all){const on=csel.has(r.dataset.u);r.classList.toggle('sel',on);r.setAttribute('aria-pressed',on)}
  ccount.textContent=csel.size+' selected'; cdel.disabled=cpin.disabled=!csel.size;
  cpin.textContent=allPinned()?'Unpin':'Pin';
  call.textContent=all.length&&all.every(r=>csel.has(r.dataset.u))?'Clear all':'Select all';
}
const allPinned=()=>{const pin=prefs().pin;return csel.size>0&&[...csel].every(u=>pin[u])};
function startC(){csel=csel||new Set();cpaint()}
function stopC(){csel=null;crelease();cpaint();for(const r of $('list').querySelectorAll('.sel')){r.classList.remove('sel');r.removeAttribute('aria-pressed')}}
function crelease(){clearTimeout(chold);cdrag=null}
cx.onclick=stopC;
// pin all selected chats, or unpin them when every one is already pinned
cpin.onclick=()=>{
  const o=prefs(), off=allPinned();
  for(const u of csel)off?delete o.pin[u]:o.pin[u]=true;
  store('prefs_'+me.uid,o); stopC(); drawList();
};
call.onclick=()=>{const all=crows(), every=all.every(r=>csel.has(r.dataset.u));csel=new Set(every?[]:all.map(r=>r.dataset.u));cpaint()};
async function clearChats(ids){
  if(!online)return alert('You are offline. Try again when connected.');
  let failed=0; clearing=true;
  for(const u of ids){
    try{
      const c=chatId(u), path=R(`cleared/${me.uid}/${c}`);
      await set(path,serverTimestamp());
      await wipe(c,(await get(path)).val());
      if(chats[u])await update(R(`chats/${me.uid}/${u}`),{last:null,unread:0});
    }catch{failed++}
  }
  clearing=false;
  draw(); alert(failed?`Could not delete ${failed} chat${failed>1?'s':''}. Try again.`:'Chat history deleted');
}
cdel.onclick=()=>{
  const ids=[...csel]; if(!ids.length)return;
  if(!confirm(`Delete the history of ${ids.length} chat${ids.length>1?'s':''} for you? This cannot be undone. Friends keep their copy and stay in your list.`))return;
  stopC(); clearChats(ids);
};
function cextend(y){
  const all=crows(), a=all.findIndex(r=>r.dataset.u===cdrag.u); if(a<0)return;
  let i=0; all.forEach((r,n)=>{if(r.getBoundingClientRect().top<=y)i=n});
  csel=new Set(cdrag.base);
  for(const r of all.slice(Math.min(a,i),Math.max(a,i)+1))cdrag.on?csel.add(r.dataset.u):csel.delete(r.dataset.u);
  cpaint();
}
function cbegin(u){startC();cdrag={u,base:new Set(csel),on:!csel.has(u)};cskip=true;csel[cdrag.on?'add':'delete'](u);cpaint()}
$('list').addEventListener('pointerdown',e=>{
  crelease(); cskip=false;
  const r=e.target.closest('.row[data-u]'); if(!r||e.button)return;
  const x=e.clientX, y=e.clientY, u=r.dataset.u, touch=e.pointerType!=='mouse';
  // drag starts at once with a mouse or on the circle; a finger elsewhere must hold first, so the list still scrolls
  const now=csel&&(!touch||x-$('list').getBoundingClientRect().left<56);
  const move=ev=>{
    if(cdrag||Math.hypot(ev.clientX-x,ev.clientY-y)<=6)return;
    if(now){cbegin(u);cextend(ev.clientY)}else clearTimeout(chold);
  };
  addEventListener('pointermove',move);
  for(const t of ['pointerup','pointercancel'])addEventListener(t,()=>removeEventListener('pointermove',move),{once:true});
  if(!now&&touch)chold=setTimeout(()=>{navigator.vibrate?.(20);cbegin(u)},400);
});
addEventListener('pointermove',e=>{
  if(!cdrag)return;
  const l=$('list'), b=l.getBoundingClientRect(); if(e.clientY<b.top+40)l.scrollTop-=12; else if(e.clientY>b.bottom-40)l.scrollTop+=12;
  cextend(e.clientY);
});
addEventListener('pointerup',crelease); addEventListener('pointercancel',crelease);
$('list').addEventListener('touchmove',e=>{if(cdrag||(csel&&e.touches[0].clientX-$('list').getBoundingClientRect().left<56))e.preventDefault()},{passive:false});
$('list').addEventListener('click',e=>{
  const r=e.target.closest('.row[data-u]'); if(!r||(!csel&&!cskip))return;
  e.stopPropagation();e.preventDefault(); if(cskip){cskip=false;return}
  csel.has(r.dataset.u)?csel.delete(r.dataset.u):csel.add(r.dataset.u); cpaint();
},true);
$('list').addEventListener('contextmenu',e=>{if(e.target.closest('.row[data-u]'))e.preventDefault()});
const cmenu=el('button','','Select chats'); cmenu.type='button'; cmenu.className=$('lockbtn').className; cmenu.dataset.ic='check'; cmenu.onclick=startC; $('lockbtn').before(cmenu);
// typing shows only while keys are being pressed: stop at once on empty box, keyboard closed or app hidden
function stopTyping(){
  if(!typingAt||!cid)return;
  clearTimeout(typingTimer); typingAt=0; remove(R(`typing/${cid}/${me.uid}`)).catch(()=>{});
}
$('text').addEventListener('input',()=>{
  if(!$('text').value.trim())return stopTyping();
  if(cid&&!blocked[peer])onDisconnect(R(`typing/${cid}/${me.uid}`)).remove().catch(()=>{});
});
$('text').addEventListener('blur',stopTyping);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTyping()});

// disappearing messages: no server, so members' apps remove them
function faded(m){return m.x>0&&Date.now()>m.time+m.x*1000}
function purge(leaving){
  const c=cid; if(!c)return;
  // x 0 = after seen: removed when a person who has seen it (or its sender) leaves the chat
  const burned=m=>m.x===0&&(m.from===me.uid?m.time<=seen:seenOn());
  const dead=merge([...stash,...raw]).filter(m=>faded(m)||(leaving&&burned(m))); if(!dead.length)return;
  const ids=new Set(dead.map(m=>m.id)), keep=m=>!ids.has(m.id);
  raw=raw.filter(keep); stash=stash.filter(keep); msgs=msgs.filter(keep); save(); if(!leaving)draw();
  for(const m of dead)update(ref(db),{[`messages/${c}/${m.id}`]:null,...(m.a&&{[`audio/${c}/${m.id}`]:null})}).catch(()=>{});
}
setInterval(purge,15000);
function timerMenu(){
  const g=el('div','group'), no=el('button','','Close'); no.onclick=()=>menu.close();
  for(const [t,v] of [['Off',null],['24 hours','86400'],['7 days','604800'],...(isG(peer)?[]:[['After seen','0']])]){
    const b=el('button','',t+((chatTheme.timer??null)===v?' ✓':'')), c=cid;
    b.onclick=()=>{menu.close();update(R('themes/'+c),{timer:v}).then(()=>alert('Disappearing messages: '+t)).catch(fail)}; g.append(b);
  }
  menu.replaceChildren(title('Disappearing messages'),g,no); menu.showModal();
}
// one pinned message per chat, shared by its members
const pinbar=el('div'), pintext=el('button'), pinx=el('button');
pinbar.id='pinbar'; pinbar.className='selbar'; pinbar.hidden=true; pinx.dataset.ic='x'; pinx.setAttribute('aria-label','Unpin message'); pinbar.append(pintext,pinx); $('msgs').before(pinbar);
pintext.onclick=()=>jump(chatTheme.pin);
pinx.onclick=()=>update(R('themes/'+cid),{pin:null}).catch(fail);
function paintPin(){
  const id=cid&&chatTheme.pin; pinbar.hidden=!id; if(!id)return;
  const m=msgs.find(x=>x.id===id); pintext.textContent='Pinned: '+(!m?'message':m.del?'Message deleted':label(m.text));
}
async function forward(m){
  const c=cid, p=peer; let data;
  if(m.a)try{
    const hit=await disk().then(d=>d.match(mkey(c,m.id))), x=hit?await hit.text():(await get(R(`audio/${c}/${m.id}`))).val();
    data=await dec(await keyFor(p),x,`${c}|${m.from}|${m.id}|a`,''); if(!data)throw 0;
  }catch{return alert('Could not load it. Try again online.')}
  const ids=[...Object.keys(contacts),...Object.keys(chats).filter(isG)];
  const list=await Promise.all(ids.map(async u=>{const l=el('label'),x=el('input');x.type='checkbox';x.value=u;l.append(x,await getName(u));return l}));
  const go=el('button','','Send'), no=el('button','','Cancel'); no.onclick=()=>menu.close();
  go.onclick=async()=>{
    const to=list.map(l=>l.firstChild).filter(x=>x.checked).map(x=>x.value); if(!to.length)return alert('Choose at least one chat.');
    menu.close();
    try{for(const u of to)await post(m.text,data,m.sec,u); alert('Forwarded')}catch{alert('Message not sent.')}
  };
  menu.replaceChildren(title('Forward to'),...list,go,no); menu.showModal();
}

// browsers cannot detect screenshots; only a computer's PrintScreen key can sometimes be seen
let shotAt=0;
addEventListener('keyup',e=>{
  if(e.key!=='PrintScreen'||!cid||Date.now()-shotAt<5000)return;
  shotAt=Date.now(); set(push(R('exportlog/'+me.uid)),{t:serverTimestamp(),c:cid,k:'ss'}).catch(()=>{});
});
