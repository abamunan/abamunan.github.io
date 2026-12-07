'use strict';
/* ===== Dictation, Cloze, Shadowing, Radar, Freeze ===== */
const vq = v => {
  const q = ($('vs').value || '').toLowerCase();
  return !q || [v.w, v.m, v.x, v.bn].join(' ').toLowerCase().includes(q);
};
const mq = v => {
  const q = ($('mqs').value || '').toLowerCase();
  return !q || [v.a, v.b, v.r].join(' ').toLowerCase().includes(q);
};

$('vs').oninput = () => extras();
$('mqs').oninput = () => extras();

function pool() {
  const o = [];
  const add = t => {
    t = (t || '').trim();
    const n = W(t);
    if (n >= 4 && n <= 30 && !o.includes(t)) o.push(t);
  };
  (S.mist || []).forEach(m => add(m.b));
  (S.vocab || []).forEach(v => add(v.x));
  Object.keys(S.days).sort().slice(-5).forEach(d => {
    ((S.days[d].text || '').match(/[^.!?\n]+[.!?]?/g) || []).forEach(add);
  });
  return o;
}

const pick = (a, not) => {
  if (!a.length) return '';
  let t;
  for (let i = 0; i < 6; i++) {
    t = a[Math.floor(Math.random() * a.length)];
    if (t !== not) break;
  }
  return t;
};

// Dictation
let DS = '';
function dDraw() {
  $('dc').innerHTML = DS ? `
    <button type="button" class="ghost" data-sd="1">▶ Play Sentence</button>
    <button type="button" class="ghost" id="dn">Next Sentence</button>
    <textarea id="dIn" rows="2" placeholder="Type what you hear here..." style="margin-top: 10px"></textarea>
    <div class="flex" style="margin-top: 8px"><button id="dck">Check Accuracy</button></div>
    <div id="dOut" style="margin-top: 10px"></div>
  ` : '<div class="note">Add vocabulary example sentences or mistakes first to practice dictation.</div><button class="ghost" id="dn" style="margin-top: 8px">Try Again</button>';
}

