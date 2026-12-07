'use strict';
/* ===== Weekly Progress Card (Canvas) ===== */
function wkCard() {
  try {
    const f = addDays(today, -6);
    const es = [0, 1, 2, 3, 4, 5, 6].map(i => S.days[addDays(f, i)]);
    const d7 = es.filter(e => done(e)).length;
    const mins = es.reduce((a, e) => a + (e ? +e.mins || 0 : 0), 0);
    const av = {};
    DIM.forEach(k => av[k] = mean(es.map(e => e && e.sc ? e.sc[k] : 0).filter(x => x > 0)));
    const tr = es.map(e => e ? avg(e) : null);
    const all = mean(tr.filter(x => x != null));

    let st = 0, d = today;
    if (!done(S.days[d])) d = addDays(d, -1);
    while (d >= S.start && (done(S.days[d]) || FZ(d))) {
      if (done(S.days[d])) st++;
      d = addDays(d, -1);
    }

    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 900;
    const g = c.getContext('2d');
    const F = (w, z) => g.font = `${w} ${z}px Figtree, system-ui, sans-serif`;

    // Background
    g.fillStyle = '#FAFBF7';
    g.fillRect(0, 0, 720, 900);

    // Header Band
    g.fillStyle = '#0A6F48';
    g.fillRect(0, 0, 720, 160);
    g.fillStyle = '#ffffff';
    g.font = '800 36px "Bricolage Grotesque", sans-serif';
    g.fillText('Weekly Progress Card', 44, 75);
    F(500, 20);
    g.fillText(`${f}  to  ${today}`, 44, 120);

    // 4 Key Metrics
    [
      ['Sessions', `${d7}/7`],
      ['Total Time', `${mins}m`],
      ['Day Streak', `${st} days`],
      ['Est. Level', all ? LV[lv(all)] : '–']
    ].forEach((q, i) => {
      const x = 44 + i * 160;
      g.fillStyle = '#11221D';
      g.font = '800 38px "Bricolage Grotesque", sans-serif';
      g.fillText(String(q[1]), x, 240);
      F(600, 16);
      g.fillStyle = '#5B6C64';
      g.fillText(q[0], x, 272);
    });

    // 5 Dimension Progress Bars
    DIM.forEach((k, i) => {
      const y = 350 + i * 62;
      const v = av[k] || 0;
      F(600, 18);
      g.fillStyle = '#11221D';
      g.fillText(k, 44, y);
      g.fillStyle = '#D3DBD0';
      g.fillRect(200, y - 18, 420, 16);
      g.fillStyle = '#0A6F48';
      g.fillRect(200, y - 18, (420 * v) / 100, 16);
      F(700, 18);
      g.fillStyle = '#11221D';
      g.fillText(v ? String(Math.round(v)) : '–', 635, y);
    });

    // Trend Polyline Chart
    F(700, 18);
    g.fillStyle = '#5B6C64';
    g.fillText('Daily Evaluation Score Trend', 44, 680);
    g.strokeStyle = '#D3DBD0';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(44, 850);
    g.lineTo(676, 850);
    g.stroke();

    g.strokeStyle = '#0A6F48';
    g.fillStyle = '#0A6F48';
    g.lineWidth = 4;
    g.beginPath();
    let pen = false;
    tr.forEach((v, i) => {
      if (v == null) return;
      const x = 60 + i * 100;
      const y = 850 - (v / 100) * 150;
      pen ? g.lineTo(x, y) : g.moveTo(x, y);
      pen = true;
    });
    g.stroke();

    tr.forEach((v, i) => {
      if (v == null) return;
      g.beginPath();
      g.arc(60 + i * 100, 850 - (v / 100) * 150, 6, 0, 7);
      g.fill();
    });

    const dataUrl = c.toDataURL('image/png');
    const im = $('wki');
    im.src = dataUrl;
    im.style.display = 'block';

    const dlBtn = $('wkDownload');
    dlBtn.style.display = 'inline-flex';
    dlBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `english-fluency-weekly-${today}.png`;
      a.click();
    };
  } catch (e) {
    alert('Could not render progress card.');
  }
}
$('wkb').onclick = wkCard;

