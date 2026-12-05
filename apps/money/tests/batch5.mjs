import assert from 'node:assert/strict';
import { MAX_AMOUNT, dateFromLocalParts, fmt, round2 } from '../../shared/fmt.js';
import { pruneTombstones } from '../../shared/tombstones.js';
import { monthTotals, budgetRows } from '../domain/totals.js';
import { evalExpr, hasOperator, isAmountTooLarge } from '../domain/expr.js';
import { addEntry } from '../domain/entries.js';
import { buildReport } from '../domain/report.js';
import { categoryUseCount } from '../domain/categories.js';
import { parseBackup } from '../data/backup.js';
import * as plan from '../domain/plan.js';
import { createStore } from '../../shared/store.js';
import { createRepo } from '../data/storage.js';

assert.equal(round2(2.135), 2.14);
assert.equal(evalExpr('4.27/2'), 2.14);
assert.equal(fmt(-0.004), '\u09F3 0');
assert.equal(fmt(Infinity), '\u2013');
assert.equal(hasOperator('5x3'), true);
assert.equal(evalExpr('5x3'), 15);
assert.equal(evalExpr('99999999999999999999'), null);
assert.equal(isAmountTooLarge('99999999999999999999'), true);
assert.equal(isAmountTooLarge('not an amount'), false);
assert.throws(() => addEntry({}, { cat: 'lunch', amt: MAX_AMOUNT + 1 }, { catIds: ['lunch'], defaultAcct: 'cash' }), /too large/);
assert.throws(() => plan.addBalance([], [{ id: 'cash' }], 'cash', MAX_AMOUNT + 1), /too large/);
assert.throws(() => plan.addDebt([], [{ id: 'cash' }], { type: 'lent', person: 'A', accountId: 'cash', amount: MAX_AMOUNT + 1 }), /too large/);
assert.throws(() => plan.updateAccount([{ id: 'cash', opening: 0 }], 'cash', { opening: MAX_AMOUNT + 1 }), /too large/);

const totals = monthTotals((_y, _m, day) => day === 1 ? { lunch: 0.1 } : day === 2 ? { lunch: 0.2 } : {}, 2026, 0, ['lunch'], []);
assert.equal(totals.catTotals.lunch, 0.3);
assert.notEqual(budgetRows({ expenseCats: [{ id: 'lunch', budget: 0.3 }], catTotals: totals.catTotals, y: 2026, m0: 0, today: new Date(2026, 0, 31) })[0].state, 'over');
const negative = buildReport({ getDoc: (_y, _m, day) => day === 1 ? { lunch: -50 } : {}, expense: [{ id: 'lunch', label: 'Lunch' }], income: [], y: 2026, m0: 0 });
assert.deepEqual([negative.totals.exp, negative.rows.length, negative.rows[0].exp], [-50, 1, -50]);

const malformed = parseBackup(JSON.stringify({ days: {
  mt_2026_01_05: { lunch: 10 }, mt_2026_13_45: { lunch: 20 }, mt_2026_1_5: { entries: {} }
} }));
assert.equal(malformed.ok, true);
assert.equal(malformed.stats.invalid, 2);
assert.equal(malformed.payload.days.mt_2026_1_5.entries, undefined);
assert.equal(malformed.stats.repaired, 1);
assert.doesNotThrow(() => categoryUseCount([{ doc: { entries: {} } }], 'lunch'));

const oldYear = dateFromLocalParts(26, 9, 3);
assert.deepEqual([oldYear.getFullYear(), oldYear.getMonth(), oldYear.getDate()], [26, 9, 3]);
const now = 2_000_000_000_000;
const retained = pruneTombstones(['legacy', 'recent', 'expired'], { recent: now - 100 * 24 * 60 * 60 * 1000, expired: now - 401 * 24 * 60 * 60 * 1000 }, now);
assert.ok(retained.deleted.includes('legacy'));
assert.ok(retained.deleted.includes('recent'));
assert.equal(retained.deleted.includes('expired'), false);
assert.equal(retained.deletedAt.legacy, undefined);
assert.equal(retained.deletedAt.expired, undefined);

const mem = {};
const localStorage = {
  getItem: key => mem[key] ?? null,
  setItem: (key, value) => { mem[key] = String(value); },
  removeItem: key => { delete mem[key]; },
  get length() { return Object.keys(mem).length; },
  key: index => Object.keys(mem)[index] ?? null
};
globalThis.window = { localStorage, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const store = createStore({ outboxKey: 'mt2_outbox_v1' });
store.setRaw('mt_2026_10_3', '{broken');
const repo = createRepo({ store, now: () => 1000 });
assert.deepEqual(repo.unreadableDays(), { mt_2026_10_3: '{broken' });
const backup = repo.snapshot();
assert.deepEqual(backup.unreadableDays, { mt_2026_10_3: '{broken' });
assert.deepEqual(parseBackup(JSON.stringify(backup)).payload.unreadableDays, backup.unreadableDays);

console.log('Batch 5 audit regressions passed');
