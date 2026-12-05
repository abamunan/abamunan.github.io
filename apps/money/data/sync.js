import { DAY_COLLECTION, META, NEW_KEYS } from './keys.js';
// Startup pull. Steps map 1:1 to splash progress. Anything with an unsent local edit is skipped (store.js).
// Offline / failed steps never throw: the app keeps running on local data and reports the errors.
const SKEW_MS = 15 * 60 * 1000, FULL_PULL_EVERY_MS = 6 * 60 * 60 * 1000;
export async function initialSync(repo, store, onStep = () => {}) {
  const report = { days: 0, errors: [] };
  const started = Date.now();
  const sync = store.get(NEW_KEYS.sync, {});
  // A full pull (one read per day document) happens on the first start, after 24 h without a sync, and at least every 6 h: a device whose clock is more than 15 minutes slow writes `updatedAt`
  // values older than the incremental window, and a device that syncs often would otherwise never receive them. A marker written by the previous version has no `lastFull`: its last sync counts as one.
  const lastFull = Number.isFinite(sync.lastFull) ? sync.lastFull : sync.last;
  const full = !Number.isFinite(sync.last) || started - sync.last >= 24 * 60 * 60 * 1000 || started - lastFull >= FULL_PULL_EVERY_MS;
  const step = async (name, fn) => { try { await fn(); } catch (e) { report.errors.push({ name, error: String(e?.message || e) }); } onStep(name); };
  await step('days', async () => {
    // `updatedAt` comes from the clock of the device that wrote the day, so ask for a little before the last sync: a device whose clock runs slow is still picked up.
    report.days = await store.pullCollection(DAY_COLLECTION, (id, d) => repo.applyRemote.day(id, d), full ? {} : { since: sync.last - SKEW_MS });
    await store.pullDoc(META.deletedDays, d => { report.removed = repo.applyRemote.deletedDays(d); });   // days another device deleted (Replace / Remove all)
    store.set(NEW_KEYS.sync, { last: started, lastFull: full ? started : lastFull });
  });
  await step('settings', () => store.pullDoc(META.settings, d => repo.applyRemote.settings(d)));
  await step('ledger', () => store.pullDoc(META.ledger, d => repo.applyRemote.ledger(d)));
  await step('debts', () => store.pullDoc(META.debts, d => repo.applyRemote.debts(d)));
  return report;
}
export const cloudDayIds = async remote => (await remote.list(DAY_COLLECTION)).map(x => x.id);
