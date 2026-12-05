# Money Tracker — UX & CSS Audit Report

**Scope:** Money Tracker PWA only (`apps/money/app.css`, `apps/money/index.html`, `apps/money/sw.js`, `apps/money/views/*`, `apps/money/components/*`, plus its inherited `site.css?v=3` and `apps/shared/ui.css` layers).  
**Other apps untouched:** `apps/health/`, `apps/diary/`, `garments-accounts/`, `site.css`, and `apps/shared/ui.css` were not modified.

---

## 1. Goal & Specific Tasks to Meet

### Primary Goal
Elevate the Money Tracker PWA's visual polish, readability, and spatial rhythm across Light (emerald/pearl-mint glassmorphism) and Dark (midnight obsidian/sapphire-cyan glassmorphism) themes—without altering business logic, data formats, Firestore paths, or breaking responsive/accessibility invariants.

### Specific Tasks
1. **Audit Money Tracker UX & CSS exclusively:** Inspect `apps/money/app.css` (2,338 → 2,511 lines), `apps/money/index.html`, `apps/money/icons.js`, `apps/money/manifest.json`, `apps/money/sw.js`, all 8 view modules (`today`, `history`, `insights`, `plan`, `accounts`, `more`, `manage`, `export`), all UI components (`add-sheet`, `calculator`, `charts`, `entry-row`, `form-sheet`), and Chromium screenshots in `test-output/`.
2. **Improve Color Grading & Contrast:**
   - Establish clear tonal separation between outer cards (`--glass-card`), nested interactive boxes (`--surface-inner`), and fixed overlays (`--glass-dock`).
   - Fix broken color/contrast defects in the Hero card account pills, theme-switch transitions, mobile bottom tab bar bleed-through, and subtext contrast in both Light and Dark themes.
3. **Make Symmetrical Spaces Between Boxes / `div` Boxes:**
   - Unify inter-card gaps (`--box-gap`), inner list/stat gaps (`--inner-gap`), card paddings (`--card-pad`), and nested row paddings (`--row-pad`) across Today, History, Insights, Plan, Accounts, and More—while preserving the `16px` History spacing invariant verified by `browser-smoke.py`.
4. **Add Animation Between the Boxes:**
   - Add GPU-composited staggered box entrance choreography (`boxEnter`) across view sections, History content blocks, list rows, account stat cells, and More/Accounts menu rows, plus chart bar rise (`chartRise`), calculator fade-in (`calcPop`), and tactile press/hover micro-interactions—all guarded by `@media (prefers-reduced-motion: reduce)`.
5. **Verify End-to-End:** Run the full Money Tracker test suite (`node apps/money/tests/run-all.mjs`) and inspect rendered Chromium screenshots in both themes.

---

## 2. System & UX Inventory (Money Tracker Only)

| Layer | File(s) | Role |
|---|---|---|
| Shell & Landmarks | `apps/money/index.html`, `apps/money/main.js` | Desktop fixed left sidebar (`.sidebar-panel`), mobile top bar (`.appbar`), `#main[data-view]` hash router, `#fab`, `#splash`, floating calculator root |
| CSS Cascade | `site.css?v=3` → `apps/shared/ui.css` → `apps/money/app.css` | Base site tokens & reset → shared `.ui-btn`/`.ui-tabbar`/`.ui-sheet`/`.ui-toast` → Money Tracker glassmorphism theme, layout, and motion |
| Views (8) | `views/today.js`, `history.js`, `insights.js`, `plan.js`, `accounts.js`, `more.js`, `manage.js`, `export.js` | Dashboard Bento grid (desktop `≥1100px`), single-column mobile flow (`<1100px`), month/year/search history, SVG charts, budgets/goals/debts, account ledger |
| Components (7) | `components/add-sheet.js`, `entry-row.js`, `entry-actions.js`, `form-sheet.js`, `charts.js`, `calculator.js`, `backup-guard.js` | Bottom-sheet entry editor with expression keypad, swipe/long-press/Delete row actions, inline SVG bar charts, draggable floating calculator |
| PWA | `apps/money/manifest.json`, `apps/money/sw.js`, `apps/money/data/pwa.js` | Scope `/apps/money/`, versioned precache (`money-shell-v21`, 60 assets), offline fallback |

---

## 3. UX & CSS Audit Findings (Before → After)

