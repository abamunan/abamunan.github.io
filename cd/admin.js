// Owner's page: invited users, connections and activity. It never reads message content.
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getDatabase,ref,set,update,push,onValue} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import firebaseConfig from "./firebase-config.js";

const app=initializeApp(firebaseConfig,'adda-admin'), auth=getAuth(app), db=getDatabase(app);
const $=i=>document.getElementById(i), R=p=>ref(db,p), key=e=>e.trim().toLowerCase().replaceAll('.',',');
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e};
const NODES=['allowed','emails','users','directory','contacts','blocks','groups','presence','requests','resets','cleared','exportlog','ban','config','reports','adminlog','devices'];
let data={}, subs=[], mine='';
const when=t=>t?new Date(t).toLocaleString([], {day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'never';
const fail=()=>$('note').textContent='Not allowed or offline. Add admins/'+mine+' = true in Firebase and publish database.rules.json.';

$('signin').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(()=>$('note').textContent='Sign-in failed.');
$('signout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,user=>{
  subs.forEach(f=>f()); subs=[]; data={}; $('list').replaceChildren(); $('note').textContent='';
  $('signin').hidden=!!user; $('panel').hidden=true;
  if(!user)return;
  mine=key(user.email);
  for(const n of NODES)subs.push(onValue(R(n),s=>{data[n]=s.val()||{};if(NODES.every(x=>x in data))draw()},fail));
});

const uidOf=k=>data.emails[k];
const nameOf=u=>data.users[u]?.name||data.directory[u]?.name||'Unknown';
// "a_b" or a group id, as seen by user u
const chatName=(c,u)=>c?.startsWith('g_')?'Group: '+(data.groups[c]?.name||'deleted'):nameOf(String(c).split('_').find(x=>x!==u));
function draw(){
  $('panel').hidden=false;
  const open=new Set([...$('list').querySelectorAll('details[open]')].map(d=>d.dataset.k));
  $('list').replaceChildren(...Object.entries(data.allowed).sort().map(([k,on])=>{
    const u=uidOf(k), email=k.replaceAll(',','.'), d=el('details'), s=el('summary'), dl=el('dl');
    const p=data.presence[u], state=on!==true?'Turned off':!u?'Invited, not signed in yet':p?.online?'Online':'Last seen '+when(p?.last);
    d.dataset.k=k; d.dataset.find=(email+' '+(u?nameOf(u):'')).toLowerCase(); d.open=open.has(k);
    s.append(el('b',u?nameOf(u):email),' ',el('small',state)); d.append(s,dl);
    const row=(t,list)=>dl.append(el('dt',t),...(list.length?list:['None']).map(x=>el('dd',x)));
    row('Email',[email]);
    if(u){
      row('Devices',Object.values(data.devices[u]||{}).sort((a,b)=>b.t-a.t).map(x=>x.n+' (last opened '+when(x.t)+')'));
      row('Connected with',Object.keys(data.contacts[u]||{}).map(nameOf));
      row('Groups',Object.values(data.groups).filter(g=>g.m?.[u]!==undefined).map(g=>g.name+(g.by===u?' (group admin)':'')));
      row('Blocked',Object.keys(data.blocks[u]||{}).map(nameOf));
      row('Friend requests waiting for this user',Object.values(data.requests[u]||{}).map(r=>r.name+' ('+r.email+')'));
      row('Export history',Object.values(data.exportlog[u]||{}).sort((a,b)=>b.t-a.t).slice(0,50).map(x=>when(x.t)+', chat: '+chatName(x.c,u)));
      row('History deleted',Object.entries(data.cleared[u]||{}).map(([c,t])=>when(t)+', chat: '+chatName(c,u)));
      row('Last password reset',data.users[u]?.since?[when(data.users[u].since)]:[]);
      row('Reset request waiting',data.resets[u]?['Requested']:[]);
    }
    if(u&&k!==mine)d.append(act('Allow password reset now','',()=>confirm('Let '+email+' reset the password without waiting? Their old chats are cleared when they do.')&&set(R('resets/'+u),Date.now()-2*864e5).then(()=>log('Opened reset for '+email)).then(()=>say('Ask '+email+' to open Adda and tap Forgot password.'))));
    if(k!==mine){
      const till=data.ban[k]>Date.now()?data.ban[k]:0;
      if(till){row('Paused until',[when(till)]);d.append(act('End pause','',()=>set(R('ban/'+k),null).then(()=>log('Unpaused '+email))))}
      else for(const n of [1,7])d.append(act('Pause '+n+(n>1?' days':' day'),'',()=>confirm('Pause '+email+'?')&&set(R('ban/'+k),Date.now()+n*864e5).then(()=>log('Paused '+email+' for '+n+'d'))));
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
  if(document.activeElement!==$('notice'))$('notice').value=data.config.notice||'';
  $('flags').replaceChildren(...Object.entries(FLAGS).map(([f,t])=>{
    const l=el('label'), c=el('input'); c.type='checkbox'; c.checked=!!data.config[f];
    c.onchange=()=>set(R('config/'+f),c.checked).then(()=>log(t+(c.checked?': on':': off'))).catch(fail);
    l.append(c,t); return l;
  }));
  const list=(id,rows)=>$(id).replaceChildren(...(rows.length?rows:[el('p','None')]));
  list('reports',Object.entries(data.reports).sort((a,b)=>b[1].t-a[1].t).map(([i,x])=>{
    const p=el('article'); p.append(el('b',nameOf(x.uid)),el('p',x.text),el('small','Reported by '+nameOf(x.by)+', '+when(x.t)),act('Dismiss','',()=>set(R('reports/'+i),null)));return p}));
  list('log',Object.values(data.adminlog).sort((a,b)=>b.t-a.t).slice(0,50).map(x=>el('p',when(x.t)+': '+x.a)));
}
$('post').onclick=()=>set(R('config/notice'),$('notice').value.trim()||null).then(()=>{say('Announcement updated');return log('Updated announcement')}).catch(fail);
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
    for(const n of ['users','directory','presence','contacts','blocks','requests','resets','cleared','exportlog','exports','vault','dp','push','chats','mutes','hidden','signout','devices'])p.push(`${n}/${u}`);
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
