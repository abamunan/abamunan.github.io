// Regression tests for the findings in MONEYTRACKER.md (MT-01 ...). Run from the repo root:  node apps/money/tests/audit-mt.mjs
// Each finding has a test taken from its audit probe (p01, p02, ...) that FAILS on the code as audited and passes after the fix.
// Uses the REAL store.js, storage.js, backup.js, sync.js and firestore.js (only the Firebase SDK is an in-memory fake).
// Two "devices" = two separate localStorages sharing one fake cloud; a device can have a clock that runs ahead or behind.
// A failing test does not stop the file: every test is reported, and the exit code is 1 if any failed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const devs = {}; let cur = 'A';
const mem = () => (devs[cur] ||= {});
globalThis.window = { localStorage: {
  getItem: k => (k in mem() ? mem()[k] : null),
  setItem: (k, v) => { if (globalThis.__failKey === k && globalThis.__failSkip > 0) { globalThis.__failSkip--; } else if (globalThis.__quota || globalThis.__failKey === k) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } mem()[k] = String(v); },
  removeItem: k => { delete mem()[k]; }, get length() { return Object.keys(mem()).length; }, key: i => Object.keys(mem())[i] ?? null }, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const cloud = {}, ver = {}, clone = x => JSON.parse(JSON.stringify(x));
globalThis.__fakeFs = {
  doc: (_d, ...seg) => ({ path: seg.slice(2).join('/') }), collection: (_d, ...seg) => ({ coll: seg.slice(2).join('/') }),
  async getDoc(ref) { const d = cloud[ref.path]; return { exists: () => d !== undefined, data: () => clone(d) }; },
  // every write bumps the document's version; a transaction only commits if the documents it read still have the version it saw (Firestore's optimistic concurrency), else it retries (5 attempts)
  commitDoc(path, data) { if (globalThis.__poison === path) { const e = new Error('refused'); e.code = 'permission-denied'; throw e; } cloud[path] = clone(data); ver[path] = (ver[path] || 0) + 1; },
  async setDoc(ref, data) { globalThis.__fakeFs.commitDoc(ref.path, data); },
  async deleteDoc(ref) { delete cloud[ref.path]; ver[ref.path] = (ver[ref.path] || 0) + 1; },
  async runTransaction(_d, fn) {
    for (let attempt = 1; attempt <= 5; attempt++) {
      if (globalThis.__txError) { const e = new Error('tx'); e.code = globalThis.__txError; throw e; }
      const reads = new Map(), writes = [], tx = { async get(ref) { reads.set(ref.path, ver[ref.path] || 0); return globalThis.__fakeFs.getDoc(ref); }, set(ref, data) { writes.push([ref.path, data]); } };
      globalThis.__txAttempts = (globalThis.__txAttempts || 0) + 1; await fn(tx);
      for (const [p] of writes) globalThis.__beforeCommit?.(p);                                          // test hook: another device writes between our read and our commit
      if ([...reads].every(([p, v]) => (ver[p] || 0) === v)) { for (const [p, d] of writes) globalThis.__fakeFs.commitDoc(p, d); return; }
    }
    const e = new Error('Transaction failed all retries'); e.code = 'aborted'; throw e;
  },
  async getDocs(c) { return { docs: Object.entries(cloud).filter(([p, d]) => p.startsWith(c.coll + '/') && (c.since == null || Number(d.updatedAt) > c.since)).map(([p, d]) => ({ id: p.slice(c.coll.length + 1), data: () => clone(d) })) }; },
  query: (r, w) => ({ coll: r.coll, since: w?.v }), where: (f, op, v) => ({ f, op, v })
};
let src = readFileSync(new URL('../../shared/firestore.js', import.meta.url), 'utf8');
const swap = (from, to) => { assert.ok(src.includes(from), 'firestore.js changed shape, update this test: ' + from); src = src.replace(from, to); };
swap("import { auth, db } from '../../firebase-config.js';", "const auth = { currentUser: { uid: 'u1' } }; const db = {};");
swap("const fs = () => fsP || (fsP = import(BASE + 'firebase-firestore.js'));", 'const fs = async () => globalThis.__fakeFs;');
const { firestoreRemote, mergeSpecial } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const { createStore, StorageFullError } = await import('../../shared/store.js');
const { createRepo } = await import('../data/storage.js');
const { initialSync } = await import('../data/sync.js');
const { CLOUD_MERGE, META, NEW_KEYS } = await import('../data/keys.js');
const { parseBackup, planImport } = await import('../data/backup.js');
const { accountBalances } = await import('../domain/totals.js');

const settle = () => new Promise(r => setTimeout(r, 40));
const T = new Date(2026, 10, 20, 12);
let tick = 0;
// skew: how far this device's clock is ahead (+) or behind (-) real time, in ms. Every call of now() is later than the one before.
const mk = (device, { remote = true, skew = 0 } = {}) => { cur = device;
  const store = createStore({ outboxKey: 'mt2_outbox_v1', strictOutbox: true, remote: remote ? firestoreRemote({ overwrite: true, merge: CLOUD_MERGE }) : null });
  return { store, repo: createRepo({ store, backupGuard: async () => true, today: () => T, now: () => Date.now() + skew + (++tick) }), device }; };
const on = d => { cur = d.device; return d; };
const flush = async d => { on(d); await d.store.flush(); await settle(); };
const sync = async d => { on(d); return initialSync(d.repo, d.store, () => {}); };
const reset = () => { for (const k of Object.keys(devs)) delete devs[k]; for (const k of Object.keys(cloud)) delete cloud[k]; for (const k of Object.keys(ver)) delete ver[k]; globalThis.__quota = false; globalThis.__poison = null; globalThis.__failKey = null; globalThis.__failSkip = 0; globalThis.__beforeCommit = null; globalThis.__txError = null; globalThis.__txAttempts = 0; };
const LED = META.ledger, DEB = META.debts;
const bal = d => accountBalances({ accounts: d.repo.settings.accounts, days: [], ledger: d.repo.settings.ledger, debts: d.repo.settings.debts, expIds: [], incIds: [], defaultAcct: 'cash' });
const localOf = d => { const s = d.repo.settings; return { days: Object.fromEntries(d.repo.listDays().map(x => [x.key, x.doc])), expense: s.expense, income: s.income, accounts: s.accounts, goal: s.goal, ledger: s.ledger, debts: s.debts, lastAccounts: s.lastAccounts, templates: s.templates }; };
// What the PREVIOUS app version shows from a cloud ledger / debts document: it only knows the plain `deleted` id list.
const oldAppIds = (doc, list) => { const dead = new Set(doc.deleted || []); return doc[list].filter(x => !dead.has(x.id)).map(x => x.id); };
const ids = l => l.map(x => x.id).sort();
const DAY = 'moneytracker/2026_11_20';
const remoteFor = () => firestoreRemote({ overwrite: true, merge: CLOUD_MERGE });
const goOffline = d => { on(d); d.store.setRemote(null); };
const goOnline = async d => { on(d); await d.store.setRemote(remoteFor()); await settle(); };
const cats = doc => (doc?.entries || []).map(e => `${e.cat}:${e.amt}`).sort();
const dayOf = d => d.repo.getDay(2026, 10, 20);

let passed = 0, failed = 0;
const t = async (name, fn) => { reset(); try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e?.message || e).split('\n').slice(0, 4).join('\n       ')); } };

// ───────────────────────── MT-01: Undo of a deleted Add money / Transfer row ─────────────────────────
await t('MT-01 (p01): Undo of a deleted Add money row survives the next upload, the next pull and a second device', async () => {
  const a = mk('A'); on(a);
  a.repo.addBalance('cash', 500); await flush(a);
  const id = a.repo.settings.ledger[0].id;
  const ev = a.repo.removeLedgerEvent(id); await flush(a);
  assert.equal(cloud[LED].events.length, 0, 'the delete reached the cloud');
  on(a); a.repo.restoreLedgerEvent(ev); await flush(a);
  assert.equal(a.repo.settings.ledger.length, 1, 'the row is back on screen');
  assert.equal(cloud[LED].events.length, 1, 'the cloud keeps the event after Undo');
  await sync(a);
  assert.equal(a.repo.settings.ledger.length, 1, 'still there after the next pull on this device');
  assert.equal(bal(a).cash, 500, 'the balance is back');
  const b = mk('B'); await sync(b);
  assert.equal(b.repo.settings.ledger.length, 1, 'a second device receives it'); assert.equal(bal(b).cash, 500);
});

await t('MT-01: delete → Undo → delete again stays deleted everywhere, and Undo works again after that', async () => {
  const a = mk('A'); on(a); a.repo.addBalance('cash', 300); await flush(a);
  const id = a.repo.settings.ledger[0].id;
  const ev1 = a.repo.removeLedgerEvent(id); await flush(a);
  on(a); a.repo.restoreLedgerEvent(ev1); await flush(a);
  assert.equal(cloud[LED].events.length, 1, 'restored once');
  const ev2 = a.repo.removeLedgerEvent(id); await flush(a);
  assert.equal(cloud[LED].events.length, 0, 'the second delete reaches the cloud');
  assert.ok(cloud[LED].deleted.includes(id), 'and is remembered in the old id list too');
  await sync(a); assert.equal(a.repo.settings.ledger.length, 0, 'stays deleted after the next pull');
  const b = mk('B'); await sync(b); assert.equal(b.repo.settings.ledger.length, 0, 'a second device does not get it back'); assert.equal(bal(b).cash, 0);
  on(a); a.repo.restoreLedgerEvent(ev2); await flush(a);
  assert.equal(cloud[LED].events.length, 1, 'a second Undo works too'); await sync(b); assert.equal(b.repo.settings.ledger.length, 1);
});

