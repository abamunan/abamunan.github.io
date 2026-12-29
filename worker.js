// Cloudflare Worker: sends an empty Web Push, so no name or message text ever passes through it.
// Variables: DB_URL, ORIGIN, VAPID_PUBLIC. Secret: VAPID_JWK.
const b64u=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const enc=o=>b64u(new TextEncoder().encode(JSON.stringify(o)));
const HOSTS=/(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
async function auth(env,endpoint,key){
  const data=enc({typ:'JWT',alg:'ES256'})+'.'+enc({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:env.ORIGIN});
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(data));
  return `vapid t=${data}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}
export default {
  async fetch(req,env){
    const head={'Access-Control-Allow-Origin':env.ORIGIN,'Access-Control-Allow-Headers':'Content-Type'};
    const reply=status=>new Response(null,{status,headers:head});
    if(req.method==='OPTIONS')return reply(204);
    if(req.method!=='POST'||req.headers.get('Origin')!==env.ORIGIN)return reply(403);
    let to,token;
    try{({to,token}=await req.json())}catch{return reply(400)}
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(to)||typeof token!=='string')return reply(400);
    // Read with the sender's own login: database rules allow it only for an accepted, unblocked contact.
    const r=await fetch(`${env.DB_URL}/push/${to}.json?auth=${encodeURIComponent(token)}`);
    if(!r.ok)return reply(403);
    const list=Object.values(await r.json()||{}).slice(0,10);
    if(!list.length)return reply(204);
    const key=await crypto.subtle.importKey('jwk',JSON.parse(env.VAPID_JWK),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
    await Promise.allSettled(list.map(async url=>{
      const u=new URL(url);
      if(u.protocol!=='https:'||!HOSTS.test(u.hostname))return;
      await fetch(url,{method:'POST',headers:{Authorization:await auth(env,url,key),TTL:'2419200',Urgency:'high',Topic:'adda'}});
    }));
    return reply(204);
  }
};
