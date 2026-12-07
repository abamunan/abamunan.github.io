'use strict';
function coachPlan() {
  const recent = Object.keys(S.days).sort().slice(-7).map(d => S.days[d]);
  const scores = {};
  DIM.forEach(k => {
    const values = recent.map(e => e && e.sc ? +e.sc[k] : 0).filter(v => v > 0);
    scores[k] = values.length ? mean(values) : null;
  });
  const focus = DIM.filter(k => scores[k] != null).sort((a, b) => scores[a] - scores[b])[0];
  const due = typeof dueList === 'function' ? dueList().length : 0;
  const mins = recent.reduce((n, e) => n + (+((e || {}).mins) || 0), 0);
  if (due > 0) return { title: 'Review before you add more', text: `${due} card${due > 1 ? 's are' : ' is'} due. Complete a short spaced quiz, then practice ${focus || 'your weakest skill'}.`, action: ['practice', 'quiz'] };
  if (focus) return { title: `Focus on ${focus}`, text: `${focus} is currently your lowest recent score (${scores[focus].toFixed(0)}/100). Spend 10 minutes on it, then save today’s session.`, action: ['today', 'log'] };
  if (mins < 90) return { title: 'Build your first rhythm', text: 'Aim for three short sessions this week. Start with the 30-minute mission and record one speaking sample.', action: ['today', 'log'] };
  return { title: 'Keep the streak alive', text: 'Complete today’s four steps and add one useful phrase from your reading to the vocabulary notebook.', action: ['today', 'log'] };
}

function coachUI() {
  const c = coachPlan();
  $('coach').innerHTML = `<b>${esc(c.title)}</b><br>${esc(c.text)}`;
  $('coachGo').onclick = () => window.goTab(c.action[0], c.action[1]);
}

function skillInsightUI() {
  const current = Object.keys(S.days).sort().slice(-7).map(d => S.days[d]);
  const previous = Object.keys(S.days).sort().slice(-14, -7).map(d => S.days[d]);
  const rows = DIM.map(k => {
    const now = mean(current.map(e => e && e.sc ? +e.sc[k] : 0).filter(v => v > 0));
    const before = mean(previous.map(e => e && e.sc ? +e.sc[k] : 0).filter(v => v > 0));
    if (now == null) return `<div class="li"><span>${k}</span><span>No scores yet</span></div>`;
    const delta = before == null ? 'new' : `${now - before >= 0 ? '+' : ''}${(now - before).toFixed(1)}`;
    return `<div class="li"><span>${esc(k)}</span><span><b>${now.toFixed(1)}</b> <span class="note">(${delta})</span></span></div>`;
  }).join('');
  $('skillInsights').innerHTML = `<div class="note" style="font-weight:700;margin-bottom:6px">Skill focus · last 7 vs previous 7</div>${rows}`;
}

function weeklyReviewUI() {
  const ds = Array.from({ length: 7 }, (_, i) => addDays(today, -6 + i));
  const es = ds.map(d => S.days[d]).filter(Boolean);
  const doneN = es.filter(done).length;
  const mins = es.reduce((n, e) => n + (+e.mins || 0), 0);
  const scored = es.map(avg).filter(v => v != null);
  const score = mean(scored);
  const focus = DIM.map(k => [k, mean(es.map(e => e.sc && +e.sc[k]).filter(v => v > 0))]).filter(x => x[1] != null).sort((a, b) => a[1] - b[1])[0];
  $('weeklyReview').innerHTML = `<b>${doneN}/7 sessions · ${mins} minutes${score == null ? '' : ` · ${score.toFixed(1)} average`}</b><br>${focus ? `Best next focus: <b>${esc(focus[0])}</b> (${focus[1].toFixed(0)}/100).` : 'Add an AI evaluation to unlock skill-specific coaching.'} ${dueList().length ? `${dueList().length} review card${dueList().length > 1 ? 's' : ''} waiting.` : 'No overdue cards.'}`;
}

// Helper: Freeze queries
const FZ = d => !!(S.freeze && S.freeze[d]);
const FZN = () => Object.keys(S.freeze || {}).filter(d => d >= S.start && d < today && !done(S.days[d])).length;

let cur = today;