await t('MT-01: a device that never saw the delete / Undo cannot undo the Undo, and a later delete on it wins', async () => {
  const a = mk('A'), b = mk('B');
  on(a); a.repo.addBalance('cash', 500); await flush(a); const id = a.repo.settings.ledger[0].id;
  await sync(b);                                                                      // B has the row, then goes quiet
  on(a); const ev = a.repo.removeLedgerEvent(id); await flush(a); a.repo.restoreLedgerEvent(ev); await flush(a);
  on(b); b.repo.addBalance('cash', 7); await flush(b);                                // B is stale: its copy of the row is older than the restored one
  assert.equal(cloud[LED].events.length, 2, 'both rows are in the cloud');
  assert.ok(cloud[LED].events.some(e => e.id === id), 'the restored row survived B\'s upload');
  on(b); b.repo.removeLedgerEvent(id); await flush(b);
  assert.ok(!cloud[LED].events.some(e => e.id === id), 'B deleting it afterwards wins');
  await sync(a); assert.equal(a.repo.settings.ledger.length, 1, 'A follows the delete'); assert.equal(bal(a).cash, 7);
});

await t('MT-01: the old plain `deleted` list is still written (and only names removed rows), so an older app copy keeps working', async () => {
  const a = mk('A'); on(a);
  a.repo.addBalance('cash', 100); a.repo.addDebt({ type: 'lent', person: 'Rafi', amount: 50, accountId: 'cash', date: '2026-11-01' }); await flush(a);
  const lid = a.repo.settings.ledger[0].id, did = a.repo.settings.debts[0].id;
  const ev = a.repo.removeLedgerEvent(lid); a.repo.removeDebt(did); await flush(a);
  assert.deepEqual(cloud[LED].deleted, [lid]); assert.deepEqual(cloud[DEB].deleted, [did]);
  assert.ok(Number(cloud[LED].deletedAt?.[lid]) > 1 && Number(cloud[DEB].deletedAt?.[did]) > 1, 'removal times are written as deletedAt: { id: ms }');
  assert.deepEqual(oldAppIds(cloud[LED], 'events'), [], 'an older copy drops the removed row');
  on(a); a.repo.restoreLedgerEvent(ev); await flush(a);
  assert.deepEqual(cloud[LED].deleted, [], 'after Undo the old list no longer names the row');
  assert.deepEqual(oldAppIds(cloud[LED], 'events'), [lid], 'so an older copy keeps it');
  assert.ok(!(lid in (cloud[LED].deletedAt || {})), 'and the cloud document carries no stale removal time for a row that is alive');
  const tomb = JSON.parse(mem()['mt2_tombstones_v1']);
  assert.deepEqual(tomb.ledger, []); assert.deepEqual(tomb.debts, [did]); assert.ok(Number(tomb.debtsAt[did]) > 1, 'local tombstone keeps the old arrays and adds times');
});

await t('MT-01: ledger events and debts get an updatedAt when created, edited and restored', async () => {
  const a = mk('A', { remote: false }); on(a);
  a.repo.addBalance('cash', 10); a.repo.addDebt({ type: 'borrowed', person: 'Sima', amount: 20, accountId: 'cash', date: '2026-11-01' });
  const e0 = a.repo.settings.ledger[0], d0 = a.repo.settings.debts[0];
  assert.ok(e0.updatedAt > 0 && d0.updatedAt > 0, 'created with a stamp');
  a.repo.updateLedgerEvent(e0.id, 11); a.repo.addDebtPayment(d0.id, { amount: 5 });
  assert.ok(a.repo.settings.ledger[0].updatedAt > e0.updatedAt && a.repo.settings.debts[0].updatedAt > d0.updatedAt, 'edited: stamp moves forward');
  const before = a.repo.settings.ledger[0].updatedAt; a.repo.saveLedger(a.repo.settings.ledger.slice()); assert.equal(a.repo.settings.ledger[0].updatedAt, before, 'saving an unchanged row does not move its stamp');
  const ev = a.repo.removeLedgerEvent(e0.id); a.repo.restoreLedgerEvent(ev);
  assert.ok(a.repo.settings.ledger[0].updatedAt > before, 'restored: stamped again, later than the removal');
});

await t('MT-01: a device whose clock is BEHIND still deletes and restores a row that a fast-clock device stamped', async () => {
  const a = mk('A', { skew: 3_600_000 }), b = mk('B');
  on(a); a.repo.addBalance('cash', 100); await flush(a); const id = a.repo.settings.ledger[0].id;
  await sync(b); assert.equal(b.repo.settings.ledger.length, 1);
  on(b); const ev = b.repo.removeLedgerEvent(id); await flush(b);
  assert.equal(cloud[LED].events.length, 0, 'the delete is not ignored just because B\'s clock is an hour behind');
  await sync(a); assert.equal(a.repo.settings.ledger.length, 0);
  on(b); b.repo.restoreLedgerEvent(ev); await flush(b);
  assert.equal(cloud[LED].events.length, 1, 'Undo on the slow clock beats the removal');
  await sync(a); assert.equal(a.repo.settings.ledger.length, 1);
});

await t('MT-01: a failed Undo (storage full) changes nothing — memory and storage keep the same tombstone', async () => {
  const a = mk('A', { remote: false }); on(a);
  a.repo.addBalance('cash', 40); const id = a.repo.settings.ledger[0].id; const ev = a.repo.removeLedgerEvent(id);
  const rawBefore = mem()['mt2_tombstones_v1'], ledBefore = mem()['mt_ledger_v1'];
  globalThis.__quota = true; assert.throws(() => a.repo.restoreLedgerEvent(ev), /full/i); globalThis.__quota = false;
  assert.equal(a.repo.settings.ledger.length, 0); assert.ok(a.repo.settings.tomb.ledger.includes(id), 'the in-memory tombstone is untouched');
  assert.equal(mem()['mt2_tombstones_v1'], rawBefore); assert.equal(mem()['mt_ledger_v1'], ledBefore);
  a.repo.restoreLedgerEvent(ev); assert.equal(a.repo.settings.ledger.length, 1, 'Undo works once there is space again');
});

await t('MT-01 back-compat: old localStorage (no ledgerAt / debtsAt) and old cloud documents (no deletedAt) still load and behave', async () => {
  cur = 'A'; const ls = window.localStorage;
  ls.setItem('mt_ledger_v1', JSON.stringify([{ id: 'lgOld', type: 'add', accountId: 'cash', amount: 40, ts: '2026-11-01T00:00:00.000Z' }]));
  ls.setItem('mt2_tombstones_v1', JSON.stringify({ ledger: ['lgGone'], debts: ['dtGone'] }));
  const d = mk('A', { remote: false }), r = d.repo;
  assert.equal(r.settings.ledger.length, 1); assert.deepEqual(r.settings.tomb.ledger, ['lgGone']); assert.deepEqual(r.settings.tomb.debts, ['dtGone']);
  const ev = (id, extra = {}) => ({ id, type: 'add', accountId: 'cash', amount: 1, ts: '2026-11-02T00:00:00.000Z', ...extra });
  r.applyRemote.ledger({ events: [ev('lgGone'), ev('lgKept'), ev('lgNew', { updatedAt: 5000 })], deleted: ['lgGone', 'lgNew'] });          // a document written by the previous version
  assert.deepEqual(ids(r.settings.ledger), ['lgKept', 'lgNew'], 'an unstamped row named in the old list is removed; a stamped (newer) one is not');
  const removed = r.removeLedgerEvent('lgKept'); assert.ok(removed);
  const tomb = JSON.parse(mem()['mt2_tombstones_v1']); assert.ok(tomb.ledger.includes('lgGone') && tomb.ledger.includes('lgKept'), 'old ids are kept'); assert.ok(Number(tomb.ledgerAt.lgKept) > 1);
  const r2 = mk('A', { remote: false }).repo; assert.deepEqual(ids(r2.settings.ledger), ['lgNew'], 'reloads the same after a restart'); assert.ok(r2.settings.tomb.ledger.includes('lgKept'));
});

