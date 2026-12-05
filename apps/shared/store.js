// Local-first store with a persisted outbox. Pattern shared by Money and Health trackers.
//   remote adapter: { set(path,data), del(path), get(path), list(collection)->[{id,data}] }  (see firestore.js)
// Rule: a path that is still waiting in the outbox is NEVER overwritten by a cloud pull
// (the old app let the cloud overwrite unsent local edits).
export class StorageFullError extends Error { constructor() { super('Storage is full. Free some space or download a backup, then try again.'); this.name = 'StorageFullError'; } }
const isQuota = e => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
// Errors that retrying can never fix. Such an item is parked in the "failed" list instead of blocking everything queued behind it.
const PERMANENT = new Set(['permission-denied', 'invalid-argument', 'resource-exhausted', 'failed-precondition', 'out-of-range', 'data-loss']);
const isPermanent = e => !!e && PERMANENT.has(String(e.code || '').replace(/^firestore\//, ''));

// strictOutbox (opt-in, Money): a write whose upload record cannot be put on disk is NOT queued and save/drop/push THROW (StorageFullError) after the caller's own local write is put back,
// instead of "saved" and then forgotten at the next restart (when the pull overwrites it). Without it (Health, Diary) the old best-effort behaviour is kept.
export function createStore({ outboxKey, remote = null, onState, strictOutbox = false } = {}) {
  const LS = () => window.localStorage;
  const safe = (fn, fb) => { try { return fn(); } catch { return fb; } };
  const get = (k, fb = null) => safe(() => { const v = LS().getItem(k); return v == null ? fb : JSON.parse(v); }, fb);
  const set = (k, v) => { try { LS().setItem(k, JSON.stringify(v)); } catch (e) { throw isQuota(e) ? new StorageFullError() : e; } };
  const getRaw = k => safe(() => LS().getItem(k), null);
  const setRaw = (k, v) => { try { LS().setItem(k, v); } catch (e) { throw isQuota(e) ? new StorageFullError() : e; } };
  const remove = k => safe(() => LS().removeItem(k));
  const keys = re => { const o = []; for (let i = 0; i < LS().length; i++) { const k = LS().key(i); if (k && re.test(k)) o.push(k); } return o; };

  let outbox = get(outboxKey, {}) || {};
  const failedKey = outboxKey + '_failed';
  let failed = get(failedKey, {}) || {};                  // path -> { op, data, t, error }: writes the cloud refused for good
  let timer = null, fails = 0, flushing = false;
  const persist = () => { try { set(outboxKey, outbox); return null; } catch (e) { return e; } };                      // the error, or null when the outbox is on disk
  const persistQuiet = () => { const e = persist(); if (e) console.warn('Could not persist the outbox', e); };           // never lose the in-memory queue because storage is full
  const persistFailed = () => { try { set(failedKey, failed); } catch (e) { console.warn('Could not persist failed writes', e); } };
  const emit = () => onState?.({ pending: Object.keys(outbox).length, failed: Object.keys(failed).length, failing: fails > 0, online: navigator.onLine });

  // One bad item must never block the rest: a permanent refusal parks it in `failed`, a temporary one is retried with back-off while the others go through.
  async function flush() {
    if (!remote || flushing) return;
    flushing = true; clearTimeout(timer);
    let hadTransient = false;
    try {
      for (const path of Object.keys(outbox)) {
        const it = outbox[path];
        try { it.op === 'set' ? await remote.set(path, it.data) : await remote.del(path); }
        catch (e) {
          if (isPermanent(e)) { if (outbox[path] === it) { failed[path] = { ...it, error: String(e?.code || e?.message || e) }; delete outbox[path]; persistFailed(); persistQuiet(); } }
          else hadTransient = true;
          continue;
        }
        if (outbox[path] === it) { delete outbox[path]; persistQuiet(); }   // newer write to same path stays queued
      }
      fails = hadTransient ? fails + 1 : 0;
      if (hadTransient) timer = setTimeout(flush, Math.min(60000, 1000 * 2 ** Math.min(fails, 6)));
      else if (Object.keys(outbox).length) setTimeout(flush, 0);
    } finally { flushing = false; emit(); }
  }
  // strict (default = strictOutbox): if the outbox cannot be persisted the write is not queued and the error is thrown, so the caller can undo its own local write and the user is told.
  // { strict: false } = best effort (used when undoing something): the write stays in the in-memory queue, which a pull never overwrites, and is persisted by the next successful save.
  const enqueue = (path, op, data, { strict = strictOutbox } = {}) => {
    const had = outbox[path]; outbox[path] = { op, data: op === 'set' ? data : null, t: Date.now() };
    const err = persist();
    if (err) { if (strict) { if (had) outbox[path] = had; else delete outbox[path]; throw err; } console.warn('Could not persist the outbox', err); }
    emit(); flush();
  };
  const putBack = (key, prev, keepQueued) => { try { prev == null ? remove(key) : setRaw(key, prev); } catch { keepQueued(); } };   // could not even restore the local value: keep the upload queued in memory instead
  if (typeof window !== 'undefined') window.addEventListener('online', flush);

  return {
    get, set, getRaw, setRaw, remove, keys,
    save(localKey, value, remotePath) {
      const prev = remotePath ? getRaw(localKey) : null; set(localKey, value);
      if (!remotePath) return;
      try { enqueue(remotePath, 'set', value); } catch (e) { putBack(localKey, prev, () => enqueue(remotePath, 'set', value, { strict: false })); throw e; }
    },
    drop(localKey, remotePath) {
      const prev = remotePath ? getRaw(localKey) : null; remove(localKey);
      if (!remotePath) return;
      try { enqueue(remotePath, 'del'); } catch (e) { putBack(localKey, prev, () => enqueue(remotePath, 'del', null, { strict: false })); throw e; }
    },
    push: (path, data, o) => enqueue(path, 'set', data, o),       // remote-only write (meta docs built from several local keys); the caller puts its own local keys back if this throws
    pushDelete: (path, o) => enqueue(path, 'del', null, o),
    isPending: path => !!outbox[path],
    pendingCount: () => Object.keys(outbox).length,
    failedCount: () => Object.keys(failed).length,
    failedPaths: () => Object.keys(failed),
    retryFailed() { for (const [p, it] of Object.entries(failed)) if (!outbox[p]) outbox[p] = { op: it.op, data: it.data, t: it.t }; failed = {}; persistFailed(); persistQuiet(); emit(); return flush(); },
    clearFailed() { failed = {}; persistFailed(); emit(); },
    flush,
    setRemote(r) { remote = r; return flush(); },     // attach the cloud adapter after sign-in; queued writes are sent
    async pullCollection(coll, apply, options = {}) {
      if (!remote) return 0; let n = 0;
      let docs;
      try { docs = await remote.list(coll, options); }
      catch (e) { if (!options.since) throw e; docs = await remote.list(coll); }
      for (const { id, data } of docs) { const p = `${coll}/${id}`; if (outbox[p] || failed[p]) continue; apply(id, data); n++; }   // an unsent OR cloud-refused (parked) local write is never replaced by the cloud copy
      return n;
    },
    async pullDoc(path, apply) {
      if (!remote || outbox[path] || failed[path]) return false;
      const d = await remote.get(path); if (d == null) return false; apply(d); return true;
    }
  };
}
