'use strict';
// Auto-fill AI scores
$('fill').onclick = () => {
  const t = $('fb').value;
  if (/[\{\[]/.test(t) && /"scores"|"Grammar"/i.test(t)) {
    importReport(t);
    return;
  }
  let n = 0;
  document.querySelectorAll('#scores input').forEach(i => {
    const m = t.match(new RegExp(i.dataset.d + '\\D{0,20}?(\\d+(?:\\.\\d+)?)', 'i'));
    if (m) {
      const v = Math.min(100, Math.round(+m[1]));
      i.value = v;
      i.nextElementSibling.textContent = v;
      i.setAttribute('aria-valuenow', v);
      n++;
    }
  });
  if (t && !$('notes').value) $('notes').value = t;
  $('msg').textContent = `${n} score(s) detected and applied. Review and tap Save.`;
};

// Accurate Study Timer with Audio Notification
let tm = null, left = 1800, tot0 = 1800, endAt = 0;
const tdraw = () => {
  $('tt').textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
};

function playTimerChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.2); // A5
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch (e) {}
}

$('tsel').onchange = () => {
  clearInterval(tm);
  tm = null;
  $('tgo').textContent = 'Start';
  tot0 = left = +$('tsel').value * 60;
  tdraw();
};

$('tgo').onclick = () => {
  if (tm) {
    clearInterval(tm);
    tm = null;
    $('tgo').textContent = 'Start';
    return;
  }
  endAt = Date.now() + left * 1000;
  $('tgo').textContent = 'Pause';
  tm = setInterval(() => {
    left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    tdraw();
    if (left <= 0) {
      clearInterval(tm);
      tm = null;
      $('tgo').textContent = 'Start';
      const addedMins = tot0 / 60;
      $('mins').value = (+$('mins').value || 0) + addedMins;
      left = tot0;
      tdraw();
      playTimerChime();
      $('msg').textContent = `Time's up! ${addedMins} minutes added to today's log. Tap Save.`;
      try { navigator.vibrate && navigator.vibrate([200, 100, 300]); } catch (e) {}
    }
  }, 500);
};

$('trs').onclick = () => {
  clearInterval(tm);
  tm = null;
  $('tgo').textContent = 'Start';
  left = tot0;
  tdraw();
};

// Theme synchronization with MunanTheme
$('th').onclick = () => {
  if (window.MunanTheme) {
    window.MunanTheme.toggle();
    S.theme = window.MunanTheme.current();
  } else {
    const curTh = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    S.theme = curTh === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = S.theme;
  }
  persist();
};
if (S.theme) document.documentElement.dataset.theme = S.theme;

// Report Import
function applyReport(r) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : cur;
  const e = S.days[d] = S.days[d] || {};
  e.sc = e.sc || {};
  e.ts = Date.now();
  const sc = r.scores || {};
  DIM.forEach(k => {
    const key = Object.keys(sc).find(x => x.toLowerCase() === k.toLowerCase());
    const value = key ? Number(sc[key]) : NaN;
    if (Number.isFinite(value) && value >= 1 && value <= 100) e.sc[k] = Math.round(value);
  });
  const n = [r.feedback, r.focus_tomorrow && 'Focus: ' + r.focus_tomorrow, r.level && 'Level: ' + r.level].filter(Boolean).join('\n');
  if (n && !(e.notes || '').includes(n)) e.notes = (e.notes ? e.notes + '\n\n' : '') + n;
  ['title', 'topic'].forEach(k => { if (r[k] && !e[k]) e[k] = r[k]; });
  if (r.summary && !e.text) e.text = r.summary;
  if (r.transcript && !e.talk) e.talk = r.transcript;

  S.mist = S.mist || [];
  (r.mistakes || []).forEach(m => {
    const a = m.wrong || m.a || '', b = m.correct || m.b || '';
    if ((a || b) && !S.mist.some(x => x.a === a && x.b === b)) S.mist.unshift({ a, b, r: m.rule || m.r || '' });
  });

  S.vocab = S.vocab || [];
  (r.better_phrases || r.vocabulary || []).forEach(v => {
    const w = v.word || v.w || '';
    if (w && !S.vocab.some(x => x.w.toLowerCase() === w.toLowerCase())) S.vocab.unshift({ w, m: v.meaning || v.m || '', x: v.example || v.x || '', bn: v.bangla || v.bn || '', source: d });
  });

  if (r.focus_tomorrow) {
    S.targets = S.targets || {};
    S.targets.nextFocus = String(r.focus_tomorrow).slice(0, 240);
  }

  if (Object.keys(e.sc).length) {
    ST.forEach(k => e[k] = true);
    if (!e.mins) e.mins = 30;
  }
  return d;
}