await t('MT-01: mergeSpecial rules for time-stamped tombstones (removed iff deletedAt >= updatedAt; legacy ids = time 1; newer copy wins)', async () => {
  const M = CLOUD_MERGE[LED], e = (id, updatedAt, amount = 1) => (updatedAt == null ? { id, amount } : { id, amount, updatedAt });
  const run = (local, remote) => mergeSpecial({ events: [], deleted: [], deletedAt: {}, ...local }, { events: [], deleted: [], deletedAt: {}, ...remote }, M, 1000);
  let r = run({ deleted: ['X'], deletedAt: { X: 100 } }, { events: [e('X', 100)] });                                // equal time: removed
  assert.deepEqual(r.events, []); assert.deepEqual(r.deleted, ['X']); assert.deepEqual(r.deletedAt, { X: 100 });
  r = run({ events: [e('X', 200)] }, { deleted: ['X'], deletedAt: { X: 150 } });                                    // restored (200) after the removal (150)
  assert.deepEqual(r.events.map(x => x.id), ['X']); assert.deepEqual(r.deleted, [], 'old list does not name an alive row'); assert.deepEqual(r.deletedAt, {});
  r = run({ events: [e('L1'), e('L2', 7)] }, { deleted: ['L1', 'L2'] });                                            // legacy ids are time 1
  assert.deepEqual(r.events.map(x => x.id), ['L2']); assert.deepEqual(r.deleted, ['L1']); assert.deepEqual(r.deletedAt, {}, 'no invented times for legacy ids');
  const now = 2_000_000_000_000, expired = now - 401 * 24 * 60 * 60 * 1000;
  r = mergeSpecial({ events: [e('old', expired - 1)], deleted: [], deletedAt: {} }, { events: [], deleted: ['old'], deletedAt: { old: expired } }, M, now);
  assert.deepEqual(r.events.map(x => x.id), ['old'], 'timestamped tombstones older than 400 days expire');
  r = run({ events: [e('Y', 300)] }, { deletedAt: { Y: 400 } }); assert.deepEqual(r.events, [], 'a removal newer than the row wins'); assert.deepEqual(r.deleted, ['Y']);
  r = run({ events: [e('Z', 100, 1)] }, { events: [e('Z', 200, 2)] }); assert.equal(r.events[0].amount, 2, 'the newer copy wins');
  r = run({ events: [e('Z', 100, 1)] }, { events: [e('Z', 100, 2)] }); assert.equal(r.events[0].amount, 1, 'a tie keeps this device');
  r = run({ events: [e('W', 5)] }, { events: [e('V', 6)] }); assert.deepEqual(r.events.map(x => x.id).sort(), ['V', 'W'], 'union by id');
  const local = { events: [e('K', 1)], deleted: [], deletedAt: {} }; assert.equal(mergeSpecial(local, null, M), local, 'no cloud copy: written as is');
  r = mergeSpecial({ events: [e('Q', 9999)], deleted: [] }, { events: [], deleted: ['Q'] }, { list: 'events', deleted: 'deleted' });   // a config without `at` keeps the old rule
  assert.deepEqual(r.events, [], 'old rule (used by nothing else today): an id in the list stays deleted whatever its stamp');
});

await t('MT-01 guard: the pull side and the upload side apply the same removal rule to the same cloud document', async () => {
  const M = CLOUD_MERGE[LED]; let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const names = ['a', 'b', 'c', 'd', 'e', 'f'], stamps = [null, 1, 2, 5, 10];
  for (let i = 0; i < 150; i++) {
    const doc = { events: [], deleted: [], deletedAt: {} };
    for (const n of names) { if (rnd(3)) { const u = stamps[rnd(stamps.length)]; doc.events.push(u == null ? { id: n, type: 'add', accountId: 'cash', amount: 1, ts: 'x' } : { id: n, type: 'add', accountId: 'cash', amount: 1, ts: 'x', updatedAt: u }); } if (rnd(3) === 0) doc.deleted.push(n); if (rnd(3) === 0) doc.deletedAt[n] = [1, 2, 5, 10][rnd(4)]; }
    const up = mergeSpecial({ events: [], deleted: [], deletedAt: {} }, doc, M).events.map(x => x.id).sort();
    reset(); const r = mk('G', { remote: false }).repo; r.applyRemote.ledger(doc);
    assert.deepEqual(ids(r.settings.ledger), up, 'same alive rows for ' + JSON.stringify(doc));
  }
});

// ───────────────────────── MT-02: restoring a backup that holds rows deleted after the backup ─────────────────────────
for (const mode of ['merge', 'replace']) {
  await t(`MT-02 (p02): importing a backup (${mode}) that holds an Add money row and a debt deleted since keeps them after sync, restart and on a second device`, async () => {
    const a = mk('A'); on(a);
    a.repo.addBalance('cash', 700); a.repo.addDebt({ type: 'lent', person: 'Rafi', amount: 300, accountId: 'cash', date: '2026-11-01' });
    await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 50 }); await flush(a);
    const backup = JSON.stringify(a.repo.snapshot()), lid = a.repo.settings.ledger[0].id, did = a.repo.settings.debts[0].id;
    on(a); a.repo.removeLedgerEvent(lid); a.repo.removeDebt(did); await flush(a);
    assert.equal(cloud[LED].events.length + cloud[DEB].items.length, 0, 'both are gone before the restore');
    const res = parseBackup(backup); assert.ok(res.ok);
    on(a); a.repo.applyImport(planImport({ mode, local: localOf(a), payload: res.payload, cloudDayIds: Object.keys(cloud).filter(k => k.startsWith('moneytracker/')).map(k => k.slice(13)) }), res.payload);
    assert.equal(a.repo.settings.ledger.length, 1); assert.equal(a.repo.settings.debts.length, 1);
    await flush(a);
    assert.equal(cloud[LED].events.length, 1, 'the cloud keeps the restored Add money row'); assert.equal(cloud[DEB].items.length, 1, 'and the restored debt');
    assert.ok(!cloud[LED].deleted.includes(lid) && !cloud[DEB].deleted.includes(did), 'the old id lists no longer name them');
    await sync(a); assert.equal(a.repo.settings.ledger.length, 1, 'after the next app start (ledger)'); assert.equal(a.repo.settings.debts.length, 1, '(debts)');
    const b = mk('B'); await sync(b); assert.equal(b.repo.settings.ledger.length, 1); assert.equal(b.repo.settings.debts.length, 1); assert.equal(bal(b).cash, 400, '700 added, 300 lent');
    on(a); a.repo.removeLedgerEvent(lid); a.repo.removeDebt(did); await flush(a); await sync(b);
    assert.equal(b.repo.settings.ledger.length + b.repo.settings.debts.length, 0, 'deleting them again afterwards sticks');
  });
}

await t('MT-02: an import restores rows even when this device clock is behind the clock that deleted them', async () => {
  const a = mk('A', { skew: 3_600_000 }), b = mk('B');
  on(a); a.repo.addBalance('cash', 250); a.repo.addDebt({ type: 'borrowed', person: 'Sima', amount: 80, accountId: 'cash', date: '2026-11-01' }); await flush(a);
  const backup = JSON.stringify(a.repo.snapshot());
  on(a); a.repo.removeLedgerEvent(a.repo.settings.ledger[0].id); a.repo.removeDebt(a.repo.settings.debts[0].id); await flush(a);
  await sync(b); assert.equal(b.repo.settings.ledger.length + b.repo.settings.debts.length, 0);
  const res = parseBackup(backup); on(b); b.repo.applyImport(planImport({ mode: 'merge', local: localOf(b), payload: res.payload, cloudDayIds: [] }), res.payload);
  assert.equal(b.repo.settings.ledger.length, 1); await flush(b);
  assert.equal(cloud[LED].events.length, 1); assert.equal(cloud[DEB].items.length, 1);
  await sync(a); assert.equal(a.repo.settings.ledger.length, 1); assert.equal(a.repo.settings.debts.length, 1);
});

await t('MT-02: rows an import REPLACE leaves out are removed with a time, and a later Undo of that import (re-import) brings them back', async () => {
  const a = mk('A'); on(a); a.repo.addBalance('cash', 90); await flush(a);
  const full = JSON.stringify(a.repo.snapshot()), lid = a.repo.settings.ledger[0].id;
  const empty = JSON.stringify({ version: 1, exportedAt: 'x', categories: { expense: a.repo.settings.expense, income: a.repo.settings.income }, goal: 0, accounts: a.repo.settings.accounts, ledger: [], debts: [], days: {} });
  const r1 = parseBackup(empty); on(a); a.repo.applyImport(planImport({ mode: 'replace', local: localOf(a), payload: r1.payload, cloudDayIds: [] }), r1.payload); await flush(a);
  assert.equal(cloud[LED].events.length, 0); assert.ok(Number(cloud[LED].deletedAt?.[lid]) > 1, 'the row Replace dropped has a removal time');
  const r2 = parseBackup(full); on(a); a.repo.applyImport(planImport({ mode: 'replace', local: localOf(a), payload: r2.payload, cloudDayIds: [] }), r2.payload); await flush(a);
  assert.equal(cloud[LED].events.length, 1, 'importing the earlier file again brings the row back'); await sync(a); assert.equal(a.repo.settings.ledger.length, 1);
});

// ───────────────────────── MT-03: two devices write the same day ─────────────────────────
await t('MT-03 (p06): two devices add to the SAME day while one is offline: every entry survives in the cloud and on both screens', async () => {
  const a = mk('A'), b = mk('B');
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100, note: 'A lunch' }); await flush(a);
  await sync(b); assert.deepEqual(cats(dayOf(b)), ['lunch:100']);
  goOffline(b); on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'transport', amt: 40, note: 'B bus' });
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 250, note: 'A dinner' }); await flush(a);
  await goOnline(b); await flush(b);
  assert.deepEqual(cats(cloud[DAY]), ['dinner:250', 'lunch:100', 'transport:40'], 'the cloud holds all three entries');
  assert.equal(cloud[DAY].dinner, 250); assert.equal(cloud[DAY].lunch, 100); assert.equal(cloud[DAY].transport, 40);
  assert.equal(cloud[DAY].note_dinner, 'A dinner', 'the flat fields are rebuilt from the merged entries');
  await sync(a); assert.deepEqual(cats(dayOf(a)), ['dinner:250', 'lunch:100', 'transport:40'], 'device A sees B\'s entry');
  await sync(b); assert.deepEqual(cats(dayOf(b)), ['dinner:250', 'lunch:100', 'transport:40'], 'device B sees A\'s entry'); assert.equal(dayOf(b).dinner, 250);
});

