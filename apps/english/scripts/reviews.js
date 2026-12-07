'use strict';
/* ===== Monthly Review ===== */
const MD = (f, t) => Object.keys(S.days).filter(d => d >= f && d <= t).sort().map(d => {
  const e = S.days[d];
  return { date: d, scores: Object.assign({}, e.sc || {}), mins: +e.mins || 0, done: !!done(e), feedback: (e.notes || '').slice(0, 600) };
});

function mrPrompt() {
  const f = addDays(today, -29);
  const prev = MD(addDays(today, -59), addDays(today, -30));
  const mon = today.slice(0, 7);
  const pa = {};
  DIM.forEach(k => {
    const v = prev.map(x => x.scores[k]).filter(x => x > 0);
    pa[k] = v.length ? +mean(v).toFixed(1) : null;
  });
  const data = {
    period: { from: f, to: today },
    days: MD(f, today),
    mistakes: (S.mist || []).slice(0, 40).map(m => ({ wrong: m.a, correct: m.b, rule: m.r || '' })),
    new_words: (S.vocab || []).slice(0, 40).map(v => ({ word: v.w, meaning: v.m })),
    previous_30_days: { sessions: prev.length, days_done: prev.filter(x => x.done).length, minutes: prev.reduce((a, x) => a + x.mins, 0), avg_scores: pa }
  };

  return `You are my English coach. Below is my last 30 days of practice from my English Fluency Tracker. Goal level: ${S.goal || 'C1'}.

TASK: 1) Compare this month with previous. 2) List key strengths. 3) Flag recurrent mistakes. 4) Outline a 4-week practice schedule. 5) Set realistic target scores (1-100) for next month.

OUTPUT: Return monthly_review.json:
{"month":"${mon}","summary":"","improved":[""],"still_weak":[""],"plan":[{"week":1,"focus":"","tasks":[""]}],"targets":{"Grammar":0,"Vocabulary":0,"Fluency":0,"Pronunciation":0,"Coherence":0}}

DATA:
${JSON.stringify(data)}`;
}

function mrImport(t) {
  try {
    const j = parseJ(t);
    const m = /^\d{4}-\d{2}$/.test(j.month || '') ? j.month : today.slice(0, 7);
    const arr = x => Array.isArray(x) ? x.map(String) : [];
    const r = {
      summary: String(j.summary || ''),
      improved: arr(j.improved),
      still_weak: arr(j.still_weak),
      plan: (Array.isArray(j.plan) ? j.plan : []).map((p, i) => ({ week: +p.week || i + 1, focus: String(p.focus || ''), tasks: arr(p.tasks) })),
      targets: {},
      saved: today
    };
    DIM.forEach(k => {
      const v = Math.round(+(j.targets || {})[k]);
      if (v >= 1 && v <= 100) r.targets[k] = v;
    });
    S.reviews = S.reviews || {};
    S.reviews[m] = r;
    S.targets = S.targets || {};
    S.targets.score = Object.assign({}, S.targets.score, r.targets);
    persist();
    mrShow();
    $('mrTxt').value = '';
    $('mrMsg').textContent = `Saved review for ${m}. Targets updated.`;
  } catch (e) {
    $('mrMsg').textContent = 'Could not read that JSON. Please upload valid monthly_review.json.';
  }
}

function mrShow() {
  const ks = Object.keys(S.reviews || {}).sort();
  const k = ks[ks.length - 1];
  const el = $('mrView');
  if (!k) {
    el.innerHTML = '<div class="note">No monthly review saved yet.</div>';
    return;
  }
  const r = S.reviews[k];
  const ul = a => a && a.length ? `<ul>${a.map(x => `<li>${esc(String(x))}</li>`).join('')}</ul>` : '<div class="note">–</div>';
  const tg = r.targets || {};
  el.innerHTML = `
    <b>Month: ${esc(k)}</b>
    <p style="margin: 6px 0">${esc(r.summary)}</p>
    <b>Strengths &amp; Improved:</b>${ul(r.improved)}
    <b>Areas for Focus:</b>${ul(r.still_weak)}
    <b>Action Plan:</b>
    ${(r.plan || []).map(p => `<div style="margin: 6px 0"><b>Week ${esc(String(p.week))}: ${esc(p.focus)}</b>${ul(p.tasks)}</div>`).join('')}
    ${DIM.some(d => tg[d]) ? `<div class="note" style="margin-top: 8px">Target Scores: ${DIM.filter(d => tg[d]).map(d => d + ': ' + tg[d]).join(' · ')}</div>` : ''}
  `;
}

