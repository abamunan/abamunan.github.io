// Flat fields are the source of truth for totals; `entries` is a layer on top (decision A).
// reconcile(): never drops anything. If entries don't add up to the flat total (e.g. an older
// app version edited the day), the gap becomes ONE "legacy adjustment" entry per category.
import { round2 } from '../../shared/fmt.js';
const EPS = 0.005;
const byTs = (a, b) => (a.ts || 0) - (b.ts || 0);
const clone = o => JSON.parse(JSON.stringify(o ?? {}));

export function joinNotes(list) { return list.filter(e => e.note).slice().sort(byTs).map(e => e.note).join(' \u00B7 '); }

// Rewrite the flat fields of ONE category from its entries (amount, note, account, ts). Mutates doc.
export function regenFlat(doc, cat) {
  const list = (doc.entries || []).filter(e => e.cat === cat).sort(byTs);
  doc[cat] = round2(list.reduce((s, e) => s + e.amt, 0));
  const note = joinNotes(list), ts = Math.max(0, ...list.map(e => e.ts || 0));
  note ? (doc['note_' + cat] = note) : delete doc['note_' + cat];
  list[0]?.acct ? (doc['acct_' + cat] = list[0].acct) : delete doc['acct_' + cat];   // first entry's account
  ts ? (doc['ts_' + cat] = ts) : delete doc['ts_' + cat];
}

export function reconcile(src, catIds, { defaultAcct = null, now = Date.now() } = {}) {
  const doc = clone(src);
  let entries = Array.isArray(doc.entries) ? doc.entries.map(e => (e && typeof e.amt === 'string' && e.amt.trim() !== '' && Number.isFinite(Number(e.amt)) ? { ...e, amt: Number(e.amt) } : e)).filter(e => e && e.cat && typeof e.amt === 'number' && Number.isFinite(e.amt)) : [];   // "100" (text) is read as 100; anything else non-numeric is dropped and the flat total's gap becomes an adjustment
  const adjusted = [];
  for (const cat of catIds) {
    const flat = round2(Number(doc[cat]) || 0);
    const list = entries.filter(e => e.cat === cat);
    const gap = round2(flat - round2(list.reduce((s, e) => s + e.amt, 0)));
    if (Math.abs(gap) >= EPS) {
      const adj = list.find(e => e.adj);
      if (adj) { adj.amt = round2(adj.amt + gap); if (Math.abs(adj.amt) < EPS) entries = entries.filter(e => e !== adj); }
      else entries.push({ id: 'adj_' + cat, cat, amt: gap, acct: doc['acct_' + cat] || defaultAcct, note: list.length ? '' : (doc['note_' + cat] || ''), ts: doc['ts_' + cat] || now, adj: true });
      adjusted.push({ cat, amt: gap });
    } else if (list.length) {                      // totals agree; pick up account/note edits made by an older version
      const fa = doc['acct_' + cat];
      if (fa && list.every(e => e.acct === list[0].acct) && list[0].acct !== fa) list.forEach(e => { e.acct = fa; });
      if (list.length === 1 && !list[0].adj) list[0].note = doc['note_' + cat] || '';
    }
  }
  entries.sort(byTs);
  if (entries.length || Array.isArray(src?.entries)) doc.entries = entries; else delete doc.entries;
  return { doc, adjusted, changed: JSON.stringify(doc) !== JSON.stringify(src ?? {}) };
}

// ── Two copies of ONE day (two devices wrote the same date) ──
// Used by the cloud adapter on upload (data/keys.js CLOUD_MERGE) so a day is merged ENTRY BY ENTRY instead of the last writer replacing the whole document.
//   · entries are united by id; for an id both sides have, the copy with the newer stamp wins (stamp = `updatedAt`, else `ts`; a tie keeps this device's copy);
//   · `deletedEntries` = { entryId: removedAtMs } remembers removed entries: an entry is gone only if its removal time is >= its own stamp, so Undo / a restored
//     backup (stamped later) survives and removing it again beats that. The map only keeps ids that are still removed;
//   · the flat fields (the source of truth for totals) are rebuilt from the merged entries with regenFlat();
//   · `locked`: the newer document (by `updatedAt`) decides; a document that never set it has no opinion and inherits the other one's. `updatedAt` = the newer of the two,
//     and when the cloud contributed something the result is stamped "now", so devices that already pulled the cloud copy pick the merged one up.
// A copy without `entries` (written by an older app version: flat fields only) is first turned into entries with reconcile(), like the app does on the next edit.
// Nothing new from the cloud → this device's document is returned unchanged (same object).
const isFlatCat = (d, k) => typeof d[k] === 'number' && Number.isFinite(d[k]) && !/^(note|acct|ts)_/.test(k) && !/^(updatedAt|createdAt|locked|lockedAt|v|version|date|ts|total|schema)$|At$/.test(k);
const entryAt = e => Number(e?.updatedAt) || Number(e?.ts) || 0;
const canon = v => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const DELETED_ENTRIES_CAP = 300;
export function mergeDayDocs(local, remote) {
  const plain = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  if (!plain(local) || !plain(remote)) return local;
  const norm = d => reconcile(d, Object.keys(d).filter(k => isFlatCat(d, k)), { now: Number(d.updatedAt) || Date.now() }).doc;   // an entry made from old flat fields is as old as the document that held them
  const L = norm(local), R = norm(remote), tomb = {};
  for (const d of [R, L]) for (const [id, t] of Object.entries(plain(d.deletedEntries) || {})) if (Number(t) > 0) tomb[id] = Math.max(Number(t), tomb[id] || 0);
  const byId = new Map(), loose = [];
  for (const e of Array.isArray(R.entries) ? R.entries : []) if (e && e.id != null) byId.set(e.id, e);
  for (const e of Array.isArray(L.entries) ? L.entries : []) { if (!e) continue; if (e.id == null) { loose.push(e); continue; } const o = byId.get(e.id); byId.set(e.id, o && entryAt(o) > entryAt(e) ? o : e); }
  const entries = [...byId.values()].filter(e => { const t = tomb[e.id]; return t == null || t < entryAt(e); }).concat(loose).sort(byTs);
  const out = { ...R, ...L, entries }, cats = new Set(entries.map(e => e.cat));
  for (const d of [L, R]) { for (const k of Object.keys(d)) if (isFlatCat(d, k)) cats.add(k); for (const e of Array.isArray(d.entries) ? d.entries : []) if (e?.cat) cats.add(e.cat); }
  for (const cat of cats) regenFlat(out, cat);
  const alive = new Set(entries.map(e => e.id)), dead = Object.entries(tomb).filter(([id]) => !alive.has(id)).sort((a, b) => b[1] - a[1]).slice(0, DELETED_ENTRIES_CAP);
  dead.length ? (out.deletedEntries = Object.fromEntries(dead)) : delete out.deletedEntries;
  const lu = Number(L.updatedAt) || 0, ru = Number(R.updatedAt) || 0, hasLock = d => typeof d.locked === 'boolean', first = ru > lu ? R : L, second = first === R ? L : R;
  if (hasLock(first)) out.locked = first.locked; else if (hasLock(second)) out.locked = second.locked; else delete out.locked;
  out.updatedAt = Math.max(lu, ru);
  if (canon({ ...out, updatedAt: 0 }) === canon({ ...local, updatedAt: 0 })) return local;
  out.updatedAt = Math.max(lu, ru + 1, Date.now());
  return out;
}