await t('MT-03: both devices offline add to the same day, then come online one after the other: nothing is lost', async () => {
  const a = mk('A'), b = mk('B');
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 }); await flush(a); await sync(b);
  goOffline(a); goOffline(b);
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 250 }); on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'transport', amt: 40 });
  await goOnline(a); await flush(a); assert.deepEqual(cats(cloud[DAY]), ['dinner:250', 'lunch:100']);
  await goOnline(b); await flush(b); assert.deepEqual(cats(cloud[DAY]), ['dinner:250', 'lunch:100', 'transport:40']);
  await sync(a); await sync(b);
  assert.deepEqual(cats(dayOf(a)), cats(dayOf(b))); assert.equal(cats(dayOf(a)).length, 3);
});

await t('MT-03: edits to DIFFERENT entries of one day on two devices both survive; on the SAME entry the newer edit wins', async () => {
  const a = mk('A'), b = mk('B');
  on(a); const lunch = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 })).entry, bus = (await a.repo.addEntry(2026, 10, 20, { cat: 'transport', amt: 40 })).entry; await flush(a); await sync(b);
  goOffline(b); on(b); await b.repo.updateEntry(2026, 10, 20, lunch.id, { amt: 120 });
  on(a); await a.repo.updateEntry(2026, 10, 20, bus.id, { amt: 55 }); await flush(a);
  await goOnline(b); await flush(b);
  assert.deepEqual(cats(cloud[DAY]), ['lunch:120', 'transport:55'], 'each device\'s edit is kept');
  assert.equal(cloud[DAY].lunch, 120); assert.equal(cloud[DAY].transport, 55);
  await sync(a); await sync(b);
  goOffline(b); on(b); await b.repo.updateEntry(2026, 10, 20, lunch.id, { amt: 130 });          // B edits first ...
  on(a); await a.repo.updateEntry(2026, 10, 20, lunch.id, { amt: 140 }); await flush(a);           // ... A edits the same entry later
  await goOnline(b); await flush(b);
  assert.equal(cloud[DAY].lunch, 140, 'the later edit wins, B\'s upload does not overwrite it');
});

await t('MT-03: a delete on one device and an add on another: the delete sticks and the add survives', async () => {
  const a = mk('A'), b = mk('B');
  on(a); const e1 = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 })).entry; await flush(a); await sync(b);
  goOffline(b); on(b); await b.repo.deleteEntry(2026, 10, 20, e1.id);
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 250 }); await flush(a);
  await goOnline(b); await flush(b);
  assert.deepEqual(cats(cloud[DAY]), ['dinner:250'], 'lunch stays deleted, dinner is kept'); assert.equal(cloud[DAY].lunch, 0); assert.equal(cloud[DAY].dinner, 250);
  assert.ok(Number(cloud[DAY].deletedEntries?.[e1.id]) > 0, 'the removal is remembered in the day document');
  await sync(a); assert.deepEqual(cats(dayOf(a)), ['dinner:250'], 'A follows the delete'); await sync(b); assert.deepEqual(cats(dayOf(b)), ['dinner:250']);
});

await t('MT-03: a stale edit made BEFORE the other device\'s delete loses; an edit made AFTER the delete survives', async () => {
  const a = mk('A'), b = mk('B');
  on(a); const e1 = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 })).entry, e2 = (await a.repo.addEntry(2026, 10, 20, { cat: 'transport', amt: 40 })).entry; await flush(a); await sync(b);
  goOffline(b);
  on(b); await b.repo.updateEntry(2026, 10, 20, e1.id, { amt: 111 });                                  // B edits lunch first
  on(a); await a.repo.deleteEntry(2026, 10, 20, e1.id); await a.repo.deleteEntry(2026, 10, 20, e2.id); await flush(a);   // then A deletes both
  on(b); await b.repo.updateEntry(2026, 10, 20, e2.id, { amt: 44 });                                   // B edits transport AFTER A deleted it
  await goOnline(b); await flush(b);
  assert.deepEqual(cats(cloud[DAY]), ['transport:44'], 'lunch (edit older than the delete) is gone, transport (edit newer than the delete) survives');
  assert.equal(cloud[DAY].lunch, 0); assert.equal(cloud[DAY].transport, 44);
});

await t('MT-03: Undo of a deleted entry survives sync, a second device and a second delete', async () => {
  const a = mk('A'), b = mk('B');
  on(a); const e = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100, note: 'x' })).entry; await flush(a);
  const { removed } = await a.repo.deleteEntry(2026, 10, 20, e.id); await flush(a); assert.deepEqual(cats(cloud[DAY]), []);
  await a.repo.restoreEntry(2026, 10, 20, removed); await flush(a);
  assert.deepEqual(cats(cloud[DAY]), ['lunch:100'], 'the cloud keeps the restored entry'); assert.equal(cloud[DAY].lunch, 100);
  assert.ok(!(e.id in (cloud[DAY].deletedEntries || {})), 'no stale removal for an entry that is alive');
  await sync(a); assert.deepEqual(cats(dayOf(a)), ['lunch:100']); await sync(b); assert.deepEqual(cats(dayOf(b)), ['lunch:100']);
  on(a); await a.repo.deleteEntry(2026, 10, 20, e.id); await flush(a); await sync(b);
  assert.deepEqual(cats(dayOf(b)), [], 'deleting it again sticks');
});

await t('MT-03: moving an entry to another day: gone from the old day, present on the new one, on both devices', async () => {
  const a = mk('A'), b = mk('B');
  on(a); const e = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 })).entry; await flush(a); await sync(b);
  on(a); await a.repo.moveEntry([2026, 10, 20], [2026, 10, 21], e.id); await flush(a);
  assert.deepEqual(cats(cloud[DAY]), []); assert.deepEqual(cats(cloud['moneytracker/2026_11_21']), ['lunch:100']);
  await sync(b); assert.deepEqual(cats(dayOf(b)), []); assert.deepEqual(cats(b.repo.getDay(2026, 10, 21)), ['lunch:100']);
});

await t('MT-03: the day lock follows the newest write; a device that never touched the lock inherits it', async () => {
  const a = mk('A'), b = mk('B');
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 }); await flush(a); await sync(b);
  on(a); a.repo.setManualLock(2026, 10, 20, true); await flush(a); assert.equal(cloud[DAY].locked, true);
  on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 50 }); await flush(b);            // B's write is newer but B never saw the lock
  assert.deepEqual(cats(cloud[DAY]), ['dinner:50', 'lunch:100']); assert.equal(cloud[DAY].locked, true, 'the manual lock is not lost');
  await sync(a); on(a); a.repo.setManualLock(2026, 10, 20, false); await flush(a);
  assert.equal(cloud[DAY].locked, false, 'an explicit unlock made later wins');
});

await t('MT-03 back-compat: a day document written by the previous version (flat fields only, or entries without stamps) still loads and merges', async () => {
  const a = mk('A');
  cloud[DAY] = { lunch: 100, note_lunch: 'old', acct_lunch: 'cash', ts_lunch: 1000, updatedAt: 1000 };                              // flat-only document
  await sync(a); on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 50 }); await flush(a);
  assert.equal(cloud[DAY].lunch, 100, 'the old flat amount is kept'); assert.equal(cloud[DAY].dinner, 50); assert.equal(cats(cloud[DAY]).length, 2);
  reset(); const b = mk('B');
  const old = { lunch: 50, note_lunch: '', acct_lunch: 'cash', ts_lunch: 1766212345678, entries: [{ id: 'eOld', cat: 'lunch', amt: 50, acct: 'cash', note: '', ts: 1766212345678 }], updatedAt: 1766212345999 };
  cloud[DAY] = clone(old); cur = 'B'; window.localStorage.setItem('mt_2026_11_20', JSON.stringify(old)); const b2 = mk('B');
  on(b2); await b2.repo.deleteEntry(2026, 10, 20, 'eOld'); await flush(b2);
  assert.deepEqual(cats(cloud[DAY]), [], 'deleting an entry that has no stamp reaches the cloud'); assert.ok(Number(cloud[DAY].deletedEntries.eOld) >= 1766212345678);
  const c = mk('C'); await sync(c); assert.deepEqual(cats(dayOf(c)), []);
});

await t('MT-03: legacy documents on BOTH sides (flat fields only): no crash, the newer category value wins', async () => {
  const a = mk('A'); cur = 'A';
  cloud[DAY] = { lunch: 100, acct_lunch: 'cash', ts_lunch: 1000, updatedAt: 1000 };
  window.localStorage.setItem('mt_2026_11_20', JSON.stringify({ lunch: 60, acct_lunch: 'cash', ts_lunch: 2000, updatedAt: 2000 }));
  const a2 = mk('A'); on(a2); a2.store.push(DAY, { lunch: 60, acct_lunch: 'cash', ts_lunch: 2000, updatedAt: 2000 }); await flush(a2);
  assert.equal(cloud[DAY].lunch, 60); assert.equal(cats(cloud[DAY]).length, 1);
});

