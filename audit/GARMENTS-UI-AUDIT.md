# Garments Accounts — visual-layer audit & fix report

Scope: `garments-accounts/` only. **4 files modified**, no new files, no new dependencies, no ID/class/field/data-attribute/Firestore-path removed or renamed.

| File | Lines +/− | What |
|---|---|---|
| `garments-accounts/garments-accounts-page.css` | +337 / −15 | all layout, ergonomics, theme, motion, a11y-support CSS (5 labelled blocks `UI AUDIT — GROUP n`, appended; 3 in-place fixes) |
| `garments-accounts/garments-calc.css` | +9 / −4 | dark-theme calculator header, FAB icon contrast, shared easing |
| `garments-accounts/garments-accounts.html` | +24 / −18 | display-only markup (ARIA, `data-label`, theme button, CSS `?v=4`) **and the delete fix in `makeDb`** (see A4 / D1) |
| `garments-accounts/garments-calc.js` | +1 / −0 | return focus to the calculator icon on close (also bumped to `?v=4`) |

Unified diff: `changes.diff` (636 lines). Modified files: `modified/`. Screenshots: `screenshots.zip` (`compare/` = before|after pairs; `screenshots-lite/before|after/` = every viewport × theme × tab, top 1500px, 438 JPEGs). Full-page PNGs (≈300 MB) are in the sandbox at `/home/claude/work/shots/before` and `/after`.

---

## 1. How I tested (and what I could not)

* Throwaway harness **outside the repo** (`/home/claude/work/harness/`): local static server + Playwright (Chromium) intercepting `firebase-config.js` and the Firebase CDN modules with an in-memory Firestore stub, a fixed clock, and deterministic data: 61 sales (long list, Bengali customers/products/addresses, 100-char customer name, ৳1,25,000 × 999 order), 28 expenses, 12 stock lines, capital entries, log, bin; plus an **empty** scenario, a **loading-gate** state, a **blocked-user** state, a **sync-error** state, and **no-user** (login redirect).
* Viewports: 360×640, 390×844, 412×915, 768×1024, 1024×768, 1280×800, 1440×900, 1920×1080 (+ 844×390, 640×360, 320×568 overflow checks). Light and dark. Reduced-motion on/off. Keyboard-only tab walk.
* **Limits you should know about**
  * **WebKit is not installed** in this sandbox → iOS Safari was *not* tested (see manual checklist).
  * The sandbox blocks Google Fonts / Font Awesome / ExcelJS. I stubbed them, so **Figtree / Bricolage / Hind Siliguri rendering and real icon glyphs were not verified** (system fallback fonts were used; Bengali text rendered fine with the fallback).
  * **ExcelJS could not run**, so I did not generate a real `.xlsx`. Instead I proved the Excel/PDF/CSV/compute code is byte-identical to the original (function-body diff) and that the **CSV exports are identical** (below).

---

## 2. Audit list

Severity: H = broken / data-hiding, M = noticeable usability/contrast/a11y, L = polish. "Fixed" = in the diff.