function dDiff(a, b) {
  const A = a.split(/\s+/).filter(Boolean);
  const ta = A.map(x => (x.toLowerCase().match(/[a-z0-9']+/g) || [''])[0]);
  const tb = tk(b);
  const n = ta.length, m = tb.length;
  const L = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = ta[i] === tb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const ok = Array(n).fill(false);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (ta[i] === tb[j]) { ok[i] = true; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return {
    pct: n ? Math.round((ok.filter(Boolean).length / n) * 100) : 0,
    html: A.map((w, k) => ok[k] ? `<span style="color: var(--ac); font-weight: 600">${esc(w)}</span>` : `<span style="color: var(--err); text-decoration: underline">${esc(w)}</span>`).join(' ')
  };
}

$('dc').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.sd) say(DS, b);
  else if (b.id === 'dn') { DS = pick(pool(), DS); dDraw(); }
  else if (b.id === 'dck') {
    const r = dDiff(DS, $('dIn').value);
    $('dOut').innerHTML = `<b>Accuracy: ${r.pct}% Match</b><div style="margin-top: 6px; font-size: 16px; line-height: 1.6">${r.html}</div>`;
  }
};

// Cloze Test
let CZ = null;
function cNew() {
  const vs = (S.vocab || []).filter(v => v.w && v.x && new RegExp(escRe(v.w), 'i').test(v.x));
  if (!vs.length) { CZ = null; return cDraw(); }
  const p = vs.length > 1 && CZ ? vs.filter(v => v.w.toLowerCase() !== CZ.w.toLowerCase()) : vs;
  const v = p[Math.floor(Math.random() * p.length)];
  const oth = (S.vocab || []).map(x => x.w).filter(w => w && w.toLowerCase() !== v.w.toLowerCase());
  const o = [v.w];
  while (o.length < 4 && oth.length) {
    const k = oth.splice(Math.floor(Math.random() * oth.length), 1)[0];
    if (!o.includes(k)) o.push(k);
  }
  o.sort(() => Math.random() - 0.5);
  CZ = { w: v.w, x: v.x, bn: v.bn || '', q: v.x.replace(new RegExp(escRe(v.w), 'i'), '_____'), o };
  cDraw();
}

function cDraw() {
  $('cc').innerHTML = CZ ? `
    <div class="fc" style="font-size: 16px; line-height: 1.6">${esc(CZ.q)}</div>
    ${CZ.bn ? `<div class="note" style="margin-top: 6px">Bangla Hint: ${esc(CZ.bn)}</div>` : ''}
    <div class="flex" style="margin-top: 12px">
      ${CZ.o.map((x, i) => `<button type="button" class="ghost" data-co="${i}">${esc(x)}</button>`).join('')}
    </div>
    <div class="row" style="margin-top: 12px">
      <input type="text" id="cin" placeholder="...or type the missing word">
      <button id="cck">Check</button>
    </div>
    <div id="cres" style="margin-top: 10px; font-weight: 600"></div>
    <button type="button" class="ghost sm" id="cn" style="margin-top: 8px">Next Question</button>
  ` : '<div class="note">Add vocabulary words whose example sentence contains the word to play.</div><button class="ghost" id="cn" style="margin-top: 8px">Try Again</button>';
}

function cAns(a) {
  if (!CZ) return;
  const ok = a.trim().toLowerCase() === CZ.w.toLowerCase();
  $('cres').innerHTML = ok ? `✅ Correct! Full sentence: <i>“${esc(CZ.x)}”</i>` : '❌ Not quite. Try again or tap Next Question.';
}

$('cc').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'cn') cNew();
  else if (b.dataset.co !== undefined && CZ) cAns(CZ.o[+b.dataset.co]);
  else if (b.id === 'cck') cAns($('cin').value);
};

// Shadowing
let SS = '', SU = '', SHr = null, SHs = null;
function shDraw() {
  $('sh').innerHTML = SS ? `
    <div class="fc" style="font-size: 16px; line-height: 1.6">${esc(SS)}</div>
    <div class="cmp" style="margin-top: 12px">
      <div>
        <div class="note">Native Model Audio</div>
        <button type="button" class="ghost" data-ss="1" style="margin-top: 6px">🔊 Listen Model</button>
      </div>
      <div>
        <div class="note">Your Voice Imitation</div>
        <button id="sr" style="margin-top: 6px">● Record</button>
        ${SU ? `<audio controls src="${SU}" style="width: 100%; margin-top: 8px"></audio>` : ''}
      </div>
    </div>
    <div class="note" id="sm" style="margin-top: 8px">Recordings stay in memory only.</div>
    <button type="button" class="ghost sm" id="sn" style="margin-top: 8px">New Sentence</button>
  ` : '<div class="note">Add vocabulary examples or mistakes first to practice shadowing.</div><button class="ghost" id="sn" style="margin-top: 8px">Try Again</button>';
}

$('sh').onclick = async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'sn') { SS = pick(pool(), SS); SU = ''; return shDraw(); }
  if (b.dataset.ss) return say(SS, b);
  if (b.id === 'sr') {
    const m = $('sm');
    if (SHr && SHr.state === 'recording') { SHr.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      m.textContent = 'Audio recording not supported.';
      return;
    }
    try {
      SHs = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (er) {
      m.textContent = 'Microphone access blocked. Please allow permissions.';
      return;
    }
    const ch = [];
    SHr = new MediaRecorder(SHs);
    SHr.ondataavailable = v => { if (v.data && v.data.size) ch.push(v.data); };
    SHr.onstop = () => {
      SHs.getTracks().forEach(t => t.stop());
      if (SU) URL.revokeObjectURL(SU);
      SU = URL.createObjectURL(new Blob(ch, { type: SHr.mimeType || 'audio/webm' }));
      shDraw();
    };
    SHr.start();
    b.textContent = '⏹ Stop';
    m.textContent = 'Recording your imitation...';
  }
};

// Streak Freeze
function fzUI() {
  const mo = cur.slice(0, 7);
  const used = Object.keys(S.freeze || {}).find(d => d.slice(0, 7) === mo);
  const fr = FZ(cur);
  $('fz').innerHTML = `
    <div class="note">One freeze allowed per calendar month to protect your streak on busy or sick days. Selected Day: <b>${cur}</b>. ${used ? `Used this month on ${used}.` : 'Available for use this month.'}</div>
    <div class="flex" style="margin-top: 10px">
      ${fr ? '<button class="ghost sm" id="fzx">Remove Freeze</button>' : (!used ? '<button class="sm" id="fzo">Freeze This Day</button>' : '')}
    </div>
    <div class="note" id="fzm" style="margin-top: 6px"></div>
  `;
}