await t('MT-03: entries and deletions carry stamps: updatedAt on every new / edited / restored / moved-account entry, tombstones only after a delete', async () => {
  const d = mk('A', { remote: false }); on(d);
  const e0 = (await d.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 10, acct: 'bkash' })).entry; let day = dayOf(d);
  assert.ok(day.entries[0].updatedAt > 0, 'created with a stamp'); assert.ok(!('deletedEntries' in day), 'no tombstone key until something is deleted');
  const s0 = day.entries[0].updatedAt; await d.repo.updateEntry(2026, 10, 20, e0.id, { amt: 11 }); const s1 = dayOf(d).entries[0].updatedAt; assert.ok(s1 > s0, 'edited: stamp moves forward');
  d.repo.setManualLock(2026, 10, 20, true); assert.equal(dayOf(d).entries[0].updatedAt, s1, 'locking the day does not touch entry stamps');
  await d.repo.deleteAccount('bkash', 'cash'); assert.equal(dayOf(d).entries[0].acct, 'cash'); const s2 = dayOf(d).entries[0].updatedAt; assert.ok(s2 > s1, 'moved to another account: stamp moves forward');
  const { removed } = await d.repo.deleteEntry(2026, 10, 20, e0.id, { unlocked: true }); day = dayOf(d);
  assert.ok(day.deletedEntries[e0.id] >= s2, 'removal is stamped, never older than the entry it removes');
  await d.repo.restoreEntry(2026, 10, 20, removed, { unlocked: true }); day = dayOf(d);
  assert.ok(day.entries[0].updatedAt > s2, 'restored: stamped later than the removal'); assert.ok(!('deletedEntries' in day), 'an alive entry has no tombstone');
});

await t('MT-03 (unit): mergeDayDocs — union by id, newer stamp wins (tie = this device), removal iff time >= stamp, flat fields rebuilt, lock and updatedAt rules', async () => {
  const { mergeDayDocs, regenFlat } = await import('../domain/reconcile.js'); assert.equal(typeof mergeDayDocs, 'function', 'reconcile.js exports mergeDayDocs');
  const E = (id, cat, amt, ts, extra = {}) => ({ id, cat, amt, acct: 'cash', note: '', ts, ...extra });
  const day = (entries, extra = {}) => { const d = { entries: entries.map(x => ({ ...x })), updatedAt: 1000, ...extra }; for (const c of new Set(entries.map(e => e.cat))) regenFlat(d, c); return d; };
  let r = mergeDayDocs(day([E('a', 'lunch', 100, 1)]), day([E('b', 'dinner', 250, 2)]));
  assert.deepEqual(r.entries.map(e => e.id), ['a', 'b']); assert.equal(r.lunch, 100); assert.equal(r.dinner, 250); assert.ok(r.updatedAt > 1000, 'a merge that took something from the cloud is stamped newer than the cloud copy');
  r = mergeDayDocs(day([E('a', 'lunch', 10, 1, { updatedAt: 100 })]), day([E('a', 'lunch', 20, 1, { updatedAt: 200 })])); assert.equal(r.entries[0].amt, 20); assert.equal(r.lunch, 20);
  r = mergeDayDocs(day([E('a', 'lunch', 10, 1, { updatedAt: 100 })]), day([E('a', 'lunch', 20, 1, { updatedAt: 100 })])); assert.equal(r.entries[0].amt, 10, 'tie keeps this device');
  r = mergeDayDocs(day([], { deletedEntries: { a: 100 }, lunch: 0 }), day([E('a', 'lunch', 10, 1, { updatedAt: 100 })]));
  assert.deepEqual(r.entries, [], 'removal time == stamp: removed'); assert.equal(r.lunch, 0); assert.ok(!('note_lunch' in r) && !('ts_lunch' in r), 'flat fields of a category with no entries are cleared'); assert.deepEqual(r.deletedEntries, { a: 100 });
  r = mergeDayDocs(day([], { deletedEntries: { a: 99 } }), day([E('a', 'lunch', 10, 1, { updatedAt: 100 })])); assert.deepEqual(r.entries.map(e => e.id), ['a'], 'removal older than the stamp: alive'); assert.ok(!('deletedEntries' in r), 'no tombstone kept for an alive entry');
  r = mergeDayDocs(day([E('n', 'lunch', 5, 7)], { deletedEntries: { x: 50 } }), day([E('x', 'lunch', 1, 7)])); assert.deepEqual(r.entries.map(e => e.id), ['n'], 'an entry without updatedAt is judged by its ts');
  const same = day([E('a', 'lunch', 100, 1)]), cloudCopy = day([E('a', 'lunch', 100, 1)], { updatedAt: 900 }); assert.equal(mergeDayDocs(same, cloudCopy), same, 'nothing new from the cloud: this device\'s document is returned as is');
  assert.equal(mergeDayDocs(same, null), same); assert.equal(mergeDayDocs(same, 'x'), same);
  assert.equal(mergeDayDocs(day([E('a', 'lunch', 1, 1)], { updatedAt: 2000 }), day([E('b', 'lunch', 1, 2)], { updatedAt: 1000, locked: true })).locked, true, 'newer document has no opinion: inherits the lock');
  assert.equal(mergeDayDocs(day([E('a', 'lunch', 1, 1)], { updatedAt: 1000, locked: true }), day([E('b', 'lunch', 1, 2)], { updatedAt: 2000, locked: false })).locked, false, 'newer explicit value wins');
  assert.ok(!('locked' in mergeDayDocs(day([E('a', 'lunch', 1, 1)]), day([E('b', 'lunch', 1, 2)]))), 'nobody set a lock: none is invented');
  r = mergeDayDocs(day([E('a', 'lunch', 1, 1)], { extraLocal: 1, shared: 'L' }), day([E('b', 'lunch', 1, 2)], { extraRemote: 2, shared: 'R' })); assert.equal(r.extraLocal, 1); assert.equal(r.extraRemote, 2); assert.equal(r.shared, 'L', 'other keys: this device wins');
});

await t('MT-03: a legacy cloud day (flat fields, no ts_ field) does not override a newer local edit of the same category', async () => {
  const { mergeDayDocs } = await import('../domain/reconcile.js'); assert.equal(typeof mergeDayDocs, 'function', 'reconcile.js exports mergeDayDocs');
  const local = { entries: [{ id: 'adj_lunch', cat: 'lunch', amt: 70, acct: 'cash', note: '', ts: 500, adj: true, updatedAt: 3000 }], lunch: 70, acct_lunch: 'cash', ts_lunch: 500, updatedAt: 3000 };
  const r = mergeDayDocs(local, { lunch: 100, acct_lunch: 'cash', updatedAt: 1000 });                     // written long before, by a version that never wrote ts_lunch
  assert.equal(r.lunch, 70, 'the newer local value stays'); assert.equal(r.entries.length, 1);
  const r2 = mergeDayDocs({ lunch: 60, acct_lunch: 'cash', ts_lunch: 2000, updatedAt: 2000 }, { lunch: 100, acct_lunch: 'cash', updatedAt: 5000 });
  assert.equal(r2.lunch, 100, 'and a legacy cloud value written LATER than a legacy local one wins');
});

await t('MT-03: importing a backup brings back an entry that was deleted after the backup, and survives the cloud and a second device', async () => {
  const a = mk('A'); on(a); const e = (await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 })).entry; await flush(a);
  const backup = JSON.stringify(a.repo.snapshot()); await a.repo.deleteEntry(2026, 10, 20, e.id); await flush(a); assert.deepEqual(cats(cloud[DAY]), []);
  const res = parseBackup(backup); on(a); a.repo.applyImport(planImport({ mode: 'merge', local: localOf(a), payload: res.payload, cloudDayIds: ['2026_11_20'] }), res.payload);
  assert.deepEqual(cats(dayOf(a)), ['lunch:100']); await flush(a);
  assert.deepEqual(cats(cloud[DAY]), ['lunch:100'], 'the cloud keeps the restored entry'); await sync(a); assert.deepEqual(cats(dayOf(a)), ['lunch:100']);
  const b = mk('B'); await sync(b); assert.deepEqual(cats(dayOf(b)), ['lunch:100']);
});

await t('MT-03: import REPLACE of a day drops the entries the backup does not have, in the cloud and on a second device, and they stay dropped', async () => {
  const a = mk('A'), b = mk('B'); on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 });
  const backup = JSON.stringify(a.repo.snapshot()); await a.repo.addEntry(2026, 10, 20, { cat: 'transport', amt: 40 }); await flush(a); await sync(b); assert.equal(cats(dayOf(b)).length, 2);
  const res = parseBackup(backup); on(a); a.repo.applyImport(planImport({ mode: 'replace', local: localOf(a), payload: res.payload, cloudDayIds: ['2026_11_20'] }), res.payload); await flush(a);
  assert.deepEqual(cats(cloud[DAY]), ['lunch:100'], 'the extra entry is gone from the cloud'); assert.equal(cloud[DAY].transport, 0);
  await sync(b); assert.deepEqual(cats(dayOf(b)), ['lunch:100'], 'and from the other device');
  on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 5 }); await flush(b); assert.deepEqual(cats(cloud[DAY]), ['dinner:5', 'lunch:100'], 'the dropped entry does not come back with the next upload');
});

