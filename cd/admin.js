// Owner's page: invited users, connections and activity. It never reads message content.
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getDatabase,ref,set,update,push,onValue} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import firebaseConfig from "./firebase-config.js";

const app=initializeApp(firebaseConfig,'adda-admin'), auth=getAuth(app), db=getDatabase(app);
const $=i=>document.getElementById(i), R=p=>ref(db,p), key=e=>e.trim().toLowerCase().replaceAll('.',',');
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e};
const NODES=['allowed','emails','users','directory','contacts','blocks','groups','presence','requests','resets','cleared','exportlog','ban','config','reports','adminlog','devices','dp'];
let times={};
let data={}, subs=[], mine='', dump=null;
const when=t=>t?new Date(t).toLocaleString([], {day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'never';
const fail=()=>$('note').textContent='Not allowed or offline. Add admins/'+mine+' = true in Firebase and publish database.rules.json.';

$('signin').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(()=>$('note').textContent='Sign-in failed.');
$('signout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,user=>{
  subs.forEach(f=>f()); subs=[]; data={}; times={}; dump=null; $('dump').value=''; $('byuser').replaceChildren(); clearTimeout(timer); $('list').replaceChildren(); $('note').textContent='';
  $('signin').hidden=!!user; $('panel').hidden=true;
  if(!user)return;
  mine=key(user.email);
  for(const n of NODES)subs.push(onValue(R(n),s=>{data[n]=s.val()||{};redraw()},fail));
  // read apart from NODES, so the page still opens before the new rules are published
  subs.push(onValue(R('usage'),s=>{data.usage=s.val()||{};redraw()},()=>{delete data.usage;redraw()}));
});

let timer;
const redraw=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(NODES.every(x=>x in data)){watchTimes();draw()}},100)};
// only the time of each chat row is readable by the admin, never the preview or messages
function watchTimes(){
  const pairs=Object.entries(data.contacts).flatMap(([u,c])=>Object.keys(c).map(p=>[u,p]));
  for(const [g,x] of Object.entries(data.groups))for(const u of Object.keys(x.m||{}))pairs.push([u,g]);
  for(const [u,c] of pairs){
    const k=u+'/'+c; if(k in times)continue; times[k]=0;
    subs.push(onValue(R(`chats/${u}/${c}/time`),s=>{times[k]=s.val()||0;redraw()},()=>{}));
  }
}
// [chat, time] for one user, newest first
const talks=u=>Object.entries(times).filter(([k,t])=>t&&k.startsWith(u+'/')).map(([k,t])=>[k.split('/')[1],t]).sort((a,b)=>b[1]-a[1]);
const talkName=c=>c.startsWith('g_')?'Group: '+(data.groups[c]?.name||'deleted'):nameOf(c);
const avatar=(u,name)=>{const src=data.dp[u];const a=el(src?'img':'span',src?'':(name[0]||'?').toUpperCase(),'av');if(src){a.src=src;a.alt=''}return a};
const uidOf=k=>data.emails[k];
const nameOf=u=>data.users[u]?.name||data.directory[u]?.name||'Unknown';
// "a_b" or a group id, as seen by user u
const chatName=(c,u)=>c?.startsWith('g_')?'Group: '+(data.groups[c]?.name||'deleted'):nameOf(String(c).split('_').find(x=>x!==u));
const rank=k=>{const p=data.presence[uidOf(k)];return p?.online?Infinity:p?.last||0};
function draw(){
  $('panel').hidden=false;
  const open=new Set([...$('list').querySelectorAll('details[open]')].map(d=>d.dataset.k));
  $('list').replaceChildren(...Object.entries(data.allowed).sort(([a],[b])=>rank(b)-rank(a)||a.localeCompare(b)).map(([k,on])=>{
    const u=uidOf(k), email=k.replaceAll(',','.'), d=el('details'), s=el('summary'), dl=el('dl');
    const p=data.presence[u], state=on!==true?'Turned off':!u?'Invited, not signed in yet':p?.online?'Online':'Last seen '+when(p?.last);
    d.dataset.k=k; d.dataset.find=(email+' '+(u?nameOf(u):'')).toLowerCase(); d.open=open.has(k);
    const last=u&&talks(u)[0];
    s.append(avatar(u,u?nameOf(u):email),el('b',u?nameOf(u):email),el('small',state+(last?' · Last chat '+when(last[1])+' ('+talkName(last[0])+')':''))); d.append(s,dl);
    const row=(t,list)=>dl.append(el('dt',t),...(list.length?list:['None']).map(x=>el('dd',x)));
    row('Email',[email]);
    if(u){
      const opened=Math.max(0,...Object.values(data.devices[u]||{}).map(x=>x.t));
      row('Last opened the app',[when(opened)]);
      row('Last conversations',talks(u).map(([c,t])=>talkName(c)+': '+when(t)));
    }
    if(u){
      row('Devices',Object.values(data.devices[u]||{}).sort((a,b)=>b.t-a.t).map(x=>x.n+' (last opened '+when(x.t)+')'));
      row('Connected with',Object.keys(data.contacts[u]||{}).map(nameOf));
      row('Groups',Object.values(data.groups).filter(g=>g.m?.[u]!==undefined).map(g=>g.name+(g.by===u?' (group admin)':'')));
      row('Blocked',Object.keys(data.blocks[u]||{}).map(nameOf));
      row('Friend requests waiting for this user',Object.values(data.requests[u]||{}).map(r=>r.name+' ('+r.email+')'));
      row('Export and PrintScreen history',Object.values(data.exportlog[u]||{}).sort((a,b)=>b.t-a.t).slice(0,50).map(x=>when(x.t)+(x.k?' PrintScreen':' Export')+', chat: '+chatName(x.c,u)));
      row('History deleted',Object.entries(data.cleared[u]||{}).map(([c,t])=>when(t)+', chat: '+chatName(c,u)));
      row('Last password reset',data.users[u]?.since?[when(data.users[u].since)]:[]);
      row('Reset request waiting',data.resets[u]?['Requested']:[]);
    }
    if(u&&k!==mine)d.append(act('Allow password reset now','',()=>confirm('Let '+email+' reset the password without waiting? Their old chats are cleared when they do.')&&set(R('resets/'+u),Date.now()-2*864e5).then(()=>log('Opened reset for '+email)).then(()=>say('Ask '+email+' to open Adda and tap Forgot password.'))));
    if(u){
      const drop=(label,ask,paths,note)=>d.append(act(label,'off',()=>confirm(ask)&&nulls(paths).then(()=>log(note))));
      for(const v of Object.keys(data.contacts[u]||{}))drop('Disconnect '+nameOf(v),'Disconnect '+email+' and '+nameOf(v)+'?',[`contacts/${u}/${v}`,`contacts/${v}/${u}`],'Disconnected '+email+' and '+nameOf(v));
      if(data.dp[u])drop('Remove photo','Remove the photo of '+email+'?',[`dp/${u}`,`directory/${u}/photo`],'Removed photo of '+email);
      if(data.resets[u])drop('Cancel reset request','Cancel the reset request of '+email+'?',[`resets/${u}`],'Cancelled reset of '+email);
      if(data.requests[u])drop('Clear friend requests','Clear requests waiting for '+email+'?',[`requests/${u}`],'Cleared requests of '+email);
    }
    if(k!==mine){
      const till=data.ban[k]>Date.now()?data.ban[k]:0;
      if(till){row('Paused until',[when(till)]);d.append(act('End pause','',()=>set(R('ban/'+k),null).then(()=>log('Unpaused '+email))))}
      else for(const n of [1,7,30])d.append(act('Pause '+n+(n>1?' days':' day'),'',()=>confirm('Pause '+email+'?')&&set(R('ban/'+k),Date.now()+n*864e5).then(()=>log('Paused '+email+' for '+n+'d'))));
      if(u)d.append(act('Sign out all devices','',()=>confirm('Sign out '+email+' everywhere?')&&set(R('signout/'+u),Date.now()).then(()=>log('Signed out '+email))));
      const b=el('button',on===true?'Turn account off':'Turn account on',on===true?'off':'');
      b.onclick=()=>{if(confirm((on===true?'Turn off ':'Turn on ')+email+'?'))set(R('allowed/'+k),on!==true).then(()=>log((on===true?'Turned off ':'Turned on ')+email)).catch(fail)};
      d.append(b,' ',act('Delete user','off',()=>prompt('This deletes their data, one-to-one chats and groups they created, for good. Type '+email+' to confirm.')?.trim().toLowerCase()===email&&deleteUser(k,u).then(()=>{say('Deleted '+email);return log('Deleted '+email)})));
    }
    return d;
  }));
  drawGroups();
  drawExtra();
  filter();
}
const log=a=>set(push(R('adminlog')),{t:Date.now(),by:mine,a});
const FLAGS={maintenance:'Maintenance mode (app shows the 404 page)',readonly:'Read-only (no new messages)',nomedia:'Block photo and voice',noexport:'Block chat export'};
function drawExtra(){
  const ks=Object.keys(data.allowed), ids=ks.map(uidOf), week=Date.now()-6048e5;
  $('stats').replaceChildren(...[['Invited',ks.length],['Never signed in',ids.filter(u=>!u).length],['Online',ids.filter(u=>data.presence[u]?.online).length],['Away 7+ days',ids.filter(u=>u&&!data.presence[u]?.online&&data.presence[u]?.last<week).length]].map(([t,n])=>{const c=el('div');c.append(el('b',String(n)),el('span',t));return c}));
  $('usage').replaceChildren(el('b','Total: '+kb(size(data))),...Object.entries(data).map(([n,v])=>[n,size(v)]).sort((a,b)=>b[1]-a[1]).map(([n,v])=>el('p',n+': '+kb(v))));
  drawByUser();
  $('flags').replaceChildren(...Object.entries(FLAGS).map(([f,t])=>{
    const l=el('label'), c=el('input'); c.type='checkbox'; c.checked=!!data.config[f];
    c.onchange=()=>set(R('config/'+f),c.checked).then(()=>log(t+(c.checked?': on':': off'))).catch(fail);
    l.append(c,t); return l;
  }));
  const list=(id,rows)=>$(id).replaceChildren(...(rows.length?rows:[el('p','None')]));
  list('notes',Object.entries(data.config.notes||{}).sort((a,b)=>b[1].t-a[1].t).map(([i,x])=>{
    const p=el('article'); p.append(el('p',x.text),el('small',when(x.t)+(x.edited?' (edited)':'')),
      act('Edit','',()=>{const t=prompt('Edit announcement',x.text)?.trim().slice(0,1000);return t&&update(R('config/notes/'+i),{text:t,edited:Date.now()}).then(()=>log('Edited announcement'))}),
      act('Delete','off',()=>confirm('Delete this announcement?')&&set(R('config/notes/'+i),null).then(()=>log('Deleted announcement'))));return p}));
  list('reports',Object.entries(data.reports).sort((a,b)=>b[1].t-a[1].t).map(([i,x])=>{
    const p=el('article'); const body=el('details'); body.dataset.k=i; body.open=!!$('reports').querySelector(`details[data-k="${i}"][open]`); body.append(el('summary','Show '+(x.n||1)+' message(s)'),el('p',x.text));
    p.append(el('b',talkName(x.uid)+(x.reason?': '+x.reason:'')),el('p',x.note),body,el('small','Reported by '+nameOf(x.by)+', '+when(x.t)),act('Dismiss','',()=>set(R('reports/'+i),null)));return p}));
  list('shots',Object.entries(data.exportlog).flatMap(([u,o])=>Object.values(o).map(x=>({...x,u}))).sort((a,b)=>b.t-a.t).slice(0,100).map(x=>el('p',when(x.t)+': '+nameOf(x.u)+(x.k?' pressed PrintScreen':' exported')+', chat: '+chatName(x.c,x.u))));
  list('log',Object.values(data.adminlog).sort((a,b)=>b.t-a.t).slice(0,50).map(x=>el('p',when(x.t)+': '+x.a)));
}
const size=v=>new Blob([JSON.stringify(v)]).size;
const kb=n=>n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
// nodes keyed by uid: all of it counts for that user
const OWN=['users','directory','presence','contacts','blocks','requests','resets','cleared','exportlog','exports','vault','push','chats','mutes','hidden','signout','devices','privacy','usage'];
// bytes per user: messages and photo/voice go to the sender; whatever has no single owner is "shared"
function measure(src){
  const by={}, emails=src.emails||{}, bytes=(k,v)=>size(v)+size(k)+2;
  const add=(u,type,n)=>{if(!u)return;(by[u]||={text:0,media:0,dp:0,other:0})[type]+=n};
  for(const [c,list] of Object.entries(src.messages||{}))for(const [id,m] of Object.entries(list))add(m.from,'text',bytes(id,m));
  for(const [c,list] of Object.entries(src.audio||{}))for(const [id,v] of Object.entries(list))add(src.messages?.[c]?.[id]?.from,'media',bytes(id,v));
  for(const [u,v] of Object.entries(src.dp||{}))add(u,'dp',bytes(u,v));
  for(const n of OWN)for(const [u,v] of Object.entries(src[n]||{}))add(u,'other',bytes(u,v));
  for(const [k,u] of Object.entries(emails)){add(u,'other',bytes(k,u));for(const n of ['allowed','ban'])if(src[n]?.[k]!==undefined)add(u,'other',bytes(k,src[n][k]))}
  for(const [id,x] of Object.entries(src.reports||{}))add(x.by,'other',bytes(id,x));
  return {by,total:size(src)};
}
// chat size from the daily counters: text is kept 90 days, photos and voice 45
function estimate(){
  const today=Math.floor(Date.now()/864e5), by={};
  for(const [u,days] of Object.entries(data.usage||{})){
    const x=by[u]={text:0,media:0};
    for(const [d,v] of Object.entries(days)){if(today-d<=90)x.text+=v.t||0;if(today-d<=45)x.media+=v.m||0}
  }
  return by;
}
const FREE=1073741824; // Spark plan storage, 1 GB
function drawQuota(by,total){
  const all=Object.values(by), text=all.reduce((n,x)=>n+x.text,0), media=all.reduce((n,x)=>n+x.media,0);
  const pct=total/FREE*100, m=el('meter'), dl=el('dl');
  m.max=FREE; m.value=total; m.setAttribute('aria-label','Database storage used');
  for(const [t,v,c] of [['Chat messages',text,'text'],['Photos and voice',media,'media'],['Other data',Math.max(0,total-text-media),'other']]){
    const row=el('div','',c); row.append(el('dt',t),el('dd',kb(v))); dl.append(row);
  }
  $('quota').replaceChildren(el('b',kb(total)),el('span',(dump?'used':'used (estimate)')+', '+(pct<0.01?'under 0.01':pct.toFixed(2))+'% of the free 1 GB'),m,dl);
}
function drawByUser(){
  const live=!dump, src=dump||measure(data), by={};
  for(const [u,x] of Object.entries(src.by))by[u]={...x};
  let total=src.total;
  if(live)for(const [u,x] of Object.entries(estimate())){
    const y=by[u]||={text:0,media:0,dp:0,other:0}; y.text+=x.text; y.media+=x.media; total+=x.text+x.media;
  }
  drawQuota(by,total);
  const sum=x=>x?x.text+x.media+x.dp+x.other:0;
  const rows=Object.entries(data.emails||{}).map(([k,u])=>[u,k.replaceAll(',','.'),sum(by[u])]).sort((a,b)=>b[2]-a[2]);
  const shared=Math.max(0,total-rows.reduce((n,r)=>n+r[2],0)), max=Math.max(1,...rows.map(r=>r[2]));
  $('usrc').textContent=dump?'From the export file saved '+when(dump.at)+'.':data.usage?'Chat sizes are estimated from messages sent since version 2.2.1. Deleted messages are still counted.':'Chat estimate unavailable. Publish database.rules.json.';
  $('byuser').replaceChildren(...rows.map(([u,email,n])=>{
    const a=el('article'), x=by[u]||{text:0,media:0,dp:0,other:0}, m=el('meter');
    m.max=max; m.value=n; m.setAttribute('aria-label',nameOf(u)+' uses '+kb(n));
    a.append(avatar(u,nameOf(u)),el('b',kb(n)),el('span',nameOf(u)),el('small',email),m,
      el('small','Messages '+kb(x.text)+', photos and voice '+kb(x.media)+', '+'profile photo '+kb(x.dp)+', other '+kb(x.other)));
    return a;
  }),el('p','Shared (group info, themes, settings, deleted accounts): '+kb(shared)));
}
$('dump').onchange=async e=>{
  const f=e.target.files[0]; dump=null;
  if(f)try{
    const src=JSON.parse(await f.text());
    if(!src?.allowed||!src.emails)throw 0;
    dump={...measure(src),at:f.lastModified}; say('');
  }catch{e.target.value='';say('That is not a full Adda export. Export from the top of the database, not one section.')}
  drawByUser();
};
const go=t=>{for(const s of document.querySelectorAll('[data-tab]'))s.hidden=s.dataset.tab!==t;for(const b of $('tabs').children)b.toggleAttribute('aria-current',b.dataset.go===t)};
for(const b of $('tabs').children)b.onclick=()=>go(b.dataset.go);
go('home');
$('outall').onclick=()=>confirm('Sign out every user except you?')&&Promise.all(Object.entries(data.emails).filter(([k])=>k!==mine).map(([,u])=>set(R('signout/'+u),Date.now()))).then(()=>{say('Signed out everyone');return log('Signed out all users')}).catch(fail);
$('post').onclick=()=>{const t=$('notice').value.trim();if(t)set(push(R('config/notes')),{t:Date.now(),text:t}).then(()=>{$('notice').value='';say('Announcement sent');return log('Sent announcement')}).catch(fail)};
$('backup').onclick=()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='adda-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
const say=t=>$('note').textContent=t;
const act=(label,cls,run)=>{const b=el('button',label,cls);b.onclick=()=>Promise.resolve(run()).catch(fail);return b};
const CHAT=['messages','audio','themes','themepic','typing','delivered','seen'];
// paths of one group: the group, its content, and each member's chat row
const groupPaths=g=>[`groups/${g}`,...CHAT.map(n=>`${n}/${g}`),...Object.keys(data.groups[g].m||{}).map(u=>`chats/${u}/${g}`)];
const memberPaths=(g,u)=>[`groups/${g}/m/${u}`,`groups/${g}/s/${data.groups[g].m[u]}`,`groups/${g}/k/${u}`,`chats/${u}/${g}`];
const nulls=paths=>update(ref(db),Object.fromEntries([...new Set(paths)].map(p=>[p,null])));
// removes the database records; the Google sign-in entry stays in Firebase Authentication
function deleteUser(k,u){
  const p=[`ban/${k}`,`allowed/${k}`,`emails/${k}`];
  if(u){
    for(const n of ['users','directory','presence','contacts','blocks','requests','resets','cleared','exportlog','exports','vault','dp','push','chats','mutes','hidden','signout','devices','privacy','usage'])p.push(`${n}/${u}`);
    for(const v of new Set([...Object.values(data.emails),...Object.keys(data.users)])){
      if(v===u)continue;
      p.push(`contacts/${v}/${u}`,`blocks/${v}/${u}`,`requests/${v}/${u}`,`chats/${v}/${u}`);
      for(const c of [`${u}_${v}`,`${v}_${u}`])p.push(...CHAT.map(n=>`${n}/${c}`));
    }
    const owned=Object.keys(data.groups).filter(g=>data.groups[g].by===u);
    for(const [g,x] of Object.entries(data.groups)){
      if(owned.includes(g))p.push(...groupPaths(g).filter(q=>!q.startsWith(`chats/${u}/`)));
      else if(x.m?.[u]!==undefined)p.push(...memberPaths(g,u).filter(q=>!q.startsWith('chats/')));
    }
  }
  return nulls(p);
}
// rename, remove and delete only: adding a member needs the group key, which the admin does not have
function drawGroups(){
  const box=$('groups'), open=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.k));
  box.replaceChildren(...Object.entries(data.groups).map(([g,x])=>{
    const d=el('details'); d.dataset.k=g; d.open=open.has(g);
    d.append(el('summary',x.name));
    d.append(act('Rename','',()=>{const n=prompt('New group name',x.name)?.trim().slice(0,40);return n&&set(R(`groups/${g}/name`),n)}));
    for(const u of Object.keys(x.m||{})){
      const row=el('p',nameOf(u)+(u===x.by?' (group admin) ':' '));
      if(u!==x.by)row.append(act('Remove','off',()=>confirm('Remove '+nameOf(u)+' from '+x.name+'?')&&nulls(memberPaths(g,u))));
      d.append(row);
    }
    d.append(act('Delete group','off',()=>confirm('Delete '+x.name+' and all its messages?')&&nulls(groupPaths(g))));
    return d;
  }));
}
const filter=()=>{for(const d of $('list').children)d.hidden=!d.dataset.find.includes($('find').value.trim().toLowerCase())};
$('find').oninput=filter;
$('invite').onsubmit=e=>{
  e.preventDefault(); const m=$('mail').value.trim().toLowerCase();
  if(/[#$\[\]\/]/.test(m))return $('note').textContent='That email cannot be used.';
  set(R('allowed/'+key(m)),true).then(()=>{log('Invited '+m);$('mail').value='';$('note').textContent='Invited '+m}).catch(fail);
};