// Setup Score Sliders
$('scores').innerHTML = DIM.map(d => `
  <div class="sc">
    <span>${d}</span>
    <input type="range" min="0" max="100" value="0" data-d="${d}" id="sc_${d}" aria-label="${d} score" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
    <output for="sc_${d}">–</output>
  </div>
`).join('');

document.querySelectorAll('#scores input').forEach(i => {
  i.oninput = () => {
    i.nextElementSibling.textContent = i.value == 0 ? '–' : i.value;
    i.setAttribute('aria-valuenow', i.value);
    tgtUI();
    wsUI();
  };
});

function load(d) {
  cur = d;
  $('date').value = d;
  const e = S.days[d] || {};
  ST.forEach(k => $(k).checked = !!e[k]);
  $('mins').value = e.mins || '';
  $('topic').value = e.topic || '';
  $('title').value = e.title || '';
  $('notes').value = e.notes || '';
  $('text').value = e.text || '';
  $('talk').value = e.talk || '';
  wc();
  document.querySelectorAll('#scores input').forEach(i => {
    const v = (e.sc || {})[i.dataset.d] || 0;
    i.value = v;
    i.nextElementSibling.textContent = v ? v : '–';
    i.setAttribute('aria-valuenow', v);
  });
  render();
}

// Owed sessions planning
let MK = new Set();
const isWE = d => {
  const w = new Date(d + 'T00:00:00').getDay();
  return w === 0 || w === 6;
};

function planUI(n) {
  const el = $('plan');
  const m = S.mode === 'weekend' ? 'weekend' : 'daily';
  if (n <= 0) {
    el.innerHTML = '';
    return new Set();
  }
  const ds = [];
  let d = today;
  for (let g = 0; ds.length < n && g < 1500; g++, d = addDays(d, 1)) {
    if (m === 'daily' || isWE(d)) ds.push(d);
  }
  el.innerHTML = `
    <div class="fc">
      <b>Make-up Plan</b>
      <div style="margin-top: 4px">${n} session${n > 1 ? 's' : ''} to catch up. ${m === 'daily' ? `Suggested: +1 extra session per day for ${n} day${n > 1 ? 's' : ''}.` : `Weekends only: +1 extra session every Saturday & Sunday (${n} weekend days).`} Projected finish: <b>${ds[ds.length - 1] || '–'}</b>.</div>
      <select id="pm" style="margin-top: 8px">
        <option value="daily"${m === 'daily' ? ' selected' : ''}>1 extra session per day</option>
        <option value="weekend"${m === 'weekend' ? ' selected' : ''}>Weekends only</option>
      </select>
      <div class="note" style="margin-top: 6px">Dots on the map indicate recommended make-up days.</div>
    </div>
  `;
  return new Set(ds);
}

$('plan').onchange = e => {
  if (e.target.id === 'pm') {
    S.mode = e.target.value;
    persist();
    render();
  }
};

