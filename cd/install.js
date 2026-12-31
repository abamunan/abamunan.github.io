// The browser's install event can fire early, so this file loads before the app.
let installPrompt=null;
const hideInstall=()=>document.documentElement.classList.add('installed');
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)hideInstall();
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
addEventListener('appinstalled',hideInstall);
addEventListener('click',async e=>{
  if(!e.target.closest('.install'))return;
  if(installPrompt){const p=installPrompt; installPrompt=null; p.prompt(); return}
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const d=document.createElement('dialog'), t=document.createElement('p'), x=document.createElement('button');
  t.textContent=ios?'Open this page in Safari, tap Share, then tap "Add to Home Screen".':'Open the browser menu (three dots), then choose "Install app" or "Add to Home screen". If it is already installed, open Adda from your home screen.';
  x.textContent='Close'; x.type='button'; x.onclick=()=>d.close(); d.onclose=()=>d.remove(); d.style.padding='20px';
  d.append(t,x); document.body.append(d); d.showModal();
});