/* ===== Reminder Sentence ===== */
function rsUI() {
  $('rs').textContent = `Please set a daily phone alarm at ${$('rt').value || '20:00'} titled "English Fluency Practice: Read, Write, Listen, Speak".`;
}
$('rt').oninput = rsUI;
rsUI();
$('rcp').onclick = () => copy($('rs').textContent, 'Sentence copied for your phone alarm.', 'rm2');

/* ===== Manual Sync Code (Gzip base64) ===== */
const b64e = u => {
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s);
};
const b64d = t => {
  const s = atob(t.replace(/\s/g, ''));
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
};
async function gz(u, C) {
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new C('gzip'))).arrayBuffer());
}

$('syOut').onclick = async () => {
  const m = $('syMsg');
  const u = new TextEncoder().encode(JSON.stringify(S));
  let c;
  try {
    c = 'EFT1:' + b64e(await gz(u, CompressionStream));
  } catch (e) {
    c = 'EFT0:' + b64e(u);
  }
  $('sy').value = c;
  $('sy').select();
  let ok = false;
  try {
    await navigator.clipboard.writeText(c);
    ok = true;
  } catch (e) {}
  m.textContent = ok ? 'Sync code copied. Paste it on your other device.' : 'Code generated. Select all and copy.';
};

function mergeS(o) {
  if (!o || typeof o !== 'object' || !o.days) throw new Error('Invalid data');
  let n = 0;
  const sz = e => ST.filter(k => e[k]).length * 1000 + (e.text || '').length + (e.talk || '').length;
  Object.keys(o.days).forEach(d => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const a = S.days[d], b = o.days[d];
    if (!b || typeof b !== 'object') return;
    if (!a) { S.days[d] = b; n++; return; }
    const ta = a.ts || 0, tb = b.ts || 0;
    if (tb > ta || (tb === ta && sz(b) > sz(a))) { S.days[d] = b; n++; }
  });
  S.vocab = S.vocab || [];
  (o.vocab || []).forEach(v => {
    if (v && v.w && !S.vocab.some(x => x.w.toLowerCase() === v.w.toLowerCase())) S.vocab.push(v);
  });
  S.mist = S.mist || [];
  (o.mist || []).forEach(m => {
    if (m && !S.mist.some(x => x.a === m.a && x.b === m.b)) S.mist.push(m);
  });
  S.cards = S.cards || {};
  Object.keys(o.cards || {}).forEach(k => {
    const a = S.cards[k], b = o.cards[k];
    if (b && (!a || b.due > a.due)) S.cards[k] = b;
  });
  S.reviews = S.reviews || {};
  Object.keys(o.reviews || {}).forEach(k => {
    const a = S.reviews[k], b = o.reviews[k];
    if (b && (!a || (b.saved || '') > (a.saved || ''))) S.reviews[k] = b;
  });
  S.freeze = Object.assign({}, o.freeze, S.freeze);
  if (o.start && o.start < S.start) S.start = o.start;
  persist();
  load(cur);
  return n;
}

$('syIn').onclick = async () => {
  const m = $('syMsg');
  const t = $('sy').value.trim();
  try {
    let u;
    if (t.startsWith('EFT1:')) u = await gz(b64d(t.slice(5)), DecompressionStream);
    else if (t.startsWith('EFT0:')) u = b64d(t.slice(5));
    else throw new Error('Unrecognized format');
    const n = mergeS(JSON.parse(new TextDecoder().decode(u)));
    m.textContent = `Merged successfully: ${n} day(s) updated.`;
    $('sy').value = '';
  } catch (e) {
    m.textContent = 'Could not read that sync code. Please check and try again.';
  }
};