function render() {
  const days = S.days, list = Object.keys(days).filter(d => d >= S.start);
  const doneN = list.filter(d => done(days[d])).length;
  const mins = list.reduce((a, d) => a + (+days[d].mins || 0), 0);

  // Accurate Day Streak calculation
  let st = 0, d = today;
  if (!done(days[d])) d = addDays(d, -1);
  while (d >= S.start && (done(days[d]) || FZ(d))) {
    if (done(days[d])) st++;
    d = addDays(d, -1);
  }

  $('sDone').textContent = doneN;
  $('sStreak').textContent = st;
  $('sMin').textContent = mins;
  $('hStreak').textContent = st;

  $('prog').style.width = Math.min(100, (doneN / 365) * 100) + '%';
  const dayNo = Math.max(1, diff(S.start, today) + 1);
  $('progTxt').textContent = `Day ${Math.min(dayNo, 999)} of calendar · ${doneN}/365 sessions · ${Math.max(0, 365 - doneN)} to go`;

  // Accurate Owed Days Calculation (fixing dead-code logic)
  const pastDays = Math.max(0, Math.min(dayNo - 1, 365));
  const pastDoneN = list.filter(dt => dt < today && done(days[dt])).length;
  const pastFrozenN = Object.keys(S.freeze || {}).filter(dt => dt >= S.start && dt < today && !done(days[dt])).length;
  const owedAdj = Math.max(0, pastDays - pastDoneN - pastFrozenN);

  $('owed').innerHTML = owedAdj > 0 ? `
    <div class="owed">
      ⚠️ You have <b>${owedAdj}</b> catch-up session${owedAdj > 1 ? 's' : ''} owed. Pick a red day below to make it up.
    </div>
  ` : '';

  MK = planUI(owedAdj);

  // 365-day Accessible Journey Grid
  let h = '';
  for (let i = 0; i < 365; i++) {
    const dt = addDays(S.start, i);
    const e = days[dt];
    let c = '';
    let statusText = 'Not started';
    if (done(e)) { c = 'd'; statusText = 'Completed'; }
    else if (e && (ST.some(k => e[k]) || e.mins)) { c = 'p'; statusText = 'In progress'; }
    else if (FZ(dt)) { c = 'p'; statusText = 'Streak frozen'; }
    else if (dt < today) { c = 'm'; statusText = 'Missed'; }

    const isSel = dt === cur;
    const isMk = MK.has(dt);
    h += `<div class="cell ${c} ${isSel ? 'sel' : ''} ${isMk ? 'mk' : ''}" data-d="${dt}" role="gridcell" tabindex="${isSel ? '0' : '-1'}" aria-label="Day ${i + 1}, ${dt}: ${statusText}" title="Day ${i + 1} · ${dt} (${statusText})"></div>`;
  }
  $('grid').innerHTML = h;

  // Grid Keyboard & Click Handlers
  const cells = document.querySelectorAll('.cell');
  cells.forEach(c => {
    c.onclick = () => {
      load(c.dataset.d);
      window.goTab('today', 'log');
    };
    c.onkeydown = ev => {
      let targetDate = null;
      if (ev.key === 'ArrowRight') targetDate = addDays(c.dataset.d, 1);
      else if (ev.key === 'ArrowLeft') targetDate = addDays(c.dataset.d, -1);
      else if (ev.key === 'ArrowDown') targetDate = addDays(c.dataset.d, 7);
      else if (ev.key === 'ArrowUp') targetDate = addDays(c.dataset.d, -7);
      else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        load(c.dataset.d);
        window.goTab('today', 'log');
        return;
      }
      if (targetDate) {
        ev.preventDefault();
        const targetEl = document.querySelector(`.cell[data-d="${targetDate}"]`);
        if (targetEl) {
          cells.forEach(x => x.tabIndex = -1);
          targetEl.tabIndex = 0;
          targetEl.focus();
        }
      }
    };
  });

  // SVG Trend Chart (Last 30 sessions)
  const pts = list.sort().map(d => [d, avg(days[d])]).filter(p => p[1] != null).slice(-30);
  const sv = $('chart');
  if (pts.length < 1) {
    sv.innerHTML = '<text x="150" y="60" text-anchor="middle" font-size="12" fill="currentColor" opacity=".5">No AI evaluation scores recorded yet</text>';
  } else {
    const x = i => pts.length > 1 ? 14 + (i * 272) / (pts.length - 1) : 150;
    const y = v => 105 - (v / 100) * 90;
    const pathD = pts.map((p, i) => `${x(i)},${y(p[1])}`).join(' ');
    sv.innerHTML = `
      <line x1="10" y1="15" x2="290" y2="15" stroke="var(--line)" stroke-dasharray="3 3"/>
      <line x1="10" y1="60" x2="290" y2="60" stroke="var(--line)" stroke-dasharray="3 3"/>
      <line x1="10" y1="105" x2="290" y2="105" stroke="var(--line)" stroke-dasharray="3 3"/>
      <polyline fill="none" stroke="var(--ac)" stroke-width="2.5" vector-effect="non-scaling-stroke" points="${pathD}"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[1])}" r="3.5" fill="var(--ac)" stroke="var(--paper)" stroke-width="1.5"><title>${p[0]}: ${p[1].toFixed(1)}/100</title></circle>`).join('')}
    `;
  }

  const tot = {};
  DIM.forEach(k => {
    const v = list.map(d => (days[d].sc || {})[k]).filter(x => x > 0);
    tot[k] = v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–';
  });
  $('avgs').textContent = 'Skill Averages: ' + DIM.map(k => k + ': ' + tot[k]).join(' · ');

  $('start').value = S.start;
  renderCmp();
  extras();
  coachUI();
  skillInsightUI();
  weeklyReviewUI();
}

function wc() {
  const w1 = W($('text').value);
  const w2 = W($('talk').value);
  $('w1').textContent = `(${w1} word${w1 === 1 ? '' : 's'})`;
  $('w2').textContent = `(${w2} word${w2 === 1 ? '' : 's'})`;
}
$('text').oninput = $('talk').oninput = () => { wc(); tgtUI(); wsUI(); };

function renderCmp() {
  const ds = Object.keys(S.days).filter(d => S.days[d].text || S.days[d].talk).sort();
  const a = $('ca'), b = $('cb'), pa = a.value, pb = b.value;
  const o = ds.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  a.innerHTML = o;
  b.innerHTML = o;
  a.value = ds.includes(pa) ? pa : (ds[0] || '');
  b.value = ds.includes(pb) ? pb : (ds[ds.length - 1] || '');
  drawCmp(ds.length);
}

function col(d) {
  const e = S.days[d];
  if (!e) return '';
  const s = avg(e);
  return `
    <div class="col">
      <b>${esc(d)}</b>
      <div class="note">Score: ${s ? s.toFixed(1) : '–'} · ${W(e.text)} summary words / ${W(e.talk)} spoken words</div>
      <h2 style="margin-top: 10px">Written Summary</h2>
      <div class="txt">${esc(e.text) || '–'}</div>
      <h2>Spoken Transcript</h2>
      <div class="txt">${esc(e.talk) || '–'}</div>
      <h2>Key Feedback</h2>
      <div class="txt">${esc(e.notes) || '–'}</div>
    </div>
  `;
}

function drawCmp(n) {
  $('cnone').style.display = n ? 'none' : 'block';
  $('cmp').innerHTML = n ? col($('ca').value) + col($('cb').value) : '';
}
$('ca').onchange = $('cb').onchange = () => drawCmp(1);

const LV = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const lv = v => v < 30 ? 0 : v < 45 ? 1 : v < 60 ? 2 : v < 75 ? 3 : v < 90 ? 4 : 5;

function rg(n) {
  const f = addDays(today, -(n - 1));
  const l = Object.keys(S.days).filter(d => d >= f && d <= today).map(d => S.days[d]);
  const m = mean(l.map(avg).filter(x => x != null));
  const dim = {};
  DIM.forEach(k => {
    const v = mean(l.map(e => (e.sc || {})[k]).filter(x => x > 0));
    if (v != null) dim[k] = v;
  });
  const ks = Object.keys(dim).sort((a, b) => dim[a] - dim[b]);
  return `${l.filter(done).length} completed · ${l.reduce((a, e) => a + (+e.mins || 0), 0)} mins · Avg ${m ? m.toFixed(1) : '–'}${ks.length ? ` · Focus: ${ks[0]}` : ''}`;
}

function extras() {
  S.cards = S.cards || {};
  S.reviews = S.reviews || {};
  dueUI();
  S.vocab = S.vocab || [];
  S.mist = S.mist || [];
  S.goal = S.goal || 'C1';

  const sc = Object.keys(S.days).sort().map(d => avg(S.days[d])).filter(x => x != null).slice(-7);
  const m = mean(sc);
  const estLvl = m ? LV[lv(m)] : null;
  $('lvl').textContent = estLvl ? `Estimated CEFR Level: ${estLvl} → Target Goal: ${S.goal}` : 'Estimated CEFR Level: Complete AI evaluations to see rating';
  $('goal').value = S.goal;

  // Update CEFR Ladder
  document.querySelectorAll('.cefr-step').forEach(step => {
    const stepLvl = step.dataset.cefr;
    step.classList.toggle('active', stepLvl === estLvl);
    step.classList.toggle('goal', stepLvl === S.goal && stepLvl !== estLvl);
  });

  $('rep').innerHTML = `
    <div class="li"><span>Last 7 Days</span><span>${rg(7)}</span></div>
    <div class="li"><span>Last 30 Days</span><span>${rg(30)}</span></div>
  `;

  // Best streak calculation
  let best = 0, c = 0;
  for (let i = 0; i <= diff(S.start, today); i++) {
    const dt = addDays(S.start, i);
    if (done(S.days[dt])) {
      c++;
      best = Math.max(best, c);
    } else if (!FZ(dt)) {
      c = 0;
    }
  }

  const totDone = Object.keys(S.days).filter(d => done(S.days[d])).length;
  $('badges').innerHTML = [7, 30, 100, 365].map(n => `<span class="bd ${best >= n ? '' : 'off'}">🏅 ${n}-Day Streak</span>`).join('') +
    [50, 100, 200, 365].map(n => `<span class="bd ${totDone >= n ? '' : 'off'}">⭐ ${n} Sessions</span>`).join('');

  const ar = Object.keys(S.days).sort().reverse().filter(d => S.days[d].title).slice(0, 10);
  $('art').innerHTML = ar.map(d => `
    <div class="li">
      <span>
        <b>${esc(S.days[d].title)}</b>
        ${S.days[d].topic ? `<br><span class="note">${esc(S.days[d].topic)}</span>` : ''}
      </span>
      <span class="note">${d}</span>
    </div>
  `).join('') || '<div class="note">No articles logged yet.</div>';

  $('vl').innerHTML = S.vocab.map((v, i) => !vq(v) ? '' : `
    <div class="li" data-v-idx="${i}">
      <span>
        <b>${esc(v.w)}</b> – ${esc(v.m)}${v.bn ? ' · ' + esc(v.bn) : ''}
        ${v.x ? `<br><i class="note">“${esc(v.x)}”</i>` : ''}
        <br>
        <button type="button" class="ghost sm" data-sw="${i}">🔊 Word</button>
        ${v.x ? `<button type="button" class="ghost sm" data-sv="${i}">🔊 Sentence</button>` : ''}
      </span>
      <button type="button" class="ghost sm" data-v="${i}" aria-label="Delete ${esc(v.w)}">✕</button>
    </div>
  `).join('') || '<div class="note">No vocabulary words saved yet.</div>';

  $('ml').innerHTML = S.mist.map((v, i) => !mq(v) ? '' : `
    <div class="li" data-m-idx="${i}">
      <span>
        <span style="color: var(--err)">❌ ${esc(v.a)}</span><br>
        <span style="color: var(--ac); font-weight: 600">✅ ${esc(v.b)}</span>
        <button type="button" class="ghost sm" data-sm="${i}">🔊</button>
        ${v.r ? `<br><span class="note">Rule: ${esc(v.r)}</span>` : ''}
      </span>
      <button type="button" class="ghost sm" data-m="${i}" aria-label="Delete mistake">✕</button>
    </div>
  `).join('') || '<div class="note">No mistakes saved yet.</div>';
}

$('goal').onchange = () => {
  S.goal = $('goal').value;
  persist();
  extras();
};

$('va').onclick = () => {
  const w = $('vw').value.trim();
  if (!w) return;
  S.vocab.unshift({
    w,
    m: $('vm').value.trim(),
    x: $('vx').value.trim(),
    bn: $('vb').value.trim()
  });
  ['vw', 'vm', 'vx', 'vb'].forEach(id => $(id).value = '');
  persist();
  extras();
};

$('vl').onclick = e => {
  const btn = e.target.closest('[data-v]');
  if (btn) {
    const idx = +btn.dataset.v;
    if (idx >= 0 && idx < S.vocab.length) {
      S.vocab.splice(idx, 1);
      persist();
      extras();
    }
  }
};

$('ma').onclick = () => {
  const a = $('mw').value.trim(), b = $('mc').value.trim();
  if (!a && !b) return;
  S.mist.unshift({ a, b });
  $('mw').value = $('mc').value = '';
  persist();
  extras();
};

$('ml').onclick = e => {
  const btn = e.target.closest('[data-m]');
  if (btn) {
    const idx = +btn.dataset.m;
    if (idx >= 0 && idx < S.mist.length) {
      S.mist.splice(idx, 1);
      persist();
      extras();
    }
  }
};
