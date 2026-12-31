// End-to-end encryption: ECDH P-256 + HKDF + AES-GCM. The private key never leaves the device.
const S=crypto.subtle, te=new TextEncoder(), td=new TextDecoder(), EC={name:'ECDH',namedCurve:'P-256'};
const b64=b=>{const u=new Uint8Array(b);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const idb=(mode,fn)=>new Promise((res,rej)=>{
  const o=indexedDB.open('adda_keys',1);
  o.onupgradeneeded=()=>o.result.createObjectStore('k');
  o.onerror=()=>rej(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('k',mode),q=fn(t.objectStore('k'));t.oncomplete=()=>res(q.result);t.onerror=()=>rej(t.error)};
});
export const loadKeys=uid=>idb('readonly',s=>s.get(uid));
export const saveKeys=(uid,rec)=>idb('readwrite',s=>s.put(rec,uid));
export const dropKeys=uid=>idb('readwrite',s=>s.delete(uid));
// the same locked key as text, so it can be kept in the database for other devices
export const pack=r=>({pub:r.pub,salt:b64(r.salt),iv:b64(r.iv),box:b64(r.box)});
export const unpack=v=>({pub:v.pub,salt:un(v.salt),iv:un(v.iv),box:un(v.box)});
// The private key is stored encrypted with the Adda password; the password is never saved or sent.
// With app lock off, this device also keeps a non-exportable copy of the unlocked key (IndexedDB 'open_{uid}').
const lockKey=async(pass,salt)=>S.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
  await S.importKey('raw',te.encode(pass),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
export async function unlock(rec,pass){ // throws on a wrong password
  const raw=await S.decrypt({name:'AES-GCM',iv:rec.iv},await lockKey(pass,rec.salt),rec.box);
  return {pub:rec.pub,priv:await S.importKey('pkcs8',raw,EC,false,['deriveBits'])};
}
// re-locks the same private key with a new password; throws on a wrong old one
export async function relock(rec,old,pass){
  const raw=await S.decrypt({name:'AES-GCM',iv:rec.iv},await lockKey(old,rec.salt),rec.box);
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  return {pub:rec.pub,salt,iv,box:await S.encrypt({name:'AES-GCM',iv},await lockKey(pass,salt),raw)};
}
export async function newKeys(uid,pass){
  const p=await S.generateKey(EC,true,['deriveBits']);
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const box=await S.encrypt({name:'AES-GCM',iv},await lockKey(pass,salt),await S.exportKey('pkcs8',p.privateKey));
  const rec={pub:b64(await S.exportKey('raw',p.publicKey)),salt,iv,box};
  await idb('readwrite',s=>s.put(rec,uid)); return unlock(rec,pass);
}
export async function chatKey(priv,pub,chat){
  const their=await S.importKey('raw',un(pub),EC,false,[]);
  const bits=await S.deriveBits({name:'ECDH',public:their},priv,256);
  const base=await S.importKey('raw',bits,'HKDF',false,['deriveKey']);
  return S.deriveKey({name:'HKDF',hash:'SHA-256',salt:te.encode(chat),info:te.encode('adda-v1')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
// aad binds a ciphertext to its chat, sender and message, so it cannot be moved or re-attributed
export async function enc(key,text,aad){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const c=new Uint8Array(await S.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad)},key,te.encode(text)));
  const out=new Uint8Array(12+c.length); out.set(iv); out.set(c,12); return b64(out);
}
export async function dec(key,data,aad,fail='Cannot decrypt'){
  if(!data)return '';
  try{const u=un(data);return td.decode(await S.decrypt({name:'AES-GCM',iv:u.subarray(0,12),additionalData:te.encode(aad)},key,u.subarray(12)))}catch{return fail}
}
export async function safetyCode(a,b){
  const h=new Uint8Array(await S.digest('SHA-256',te.encode([a,b].sort().join('|'))));
  return Array.from({length:6},(_,i)=>String(h[i*2]<<8|h[i*2+1]).padStart(5,'0')).join(' ');
}