| ID | Sev | Viewport / theme | Element / selector | Problem | Fix | Status |
|---|---|---|---|---|---|---|
| A1 | **H** | ≤412 px, both | `#tab-summary .cards .card .v` | 3 money cards overflow the page (page scrolls sideways, 3rd card clipped). Root cause: `overflow-wrap: any-where` is **not a valid value** (3 places), so big numbers never wrapped; grid `1fr` can't shrink below content | `anywhere`; `minmax(0,1fr)`; ≤560 px = one compact row per card (label left, value right) | Fixed |
| A2 | **H** | dark, all | `.mtc-win-in`, `.mtc-k`, `.mtc-hist` | Calculator used `var(--card-bg-solid, #fff)` but that token is **defined nowhere** → white window with near-white digits (unreadable) in dark mode | Define `--card-bg-solid` for `body.app-ga` from `--paper`/`--bg` (no new colour); dark header bar follows page header | Fixed |
| A3 | **H** | ≤639 px | Sales / Expenses / Stock / Accounts ledger tables | 12-column table inside a ~300 px scroller: no scroll cue, one word per line, rows 300–500 px tall | ≤639 px: card per entry (labels from a new display-only `data-label` on each `<td>`); ≥640 px: contained scroll + edge shadows + sticky first column, content-sized columns | Fixed |
| A4 | **H** | all | `makeDb` / `delRecord()` | **Functional, not visual.** `delRecord()` calls `db.batch()` and `db.collection('bin').doc()` (no id), neither of which the Firestore adapter implemented, so deleting a saved entry failed with "Could not save to the shared database" | Added `batch()` (wraps Firestore `writeBatch`) and auto-id `doc()` to `makeDb`; `delRecord()` itself is untouched | **Fixed** (verified in harness; see §4) |
| A5 | M | touch widths | 61 distinct controls (`.tabbtn .addbtn .ghostbtn .minibtn .lockbtn .abtn .edit .del .tag button`, inputs, selects, calc header buttons) | Below 44 × 44 px (edit/delete icons were 23 × 30, tag buttons ~17, Logout 30) | 44 px min on `max-width:899px` **or** `pointer:coarse` (so a landscape iPad is covered too); desktop mouse UI stays compact | Fixed (0 left) |
| A6 | M | 641–899 px / iPad | all `input, select` | Inputs 13 px (the 16 px rule only applied ≤640 px) → iOS zooms on focus | 16 px on touch widths / coarse pointers; `touch-action: manipulation` | Fixed |
| A7 | M | light + dark | `--text-soft` (hints, labels, `.sub`, th, badges…) | 4.2:1 (light) / 3.9:1 (dark) — fails AA 4.5:1; 35 distinct low-contrast items | In this app `--text-soft` → existing `--muted` (≥7:1). Still tokens only | Fixed (0 left) |
| A8 | M | dark | `.top` header band | `--ink` is near-white in dark → glaring white block (also the calculator bar) | paper surface + line border, same as site.css `.notes-band` treatment | Fixed |
| A9 | M | light | `.warnbox .minibtn` ("Not a problem") | lagoon on amber 4.07:1 | text-main text/border | Fixed |
| A10 | M | dark | `.mtc-fab` | hard-coded `#fff` icon on sky-blue 1.9:1 | `var(--on-accent)` | Fixed |
| A11 | M | phones | `.crudform` (add/edit forms) | flex-wrap rows of random widths, truncated selects ("Cotton Pa…"), inconsistent heights | CSS grid: 2-up on phones (long fields full row), tidy auto-fill columns on tablet/desktop | Fixed |
| A12 | M | all | page | **No theme toggle at all** (no navbar on this app) — checklist item can't pass | Added `#themeBtn` wired to the existing `MunanTheme.bindToggle` (theme.js, unchanged); verified persists on reload, no flash (attribute is set before first paint) | Fixed |
| A13 | M | all | filter `select`/`date` (`data-flt`, `data-hf`) | no label association | `aria-label` on 7 controls | Fixed |
| A14 | M | <900 px | `.tabbar` | clipped "Acc…" tab with no hint that it scrolls | edge-fade mask + gutter | Fixed |
| A15 | M | dark | native date/time pickers, selects, scrollbars | rendered light-on-dark | `color-scheme` per theme | Fixed |
| A16 | L | phones | `.toast` | ignored home-indicator inset, opacity-only, no `role`/`aria-live` | safe-area bottom, max width, slide+fade, `role=status aria-live=polite` | Fixed |
| A17 | L | all | `transition: var(--trans)` (8×) | `.2s ease` on **all** properties, 3 different easings across page/calculator | one `--ga-transition` (colour/opacity/transform only), one easing, 150–240 ms | Fixed |
| A18 | L | all | tab change, press feedback, hover/disabled states | none / missing | 200 ms fade-slide on tab panel; `:active` scale .97; hover only under `(hover:hover)`; disabled styles | Fixed |
| A19 | L | all | labels, hints, th, `.sub`, `.badge` | 9.9–10.6 px text | floor ≈ 11–12.5 px | Fixed |
| A20 | L | landscape phone | `body` | no left/right safe-area insets with `viewport-fit=cover` | added | Fixed |
| A21 | L | all | nav / status / gate | no landmark/live region/current-section state | `role=navigation`+label on tab strip, `aria-current="page"`, `role=status` on `#status` and `#gateBox` | Fixed |
| A22 | L | keyboard | calculator close | focus dropped to `<body>` | focus returns to FAB (verified) | Fixed |
| A23 | L | all | numeric columns | left-aligned, proportional digits | `tabular-nums` everywhere; right-aligned by column position (see §4 note) | Fixed |
| A24 | L | reduced motion | gate spinner | site.css stops all animation, freezing the spinner (looks hung) | slow 2.4 s spin kept only for the gate | Fixed |