// Robust JSON Parsing
function parseJ(t) {
  if (!t || typeof t !== 'string') throw new Error('Empty input');
  let cleaned = t.trim();
  const codeBlock = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlock && codeBlock[1]) cleaned = codeBlock[1].trim();
  const start = cleaned.search(/[\{\[]/);
  if (start === -1) throw new Error('No JSON structure found');
  const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (end === -1 || end < start) throw new Error('Unterminated JSON');
  return JSON.parse(cleaned.slice(start, end + 1));
}

function importReport(t) {
  try {
    const j = parseJ(t);
    const arr = Array.isArray(j) ? j : (j.days || [j]);
    let last = cur;
    arr.forEach(r => last = applyReport(r));
    persist();
    load(last);
    $('msg').textContent = `Imported ${arr.length} report(s) for ${last}. Review and tap Save.`;
  } catch (e) {
    $('msg').textContent = 'Could not read that JSON. Please ensure it matches the AI report structure.';
  }
}

$('rf').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { importReport(String(r.result)); e.target.value = ''; };
  r.readAsText(f);
};

function importList(t, k, mid) {
  try {
    const j = parseJ(t);
    const a = Array.isArray(j) ? j : (j[k === 'v' ? 'vocabulary' : 'mistakes'] || []);
    let n = 0;
    if (k === 'v') {
      S.vocab = S.vocab || [];
      a.forEach(v => {
        const w = v.word || v.w || '';
        if (w && !S.vocab.some(x => x.w.toLowerCase() === w.toLowerCase())) {
          S.vocab.unshift({ w, m: v.meaning || v.m || '', x: v.example || v.x || '', bn: v.bangla || v.bn || '' });
          n++;
        }
      });
    } else {
      S.mist = S.mist || [];
      a.forEach(m => {
        const x = m.wrong || m.a || '', y = m.correct || m.b || '';
        if ((x || y) && !S.mist.some(z => z.a === x && z.b === y)) {
          S.mist.unshift({ a: x, b: y, r: m.rule || m.r || '' });
          n++;
        }
      });
    }
    persist();
    extras();
    $(mid).textContent = `${n} new item(s) added${a.length > n ? ` (${a.length - n} duplicates skipped)` : ''}.`;
  } catch (e) {
    $(mid).textContent = 'Could not read that file. Use valid JSON produced by the AI.';
  }
}

const fileTo = (id, k, mid) => $(id).onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { importList(String(r.result), k, mid); e.target.value = ''; };
  r.readAsText(f);
};
fileTo('vf', 'v', 'vmsg');
fileTo('mf', 'm', 'mmsg');

$('vex').onclick = () => copy(JSON.stringify({ vocabulary: (S.vocab || []).map(v => ({ word: v.w, meaning: v.m, example: v.x, ...(v.bn ? { bangla: v.bn } : {}) })) }, null, 2), 'Vocabulary list copied.', 'vmsg');
$('mex').onclick = () => copy(JSON.stringify({ mistakes: (S.mist || []).map(v => ({ wrong: v.a, correct: v.b, rule: v.r || '' })) }, null, 2), 'Mistakes list copied.', 'mmsg');

$('vp').onclick = () => copy(`I am learning English (goal: ${S.goal || 'C1'}). Make a vocabulary list from the words or text I paste below. If I paste nothing, pick 10 useful words from recent articles and topics. Skip words already in my list.

Return a downloadable file named vocabulary.json (or reply with the JSON in a single code block):
{"vocabulary":[{"word":"word or phrase","meaning":"simple English meaning","example":"example sentence"}]}

WORDS / TEXT:
[paste here]`, 'Prompt copied. Paste it into your AI chat, then upload vocabulary.json.', 'vmsg');

$('mp').onclick = () => copy(`Review the English mistakes I paste below. If I paste nothing, use my mistakes from earlier days in this chat. Group repeated mistakes into one item and provide a concise grammar rule for each.

Return a downloadable file named mistakes.json:
{"mistakes":[{"wrong":"what I said","correct":"correct version","rule":"short grammar rule"}]}

MY MISTAKES:
[paste here]`, 'Prompt copied. Paste it into your AI chat, then upload mistakes.json.', 'mmsg');