$('mrCopy').onclick = () => copy(mrPrompt(), 'Prompt copied. Paste it into your AI chat, then upload monthly_review.json.', 'mrMsg');
$('mrGo').onclick = () => mrImport($('mrTxt').value);
$('mrFile').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { mrImport(String(r.result)); e.target.value = ''; };
  r.readAsText(f);
};

/* ===== Target Tracking & Writing Stats ===== */
function TG() {
  const t = S.targets = S.targets || {};
  const sc = {};
  DIM.forEach(k => sc[k] = (t.score && t.score[k]) || 70);
  return { w: t.minWords == null ? 80 : t.minWords, r: t.maxRepeat == null ? 3 : t.maxRepeat, sc };
}

function repN() {
  const tx = ($('text').value + ' ' + $('talk').value).toLowerCase();
  return (S.mist || []).filter(m => m.a && tx.includes(m.a.toLowerCase())).length;
}

function pb(l, v, t, ok) {
  return `
    <div style="margin: 6px 0">
      <div class="note" style="display: flex; justify-content: space-between">
        <span>${l}</span>
        <span>${v} / ${t} ${ok ? '✅' : ''}</span>
      </div>
      <div class="bar"><i style="width: ${Math.min(100, (v / (t || 1)) * 100)}%"></i></div>
    </div>
  `;
}

function tgtUI() {
  const T = TG();
  const w = W($('text').value);
  const r = repN();
  let ok = w >= T.w && r <= T.r;
  let h = pb('Summary Word Count', w, T.w, w >= T.w) +
    `<div class="note">Repeated Saved Mistakes in Text: ${r} (Max allowed: ${T.r}) ${r <= T.r ? '✅' : '⚠️'}</div>`;

  document.querySelectorAll('#scores input').forEach(i => {
    const k = i.dataset.d, v = +i.value, g = v >= T.sc[k];
    if (!g) ok = false;
    h += pb(k + ' Score', v, T.sc[k], g);
  });
  $('tgt').innerHTML = `<div style="font-weight: 700; margin-bottom: 6px">${ok ? '✅ Day Meets All Target Goals' : 'Daily Goals &amp; Benchmarks'}</div>` + h;
}

function tsetUI() {
  const T = TG();
  $('tset').innerHTML = `
    <div class="row">
      <label class="note">Min Summary Words
        <input type="number" id="tw" min="0" value="${T.w}">
      </label>
      <label class="note">Max Repeated Mistakes
        <input type="number" id="tr" min="0" value="${T.r}">
      </label>
    </div>
    <div class="note" style="margin-top: 10px; font-weight: 600">Minimum Score Targets (1–100)</div>
    ${DIM.map(k => `
      <div class="sc">
        <span>${k}</span>
        <input type="number" min="1" max="100" data-ts="${k}" value="${T.sc[k]}">
      </div>
    `).join('')}
  `;
}

$('tset').onchange = e => {
  const t = S.targets = S.targets || {};
  const i = e.target;
  if (i.id === 'tw') t.minWords = Math.max(0, +i.value || 0);
  else if (i.id === 'tr') t.maxRepeat = Math.max(0, +i.value || 0);
  else if (i.dataset.ts) {
    t.score = t.score || {};
    t.score[i.dataset.ts] = Math.min(100, Math.max(1, Math.round(+i.value) || 70));
  }
  persist();
  tsetUI();
  tgtUI();
  msUI();
};

function msUI() {
  const T = TG();
  const mo = today.slice(0, 7);
  const ds = Object.keys(S.days).filter(d => d.slice(0, 7) === mo);
  $('ms').innerHTML = DIM.map(k => {
    const v = mean(ds.map(d => (S.days[d].sc || {})[k]).filter(x => x > 0));
    return v == null ? `<div class="note" style="margin: 6px 0">${k}: No scores yet (target: ${T.sc[k]})</div>` :
      pb(`${k} · Month Avg ${v.toFixed(1)}`, Math.round(v), T.sc[k], v >= T.sc[k]);
  }).join('');
}