Before → after (touch viewports 360/390/412/768, from `metrics.json`): horizontal-overflow combos **2 → 0**, sub-44 px targets **61 → 0**, sub-16 px inputs **46 → 0**, low-contrast text items **35 → 0**, off-screen elements **0 → 0** (after fixing my own regressions below), console errors **0 → 0**.

---

## 3. What changed and why (before → after)

Images are in `screenshots.zip/compare/`.

| # | Fix | File |
|---|---|---|
| 1 | Summary cards no longer overflow (A1) | `01_summary_overflow_360_light.png`, `02_summary_overflow_412_dark.png` |
| 2 | Even form grid (A11) | `03_sales_form_390_light.png`, `10_tablet_768_dark_sales.png` |
| 3 | Ledger lists become cards on phones (A3) | `04_sales_list_cards_390_light.png` |
| 4 | Dark calculator readable (A2, A10) | `05_calc_dark_390.png` |
| 5 | Dark header band (A8) | `06_header_dark_1280.png` |
| 6 | Right-aligned numbers, tabular figures (A23) | `07_capital_numbers_1280_light.png` |
| 7 | Toast above home indicator + motion (A16) | `08_toast_safe_360_dark.png` |
| 8 | 44 px targets / settings tags (A5) | `09_settings_tags_390_light.png` |
| 9 | Gate loading state | `11_gate_loading_390_dark.png` |
| 10 | Empty state | `12_empty_sales_390_light.png` |

Regressions I introduced mid-way and fixed before finishing (kept here for honesty): the first card layout put multi-line cell content into grid columns (re-done with a label gutter); my 10 px touch `.row` gap overrode the form's row gap and made the phone form ~30 % taller than the original (fixed; lone half-width fields now take the full row); tablet wide fields left holes (now own row ≥ 700 px, span 2 ≥ 1000 px); the new theme button was 41 px wide (now 44).

---

## 4. Regression checks (all on the final code)

| Check | Result |
|---|---|
| IDs / classes / `data-*` / `name` / Firestore keys / `localStorage` keys removed vs original | **none removed**. Added only: `#themeBtn`, `fas fa-moon`, `data-label` |
| Text of all 8 tabs (every total, card, table, warning) — original vs fixed, full + empty data, 390 & 1280 | **identical** (12 snapshots compared) |
| CSV export (Sales/Expenses/Stock/Accounts), original vs fixed, 4 scenarios | **byte-identical** |
| Excel, PDF report template, computation code (`computeInventory…`, `buildPdfHtml`, export functions) | **function bodies identical** (diffed); `.xlsx` itself not executed (ExcelJS blocked) |
| `@media print` blocks (page CSS, calc CSS) | **identical**; `site.css`/`app.css`/`theme.js`/`owner.js` untouched |
| Console errors/warnings (all viewports/themes/tabs) | **0** |
| Login redirect (no user) → `login.html` | works; blocked-user gate and sync-error state render |
| **Delete** (`delRecord`), original vs fixed code, same stub that now behaves like the real SDK | **original:** "Could not save…" alert, status "Sync problem", nothing deleted. **fixed:** entry removed (28→27), Bin +1 (with the original item data), History +1 (`delete`), status "Synced" |
| Add expense → row count +1; edit opens inline editor; edit target 44 × 44 | works in card layout |
| Keyboard: every control focusable, 3 px focus ring on all 14 stops sampled; calculator opens with Enter, types `12*3=` → 36, Esc closes, focus returns to icon | pass |
| Theme: toggle → `dark`, saved, survives reload, icon swaps; stored dark is applied before first paint | pass |
| Reduced motion: tab animation 200 ms → ~0 | pass |
| Overflow at 844×390, 640×360, 320×568 on every tab | 0 px |

Note on A23: numeric right-alignment uses column positions (`#tab-sales th:nth-child(5)…`) because the markup has no per-column class. If you add/reorder ledger columns, update that one rule block (commented `G1-5`) — or accept my offer in D4 to add a `num` class in the column config.

---

## 4b. Intentionally **not** changed

* Any other logic, formula, data shape, Firestore path, export palette, `@media print`, PDF template, `site.css`, `app.css`, `theme.js`, `owner.js`.
* Money formatting (e.g. `৳85.5` rather than `৳85.50`) — it's logic/format, not layout.
* `alert()` / `confirm()` dialogs. The page has **no modals or bottom sheets**, so the modal checklist (focus trap, 100vh, keyboard avoidance, backdrop) is N/A; the calculator is the only floating window and is deliberately non-modal.
* Page background (`background-attachment: fixed`) — a possible scroll-repaint cost on low-end phones; changing it alters the look, so I left it.
* Fonts and external hosts (as instructed).