| ID | Category | Severity | Where (`apps/money/app.css`) | Issue Found | Fix Applied | Status |
|---|---|---|---|---|---|---|
| **UX-01** | Color / Contrast | **High** | `.accts .account-balance` vs `.account-balance` (L396 / L482) | Global `.account-balance { color: var(--ink); font: 800 clamp(1.5rem, 4vw, 2.2rem) var(--display); }` overrode the Hero card pill balance, rendering `৳ 900`, `−৳ 150`, `৳ 0` as oversized dark `#07251A` text on a dark emerald Hero gradient in Light mode (`1-today.png`). | Scoped `.accts .account-balance` (`#FFFFFF`, `0.86rem`) separately from `.account-summary .account-balance`. | **Fixed** |
| **UX-02** | Color / Motion | **High** | `.erow`, `.mrow`, `.mrow2`, `.crow`, `.drow`, `.seg__btn`, `.chip`, `.ui-btn`, `.ui-input`, `.sync` | `transition: all 0.2s` transitioned `background` on inner boxes while `.card` snapped immediately, causing inner rows to stay bright light-gray on top of dark cards for 200 ms during Light → Dark switch (`insights-2-dark.png`). | Removed `background` from non-hover base transitions; unified transitions to `transform`, `border-color`, `box-shadow`, `color`. | **Fixed** |
| **UX-03** | Color Grading | **Medium** | `:root` & `:root[data-theme="dark"]` | Flat surface layering: outer `.card` and nested `.erow`/`.crow`/`.drow`/`.account-summary__stats > div` shared near-identical opacity. Also `--soft` (`#5C8274` light, `#64748B` dark) sat near ~4.0–4.2:1 contrast on small captions. | Added `--surface-inner`, `--surface-inner-hover`, `--border-inner`, refined `--hero-bg`, `--alert-err-bg`, `--alert-warn-bg`, and deepened `--muted` / `--soft` (`#2B4E40` / `#44695A` light; `#CBD5E1` / `#8FA3BE` dark) for WCAG AA readability. | **Fixed** |
| **UX-04** | Color / Readability | **Medium** | `.ui-tabbar`, `.ui-toast`, `.calc` (`@media (max-width: 699px)`) | Mobile optimization stripped `backdrop-filter` while keeping `var(--glass-card)` (76% / 72% alpha), letting scrolled card text bleed directly behind bottom tab bar labels (`1-today.png`, `insights-0.png`, `4-more.png`). | Added `--glass-dock` (`rgba(248, 253, 250, 0.94)` light / `rgba(10, 18, 36, 0.94)` dark) for `.ui-tabbar`, `.ui-toast`, and `.calc`. | **Fixed** |
| **UX-05** | Alignment / Icon | **Medium** | `.mobile-theme-btn.mobile-only` (L201 / L1854) | `.mobile-only { display: flex !important; }` overrode `.mobile-theme-btn { display: grid; place-items: center; }`, shifting the moon/sun SVG into the top-left corner of the button. | Added `align-items: center; justify-content: center;` on `.mobile-only` and `display: grid !important; place-items: center;` on `.mobile-theme-btn.mobile-only`. | **Fixed** |
| **UX-06** | Symmetrical Spacing | **Medium** | `#main`, `.card`, `.card--hero`, `.card--row`, `.sechead`, `.elist`, `.brow`, `#main[data-view="today"]` | Multiple spacing asymmetries: `#main` used `18px` base / `14px` `<700px` / `16px` in History / `20px + 8px margin-top` on desktop Today; `.card--hero` had asymmetric `26px 26px 22px` padding; nested `.card .card--row > div` in `Insights` and `Plan` inherited full `20px 24px` padding inside padded cards; `.stat-label` wrapped to 3 lines on `360px`; `.sechead` had `10px 4px 4px`; `.brow` added `8px 0` inside `.elist`. | Unified spacing tokens (`--box-gap: 16px` mobile / `20px` desktop while keeping `#main[data-view="history"]` at `16px`; `--inner-gap: 12px`; `--card-pad: 20px` / `24px`; `--row-pad: 14px 16px`). Removed asymmetric `margin-top: 8px` on Today's section, tightened nested `.card .card--row > div` (`12px 14px`), aligned `.stat-cell` vertically, normalized `.sechead` (`4px`) and `.brow` (`4px 0`). | **Fixed** |
| **UX-07** | Layout / Overflow | **Medium** | `.add-category-list` (`components/add-sheet.js`) | `grid-auto-columns: minmax(116px, max-content)` clipped `"Transportation"` into the next column and forced 2-line wrapping inside `40px` pill chips (`2a-add-open.png`). | Changed to `grid-auto-columns: max-content;` with `white-space: nowrap;` on `.add-category-list .chip`. | **Fixed** |
| **UX-08** | Animation Between Boxes | **Medium** | Bottom of `apps/money/app.css` | Views and box lists rendered abruptly at `0ms` with no entrance choreography between boxes, no chart bar rise, and no tactile `:active` press state on row boxes. | Added `boxEnter` staggered animations across `#main > *`, `#main .history-content > *`, `.elist > *`, `.account-history-list > *`, `.account-summary__stats > *`, `.card.account-management > .mrow`, and `.card > .mrow2`, plus `chartRise` on SVG chart bars, `calcPop` on calculator open, hover lift + `:active` scale on interactive boxes, and full `prefers-reduced-motion: reduce` disable rules. | **Fixed** |
| **UX-09** | Regression Caught & Resolved | **Low** | `@keyframes calcPop`, `@keyframes boxEnter` | Initial `calcPop` `translateY(8px)` offset `.calc` during `browser-calc.py`'s immediate bounding-box check; initial `boxEnter` `opacity: 0` hid lower cards on `0ms` test screenshots (`4-more.png`, `plan-1-filled.png`). | Switched `calcPop` to opacity-only fade (`0 → 1`) and `boxEnter` to `opacity: 0.78; transform: translateY(8px) scale(0.994)` → `1 / none` (220–240 ms, 20–28 ms step) so boxes are always readable at frame 0 while gliding smoothly into place. | **Fixed** |

