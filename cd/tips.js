// Press and hold an icon (finger or pen) to see its name. Letting go after a hold does not press the button.
// Mouse and keyboard users get the name from CSS in index.html.
const ICONS='button[data-ic][aria-label]:empty,.ep-tabs:not(.ep-tones) button';
let timer, held=null, shown=null, x=0, y=0;
const hide=()=>{clearTimeout(timer); shown?.classList.remove('tip'); shown=null};
addEventListener('pointerdown',e=>{
  hide(); held=null;
  if(e.pointerType==='mouse')return;
  const b=e.target.closest?.(ICONS); if(!b)return;
  x=e.clientX; y=e.clientY;
  timer=setTimeout(()=>{held=shown=b; b.classList.add('tip')},450);
},true);
// a finger that moves away is scrolling, not holding
addEventListener('pointermove',e=>{if(!held&&Math.hypot(e.clientX-x,e.clientY-y)>10)clearTimeout(timer)},true);
function release(){
  clearTimeout(timer);
  const b=shown, was=held;
  if(b)setTimeout(()=>{if(shown===b)hide()},900); // keep the name readable for a moment
  if(was)setTimeout(()=>{if(held===was)held=null},400); // the click, if any, comes right after release
}
addEventListener('pointerup',release,true);
addEventListener('pointercancel',release,true);
addEventListener('contextmenu',e=>{if(held)e.preventDefault()},true);
addEventListener('click',e=>{
  if(!held||e.target.closest?.(ICONS)!==held)return;
  held=null; e.preventDefault(); e.stopImmediatePropagation();
},true);
