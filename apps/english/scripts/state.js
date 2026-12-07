
'use strict';
const KEY = 'eng-tracker-v1';
const DIM = ['Grammar', 'Vocabulary', 'Fluency', 'Pronunciation', 'Coherence'];
const ST = ['read', 'sum', 'listen', 'speak'];
const $ = id => document.getElementById(id);

// Comprehensive XSS-safe escaping (Attribute + HTML context safe)
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const escRe = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tk = t => ((t || '').toLowerCase().match(/[a-z0-9']+/g) || []);
const W = t => (t || '').trim() ? t.trim().split(/\s+/).length : 0;

let S = { start: null, days: {}, vocab: [], mist: [], cards: {}, reviews: {}, targets: {}, freeze: {}, goal: 'C1' };
try {
  const r = localStorage.getItem(KEY);
  if (r) S = JSON.parse(r);
} catch (e) {}

let storageErrorTimer = null;
function reportStorageError(e) {
  console.error('Could not save English tracker data locally', e);
  const message = 'Local save failed. Your latest changes may be lost if you close this page.';
  if ($('msg')) $('msg').textContent = message;
  const toast = $('toast');
  if (toast) {
    toast.textContent = message;
    toast.classList.add('on');
    clearTimeout(storageErrorTimer);
    storageErrorTimer = setTimeout(() => toast.classList.remove('on'), 5000);
  }
}

const iso = d => {
  const x = new Date(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
};
let today = iso(new Date());
if (!S.start) S.start = today;

const persist = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { reportStorageError(e); }
  if (window.__onPersist) window.__onPersist();
};

const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return iso(d);
};
const diff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
const done = e => !!(e && ST.every(k => e[k]));
const avg = e => {
  if (!e || !e.sc) return null;
  const v = DIM.map(d => e.sc[d]).filter(x => x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const mean = a => a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