---

## 5. Needs your decision

* **D1 — Delete bug: FIXED at your request.** The adapter `makeDb` had no `batch()` and `doc()` required an id, so `delRecord()` always threw and showed "Could not save…". I added `batch()` (Firestore `writeBatch`) and an auto-id `doc()`; `delRecord()`, the Bin/History data shape and all Firestore paths are unchanged. Your `firestore.rules` already allow exactly these three writes (bin create, log create, owner delete), so no rules change is needed. **Please still do one real delete after deploying** (add a throwaway expense → delete → check History → Bin), because I verified against a faithful Firestore stub, not your live project.
* **D2 — Theme toggle (A12)** is a new visible control. Keep, or restrict to a smaller/hidden affordance?
* **D3 — Card layout on phones (A3)** trades table semantics for readability (some screen readers drop table roles when `display:block` is applied). Alternative: keep the sideways table. I recommend cards.
* **D4 — Small JS-template changes I held back** (all display-only): (a) `num` class on numeric columns in `TAB_CONFIGS` to replace the `nth-child` rule; (b) a skeleton/"Loading…" state — the ledgers currently flash "No entries yet" until the first Firestore snapshot arrives; (c) row add/remove and total-change animations (rows are rebuilt with `innerHTML` on every snapshot, so animating them would replay constantly without diffing logic). Say the word for any of them.
* **D5 — Calculator default position** (`garments-calc.js`): the icon default is 112 px above the bottom (inherited from Money Tracker's bottom nav, which this page doesn't have), and on desktop the window opens at the bottom-right and can cover the right end of the "+ Add" button until dragged. It is draggable/closable and remembers position; changing the default is JS.
* **D6 — `STYLE-GUIDE.md` is stale**: it lists the old "Field Notebook" palette (`#EEF1EA`, …) while `site.css` actually ships the emerald/sky glass tokens. I followed `site.css`. Worth refreshing the doc.
* **D7 — Real-font check**: re-verify Figtree/Bricolage/Hind Siliguri (no layout shift / tofu) on a device with network — I couldn't in the sandbox.

---

## 6. Manual test checklist (real devices)

Do each in **light and dark** (use the new ☾/☀ button), portrait **and** landscape on phone.

**iOS Safari (iPhone, and iPad if you have one)**
1. Open the page → logged-in state loads; no sideways page scroll on Summary (3 cards stacked), Sales, Accounts.
2. Tap every input (Date, Amount, Search, filters): **no zoom-in** on focus; keyboard doesn't hide the field; page scrolls it into view.
3. Sales: entries show as cards; edit ✎ and delete ✕ are easy to hit one-handed; Add Sale is reachable above the home bar.
4. Toast ("Entry saved") sits above the home indicator, readable, auto-hides.
5. Settings → Products/Couriers/Categories: tags, 🔒 Unlock, rename/remove all tappable.
6. Calculator (Settings → add): open from the icon, drag by header, resize −/+, close; doesn't block scrolling; digits visible in dark.
7. Rotate to landscape: content isn't under the notch; tab strip still scrolls.
8. Dark → reload: no white flash; date picker is dark.
9. Bengali names/products display with correct font, no boxes, no jumping on load.
10. Export CSV and open it; Print/PDF report looks exactly as before.

**Android Chrome**
1. Same items 1–10 above.
2. Gesture-nav phone: toast and Add button clear the nav bar.
3. Rotate with the calculator open → stays on screen.
4. Slow 3G (DevTools throttle or real): "Connecting…" → "Synced", no layout jump; note whether "No entries yet" flashes (D4b).
5. TalkBack: tab strip is announced as navigation with current section; toast and "Synced/Sync problem" are announced; filter fields have names.

**Desktop (Chrome + Firefox/Safari)**
1. 1280–1920 wide: forms align in columns, tables scroll horizontally only when needed with the Date column pinned; numbers right-aligned.
2. Keyboard only: Tab through header → tabs → forms → table buttons; focus ring always visible; calculator via Enter on its icon, Esc to close, focus returns to the icon.
3. Hover/active/disabled states on buttons; theme button toggles and persists across reload.
4. OS "Reduce motion" on: tab and toast changes are instant; spinner still slowly turns on the loading gate.
5. Excel export: open the `.xlsx` and compare totals with the same month before this change (code unchanged, but I could not run ExcelJS here).
6. Print preview of a report: identical to before.