// ───────────────────────── MT-05: read-merge-write of a shared document must be a transaction ─────────────────────────
await t('MT-05 (p13): two devices flush a merged document at the same moment (30 ms between read and write): both writes survive', async () => {
  const a = mk('A'), b = mk('B'); const real = globalThis.__fakeFs.getDoc;
  globalThis.__fakeFs.getDoc = async ref => { const snap = await real(ref); await new Promise(r => setTimeout(r, 30)); return snap; };          // network latency between read and write
  try {
    goOffline(a); goOffline(b); on(a); a.repo.addBalance('cash', 100); on(b); b.repo.addBalance('bkash', 200);                            // both add an event offline
    on(a); a.store.setRemote(remoteFor()); on(b); b.store.setRemote(remoteFor());
    await Promise.all([(cur = 'A', a.store.flush()), (cur = 'B', b.store.flush())]); await settle(); await settle();
  } finally { globalThis.__fakeFs.getDoc = real; }
  assert.deepEqual(cloud[LED].events.map(e => e.amount).sort(), [100, 200], 'the cloud holds both events');
  await sync(a); assert.equal(a.repo.settings.ledger.length, 2, 'device A still shows both after its next pull'); await sync(b); assert.equal(b.repo.settings.ledger.length, 2);
  goOffline(a); goOffline(b);
});

await t('MT-05: a write that lands between the read and the commit makes the transaction retry with fresh data, and the other write survives', async () => {
  const a = mk('A'); on(a); a.repo.addBalance('cash', 100); let fired = 0;
  globalThis.__beforeCommit = path => { if (path === LED && fired++ === 0) globalThis.__fakeFs.commitDoc(LED, { events: [{ id: 'lgOther', type: 'add', accountId: 'bkash', amount: 7, ts: '2026-11-20T00:00:00.000Z', updatedAt: 1 }], deleted: [], deletedAt: {} }); };
  await flush(a);
  assert.deepEqual(cloud[LED].events.map(e => e.amount).sort((x, y) => x - y), [7, 100], 'the concurrent write is merged, not erased');
  assert.ok(globalThis.__txAttempts >= 2, 'the merge was redone after the first commit was refused'); assert.equal(a.store.pendingCount(), 0); goOffline(a);
});

await t('MT-05: when the transaction keeps losing (contention), the write stays queued for a retry, is not parked as failed, and goes through later', async () => {
  const a = mk('A'); on(a); a.repo.addBalance('cash', 100);
  globalThis.__beforeCommit = path => { if (path === LED) globalThis.__fakeFs.commitDoc(LED, cloud[LED] || { events: [], deleted: [], deletedAt: {} }); };   // someone else writes every time
  await flush(a); assert.equal(a.store.pendingCount(), 1, 'still queued'); assert.equal(a.store.failedCount(), 0, 'not parked');
  globalThis.__beforeCommit = null; await flush(a); assert.equal(a.store.pendingCount(), 0); assert.equal(cloud[LED].events.length, 1); goOffline(a);
});

await t('MT-05: a "failed-precondition" / "aborted" from the transaction is a temporary error (retried), a rules refusal still parks the write', async () => {
  const a = mk('A'); on(a); a.repo.addBalance('cash', 100);
  for (const code of ['failed-precondition', 'aborted']) { globalThis.__txError = code; await flush(a); assert.equal(a.store.failedCount(), 0, code + ' is not parked'); assert.equal(a.store.pendingCount(), 1, code + ' stays queued'); }
  globalThis.__txError = null; await flush(a); assert.equal(a.store.pendingCount(), 0); assert.equal(cloud[LED].events.length, 1);
  globalThis.__poison = LED; on(a); a.repo.addBalance('cash', 5); await flush(a); assert.equal(a.store.failedCount(), 1, 'permission-denied is still parked'); goOffline(a);
});

// ───────────────────────── MT-06: a write that cannot be queued durably must fail, not be half saved ─────────────────────────
await t('MT-06 (p07): storage nearly full (the entry fits, the upload record does not): the add fails with "Storage is full", nothing is half saved, nothing is lost later', async () => {
  const a = mk('A'), other = mk('B'), DK = 'mt_2026_11_20';
  on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100, note: 'old' }); await flush(a);
  await sync(other); on(other); await other.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 50 }); await flush(other);
  goOffline(a); const rawBefore = mem()[DK], outBefore = mem()['mt2_outbox_v1']; globalThis.__failKey = 'mt2_outbox_v1';
  let err = null; try { await a.repo.addEntry(2026, 10, 20, { cat: 'extra', amt: 999, note: 'must not be reported as saved' }); } catch (e) { err = e; }
  assert.ok(err instanceof StorageFullError, 'the user is told the storage is full (got: ' + (err && err.message) + ')');
  assert.equal(mem()[DK], rawBefore, 'the day is exactly as before: nothing half saved'); assert.deepEqual(cats(dayOf(a)), ['lunch:100']); assert.equal(a.store.pendingCount(), 0); assert.equal(mem()['mt2_outbox_v1'], outBefore);
  globalThis.__failKey = null; const a2 = mk('A'); await sync(a2); assert.deepEqual(cats(dayOf(a2)), ['dinner:50', 'lunch:100'], 'after restart + pull the screen matches the cloud: no ghost entry');
  on(a2); await a2.repo.addEntry(2026, 10, 20, { cat: 'extra', amt: 999 }); await flush(a2); assert.ok(cats(cloud[DAY]).includes('extra:999'), 'once there is room the same add works and is uploaded');
});

await t('MT-06: the same for every kind of save (Add money, remove row, debt, account, deleted-days list): memory and storage stay exactly as before and the error is "Storage is full"', async () => {
  const a = mk('A', { remote: false }); on(a); a.repo.addBalance('cash', 50); const id0 = a.repo.settings.ledger[0].id;
  const ops = { 'Add money': r => r.addBalance('cash', 70), 'remove row': r => r.removeLedgerEvent(id0), 'add debt': r => r.addDebt({ type: 'lent', person: 'X', amount: 5, accountId: 'cash', date: '2026-11-01' }),
    'add account': r => r.addAccount({ label: 'Wallet' }), 'deleted-days list': r => r.recordDeletedDays(['2026_11_19']) };
  for (const [name, run] of Object.entries(ops)) {
    const before = JSON.stringify(mem()), memBefore = JSON.stringify(a.repo.settings), pending = a.store.pendingCount(); globalThis.__failKey = 'mt2_outbox_v1';
    let err = null; try { run(a.repo); } catch (e) { err = e; } globalThis.__failKey = null;
    assert.ok(err instanceof StorageFullError, name + ': throws "Storage is full" (got: ' + (err && err.message) + ')');
    assert.equal(JSON.stringify(mem()), before, name + ': storage unchanged'); assert.equal(JSON.stringify(a.repo.settings), memBefore, name + ': memory unchanged'); assert.equal(a.store.pendingCount(), pending, name + ': nothing queued');
  }
  a.repo.addBalance('cash', 70); assert.equal(a.repo.settings.ledger.length, 2, 'and with room again the save works');
});

await t('MT-06: store.save / store.drop put their own local write back when the upload record cannot be saved', async () => {
  cur = 'A'; const st = createStore({ outboxKey: 'mt2_outbox_v1', strictOutbox: true, remote: null }); st.save('k1', { a: 1 }, 'p/1'); const outRaw = mem()['mt2_outbox_v1']; globalThis.__failKey = 'mt2_outbox_v1';
  assert.throws(() => st.drop('k1', 'p/1'), e => e instanceof StorageFullError); assert.deepEqual(st.get('k1'), { a: 1 }, 'a failed drop leaves the document in place');
  assert.throws(() => st.save('k1', { a: 2 }, 'p/1'), e => e instanceof StorageFullError); assert.deepEqual(st.get('k1'), { a: 1 }, 'a failed save restores the old value');
  assert.throws(() => st.save('k2', { b: 1 }, 'p/2'), e => e instanceof StorageFullError); assert.equal(st.getRaw('k2'), null, 'a failed save of a NEW key leaves no key behind');
  assert.equal(mem()['mt2_outbox_v1'], outRaw); assert.equal(st.pendingCount(), 1); assert.equal(JSON.parse(outRaw)['p/1'].data.a, 1, 'the queued upload is still the old value');
});

await t('MT-06 guard: a store WITHOUT strictOutbox (Health, Diary) behaves exactly as before: the save works, the upload stays queued in memory, no error', async () => {
  cur = 'A'; const st = createStore({ outboxKey: 'mt2_outbox_v1', remote: null }); globalThis.__failKey = 'mt2_outbox_v1';
  st.save('k1', { a: 1 }, 'p/1'); assert.deepEqual(st.get('k1'), { a: 1 }); assert.ok(st.isPending('p/1')); st.drop('k1', 'p/1'); assert.equal(st.getRaw('k1'), null); assert.ok(st.isPending('p/1'));
});

await t('MT-06 guard: a best-effort queued write (rollback) is kept in memory when it cannot be persisted: no error, and a pull never overwrites it', async () => {
  cur = 'A'; const st = createStore({ strictOutbox: true, outboxKey: 'mt2_outbox_v1', remote: { async get() { return { v: 'cloud' }; }, async set() { return new Promise(() => {}); }, async del() {}, async list() { return []; } } });
  globalThis.__failKey = 'mt2_outbox_v1'; st.push('p/x', { v: 'local' }, { strict: false }); assert.ok(st.isPending('p/x'));
  let applied = null; assert.equal(await st.pullDoc('p/x', d => { applied = d; }), false); assert.equal(applied, null, 'the unsent local write is not replaced by the cloud copy');
  globalThis.__failKey = null; st.push('p/y', { v: 1 }); const q = JSON.parse(mem()['mt2_outbox_v1']); assert.ok(q['p/x'] && q['p/y'], 'the next successful save persists the earlier one too');
});

