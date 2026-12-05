# MONEYTRACKER.md — Money Tracker audit (Phase 1, read-only)

* **Date of audit:** 2026-11-28
* **Source audited:** `abamunan_github_io-main (7).zip` → `apps/money/`, `apps/shared/` (store, firestore, fmt, lock, dom, confirm, sheet, toast, tabbar, download, splash, sw-register, xlsx), `firestore.rules`, `apps/money/sw.js`, `manifest.json`, `firebase-config.js`, `audit/MONEY-AUDIT-FIXES.md`.
* **Nothing in the project was changed.** All probes ran from a separate folder against an extracted copy. Running the project's own test suite writes into `test-output/` of that copy only.
* **Language:** English (as requested).

How to read the labels

| Severity | Meaning in this report |
| --- | --- |
| **Emergency** | Silently loses or corrupts money data that was saved, or stops devices from converging, in a normal user flow. |
| **High** | Wrong money numbers (balances, totals) or data loss that needs rarer conditions. |
| **Medium** | Wrong or confusing state that does not destroy saved data, or sync gaps that need a specific situation. |
| **Low** | Cosmetic, edge-case, hygiene. |

| Status | Meaning |
| --- | --- |
| **Confirmed** | Reproduced by running code (probe script, test, or browser). |
| **Likely** | Read in the code, not reproduced end to end. The reason is stated. |
| **Idea** | Improvement, not a defect. |

---

## 0. Summary

**28 findings: 3 Emergency, 3 High, 5 Medium, 17 Low.** By status: 19 Confirmed, 4 Likely, 5 Idea.

All 19 existing test groups pass (35 + 7 + 3 + 19 unit/sync groups, TypeScript name check, 14 browser tests). The audit found that these tests do not cover several real flows (Undo after sync, restoring a backup after deleting, two devices on the same day, simultaneous writes, full storage). The bugs below sit in exactly those gaps.

### Emergency list (plain words)

1. **MT-01 — "Undo" on a deleted *Add money / Transfer* row loses the money after sync.** You delete the row, press Undo, the balance looks right, then the next time the app starts the row disappears again (on this phone and on every other device). Reproduced: a 500 taka "Add money" row was gone after the next sync.
2. **MT-02 — Restoring a backup file can silently drop *Add money / Transfer* rows and *Debts* that you deleted after taking the backup.** They show up right after import, then vanish after sync, in both Merge and Replace mode. Reproduced.
3. **MT-03 — Two devices editing the same day: one device's entries are overwritten.** A day is saved to the cloud as one whole document. If phone and laptop each add an entry to the same date and one was offline, the second upload erases the first device's entry on the cloud *and* on both screens. Reproduced: a 250 taka dinner entry disappeared.

Also serious (High): **MT-04** (deleting an account moves debt repayments to the wrong account), **MT-05** (two devices writing Add money / Debts at the same moment lose one write), **MT-06** (when browser storage is almost full, an entry is saved but the upload record is not, and a later pull erases the entry).

---

## 1. Overview

### What the app is

Money Tracker is a single-page, offline-first PWA (plain ES modules, no build step) for personal money: daily income and expense entries by category, several accounts (Cash, bKash, Card, …) with opening balances, "Add money" and "Transfer" events, debts and loans with part payments, monthly category budgets, a savings goal, insights, search, JSON/CSV/Excel/PDF export, JSON import (merge or replace), and optional sign-in with Firebase to sync between devices. UI text is English; currency symbol is ৳.

### Folder map

```
apps/money/
  index.html            shell: sidebar/appbar, #app, #fab, sync chip, scripts
  main.js               boot, router (hash = tab), sign-in + sync, resync on focus/online
  app.css  icons.js     styles, SVG icon set
  manifest.json  sw.js  PWA manifest, service worker (scope /apps/money/, cache v15)
  data/                 the ONLY layer that touches storage
    keys.js             all storage keys, Firestore paths, CLOUD_MERGE rules
    storage.js          createRepo(): load, saveDay, mutate, saveSettings/Ledger/Debts, import, wipe, rollback, applyRemote
    sync.js             initialSync(): pull days (incremental/full) + meta docs
    backup.js           buildBackup, sanitizePayload, parseBackup, planImport
    export.js           entriesToCsv
    report-files.js     reportToXlsx, reportToHtml (PDF print page)
    xlsx.js             re-export of shared/xlsx.js
    pwa.js              initPWA, promptInstall
    defaults.js         first-run categories / income sources / accounts
  domain/               pure functions (no storage)
    entries.js reconcile.js totals.js plan.js categories.js insights.js report.js search.js
    calc.js expr.js viewmodels.js
  components/           add-sheet, entry-row, entry-actions, form-sheet, charts, calculator, backup-guard
  views/                today, history, insights, plan, accounts, more, manage, export
  tests/                run.mjs, sync-*.mjs, audit-fixes.mjs, run-all.mjs, 14 browser-*.py, oracle.js
  tools/                check-names.mjs (TypeScript undefined-name check), check-backup.*
apps/shared/            store.js firestore.js fmt.js lock.js dom.js confirm.js sheet.js toast.js tabbar.js download.js splash.js sw-register.js xlsx.js ui.css
firestore.rules         per-user rules for the whole site (Money = users/{uid}/moneytracker and moneytracker_meta)
audit/                  earlier audit documents
```

### Data flow (UI → localStorage → outbox → Firestore → back)

```
UI (views/components)
   │ calls repo.* (add/update/delete entry, settings, ledger, debts, import, wipe)
   ▼
data/storage.js  (createRepo)
   │ domain/* validates and computes the new value (pure)
   │ store.save(localKey, value, remotePath)
   ▼
shared/store.js (createStore)
   1. localStorage.setItem(localKey)      ← written FIRST; throws StorageFullError if full → nothing changes
   2. outbox[remotePath] = {op, data}     ← persisted in localStorage `mt2_outbox_v1`
   3. flush(): if a remote is attached and online, send every outbox item one by one
        success → remove from outbox
        permanent refusal (permission-denied, invalid-argument, …) → park in `mt2_outbox_v1_failed` ("Retry" toast)
        temporary error → keep, retry with back-off
   ▼
shared/firestore.js (firestoreRemote)
   set(path): day docs = plain overwrite (setDoc);
              moneytracker_meta/* = read cloud copy → mergeSpecial(local, cloud, rule) → setDoc
   ▼
Firestore  users/{uid}/moneytracker/{Y_M_D}   and   users/{uid}/moneytracker_meta/{settings|ledger|debts|deleted_days}

Back to the device (data/sync.js initialSync, on start, tab focus, "online", throttled to once per 30 s)
   • days: pullCollection('moneytracker', …)  incremental `updatedAt > last − 15 min`, or a FULL pull if the last sync is ≥ 24 h old / missing
   • meta: pullDoc(settings | ledger | debts | deleted_days)
   • a document whose path is still in the outbox is skipped (local edit wins until it is sent)
   • repo.applyRemote.* writes into localStorage (replacing the local copy), then the UI re-renders
```

