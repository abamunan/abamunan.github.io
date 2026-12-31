// Emoji popup: quick favourites, every emoji with search, and a screen to customise the favourites.
import GROUPS from "./emoji-data.js";

const DEFAULTS='👍 ❤️ 😂 😮 😢 🙏 🫠 🤦 😑 🥲 😐 👌 😓 😒 😎 👉 🥱 🫣 🐱 😶 😅 ☹️ 🙈 😌 😏 🙂 😚 😭 🤌 🥺 💋 🌞 🥹 💔 👀 🐬 😄 🌸 🥰 😘'.split(' ');
const TABS=['😀','👋','🐶','🍔','✈️','⚽','💡','❤️','🏁'];
const TONES=['✋','✋🏻','✋🏼','✋🏽','✋🏾','✋🏿'];
const MAX=64;
const load=(k,d)=>{try{return JSON.parse(localStorage['adda_'+k])??d}catch{return d}};
const save=(k,v)=>{try{localStorage['adda_'+k]=JSON.stringify(v)}catch{}};
const favourites=()=>{const f=load('rx',null);return Array.isArray(f)&&f.length?f:DEFAULTS};
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
const button=(cls,txt,fn,label)=>{const b=el('button',cls,txt);b.type='button';b.onclick=fn;if(label)b.setAttribute('aria-label',label);return b};

// true if this device can draw the emoji in colour as one picture (old phones lack the newest ones)
function canDraw(e){
  const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  if(!c)return true;
  c.canvas.width=c.canvas.height=40; c.font='20px sans-serif'; c.textBaseline='top'; c.fillStyle='#000';
  if(c.measureText(e).width>c.measureText('😀').width*1.5)return false;
  c.fillText(e,0,0);
  const d=c.getImageData(0,0,40,40).data;
  for(let i=0;i<d.length;i+=4)if(d[i+3]&&(d[i]!==d[i+1]||d[i+1]!==d[i+2]))return true;
  return false;
}
let shown;
function supported(){
  if(shown)return shown;
  // one test emoji per new emoji version
  const bad=new Set([[13,'🥲'],[13.1,'😮‍💨'],[14,'🫠'],[15,'🫨'],[15.1,'🙂‍↔️'],[16,'🫩'],[17,'🫪'],[18,'\u{1FAEE}']].filter(([,e])=>!canDraw(e)).map(([v])=>v));
  if(!canDraw('😀'))bad.clear(); // the test itself does not work here, so show everything
  return shown=GROUPS.map(g=>g.filter(x=>!bad.has(x[2])));
}

// accepts exactly one emoji typed from the phone keyboard
export function oneEmoji(text){
  const t=text.trim(); if(!t||!window.Intl?.Segmenter)return null;
  const first=[...new Intl.Segmenter().segment(t)][0].segment;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(first)&&first===t?t:null;
}

// pick(emoji) is called for a tapped emoji; current is the reaction to highlight;
// actions are [label, fn] message buttons; keep leaves the popup open after a tap
export function openEmoji(dialog,{pick,current,actions=[],keep=false}){
  const main=el('div','ep-main'), foot=el('div','ep-foot');
  const close=button('ep-close','Close',()=>dialog.close()); close.dataset.ic='x';
  dialog.replaceChildren(main,foot);
  const choose=e=>{if(!keep)dialog.close();pick(e)};
  const cell=(e,fn)=>{const b=button('ep-e',e,()=>fn(e));if(e===current)b.classList.add('on');return b};

  // message actions show 7 reactions and "+"; the composer and "+" show them all
  function quick(more=keep){
    const fav=favourites(), seven=fav.slice(0,7); if(current&&!seven.includes(current))seven[seven.length-1]=current;
    const list=more?fav:seven, grid=el('div','ep-grid');
    grid.append(...(current&&!list.includes(current)?[current,...list]:list).map(e=>cell(e,choose)));
    const tools=el('div','ep-tools');
    for(const [t,ic,edit] of [['All emoji','plus',false],['Customise','edit',true]]){const b=button('',t,()=>all(edit)); b.dataset.ic=ic; tools.append(b)}
    if(!more){const b=button('ep-e','',()=>{quick(true)},'More reactions'); b.dataset.ic='plus'; grid.append(b)}
    const head=el('b','sr',keep?'Emoji':'Message'); head.tabIndex=-1; head.autofocus=true;
    main.replaceChildren(head,grid,...(more?[tools]:[]));
    const row=el('div','ep-actions');
    row.append(...actions.map(([label,fn])=>button('',label,()=>{dialog.close();fn()})));
    foot.replaceChildren(...(actions.length?[row]:[]),close);
    if(dialog.open)head.focus();
    main.scrollTop=0;
  }

  function all(editing){
    let tab=0, tone=load('tone',0);
    const mine=el('div','ep-grid ep-mine'), note=el('small','ep-note'); note.setAttribute('role','status');
    const search=el('input'); search.type='search'; search.placeholder='Search, or type an emoji'; search.setAttribute('aria-label','Search emoji');
    const tabs=el('div','ep-tabs'), tones=el('div','ep-tabs ep-tones'), grid=el('div','ep-grid');
    let slot=0; // which of the 7 quick reactions is being replaced

    const tap=e=>{
      if(!editing)return choose(e);
      const list=[...favourites()], old=list[slot], at=list.indexOf(e);
      if(at>=0)list[at]=old; list[slot]=e;
      save('rx',list); note.textContent=old+' changed to '+e; slot=(slot+1)%7; drawMine();
    };
    function drawMine(){
      mine.replaceChildren(...favourites().slice(0,7).map((e,i)=>{
        const b=button('ep-e',e,()=>{slot=i;drawMine()},'Change '+e);
        b.setAttribute('aria-pressed',i===slot); if(i===slot)b.classList.add('on'); return b;
      }));
    }
    function drawGrid(){
      const q=search.value.trim().toLowerCase(), data=supported();
      const items=q?data.flat().filter(x=>x[1].includes(q)||x[0]===q):data[tab];
      grid.replaceChildren(...items.map(x=>cell(tone&&x[3]?x[3][tone-1]:x[0],tap)));
      if(!items.length)grid.append(el('small','ep-note','No emoji found'));
      [...tabs.children].forEach((b,i)=>b.classList.toggle('on',!q&&i===tab));
      [...tones.children].forEach((b,i)=>b.classList.toggle('on',i===tone));
    }
    tabs.append(...TABS.map((t,i)=>button('',t,()=>{tab=i;search.value='';drawGrid();main.scrollTop=0},
      ['Smileys','People','Animals and nature','Food','Travel','Activities','Objects','Symbols','Flags'][i])));
    tones.append(...TONES.map((t,i)=>button('',t,()=>{tone=i;save('tone',i);drawGrid()},'Skin tone '+i)));
    search.oninput=()=>{const e=oneEmoji(search.value);if(e){search.value='';tap(e)}drawGrid()};

    const head=el('div','ep-head');
    head.append(button('',editing?'‹ Done':'‹ Back',()=>quick(true)));
    if(editing)head.append(el('b','','Quick reactions'),button('','Reset',()=>{save('rx',null);slot=0;drawMine();note.textContent='Default list restored'}));
    main.replaceChildren(head,...(editing?[el('small','ep-note','Pick one of these 7, then tap its replacement below.'),mine,note]:[]),search,tabs,tones,grid);
    foot.replaceChildren(close);
    if(editing)drawMine();
    drawGrid(); main.scrollTop=0;
  }

  quick();
  if(!dialog.open)dialog.showModal();
}