await t('MT-06: an import that cannot queue its uploads fails with "Storage is full" and is rolled back completely (the original error is not masked)', async () => {
  const a = mk('A', { remote: false }); on(a); a.repo.addBalance('cash', 100); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 10 });
  const backup = JSON.stringify(a.repo.snapshot()); a.repo.addBalance('cash', 5); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 20 });
  const local = () => JSON.stringify(Object.fromEntries(Object.entries(mem()).filter(([k]) => k !== 'mt2_outbox_v1'))), before = local(), memBefore = JSON.stringify(a.repo.settings);
  const res = parseBackup(backup); globalThis.__failKey = 'mt2_outbox_v1'; let err = null;
  try { a.repo.applyImport(planImport({ mode: 'replace', local: localOf(a), payload: res.payload, cloudDayIds: [] }), res.payload); } catch (e) { err = e; } globalThis.__failKey = null;
  assert.ok(err instanceof StorageFullError, 'the import reports "Storage is full" (got: ' + (err && err.message) + ')');
  assert.equal(local(), before, 'every local key is back as it was'); assert.equal(JSON.stringify(a.repo.settings), memBefore);
});

// ───────────────────────── MT-04: deleting an account must move debt repayments too ─────────────────────────
await t('MT-04 (p03): lent 1000 from bKash, 300 repaid to bKash, delete bKash into Card: balances are exactly what they were (Card takes bKash), total unchanged', async () => {
  const a = mk('A', { remote: false }); on(a); const r = a.repo;
  r.addDebt({ type: 'lent', person: 'Rafi', amount: 1000, accountId: 'bkash', date: '2026-11-01' }); r.addDebtPayment(r.settings.debts[0].id, { amount: 300, date: '2026-11-05', accountId: 'bkash' });
  const bal = () => accountBalances({ accounts: r.settings.accounts, days: [], ledger: r.settings.ledger, debts: r.settings.debts, expIds: [], incIds: [], defaultAcct: r.defaultAcct() }), sum = o => Object.values(o).reduce((x, y) => x + y, 0);
  const before = bal(); assert.equal(before.bkash, -700); assert.equal(before.cash, 0);
  const res = await r.deleteAccount('bkash', 'card'), after = bal();
  assert.equal(after.card, (before.card || 0) + before.bkash, 'Card takes over bKash: -700'); assert.equal(after.cash, before.cash, 'Cash is not touched (it was +300 before the fix)'); assert.ok(!('bkash' in after));
  assert.equal(sum(after), sum(before), 'the total is unchanged'); assert.ok(r.settings.debts[0].payments.every(p => p.accountId !== 'bkash'), 'no repayment still points at the deleted account'); assert.equal(res.debts, 1);
});

await t('MT-04: a repayment into the deleted account of a debt that belongs to ANOTHER account moves too, is counted, uploaded, and a second device agrees', async () => {
  const a = mk('A'), b = mk('B'); on(a); const r = a.repo;
  r.addDebt({ type: 'lent', person: 'Rafi', amount: 500, accountId: 'cash', date: '2026-11-01' }); r.addDebtPayment(r.settings.debts[0].id, { amount: 200, date: '2026-11-05', accountId: 'bkash' }); await flush(a);
  const bal = d => accountBalances({ accounts: d.repo.settings.accounts, days: [], ledger: d.repo.settings.ledger, debts: d.repo.settings.debts, expIds: [], incIds: [], defaultAcct: d.repo.defaultAcct() });
  const before = bal(a); assert.equal(before.cash, -500); assert.equal(before.bkash, 200);
  on(a); const res = await r.deleteAccount('bkash', 'card'); await flush(a);
  assert.equal(res.debts, 1, 'the debt counts as moved because a repayment of it moved'); const after = bal(a); assert.equal(after.cash, -500); assert.equal(after.card, 200, 'the repayment now lands in Card');
  assert.equal(cloud[DEB].items[0].payments[0].accountId, 'card', 'the cloud copy is updated');
  await sync(b); assert.deepEqual(bal(b), after, 'device B computes the same balances');
});

await t('MT-04 (unit): P.deleteAccount remaps payments, counts each affected debt once, leaves other debts as the same objects, and does not touch its inputs', async () => {
  const P = await import('../domain/plan.js'), accounts = [{ id: 'cash', opening: 0 }, { id: 'bkash', opening: 0 }, { id: 'card', opening: 0 }];
  const debts = [{ id: 'd1', accountId: 'bkash', payments: [{ id: 'p1', accountId: 'bkash', amount: 1 }, { id: 'p2', amount: 2 }] }, { id: 'd2', accountId: 'cash', payments: [{ id: 'p3', accountId: 'bkash', amount: 3 }] },
    { id: 'd3', accountId: 'cash', payments: [{ id: 'p4', accountId: 'cash', amount: 4 }] }, { id: 'd4', accountId: 'cash' }], frozen = JSON.stringify(debts);
  const r = P.deleteAccount(accounts, debts, 'bkash', 'card', []);
  assert.equal(JSON.stringify(debts), frozen, 'inputs untouched'); assert.equal(r.moved.debts, 2, 'd1 (own account + a repayment) counts once, d2 (only a repayment) counts');
  assert.equal(r.debts[0].accountId, 'card'); assert.deepEqual(r.debts[0].payments.map(p => p.accountId), ['card', undefined], 'a repayment without its own account keeps following the debt');
  assert.equal(r.debts[1].accountId, 'cash'); assert.equal(r.debts[1].payments[0].accountId, 'card'); assert.equal(r.debts[2], debts[2]); assert.equal(r.debts[3], debts[3]);
});

// ───────────────────────── MT-07: a device with a slow clock must not stay invisible ─────────────────────────
await t('MT-07 (p05): another device writes with a clock 2 h slow: the next full pull (at most every 6 h) delivers it, and in between nothing is re-read', async () => {
  const a = mk('A'), b = mk('B', { skew: -2 * 3600 * 1000 });
  await sync(a);                                                                                                                              // A: first start = full pull
  on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 120, note: 'from phone B' }); await flush(b);
  assert.ok(Date.now() - cloud[DAY].updatedAt > 100 * 60 * 1000, 'the cloud copy looks about 2 h old');
  for (let i = 1; i <= 3; i++) { const rep = await sync(a); assert.equal(rep.days, 0, `a quick incremental sync #${i} reads nothing`); assert.deepEqual(cats(dayOf(a)), []); }
  const m = a.store.get(NEW_KEYS.sync); on(a); a.store.set(NEW_KEYS.sync, { ...m, lastFull: Date.now() - 7 * 3600 * 1000 });                    // 7 hours since the last full pull
  const rep = await sync(a); assert.ok(rep.days >= 1, 'a full pull happens after 6 h'); assert.deepEqual(cats(dayOf(a)), ['lunch:120'], 'B\'s entry arrived');
  assert.equal((await sync(a)).days, 0, 'and the next sync is incremental again'); assert.ok(Number.isFinite(a.store.get(NEW_KEYS.sync).lastFull), 'the time of the last full pull is remembered');
});

await t('MT-07: a sync marker written by the previous version (no lastFull): its last sync counts as the last full pull; one older than 6 h gets a full pull', async () => {
  const a = mk('A'); cloud[DAY] = { lunch: 5, acct_lunch: 'cash', ts_lunch: 1, updatedAt: 1000 };                                              // an old document, far outside the incremental window
  cur = 'A'; window.localStorage.setItem(NEW_KEYS.sync, JSON.stringify({ last: Date.now() - 60 * 1000 }));
  assert.equal((await sync(a)).days, 0, 'a minute ago: incremental, no extra full pull just because of the upgrade');
  window.localStorage.setItem(NEW_KEYS.sync, JSON.stringify({ last: Date.now() - 7 * 3600 * 1000 }));
  const rep = await sync(a); assert.equal(rep.days, 1, '7 h ago: full pull'); assert.equal((await sync(a)).days, 0, 'then incremental');
});

// ───────────────────────── MT-08: Remove all data must reach the other devices ─────────────────────────
await t('MT-08 (p04): after "Remove all data" on A, device B loses the ledger, debts and custom categories too, and cannot write them back', async () => {
  const a = mk('A'), b = mk('B'); on(a); a.repo.addBalance('cash', 900); a.repo.addDebt({ type: 'borrowed', person: 'Shafi', amount: 400, accountId: 'cash', date: '2026-11-02' });
  a.repo.addCategory('expense', { label: 'Pets', icon: 'p' }); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 80 }); await flush(a);
  const defaults = a.repo.settings.expense.length - 1; await sync(b); await flush(b);
  assert.equal(b.repo.settings.ledger.length, 1); assert.equal(b.repo.settings.expense.length, defaults + 1);
  const cloudIds = Object.keys(cloud).filter(k => k.startsWith('moneytracker/')).map(k => k.slice(13)); on(a); a.repo.wipeAll(cloudIds); await flush(a);
  assert.ok(cloud[LED] && cloud[DEB] && cloud[META.settings], 'the cloud documents are rewritten as empty, not deleted'); assert.deepEqual(cloud[LED].events, []); assert.deepEqual(cloud[DEB].items, []);
  await sync(b); assert.equal(b.repo.settings.ledger.length, 0, 'B: ledger gone'); assert.equal(b.repo.settings.debts.length, 0, 'B: debts gone'); assert.equal(b.repo.settings.expense.length, defaults, 'B: custom category gone'); assert.equal(b.repo.listDays().length, 0, 'B: days gone');
  on(b); await b.repo.addEntry(2026, 10, 21, { cat: 'lunch', amt: 10 }); b.repo.addBalance('cash', 1); await flush(b);
  await sync(a); assert.equal(a.repo.settings.ledger.length, 1, 'A has only B\'s NEW row, not the old one'); assert.equal(a.repo.settings.ledger[0].amount, 1); assert.equal(a.repo.settings.debts.length, 0); assert.equal(a.repo.settings.expense.length, defaults);
});