Sign-in is optional. Without it everything stays in localStorage and the outbox keeps growing until sign-in. `main.js` asks for confirmation when a *different* Firebase account signs in on a device that already holds another account's data (`mt2_owner_uid_v1`).

---

## 2. Data model

### 2.1 localStorage keys

| Key | Holds | Shape |
| --- | --- | --- |
| `mt_Y_M_D` (M is **1-based**, e.g. `mt_2026_11_20` = 20 Nov 2026) | one day document | see 2.3 |
| `mt_categories_v1` | `{expense:[…], income:[…]}` | items `{id,label,icon,budget?,pinned,archived?,defaultAcct?,updatedAt?}` |
| `mt_accounts_v1` | accounts | `[{id,label,icon,opening,archived?,updatedAt?}]` |
| `mt_ledger_v1` | Add money / Transfer events | `[{id,type:'add'|'transfer',accountId|fromId,toId,amount,ts(ISO)}]` |
| `mt_debts_v1` | debts and loans | `[{id,type:'lent'|'borrowed',person,amount,date,accountId,settled,settledDate,payments:[{id,date,amount,accountId,auto?}]}]` |
| `mt_savings_goal_v1` | savings goal (number) | `"5000"` |
| `mt2_settings_extra_v1` | unknown extra fields of the cloud settings doc (kept so they are not lost) | object |
| `mt2_settings_meta_v1` | settings bookkeeping: `{deleted:{ 'list:id': time }, goalAt}` (tombstones for categories / sources / accounts / templates and the time the goal was last changed) | object |
| `mt2_templates_v1` | quick-add templates | `[{id,label,cat,amt,acct,note,updatedAt?}]` |
| `mt2_last_accounts_v1` | per-category "last used account" | `{catId: accountId}` |
| `mt2_tombstones_v1` | removed ledger / debt ids | `{ledger:[ids], debts:[ids]}` (each capped at 3000) |
| `mt2_deleted_days_v1` | days removed by Replace / Remove all | `{id: time}` |
| `mt2_sync_v1` | `{last}` time of last successful pull | object |
| `mt2_owner_uid_v1` | Firebase uid this device's data belongs to | string |
| `mt2_outbox_v1` | pending cloud writes | `{path: {op:'set'|'del', data, t}}` |
| `mt2_outbox_v1_failed` | writes the cloud refused for good | `{path: {op,data,t,error}}` |
| `mt2_migration_backup_day` | date a safety backup was last offered | `"2026-11-20"` |
| `mt2_calc_icon_v1`, `mt2_calc_win_v1`, `mt2_calc_hidden_until_v1`, `mt2_calc_history_v1` | floating calculator position, size, hidden-until, last 25 results | JSON |

### 2.2 Firestore paths

| Path (under `users/{uid}/`) | Written by | Rule in `firestore.rules` |
| --- | --- | --- |
| `moneytracker/{Y_M_D}` | `saveDay`, `moveDayAccount`, import, delete-account, `setManualLock` | id must match `^[0-9]{4}_[0-9]{1,2}_[0-9]{1,2}$`, ≤ 400 keys, `updatedAt` number, `locked` bool, `entries` list ≤ 1000. Read, write, delete by owner only. |
| `moneytracker_meta/settings` | `settingsDoc()` | doc id allow-list, ≤ 60 keys |
| `moneytracker_meta/ledger` | `saveLedger` | same |
| `moneytracker_meta/debts` | `saveDebts` | same |
| `moneytracker_meta/deleted_days` | `recordDeletedDays` | same |

The catch-all `users/{uid}/**` rule was removed in an earlier fix (L8); each collection used by the site has its own `match`.

### 2.3 Document shapes

**Day document** (`mt_Y_M_D` and `moneytracker/{Y_M_D}`):

```json
{
  "lunch": 150, "note_lunch": "rice", "acct_lunch": "bkash", "ts_lunch": 1766212345678,   // flat fields per category (legacy + totals)
  "entries": [ { "id":"e…", "cat":"lunch", "amt":150, "acct":"bkash", "note":"rice", "ts":1766212345678, "adj":false } ],
  "updatedAt": 1766212345999,   // used for incremental pull and for ordering
  "locked": true                // optional manual lock; absent = auto (day locks 2 days after its date)
}
```

The flat fields are the source of truth for totals (`dayTotals` / `monthTotals`); `entries` carries detail and account. `reconcile()` keeps them equal (a gap becomes an `adj` adjustment entry); `regenFlat()` rebuilds the flat fields after an entry edit.

**Settings doc**: `{expense:[…], income:[…], accounts:[…], templates:[…], goal, goalAt, lastAccounts, deleted:{ 'list:id': time }, …extra}`.
**Ledger doc**: `{events:[…], deleted:[id,…]}`. **Debts doc**: `{items:[…], deleted:[id,…]}`. **deleted_days doc**: `{days:{ 'Y_M_D': time }}` (capped at 5000).

### 2.4 Conflict rules (what the cloud does when two devices write)

Configured in `data/keys.js` (`CLOUD_MERGE`) and executed by `mergeSpecial()` in `shared/firestore.js`, **inside `set()` as read cloud → merge → write**:

| Document | Rule |
| --- | --- |
| `moneytracker/{day}` | **No merge.** `overwrite:true`: the whole document is replaced by whichever device writes last (see MT-03). |
| `moneytracker_meta/ledger`, `…/debts` | union of lists by `id`; this device's copy wins for an id both have; an id in `deleted` is removed from both lists and stays removed forever (see MT-01, MT-02). |
| `moneytracker_meta/deleted_days` | map union, newest time wins. |
| `moneytracker_meta/settings` | each category/source/account/template merged by id (higher `updatedAt` wins, tie keeps this device); removed ids recorded in `deleted` map `{ 'list:id': time }`, an item saved at or after that time survives; `goal` is a scalar stamped by `goalAt`; `lastAccounts` unioned; unknown keys kept. |

Pull side (`repo.applyRemote.*`) **replaces** the local copy with the cloud copy (for ledger/debts after filtering the `deleted` ids), except for paths still in the outbox, which are skipped.