---

## 4. Files Modified

| File | Summary of Changes |
|---|---|
| [`apps/money/app.css`](file:///d:/Portfolio/abamunan.github.io-main/apps/money/app.css) | Color-graded `:root` & dark-mode tokens (`--surface-inner`, `--border-inner`, `--glass-dock`, refined `--muted`/`--soft`, `--hero-bg`, alert gradients), symmetrical `--box-gap`/`--inner-gap`/`--card-pad`/`--row-pad` spacing rules, Hero balance & mobile theme button fixes, category chip `max-content` fix, and GPU-composited `boxEnter` / `chartRise` / `calcPop` inter-box animations + `prefers-reduced-motion` guard (`+284 / −111` lines). |
| [`apps/money/sw.js`](file:///d:/Portfolio/abamunan.github.io-main/apps/money/sw.js) | Bumped `CACHE_VERSION` from `'v20'` to `'v21'` so the precached `app.css` updates cleanly for PWA users. |

---

## 5. Verification Results

Executed after final edits (`node apps/money/tests/run-all.mjs`): **22 / 22 passed, 0 failed, 0 skipped.**

| Check | Result | Notes |
|---|---|---|
| Node unit, sync & audit suites (`run.mjs`, `sync-overwrite.mjs`, `sync-incremental.mjs`, `audit-fixes.mjs`, `audit-mt.mjs`, `batch5.mjs`) | **PASS (6/6)** | All domain, totals, reconcile, storage, and sync invariants intact |
| TypeScript undefined-name & syntax check (`tools/check-names.mjs`) | **PASS (1/1)** | Zero undefined identifiers or syntax issues |
| Playwright Chromium browser suites (`browser-*.py`) | **PASS (15/15)** | Includes `browser-smoke.py` (`16px` History box spacing check, `360×640` Add-sheet keypad check), `browser-calc.py`, `browser-insights.py`, `browser-plan.py`, `browser-pwa.py`, `browser-search.py`, `browser-manage.py`, `browser-account-history.py`, `browser-account-delete.py`, `browser-ledger-edit.py`, `browser-debts.py`, `browser-export.py`, `browser-date-year.py`, `browser-late-sync.py`, `browser-audit-rest.py` |
| Visual screenshot inspection (`test-output/*.png`) | **Verified** | Checked `1-today.png`, `5-dark.png`, `insights-2-dark.png`, `plan-1-filled.png`, `2a-add-open.png`, `4-more.png` — confirmed white Hero pill balances, centered theme toggle, legible dark-mode inner boxes, non-bleeding bottom tabbar, symmetrical gaps, and full-width category chips |

---

## 6. Intentional Boundaries & Follow-Ups

- **Money Tracker isolation preserved:** No shared site files (`site.css`, `apps/shared/ui.css`) or sibling apps (`apps/health/`, `apps/diary/`, `garments-accounts/`) were modified.
- **PWA cache note:** `CACHE_VERSION` in `apps/money/sw.js` was bumped to `v21`; installed PWAs will pick up the updated `app.css` on next reload/update toast.
- **Unverified in offline sandbox:** Live Google Fonts (`Figtree`, `Bricolage Grotesque`, `JetBrains Mono`) and live Firebase network sync remain blocked by design in the Playwright harness (`ctx.route` blocks external origins).
