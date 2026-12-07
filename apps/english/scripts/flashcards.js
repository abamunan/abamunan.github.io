'use strict';
/* ===== Spaced Repetition Leitner Box Quiz ===== */
const INT = [1, 2, 4, 8, 16];
const iKey = i => i.t + ':' + (i.t === 'm' ? i.a + '|' + i.b : i.w.toLowerCase());

function allItems() {
  const o = [];
  (S.mist || []).forEach(m => { if (m.a && m.b) o.push({ t: 'm', a: m.a, b: m.b, r: m.r || '' }); });
  (S.vocab || []).forEach(v => { if (v.w) o.push({ t: 'v', w: v.w, m: v.m || '', x: v.x || '', bn: v.bn || '' }); });
  return o;
}

function dueList() {
  S.cards = S.cards || {};
  return allItems().filter(i => {
    const c = S.cards[iKey(i)];
    return !c || c.due <= today;
  });
}

let Q = null;
function dueUI() {
  $('dueTxt').textContent = 'Due for Review Today: ' + dueList().length;
  qIdle();
  mrShow();
  tgtUI();
  tsetUI();
  msUI();
  recUI();
  fzUI();
  rdUI();
  wsUI();
}

function qIdle() {
  if (Q) return;
  const n = dueList().length;
  $('qz').innerHTML = n ? `
    <div>You have <b>${n}</b> flashcard${n > 1 ? 's' : ''} due today for review.</div>
    <button id="qgo" style="margin-top: 10px">Start Daily Quiz</button>
  ` : '<div class="note">No cards due today. Great job! Add new vocabulary or mistakes to review tomorrow.</div>';

  if (n) {
    $('qgo').onclick = () => {
      Q = { q: dueList().slice(0, 10), i: 0, ok: 0, show: false, typed: '' };
      qDraw();
    };
  }
}

function qDraw() {
  const c = Q.q[Q.i];
  if (!c) return qEnd();
  let h = `<div class="note">Card ${Q.i + 1} of ${Q.q.length}</div><div class="fc">`;
  if (c.t === 'v') {
    h += `<div style="font-size: 22px; font-weight: 700; color: var(--ink)">${esc(c.w)}</div>` +
      (Q.show ? `
        <div style="margin-top: 8px; font-size: 16px">${esc(c.m)}${c.bn ? ' · ' + esc(c.bn) : ''}</div>
        ${c.x ? `<div style="margin-top: 4px"><i>“${esc(c.x)}”</i></div>` : ''}
        <button type="button" class="ghost sm" data-sq="1" style="margin-top: 8px">🔊 Pronounce</button>
      ` : '<div class="note" style="margin-top: 8px">Recall the meaning in English and your mother tongue, then flip.</div>');
  } else {
    h += `<div class="note">Correct this mistake:</div>
      <div style="color: var(--err); font-size: 16px; margin: 4px 0">❌ ${esc(c.a)}</div>
      <input type="text" id="qin" placeholder="Type the corrected sentence here..." style="margin-top: 6px">` +
      (Q.show ? `
        <div style="color: var(--ac); font-weight: 600; font-size: 16px; margin-top: 8px">✅ ${esc(c.b)}</div>
        ${c.r ? `<div class="note" style="margin-top: 4px">Rule: ${esc(c.r)}</div>` : ''}
        <button type="button" class="ghost sm" data-sq="1" style="margin-top: 8px">🔊 Listen</button>
      ` : '');
  }

  h += `</div>
    <div class="flex" style="margin-top: 12px">
      ${Q.show ? '<button id="qy">I Knew It</button><button class="ghost" id="qn">Missed It</button>' : '<button id="qs">Show Answer</button>'}
    </div>`;

  $('qz').innerHTML = h;
  const qi = $('qin');
  if (qi) {
    qi.value = Q.typed;
    qi.oninput = () => Q.typed = qi.value;
  }

  if (Q.show) {
    $('qy').onclick = () => qMark(true);
    $('qn').onclick = () => qMark(false);
  } else {
    $('qs').onclick = () => { Q.show = true; qDraw(); };
  }
}