---

## 3. Feature-by-feature description

### 3.1 Boot and shell — `main.js`, `index.html`

* Creates the store (`createStore`, outbox key `mt2_outbox_v1`) and the repo (`createRepo`), mounts the floating calculator, the tab bar and the hash router (`#today`, `#history`, `#insights`, `#plan`, `#accounts`, `#more`), the add button (`#fab`), the splash, the PWA install/update hooks.
* `render()` draws the current tab through `views[tab](app)`; `app.refresh()` re-renders after a change.
* Sign-in: `optionalUser()` (dynamic import of `shared/firestore.js` + Firebase SDK). If signed in, checks the stored owner uid (confirm dialog for a different account), attaches `firestoreRemote({overwrite:true, merge: CLOUD_MERGE})`, runs `initialSync`, re-runs it (30 s throttle) on tab focus and the browser `online` event. The sync chip shows "Local only" (not signed in, or another account's data), "Offline", "Syncing…", "Synced", "N unsynced" or "N not synced" (cloud refused; Retry).

### 3.2 Shared layer — `apps/shared/`

| File | Functions | What it does |
| --- | --- | --- |
| `store.js` | `createStore`, `StorageFullError`; `get/set/getRaw/setRaw/remove/keys`, `save`, `drop`, `push`, `pushDelete`, `flush`, `setRemote`, `pullCollection`, `pullDoc`, `retryFailed`, `clearFailed`, `pendingCount`, `failedCount`, `isPending` | localStorage wrapper plus the outbox. `save` writes local first (throws `StorageFullError`), then queues the cloud write. `flush` sends item by item; permanent errors are parked, temporary ones back off. |
| `firestore.js` | `requireUser`, `optionalUser`, `mergeSpecial`, `firestoreRemote` (`set`, `del`, `get`, `list({since})`) | Firebase adapter. `list` with `since` runs `where('updatedAt','>',since)`. |
| `fmt.js` | `fmt`, `round2`, `isoLocal` | money formatting (en-IN grouping, ৳, "−" sign), rounding to 2 decimals, local YYYY-MM-DD. |
| `lock.js` | `computeAutoLocked`, `isDayLocked`, `setManualLock` (unused), `LockedError`, `AUTO_LOCK_AFTER_DAYS` | day auto-locks 2 days after its date; stored boolean `locked` overrides. |
| `dom.js` | `h` (element builder; text children are text nodes, `html:` is raw), `lockApp`/`unlockApp` (inert background), `trapFocus` | |
| `confirm.js`, `sheet.js`, `toast.js`, `tabbar.js`, `download.js`, `splash.js`, `sw-register.js` | `confirmDialog`, `openSheet`, `toast` (with action button), `mountTabbar`, `saveBlob`, `initSplash`, `registerSW` | dialogs (focus trap, Esc, focus restore), bottom sheets, live-region toasts, tabs, file download, splash, SW registration + "Reload" update toast. |
| `xlsx.js` | `zipStore`, `buildXlsx` | dependency-free .xlsx writer (stored zip, shared styles, escaped inline strings). |

### 3.3 Repository — `data/storage.js` (`createRepo`)

| Function | What it does |
| --- | --- |
| `load()` | Reads settings from storage into `repo.settings` (defaults when empty; fixes `pinned`, `opening`; `goal` from `mt_savings_goal_v1`). |
| `listDays()` | Parses every `mt_Y_M_D` key (cached while the raw text is unchanged); unreadable JSON is skipped silently. |
| `getDay(y,m0,d)` | One day document (or `{}`). |
| `saveDay`, `mutate` | `mutate` = optional safety backup (`ensureBackup`) → reconcile legacy day → apply domain function → stamp `updatedAt` → `store.save`. Checks the day lock (`LockedError`) unless `unlocked:true`. |
| `addEntry`, `updateEntry`, `deleteEntry`, `restoreEntry`, `moveEntry` | Entry operations (move = add to new day then delete from old, with rollback). Remember last account per category. |
| `setManualLock`, `moveDayAccount` | Lock button; move a day's entries to another account. |
| `saveSettings(patch)` | Stamps changed items with `updatedAt`, records removed ids in tombstones, writes categories/accounts/goal/templates/lastAccounts, pushes the settings doc. |
| `saveLedger(list, removed)`, `saveDebts(list, removed)` | Write the list, add removed ids to the tombstone, push the doc. |
| `setBudgets`, `setGoal`, `addAccount`, `updateAccount`, `deleteAccount(id, moveTo)` | Plan/account operations. `deleteAccount` snapshots, moves day entries, ledger and debts to `moveTo`, rolls back on failure. |
| `addBalance`, `addTransfer`, `updateLedgerEvent`, `removeLedgerEvent`, `restoreLedgerEvent` | Ledger. `removeLedgerEvent` returns the event for Undo. |
| `addDebt`, `updateDebt`, `addDebtPayment`, `setDebtSettled`, `removeDebt` | Debts. |
| `addCategory`, `updateCategory`, `moveCategory`, `deleteCategory` (archives when the category has data), `restoreCategory`, `orphanCategories`, `categoryUsage`, `categoryUseCount(s)` | Category management. |
| `snapshot()` | Everything for a backup. `applyImport(plan, payload)` (writes, tombstones removed items, records deleted days, rolls back on failure), `wipeAll(cloudIds)` (Remove all data). |
| `applyRemote.settings / ledger / debts / deletedDays / day` | Pull handlers (replace local with cloud copy; deleted days removed unless changed after the deletion time). |
| `rollback(snap)`, `takeSnapshot()` | Restore all keys after a failed multi-step operation. |

### 3.4 Sync — `data/sync.js`

`initialSync(repo, store, report)`: decides incremental vs full pull (`SKEW_MS` = 15 min, full when the last sync is ≥ 24 h old or missing), pulls day documents, then `settings`, `ledger`, `debts`, `deleted_days`; stores `{last}` only if every step worked; falls back to a full pull if the incremental query throws.

### 3.5 Domain (pure functions)

| File | Functions |
| --- | --- |
| `entries.js` | `addEntry`, `updateEntry`, `deleteEntry`, `restoreEntry`: validation (amount > 0 unless an adjustment entry), `round2`, ids, timestamps, flat-field regeneration. |
| `reconcile.js` | `reconcile` (legacy/flat day → entries; adjustment entry for a gap), `regenFlat`, `joinNotes`. |
| `totals.js` | `dayTotals`, `monthTotals` (per category, daily list, totals), `accountBalances` (opening + entries + ledger + debt effects; fallback to default account), `elapsedDays`, `budgetRows` (used / budget / pace / state ok-warn-over), `goalProgress` (projected saving). |
| `plan.js` | `setBudgets`, account CRUD and `deleteAccount`, `moveDayAccount`, ledger (`addBalance`, `addTransfer`, `updateLedgerEvent`, `removeLedgerEvent`), debts (`addDebt`, `updateDebt`, `addDebtPayment`, `setDebtSettled`, `removeDebt`, `debtEffects`, `debtTotals`, `debtPaid`, `debtRemaining`), `normGoal`. |
| `categories.js` | add/update/move/delete/restore, usage statistics, orphan-category detection. |
| `insights.js` | `buildInsights` (average per day, forecast, top categories, vs previous month, no-spend days), `categoryDrill`. |
| `report.js` | `buildReport` (year or month table + category totals). |
| `search.js` | `extractTags` (#tags), `matchEntry`, `collectTags`, `searchEntries`. |
| `calc.js` / `expr.js` | `press`/`preview` (keypad state machine, 12 digits, 2-decimal results); `evalExpr`/`hasOperator` (safe parser; Bengali digits, `1,00,000` grouping, parentheses, × ÷ −; returns a rounded number or `null`). |
| `viewmodels.js` | `entryRows`, `todayModel`, `monthModel`, `yearModel`, `planModel`, `insightsModel`, `categoryDrillModel`, `searchModel`, `searchTagsModel`, `accountModel` — turn repo data into what each view shows. |

### 3.6 Import, export, backup — `data/backup.js`, `export.js`, `report-files.js`

* `buildBackup` (version 1 JSON: categories, accounts, goal, ledger, debts, templates, days), `parseBackup` (validates, repairs, rejects a newer version, counts dropped items), `sanitizePayload`, `planImport` (Merge = backup wins on days present in both; Replace = local days not in the backup are deleted locally and in the cloud; money of unknown accounts redirected to the default account).
* `entriesToCsv`: one row per entry; cells starting with `= + - @ tab CR` get a leading `'` (formula-injection guard).
* `reportToXlsx` (via `buildXlsx`), `reportToHtml` (printable page for PDF; all user text goes through `esc`).
* `components/backup-guard.js` (`backupGuard`): downloads a safety JSON and asks you to confirm before a risky write (first migrating edit of a legacy day each day, import, Remove all).

### 3.7 Screens (views) and components

| Screen | File | What it shows / does |
| --- | --- | --- |
| Today | `views/today.js` `todayView` | Today's totals and entries (tap = edit, long-press / swipe / Delete key = delete with Undo), "This month" summary, "Budget this month" card, "Lock day" toggle. |
| History | `views/history.js` `historyView` | Month / year navigation, day groups, search with #tags, lock toggle per day. |
| Insights | `views/insights.js` `insightsView`, `openDrill` | Average/forecast, top categories, trend, comparison with previous month, per-category drill-down with bar chart. |
| Plan | `views/plan.js` `planView`, `goalCard`, `budgetsCard`, `debtsCard`, `debtRow` | Savings goal, budgets per category with pace, debts/loans (add, edit, part payment, settle/reopen, delete). |
| Accounts | `views/accounts.js` `accountsView`, `accountSheet`, `ledgerSheet`, `accountsCard` | Account cards with balance, history per account (entries, Add money, Transfers, debt movements), Add money / Transfer / Edit / Archive / Delete account, edit/delete ledger rows with Undo. |
| More | `views/more.js` `moreView`, `exportJSON`, `exportCSV`, `importBackup`, `removeAll`, `cloudIdsOrAbort`, `pickFile` | Install app, light/dark theme, fullscreen, back to Munan.hub, "Categories & sources", "Show calculator", Export report (Excel / PDF), Download backup (JSON), Export entries (CSV), Import backup (merge / replace), Remove all data. |
| Manage | `views/manage.js` | Add, rename, reorder, pin, default account, archive/delete categories; template list. |
| Export | `views/export.js` | Year/month report as .xlsx or printable PDF page. |
| Add/Edit sheet | `components/add-sheet.js` `openAddSheet` | Expense/Income switch, category chips, calculator keypad with expressions, date, account, note with #tags, templates, "Save as template", duplicate-save guard, future-date notice, Undo toast. |
| Others | `entry-row.js`, `entry-actions.js` `deleteWithUndo`, `form-sheet.js` `formSheet`, `charts.js` `barChart`, `calculator.js` `mountCalculator` (floating, draggable, history), `backup-guard.js` | |

### 3.8 PWA

`manifest.json` (fullscreen, portrait, icons 192/512/180, scope `/apps/money/`), `sw.js` (install pre-caches 60 files; `.js/.css/.html/.json` network-first with a 4 s timeout then cache; images cache-first with background refresh; offline navigation falls back to cached `index.html`; update waits until the user taps Reload), `data/pwa.js` (`initPWA`, `promptInstall`).

---

## 4. Test results

Environment: Node 22, Python 3.12 + Playwright with Chromium 157.0.8103.78, TypeScript 6.0.3 (`tsc` found globally, so `check-names.mjs` **ran**; the earlier fix notes say it had not been run). Network was disabled; the browser tests block all non-local requests, so Firebase is never reached.

Command: `TSC=… node apps/money/tests/run-all.mjs` → exit code 0, **19/19 passed, 0 failed, 0 skipped.**

| Suite | Result |
| --- | --- |
| `run.mjs` (unit: expr, view-models, plan, insights, search, categories, report, calculator, pwa, audit round 2) | PASS — 35 groups |
| `sync-overwrite.mjs` (cloud merge/overwrite with a fake Firestore) | PASS — 7 groups |
| `sync-incremental.mjs` | PASS — 3 groups |
| `audit-fixes.mjs` (E1–E4, H1–H5, M1–M5, L1/L4/L7, S1–S5, R1) | PASS — 19 groups |
| `tools/check-names.mjs` (undefined names + syntax, TypeScript) | PASS — "no undefined names" |
| Browser (Chromium): account-delete, account-history, audit-rest, calc, debts, export, insights, late-sync, ledger-edit, manage, plan, pwa, search, smoke | PASS — 14/14 |

### Extra checks added by this audit (outside the repo)

| Check | Result |
| --- | --- |
| 14 probe scripts (`p01`–`p14`, real `store.js` / `storage.js` / `firestore.js` / `sync.js` with an in-memory Firestore and one localStorage per device; `p10`–`p12` are the service-worker, fuzz and dead-code checks) + 2 Chromium scripts | 18 of the 19 Confirmed findings were reproduced this way (MT-22 by a code scan) |
| Fuzz: 20,000 random arithmetic expressions vs JavaScript arithmetic | 0 disagreements in 18,823 finite expressions |
| Fuzz: 20,000 random calculator key sequences | 0 crashes, 0 invalid states (51 sequences reach the normal "error" state) |
| `round2` vs exact decimal half-up on 3,000,001 values | 18,334 mismatches (MT-13) |
| Service worker `PRECACHE` vs real import graph (52 modules from `main.js`) | complete: only `apps/shared/firestore.js` and `firebase-config.js` are intentionally not pre-cached; no missing files; no un-cached local reference in `index.html` |
| Chromium accessibility probe, 6 tabs × 390 px and 1280 px, plus the Add sheet at 390 px | no unnamed buttons/links/inputs, no duplicate ids, exactly one visible `<h1>`, `lang="en"`, no horizontal overflow, no tap target below 32 px, no page errors |
| Icons | 192/512/180 px, full-bleed, content inside the maskable safe zone |

### What the existing tests do not cover (why the bugs were missed)

Undo after the delete has reached the cloud · restoring a backup that contains previously deleted ledger/debt ids · two devices adding to the same day · two devices flushing at the same moment · a device whose clock is more than 15 minutes slow · a failed (parked) write followed by a pull · the outbox failing to persist while the data write succeeds · account deletion with debt repayments · editing the amount of a settled debt · "Remove all data" seen from a second device.

### Earlier fixes (`audit/MONEY-AUDIT-FIXES.md`) — regression check

All earlier fixes still pass their tests. Some of their claims are narrower than the notes suggest:

| Earlier fix | Status now |
| --- | --- |
| E1 outbox parks refused writes | intact (but see MT-10) |
| E2 ledger/debts merged with tombstones | intact for add/delete; **Undo and backup restore break it (MT-01, MT-02)**; concurrent write race (MT-05) |
| E3 edit/delete Add money rows with Undo | works locally; Undo is lost after sync (MT-01) |
| E4 last active account cannot be removed | intact |
| H1 slow device clocks / deleted days | partly: only a 15-minute overlap (MT-07); Remove all covers days only (MT-08) |
| H2 storage written before memory, rollback | intact for the data write; outbox-persist gap (MT-06) |
| H3, H4, M1–M4, M5, M5b, M7, S1–S5, R1 | intact (tests pass); M1 has MT-09 |
| H5 import repair | intact; gaps MT-15, MT-16 |
| H6 different account confirmation | read in code, not exercised by a test |
| M6 service worker network-first | intact; per-file 4 s timeout can still mix versions (MT-11) |
| L1 `round2` float fix | partly: fails for many values ≥ 2 with a third decimal 5 (MT-13) |
| L8 firestore.rules | cannot be run here (see section 9) |

---

## 5. Findings table

Sorted: Emergency, High, Medium, Low. "Probe" = script from the audit probe folder (`money-audit-probes.zip`, listed in the appendix); each becomes a regression test in Phase 2.

| ID | Severity | Status | File / function | What goes wrong | How to reproduce | Exact fix needed |
| --- | --- | --- | --- | --- | --- | --- |
| **MT-01** | Emergency | Confirmed | `data/storage.js` `restoreLedgerEvent`, `removeLedgerEvent`; `data/keys.js` `CLOUD_MERGE[ledger]`; `shared/firestore.js` `mergeSpecial` (list/deleted branch) | Undo of a deleted Add money / Transfer row removes the id from the *local* tombstone only. The cloud copy still has it in `deleted`, so the merge on the next upload drops the event from the cloud doc, and the next pull deletes it from this device and from every other device. Balance silently falls by the amount. | UI: sign in, Accounts → Add money 500 → wait 2 s → delete that row → press Undo → close and reopen the app. Probe p01: cloud events after Undo = 0, local after next pull = 0, device B = 0, cash balance back to 0. | Make tombstones time-stamped: write `deletedAt: {id: ms}` next to the legacy `deleted` array (so older app copies still work). Stamp every ledger event and debt with `updatedAt` on create/edit/restore/import. An id counts as deleted only if `deletedAt[id] >= item.updatedAt` (legacy array ids = time 1). In `restoreLedgerEvent` set `updatedAt = now()` and remove the id from the local tombstone; use the same rule in `mergeSpecial` and in `applyRemote.ledger/debts`. Tests: Undo after sync on two devices; delete → Undo → delete again stays deleted. |
| **MT-02** | Emergency | Confirmed | `data/storage.js` `applyImport`, `saveLedger`, `saveDebts`; `data/backup.js` `planImport`; same merge rule as MT-01 | Importing a backup (Merge or Replace) that contains a ledger event or debt which was deleted after the backup was taken: it appears on screen, then the cloud merge drops it (id still in `deleted`) and the next pull removes it. The restore silently loses money rows. | Probe p02: add Add-money 700 + a 300 debt + an entry, export JSON, delete both rows, import the file (merge, then replace): screen shows 1 + 1, cloud shows 0 + 0, after next start 0 + 0. | Same time-stamped tombstone design as MT-01. In `applyImport` stamp all imported ledger events/debts with `updatedAt = now()` and delete their ids from `tomb.ledger` / `tomb.debts` before saving. Tests for both modes. |
| **MT-03** | Emergency | Confirmed | `shared/firestore.js` `firestoreRemote.set` (overwrite for `moneytracker/*`); `data/keys.js` `CLOUD_MERGE`; `data/storage.js` `saveDay`, `applyRemote.day` | A day is one document uploaded as a whole. Two devices that each add an entry to the same date (one offline) → the later upload replaces the other device's entries, and the earlier device then pulls the smaller doc. Entries vanish from the cloud and both screens. | Probe p06: A adds lunch 100 (synced); B pulls, goes offline, adds bus 40; A adds dinner 250 online; B reconnects. Cloud and A end with lunch + bus only; dinner 250 is gone. | Merge day docs by entry id on upload: add a rule for the `moneytracker/` collection (path prefix) that unions `entries` by `id` (newer `ts`/`updatedAt` wins), records removed entry ids in `deletedEntries: {id: time}` (written by `deleteEntry`/`moveEntry`), and then regenerates the flat fields with `regenFlat`/`reconcile` (post-merge hook supplied by Money, since the merge helper is generic). Locked flag: newest `updatedAt`. No rules change needed (only ≤ 400 keys). Tests: same-day two-device add/edit/delete, offline/online. |
| **MT-04** | High | Confirmed | `domain/plan.js` `deleteAccount`; `data/storage.js` `deleteAccount` | The debt's own `accountId` is moved to `moveTo`, but `payments[].accountId` is not. Repayments of the deleted account then fall back to the *default* account. Per-account balances are wrong (total unchanged). | Probe p03: lent 1000 from bKash, repaid 300 to bKash, delete bKash moving to Card → Card −1000 (should be −700) and Cash +300 (should be 0). | In `deleteAccount` also remap every `payments[].accountId === id` (and a debt whose payments only point at the deleted account) to `moveTo`; count them in `moved.debts` so `saveDebts` runs. Test: balances per account identical before/after (except the removed account). |
| **MT-05** | High | Confirmed (simulated) | `shared/firestore.js` `firestoreRemote.set` (getDoc → mergeSpecial → setDoc, not a transaction) | Two devices writing the same meta doc within the read-to-write latency both read the old copy; the second `setDoc` erases the first's event. The first device's next pull then deletes it locally too. Happens when both come online or start at the same moment. | Probe p13 (30 ms between read and write): both devices add an Add-money event offline, flush together → cloud has only `+200`; device A later shows 1 event. | Wrap the read-merge-write for merged paths in `runTransaction` (Firestore retries on contention). Add `runTransaction` to the test fake. |
| **MT-06** | High | Confirmed | `shared/store.js` `persist` (line 25) and `save`/`drop`/`push` | When storage is nearly full, `set(localKey)` succeeds but writing the outbox fails; the error is only `console.warn`ed. The toast says "Entry added", but after a restart the upload is forgotten, and the next pull replaces the local day with the cloud copy: the entry is gone. | Probe p07: make the outbox key fail, add 999 taka offline, restart, pull → entry gone. | Persist the outbox first (or revert the local write and throw `StorageFullError` when the outbox cannot be persisted) so the user sees "Storage is full" and nothing is half saved. Also keep an in-memory "dirty paths" set so a pull never overwrites a path whose outbox write failed to persist. Test with a storage that fails only for `mt2_outbox_v1`. |
| **MT-07** | Medium | Confirmed | `data/sync.js` `initialSync` (`SKEW_MS`, `full`) | Incremental pull asks for `updatedAt > last − 15 min` using the *writing device's* clock. A device whose clock is more than ~15 min slow writes documents that are older than that window; a device that syncs at least once per 24 h never does a full pull, so it never receives them. | Probe p05: B clock −2 h writes a day; A runs 3 incremental syncs → 0 days pulled; only after deleting the sync marker does a full pull find it. | Keep a separate `lastFull` time and force a full pull if `now − lastFull ≥ 6 h` (cheap: one read per day doc); better, add a server-set `syncedAt: serverTimestamp()` to day docs and query on it. |
| **MT-08** | Medium | Confirmed | `data/storage.js` `wipeAll` | "Remove all data" removes days (propagated via `deleted_days`) and deletes the settings/ledger/debts docs, but other devices are never told: they keep ledger, debts, categories; the first edit on them writes ledger/settings back, and the wiped device pulls the old Add-money rows again. | Probe p04: A and B synced; A wipes; B still shows 1 ledger event, 1 debt, 20 categories; after B adds anything, A shows the old ledger event again. | In `wipeAll` tombstone all ledger events and debts (`saveLedger([], ids)`, `saveDebts([], ids)`) and write default settings with new `updatedAt` instead of deleting the docs (or write a `wipedAt` marker into `deleted_days` that makes older meta data on other devices reset). Test with two devices. |
| **MT-09** | Medium | Confirmed | `domain/plan.js` `updateDebt`, `setDebtSettled` | Raising the amount of a fully repaid (settled) debt leaves it `settled` with 500 still owed: the account balance drops by 500 but the Debts card shows 0 owed. Lowering an open debt to exactly the paid amount leaves it unsettled with 0 remaining. | Probe p09: lent 1000, repaid 1000, edit amount to 1500 → settled=true, remaining 500, cash −500, owed 0. | In `updateDebt`: if settled and new amount > paid → set `settled:false, settledDate:null`; if open and new amount == paid → mark settled with date. Or disable the amount field for settled debts. Test both. |
| **MT-10** | Medium | Confirmed | `shared/store.js` `pullCollection`, `pullDoc` | A write the cloud refused (parked in `failed`) is no longer in the outbox, so the next pull replaces the local day with the cloud copy: the unsynced entry disappears from the screen while still sitting in the failed list. | Probe p14: poison one day path, add dinner 300 (parked), force a full pull → screen shows only lunch 100. | Treat `failed` paths like pending ones in `pullCollection`/`pullDoc` (skip them) and show them in the UI until Retry/Discard. Test. |
| **MT-11** | Medium | Likely | `sw.js` fetch handler (`Promise.race` 4 s, line 119) | Each script is raced against its own 4 s timer. On a slow network after a deploy some modules arrive new and others fall back to the cached old version → a module graph from two releases (e.g. "does not provide an export named …"), contradicting the file's comment. Not reproduced (needs a throttled network and two releases). | Deploy a change touching two modules; throttle one request to > 4 s. | Serve `.js` cache-first from a *versioned* cache and rely on the existing "new version → Reload" toast (bump `CACHE_VERSION` on every deploy), or use one timeout for the whole shell (all or nothing). |
| **MT-12** | Low | Confirmed | `domain/totals.js` `monthTotals` (`catTotals`), `budgetRows` | Category totals are summed unrounded, so spending exactly equal to the budget can compare greater (0.1 + 0.2 > 0.3): state "over", "Over budget by ৳0". Probe: 10 % of two-day decimal sums are wrongly "over". With whole taka it never happens. | Probe p08: budget 0.3, entries 0.1 and 0.2 on two days. | `round2` each `catTotals[id]` after summing (or sum in integer paisa). Test. |
| **MT-13** | Low | Confirmed | `shared/fmt.js` `round2` | `Number.EPSILON` is too small above ~2: `round2(2.135)` = 2.13, expected 2.14 (18,334 of 3,000,001 values differ). Reachable through the calculator, e.g. `4.27÷2`. Earlier fix L1 only solved small values. | Probe p09, `evalExpr('4.27/2')`. | `Math.sign(n) * Math.round(Number((Math.abs(n) * 100).toPrecision(15))) / 100 + 0`. Test against exact decimal rounding. |
| **MT-14** | Low | Confirmed | `domain/expr.js` `evalExpr`; `domain/entries.js` `check` | No upper limit: `99999999999999999999` is accepted as an amount (1e20); a typo with extra zeros wrecks totals; beyond 2^53 cents are lost. | `evalExpr('99999999999999999999')` → `1e+20`. | Add a ceiling (e.g. 1e12) in `evalExpr`/entry/ledger/debt/opening validation with "Amount is too large". |
| **MT-15** | Low | Confirmed | `data/backup.js` `parseBackup` (`DAY_RE` only) | Day keys like `mt_2026_01_05` (leading zero) or `mt_2026_13_45` pass validation. The day view reads `mt_2026_1_5`, the month view reads one of the duplicates, and the balance counts all three (30 / 20 / 60 in the probe); the month-13 day is invisible but counted. Needs a hand-edited or third-party backup. | Probe p09. | In `parseBackup` require `k === dayLocalKey(y,m,d)` and a valid calendar date, otherwise count as invalid (or canonicalise and merge). |
| **MT-16** | Low | Confirmed | `data/backup.js` `sanitizePayload`; `domain/categories.js` `categoryUsageStats` (line 60) | An imported day with `entries` that is not an array is kept; `categoryUsage` then throws `…filter is not a function` (category delete/archive sheet crashes). | Probe p09. | Drop non-array `entries` in `sanitizePayload`; guard with `Array.isArray` in `categoryUsageStats`. |
| **MT-17** | Low | Confirmed | `domain/totals.js` `monthTotals` (daily list only when `exp > 0 || inc > 0`), `domain/report.js` | A day whose net is negative only (e.g. an edited adjustment entry of −50) is counted in the app total but left out of the report rows/total. | Probe p08: app expense −50, report 0. | Include days with any non-zero total (`!== 0`). Test report total = month total. |
| **MT-18** | Low | Confirmed | `shared/fmt.js` `fmt` | `fmt(-0.004)` shows "−৳ 0"; `fmt(Infinity)` shows "∞". | Probe p08. | Decide the sign after rounding; non-finite → "–". |
| **MT-19** | Low | Confirmed | `domain/expr.js` `evalExpr` vs `hasOperator`; `components/add-sheet.js` line 39 | The letter `x` is accepted as × by `evalExpr`, but `hasOperator` does not see it: "5x3" shows no live preview and saves 15. | Probe p08. | Make both use the same normaliser, or drop the `x` alias. |
| **MT-20** | Low | Likely | `components/add-sheet.js` line 52 (`new Date(y, m-1, d)`) | A typed year 0001–0099 becomes 1901–1999 (`new Date(26,9,3)` = 1926 — confirmed in Node), so the entry is saved to `mt_1926_10_3`. Typing into the browser date field was not reproduced end to end. | Type year 0026 in the Add sheet date field. | Reject years outside 1970–2200 with a toast, or use `setFullYear`. |
| **MT-21** | Low | Likely | `data/storage.js` `addTomb` (`TOMB_CAP` 3000) and cloud `deleted` arrays | Cloud `deleted` lists grow forever; the local cap drops the oldest ids, so a very stale device could resurrect old deletions. Needs thousands of deletions. | Read in code. | With time-stamped tombstones (MT-01) prune entries older than ~400 days on merge. |
| **MT-22** | Low | Confirmed | `data/keys.js` `parseDayId`; `domain/calc.js` `resultValue`; `domain/plan.js` `linkedDebtCount`; `shared/lock.js` `setManualLock` (storage has its own); empty 1-byte files `tests/run.js`, `tools/check-backup.js`; stale comment in `sw.js` (says stale-while-revalidate); mojibake in `components/calculator.js` comments; `test-output/` shipped in the zip | Dead code and misleading comments. No behaviour impact. | Search for the names. | Delete the unused exports and empty files, fix the comments, re-save `calculator.js` comments as UTF-8, exclude `test-output/` (add to `.gitignore`). |
| **MT-23** | Low | Likely | `data/storage.js` `listDays` | A day whose stored JSON is unreadable is skipped without any warning, so totals silently exclude it. | Corrupt one `mt_…` value. | Count skipped days and show a notice in More; offer to keep the raw text in the backup. |
| **MT-24** | Low | Idea | `firestore.rules` `moneytracker/{dayId}` | Rules check key count, `updatedAt`, `locked`, list size, but not month/day range, entry field types or amounts. A bug or tampered client can store malformed docs in the user's own space (self-inflicted only). | — | Optional: add `isMoneyEntry` checks (types, `amt` number, ids strings). |
| **MT-25** | Low | Idea | `firebase-config.js` | A Firebase web API key is committed (normal, it is public by design). Protection depends on the rules and key restrictions. | — | In Google Cloud restrict the key to your domain and consider App Check. |
| **MT-26** | Low | Idea | `manifest.json` | `display: fullscreen` hides the system bar and `orientation: portrait` locks rotation on tablets/foldables. | — | Prefer `standalone` and drop the orientation lock. |
| **MT-27** | Low | Idea | `components/add-sheet.js` `saveAsTemplate` (`window.prompt`) | `prompt()` can be blocked or unavailable in some installed-PWA/webview contexts, so "Save as template" would do nothing. | — | Use `formSheet` for the name. |
| **MT-28** | Low | Idea | `data/storage.js` `applyRemote.settings` | `lastAccounts` (a per-device convenience) is overwritten by the cloud copy on every pull. | — | Keep it local and out of `settingsDoc()`. |

---

## 6. Things that are fine (checked, correct)

* **Calculator and expression parser:** fuzzed (20,000 + 20,000 cases): no crash, no invalid state, results agree with JavaScript to the cent; division by zero and overflow are rejected; Bengali digits and lakh grouping work.
* **Totals vs entries:** `dayTotals`/`monthTotals` (flat fields) and `accountBalances` (entries) agree for normal data; `reconcile` turns gaps and legacy flat days into adjustment entries correctly; archived and orphan categories are counted consistently; month length, leap year and elapsed-day logic.
* **Savings projection** (H4), budget pace, `goalProgress` clamping.
* **Local write ordering:** local storage is written before memory; `StorageFullError` leaves memory and storage identical; import, delete-account and move-entry roll back completely (tests and reading).
* **Settings merge** (categories, accounts, templates, goal): newer `updatedAt` wins, deletes stay deleted, restore after deletion wins, unknown keys kept (tests S1–S5).
* **Account rules:** unique names, last active account cannot be removed or archived, archived accounts never chosen as defaults, balances fall back to the first active account.
* **Debts (normal flows):** add, edit, part payments, auto-settle on full payment, reopen, dates validated, effects on balances and account history agree.
* **XSS:** every user text (category, note, person, account, template, tag) goes through DOM text nodes or `esc`; the only `html:` uses are constant icons; the printable report escapes all text; no `eval`.
* **CSV export:** formula-injection guard on every text cell; XLSX writer escapes control characters and writes strings as inline text, not formulas.
* **Service worker:** pre-cache list complete against the real import graph, no missing files, scope limited to `/apps/money/`, only same-origin GETs handled, update waits for "Reload".
* **Accessibility basics** (browser probe): names on all controls, one `<h1>`, global `:focus-visible` ring, focus trap and restore in sheets/dialogs, live-region toasts, `inert` background under dialogs, no horizontal overflow, tap targets ≥ 32 px.
* **Sync basics:** one bad write does not block the queue, transient errors back off, an item queued while flushing is sent afterwards, a document still in the outbox is not overwritten by a pull, a failed incremental query falls back to a full pull, a different account asks before receiving this device's data (read).
* **Icons/manifest:** correct sizes, full-bleed, inside the maskable safe zone.
* **Firestore rules (by reading):** every Money path is owner-only (`isUser(uid)`), meta documents limited to the four known ids, size caps present, catch-all removed.

---

## 7. What could not be checked here, and why

| Not checked | Why / what to do |
| --- | --- |
| `firestore.rules` against the Firestore emulator | Needs `firebase-tools` + Java + network; none available. Rules were checked by reading and with the project's JS mirror (test R1). **You must publish rules yourself** after any rules change, then open Money, Health, English tracker, TypeMaster, DU planner and sign-up once to confirm no permission error. |
| Real Firebase behaviour (latency, offline persistence, index limits, quotas) | No network; probes use an in-memory fake that reproduces the SDK calls the app uses. MT-05 is therefore "confirmed in simulation". |
| Two real devices / real clock skew | Simulated with per-device storage and a skew offset. |
| Throttled-network service-worker behaviour (MT-11) | Needs two deployed releases and network throttling. |
| Typing a 2-digit year in the browser date field (MT-20) | The Node part is confirmed; a keyboard-driven browser reproduction did not complete. |
| iOS Safari / Android installed-PWA behaviour (prompt, fullscreen, storage eviction) | No devices; Chromium only. |
| Automated contrast / screen-reader audit (axe, NVDA, VoiceOver) | axe-core not installed and no network; only structure, names, focus and size were checked. |
| Visual review of dark mode and print/PDF layout | Existing browser tests take screenshots, but I did not judge them visually. |
| `theme.js`, `owner.js`, `scroll-nav.js` and the other apps | Only read as far as Money loads them; they are outside this audit. (`theme.js` reads `localStorage` without try/catch; worth a look separately.) |

---

## 8. Proposed Phase 2 plan (only after you reply "confirm")

Order: MT-01 + MT-02 together (new tombstone format, backward compatible) → MT-03 (day merge) → MT-05 (transaction) → MT-06 → MT-04 → MT-07 → MT-08 → MT-09 → MT-10 → MT-11 → the Low items → dead-code cleanup. Each fix gets a test taken from the probe (so it fails before and passes after); then the full suite.

Decisions I need from you (or I will use the stated default):

1. **MT-01/02:** time-stamped tombstones that keep writing the old `deleted` array too (default, safe for devices still on the old version).
2. **MT-03:** per-entry merge of day documents with `deletedEntries` (default).
3. **MT-14:** amount ceiling of 1,000,000,000,000 (default).
4. Skip any IDs you do not want (for example the Ideas MT-24 to MT-28).

Things you will have to do yourself after Phase 2: publish `firestore.rules` only if a rules change is included (none is planned in the defaults above), open the new version once on every device so the service worker updates, and run the emulator check I cannot run here.

---

## 9. Appendix — probe scripts and what they showed

Run with `MT_ROOT=/path/to/abamunan.github.io-main/ node p01_undo_ledger.mjs` (Node 22, no install needed). They only read the project; they write nothing into it.

| Probe | Finding | Observed result |
| --- | --- | --- |
| `p01_undo_ledger.mjs` | MT-01 | after Undo: local 1 event, cloud 0 events with the id still in `deleted`; after next pull local 0, cash balance 0, device B 0 |
| `p02_restore_deleted_ids.mjs` | MT-02 | merge and replace: screen 1 ledger + 1 debt → cloud 0 + 0 → after next start 0 + 0 |
| `p03_delete_account_debt_payments.mjs` | MT-04 | before `{cash 0, bkash −700, card 0}`; after deleting bKash into Card `{cash +300, card −1000}`; the 300 repayment still points at the deleted account |
| `p04_wipe_propagation.mjs` | MT-08 | after A wipes, B still has 1 ledger event, 1 debt, 20 categories; after B edits, A shows ledger 2 again |
| `p05_slow_clock.mjs` | MT-07 | B clock −2 h: A incremental pulls 0 days three times; only a full pull finds the entry |
| `p06_day_lww.mjs` | MT-03 | cloud and A end with `lunch:100, transport:40`; `dinner:250` lost |
| `p07_outbox_persist.mjs` | MT-06 | outbox pending 0 after the save; after restart + pull the 999 taka entry is gone |
| `p08_numbers.mjs` | MT-12, 14, 17, 18, 19 | budget 0.3 with 0.1 + 0.2 → state "over"; `evalExpr('99999999999999999999')` = 1e20; report total 0 vs app −50; `fmt(-0.004)` = "−৳ 0"; `evalExpr('5x3')` = 15 while `hasOperator` is false |
| `p09_misc.mjs` | MT-09, 13, 15, 16 | round2 brute force 18,334 mismatches (first: 2.135 → 2.13); settled debt amount edit → remaining 500, cash −500, owed 0; backup keys `mt_2026_01_05` / `mt_2026_13_45` accepted (30 / 20 / 60); `categoryUsage` throws for `entries:{}` |
| `p10_precache.mjs` | (fine) | service-worker pre-cache vs import graph |
| `p11_fuzz.mjs` | (fine) | expression + calculator fuzz |
| `p12_dead.mjs` | MT-22 | unused exports scan |
| `p13_race.mjs` | MT-05 | cloud ledger has only `add:200`; device A later has 1 event |
| `p14_failed_park.mjs` | MT-10 | after a parked write and a full pull the screen shows only `lunch:100` |
| `a11y.py`, `date_year.py` | (fine), MT-20 | accessibility probe results above; date probe did not complete (see section 7) |