$('fz').onclick = e => {
  const id = e.target.id;
  if (id === 'fzo') {
    if (cur > today || cur < S.start || done(S.days[cur])) {
      $('fzm').textContent = 'You can only freeze today or an incomplete past day.';
      return;
    }
    S.freeze = S.freeze || {};
    S.freeze[cur] = 1;
    persist();
    render();
  } else if (id === 'fzx') {
    delete S.freeze[cur];
    persist();
    render();
  }
};

// 5-Skill Radar SVG
function rdUI() {
  const mk = m => {
    const ds = Object.keys(S.days).filter(d => d.slice(0, 7) === m);
    const o = {};
    DIM.forEach(k => o[k] = mean(ds.map(d => (S.days[d].sc || {})[k]).filter(x => x > 0)) || 0);
    return o;
  };
  const t = today.slice(0, 7);
  const pv = iso(new Date(+today.slice(0, 4), +today.slice(5, 7) - 2, 1)).slice(0, 7);
  const a = mk(t), b = mk(pv);
  const pt = (o, k, i, z = 1) => {
    const an = (-90 + 72 * i) * Math.PI / 180;
    const r = ((o[k] || 0) / 100) * 110 * z;
    return (150 + r * Math.cos(an)).toFixed(1) + ',' + (150 + r * Math.sin(an)).toFixed(1);
  };
  const poly = o => DIM.map((k, i) => pt(o, k, i)).join(' ');

  let g = '';
  [25, 50, 75, 100].forEach(l => {
    g += `<polygon points="${DIM.map((k, i) => pt({ [k]: l }, k, i)).join(' ')}" fill="none" stroke="var(--line)" stroke-width="1"/>`;
  });
  g += DIM.map((k, i) => {
    const q = pt({ [k]: 100 }, k, i, 1.25).split(',');
    return `<text x="${q[0]}" y="${q[1]}" font-size="11.5" font-weight="600" text-anchor="middle" fill="currentColor">${k}</text>`;
  }).join('');

  $('rd').innerHTML = `
    <svg viewBox="-20 0 340 300" style="height: auto; max-width: 320px; margin: 0 auto; display: block">
      ${g}
      <polygon points="${poly(b)}" fill="none" stroke="var(--mut)" stroke-dasharray="4 3" stroke-width="2"/>
      <polygon points="${poly(a)}" fill="var(--ac)" fill-opacity=".25" stroke="var(--ac)" stroke-width="2.5"/>
    </svg>
    <div class="note" style="text-align: center; margin-top: 6px">Solid green: Current Month (${t}) · Dashed: Previous Month (${pv})</div>
  `;
}

// Writing Lexical Analytics
const STOP = new Set('the and but for with are was were been this that you she they your his her our their from not just very really like then than there here what which who when how about into out will would can could have has had does did'.split(' '));
const FILL = ['very', 'really', 'just', 'actually', 'basically', 'literally', 'like', 'stuff', 'things', 'thing', 'maybe'];

function wsUI() {
  const t = tk($('text').value + ' ' + $('talk').value);
  const c = {}, f = {};
  t.forEach(w => {
    if (w.length > 3 && !STOP.has(w)) c[w] = (c[w] || 0) + 1;
    if (FILL.includes(w)) f[w] = (f[w] || 0) + 1;
  });
  const rp = Object.keys(c).filter(w => c[w] >= 3).sort((a, b) => c[b] - c[a]).slice(0, 6);
  const fl = Object.keys(f).sort((a, b) => f[b] - f[a]);
  $('ws').innerHTML = t.length ? `
    <div class="note"><b>Writing Stats:</b> ${t.length} total words · ${new Set(t).size} unique lexical items</div>
    <div class="note"><b>Frequent Words (3+ times):</b> ${rp.length ? rp.map(w => esc(w) + ' ×' + c[w]).join(', ') : 'None'}</div>
    <div class="note"><b>Filler Words Alert:</b> ${fl.length ? fl.map(w => esc(w) + ' ×' + f[w]).join(', ') : 'None detected'}</div>
  ` : '';
}