$('date').onchange = e => e.target.value && load(e.target.value);
$('quickToday').onclick = () => load(today);
$('quickYest').onclick = () => load(addDays(today, -1));

$('save').onclick = () => {
  const e = {};
  ST.forEach(k => e[k] = $(k).checked);
  e.mins = +$('mins').value || 0;
  e.topic = $('topic').value;
  e.title = $('title').value;
  e.notes = $('notes').value;
  e.text = $('text').value;
  e.talk = $('talk').value;
  e.sc = {};
  document.querySelectorAll('#scores input').forEach(i => e.sc[i.dataset.d] = +i.value);
  e.ts = Date.now();
  S.days[cur] = e;
  persist();
  render();
  $('msg').textContent = done(e) ? 'Saved! Session complete ✓' : 'Saved (partially complete — finish all 4 steps for green check).';
};

$('start').onchange = e => {
  if (e.target.value) {
    S.start = e.target.value;
    persist();
    render();
  }
};

function buildP() {
  const f = id => $(id).value.trim();
  return `You are my English coach for a 1-year fluency journey (30 min/day: read an article, write a summary, listen to AI, speak about it). Target goal: ${S.goal || 'C1'}. Be strict and use the same standard every day.

DATE: ${cur}
ARTICLE (title/link): ${f('title') || '[paste here]'}
TOPIC: ${f('topic') || '[optional]'}

MY WRITTEN SUMMARY:
${f('text') || '[paste here]'}

WHAT I SAID (speaking transcript):
${f('talk') || '[paste here]'}

TASK: Evaluate my summary and speaking. Score each from 1-100: Grammar, Vocabulary, Fluency, Pronunciation, Coherence. If we have earlier days in this chat, compare and tell me if I am improving.

OUTPUT: Return a downloadable file named report-${cur}.json (or reply with valid JSON in one code block, exactly this shape):
{
  "date": "${cur}",
  "title": "${esc(f('title'))}",
  "topic": "${esc(f('topic'))}",
  "summary": "${esc(f('text'))}",
  "transcript": "${esc(f('talk'))}",
  "scores": {"Grammar": 0, "Vocabulary": 0, "Fluency": 0, "Pronunciation": 0, "Coherence": 0},
  "level": "B2",
  "feedback": "short overall feedback",
  "focus_tomorrow": "one specific focus point",
  "mistakes": [{"wrong": "what I said", "correct": "correct version"}],
  "better_phrases": [{"word": "word or phrase", "meaning": "meaning", "example": "example sentence"}]
}
Scores must be integers from 1 to 100.`;
}

function copy(t, ok, id) {
  const doneFn = () => $(id || 'msg').textContent = ok;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(doneFn, () => fallbackCopy(t, doneFn));
  } else {
    fallbackCopy(t, doneFn);
  }
}

function fallbackCopy(t, doneFn) {
  const a = document.createElement('textarea');
  a.value = t;
  a.style.position = 'fixed';
  a.style.opacity = '0';
  document.body.appendChild(a);
  a.select();
  try {
    document.execCommand('copy');
    doneFn();
  } catch (e) {}
  a.remove();
}

$('copyP').onclick = () => copy(buildP(), 'Prompt copied. Paste it into your AI chat, get report.json, and upload it here.');
$('exp').onclick = () => copy(JSON.stringify(S, null, 2), 'Backup copied to clipboard.');

// Download backup directly as a .json file
$('expFile').onclick = () => {
  const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `english-tracker-backup-${today}.json`;
  a.click();
  URL.revokeObjectURL(url);
  $('msg').textContent = 'Backup file downloaded.';
};

$('imp').onclick = () => {
  const b = $('bk');
  if (b.style.display === 'none') {
    b.style.display = 'block';
    $('msg').textContent = 'Paste backup JSON above, then tap Restore again.';
    return;
  }
  try {
    const o = JSON.parse(b.value);
    if (o && o.days) {
      S = o;
      persist();
      load(today);
      b.value = '';
      b.style.display = 'none';
      $('msg').textContent = 'Backup restored successfully.';
    }
  } catch (e) {
    $('msg').textContent = 'Invalid backup JSON data.';
  }
};