function qMark(ok) {
  const c = Q.q[Q.i];
  const k = iKey(c);
  const pv = S.cards[k] ? S.cards[k].box : 1;
  const box = ok ? Math.min(5, pv + 1) : 1;
  S.cards[k] = { box, due: addDays(today, INT[box - 1]) };
  if (ok) Q.ok++;
  Q.i++;
  Q.show = false;
  Q.typed = '';
  persist();
  $('dueTxt').textContent = 'Due for Review Today: ' + dueList().length;
  qDraw();
}

function qEnd() {
  const n = Q.q.length;
  const tm = addDays(today, 1);
  const t = allItems().filter(i => {
    const c = S.cards[iKey(i)];
    return !c || c.due <= tm;
  }).length;
  $('qz').innerHTML = `
    <div style="font-size: 22px; font-weight: 700; color: var(--ac)">${Math.round((Q.ok / n) * 100)}% Correct!</div>
    <div class="note" style="margin: 6px 0">${Q.ok} of ${n} cards known · Cards due tomorrow: ${t}</div>
    <button id="qd" style="margin-top: 10px">Done</button>
  `;
  $('qd').onclick = () => { Q = null; dueUI(); };
}

/* ===== Text-To-Speech (Web Speech API) ===== */
const SY = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
let vcs = [], sayId = 0, sayBtn = null;

function fillV() {
  if (!SY) return;
  vcs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  $('vsel').innerHTML = vcs.length ? vcs.map((v, i) => `<option value="${i}">${esc(v.name)} (${esc(v.lang)})</option>`).join('') : '<option value="">Default English Voice</option>';
  const k = vcs.findIndex(v => v.voiceURI === S.voice);
  if (k >= 0) $('vsel').value = k;
}

if (SY) {
  fillV();
  speechSynthesis.onvoiceschanged = fillV;
  $('rsel').value = String(S.rate || 1);
  $('vsel').onchange = () => {
    const v = vcs[+$('vsel').value];
    S.voice = v ? v.voiceURI : '';
    persist();
  };
  $('rsel').onchange = () => {
    S.rate = +$('rsel').value;
    persist();
  };
} else {
  $('vsel').disabled = $('rsel').disabled = $('sstop').disabled = true;
  $('sayMsg').textContent = 'Speech synthesis is not supported in this browser.';
}

function say(t, b) {
  if (!SY) {
    $('sayMsg').textContent = 'Speech synthesis is not supported in this browser.';
    return;
  }
  if (speechSynthesis.speaking && sayBtn === b) {
    speechSynthesis.cancel();
    sayId++;
    $('sayMsg').textContent = 'Stopped.';
    return;
  }
  t = (t || '').trim();
  if (!t) {
    $('sayMsg').textContent = 'Nothing to read yet. Write something first.';
    return;
  }
  speechSynthesis.cancel();
  sayBtn = b;
  const id = ++sayId;
  const u = new SpeechSynthesisUtterance(t);
  u.lang = 'en-US';
  u.rate = +S.rate || 1;
  const v = vcs[+$('vsel').value];
  if (v) { u.voice = v; u.lang = v.lang; }
  u.onend = u.onerror = () => { if (id === sayId) $('sayMsg').textContent = 'Ready.'; };
  $('sayMsg').textContent = 'Reading aloud...';
  speechSynthesis.speak(u);
}

$('sstop').onclick = () => {
  if (SY) speechSynthesis.cancel();
  sayId++;
  $('sayMsg').textContent = 'Stopped.';
};

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.sayid) say($(d.sayid).value, b);
  else if (d.sv !== undefined) {
    const v = S.vocab[+d.sv];
    if (v) say(v.x, b);
  } else if (d.sw !== undefined) {
    const v = S.vocab[+d.sw];
    if (v) say(v.w, b);
  } else if (d.sm !== undefined) {
    const m = S.mist[+d.sm];
    if (m) say(m.b, b);
  } else if (d.sq) {
    const c = Q && Q.q[Q.i];
    if (c) say(c.t === 'v' ? c.w + '. ' + (c.x || c.m) : c.b, b);
  }
});