await t('MT-08: a device that never saw the wipe uploads its old data: the wipe wins (removed rows, custom categories and old defaults stay removed)', async () => {
  const a = mk('A'), b = mk('B'); on(a); a.repo.addBalance('cash', 900); a.repo.addCategory('expense', { label: 'Pets', icon: 'p' }); await flush(a); await sync(b);
  const defaults = a.repo.settings.expense.length - 1; goOffline(b); on(b); b.repo.setBudgets({ lunch: 500 }); b.repo.addBalance('cash', 5);                // B edits offline, stale
  on(a); a.repo.wipeAll([]); await flush(a); await goOnline(b); await flush(b);
  assert.deepEqual(cloud[LED].events.map(e => e.amount), [5], 'B\'s own new row (5) survives, the wiped 900 does not'); assert.equal(cloud[META.settings].expense.length, defaults, 'Pets stays removed');
  assert.equal(cloud[META.settings].expense.find(x => x.id === 'lunch').budget || 0, 0, 'A\'s reset of the defaults is newer than B\'s old budget edit');
});

await t('MT-08: Remove all is all-or-nothing: if an upload cannot be queued (storage full) everything is put back', async () => {
  const a = mk('A', { remote: false }); on(a); a.repo.addBalance('cash', 100); a.repo.addCategory('expense', { label: 'Pets', icon: 'p' }); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 10 }); await a.repo.addEntry(2026, 10, 21, { cat: 'lunch', amt: 20 });
  const local = () => JSON.stringify(Object.fromEntries(Object.entries(mem()).filter(([k]) => k !== 'mt2_outbox_v1'))), before = local(), memBefore = JSON.stringify(a.repo.settings);
  globalThis.__failKey = 'mt2_outbox_v1'; globalThis.__failSkip = 2; let err = null; try { a.repo.wipeAll([]); } catch (e) { err = e; } globalThis.__failKey = null;     // the first two day removals are queued, the next upload record does not fit
  assert.ok(err instanceof StorageFullError, 'the user is told (got: ' + (err && err.message) + ')'); assert.equal(local(), before, 'every local key is back, including the two days'); assert.equal(JSON.stringify(a.repo.settings), memBefore);
});

await t('MT-08: wipe keeps working offline / signed out: the empty documents wait in the queue and win when the account is connected later', async () => {
  const a = mk('A'), c = mk('C'); on(a); a.repo.addBalance('cash', 900); await flush(a); await sync(c); goOffline(c);
  on(c); const id = c.repo.settings.ledger[0].id; c.repo.wipeAll([]); assert.equal(c.repo.settings.ledger.length, 0); assert.ok(c.store.isPending(LED), 'the wiped ledger is queued, not lost');
  await goOnline(c); await flush(c); assert.deepEqual(cloud[LED].events, [], 'the cloud copy is cleared when C connects'); assert.ok(cloud[LED].deleted.includes(id));
});

// ───────────────────────── MT-09: editing a debt's amount keeps "settled" honest ─────────────────────────
await t('MT-09 (p09): raising the amount of a fully repaid debt reopens it; lowering an open debt to exactly what is paid settles it', async () => {
  const a = mk('A', { remote: false }); on(a); const r = a.repo, P = await import('../domain/plan.js');
  const cash = () => accountBalances({ accounts: r.settings.accounts, days: [], ledger: r.settings.ledger, debts: r.settings.debts, expIds: [], incIds: [], defaultAcct: 'cash' }).cash, d = () => r.settings.debts[0];
  r.addDebt({ type: 'lent', person: 'Rafi', amount: 1000, accountId: 'cash', date: '2026-11-01' }); const id = d().id; r.addDebtPayment(id, { amount: 1000, date: '2026-11-05', accountId: 'cash' });
  assert.equal(d().settled, true); assert.equal(cash(), 0);
  r.updateDebt(id, { amount: 1500 });
  assert.equal(d().settled, false, 'reopened'); assert.ok(!d().settledDate, 'no settled date'); assert.equal(P.debtRemaining(d()), 500); assert.equal(cash(), -500); assert.equal(P.debtTotals(r.settings.debts).receive, 500, 'the Debts card shows what is owed');
  r.addDebtPayment(id, { amount: 200, date: '2026-11-06', accountId: 'cash' }); r.updateDebt(id, { amount: 1200 });          // open, paid 1200, amount lowered to exactly that
  assert.equal(d().settled, true, 'settled'); assert.ok(d().settledDate, 'with a date'); assert.equal(P.debtRemaining(d()), 0); assert.equal(cash(), 0); assert.equal(P.debtTotals(r.settings.debts).receive, 0);
});

await t('MT-09: other edits never change "settled"; a debt settled with "Mark repaid" or without repayments (old model) is handled consistently', async () => {
  const a = mk('A', { remote: false }); on(a); const r = a.repo, P = await import('../domain/plan.js'), d = i => r.settings.debts[i];
  r.addDebt({ type: 'borrowed', person: 'Sima', amount: 300, accountId: 'cash', date: '2026-11-01' }); r.addDebtPayment(d(0).id, { amount: 100, date: '2026-11-02', accountId: 'cash' }); r.setDebtSettled(d(0).id, true);       // repaid with an automatic payment of the rest
  r.updateDebt(d(0).id, { person: 'Sima R', note: 'x' }); assert.equal(d(0).settled, true, 'renaming does not reopen'); r.updateDebt(d(0).id, { amount: 300 }); assert.equal(d(0).settled, true, 'same amount: still settled');
  r.updateDebt(d(0).id, { amount: 350 }); assert.equal(d(0).settled, false, 'more borrowed than repaid: open again'); assert.equal(P.debtRemaining(d(0)), 50);
  r.addDebt({ type: 'lent', person: 'Old', amount: 200, accountId: 'cash', date: '2026-11-01' }); r.setDebtSettled(d(1).id, true);                                                                                          // no repayments recorded
  r.updateDebt(d(1).id, { amount: 250 }); assert.equal(d(1).settled, true, 'a settled debt without recorded repayments (old model) keeps its status');
  r.addDebt({ type: 'lent', person: 'Fresh', amount: 100, accountId: 'cash', date: '2026-11-01' }); r.updateDebt(d(2).id, { amount: 120 }); assert.equal(d(2).settled, false, 'an untouched open debt stays open');
});

// ───────────────────────── MT-10: a refused write must not vanish from the screen ─────────────────────────
await t('MT-10 (p14): a write the cloud refused (parked as failed) is not replaced by the next pull, and is delivered by Retry', async () => {
  const a = mk('A'); on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 100 }); await flush(a);
  globalThis.__poison = DAY; on(a); await a.repo.addEntry(2026, 10, 20, { cat: 'dinner', amt: 300 }); await flush(a);
  assert.equal(a.store.failedCount(), 1); assert.deepEqual(cats(dayOf(a)), ['dinner:300', 'lunch:100']);
  on(a); a.store.remove(NEW_KEYS.sync); await sync(a);                                                                                       // a full pull
  assert.deepEqual(cats(dayOf(a)), ['dinner:300', 'lunch:100'], 'the unsynced dinner is still on the screen'); assert.equal(a.store.failedCount(), 1, 'and still listed as not synced');
  globalThis.__poison = null; on(a); await a.store.retryFailed(); await settle(); assert.deepEqual(cats(cloud[DAY]), ['dinner:300', 'lunch:100'], 'Retry delivers it'); assert.equal(a.store.failedCount(), 0);
  await sync(a); assert.deepEqual(cats(dayOf(a)), ['dinner:300', 'lunch:100']);
});

await t('MT-10: the same for a parked settings / ledger document (pullDoc), and a path that is NOT parked is still refreshed from the cloud', async () => {
  const a = mk('A'), b = mk('B'); on(a); a.repo.addBalance('cash', 100); await flush(a); await sync(b);
  globalThis.__poison = LED; on(a); a.repo.addBalance('cash', 7); await flush(a); assert.equal(a.store.failedCount(), 1);
  await sync(a); assert.deepEqual(a.repo.settings.ledger.map(e => e.amount).sort((x, y) => x - y), [7, 100], 'the refused row stays');
  on(b); await b.repo.addEntry(2026, 10, 20, { cat: 'lunch', amt: 40 }); await flush(b); await sync(a); assert.deepEqual(cats(dayOf(a)), ['lunch:40'], 'a day that is not parked is refreshed as before');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
