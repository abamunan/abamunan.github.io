# Money Tracker — UX & CSS Audit (pass 2)

**Scope:** `apps/money/` only. Edited: `apps/money/app.css`, `apps/money/sw.js`.
**Not modified:** `site.css`, `apps/shared/ui.css`, sibling apps, any JS/business logic, IDs, storage keys, Firestore paths, tests.
This pass builds on `MONEY-UX-CSS-AUDIT.md` (pass 1, still in the repo). Pass 1 fixed layering, spacing tokens and motion; this pass measures what was left.

## 1. File map & CSS architecture

| Layer | File | Role |
|---|---|---|
| Base tokens/reset | `site.css` | `--lagoon`, `--marker`, `--ok`, `--err`, `--tab-active-*` (shared, untouched) |
| Shared UI | `apps/shared/ui.css` | `.num` tabular-nums, `:focus-visible` ring, `.money-in/out`, `.ui-tab*`, sheets, toasts |
| App theme | `apps/money/app.css` (2578 lines) | Glass tokens, layout (mobile <1100px, desktop sidebar), components, motion |
| Markup/views | `index.html`, `main.js`, `views/*`, `components/*` | Not changed |
| PWA | `sw.js` | `CACHE_VERSION` v21 → v22 (app.css is precached) |

Cascade: `site.css` → `ui.css` → `app.css`. Pass-2 overrides are in one labelled block at the end of `app.css` (from line 2528) plus tokens at lines 24–31 (light) and in the dark `:root` block, so the shared files stay untouched.

## 2. How it was inspected

- Baseline test run: **20/21** (not green as pass 1 reported): `browser-pwa.py` failed "mobile tab labels fit without clipping at 320px".
- 48 screenshots (6 views × light/dark × 360, 320, 820, 1366px) before and after, plus the add sheet. Horizontal overflow: none at any size.
- DOM measurement of touch targets, font sizes and number alignment per view.
- WCAG contrast measured from **rendered pixels** (text made transparent, background sampled, ratio computed against the real text color), scrolled through every view, both themes, add sheet included.
- Live Light→Dark toggle sampled at 16/60/120/250/500 ms.

## 3. Goal & selected tasks

1. Make every text and icon on an accent fill, and every semantic amount, meet AA in both themes.
2. Stop content ghosting through the floating tab bar.
3. Fix the failing 320px tab-label fit without shrinking type further.
4. Bring remaining controls to 44×44px.
5. Make chart axis text readable.

Skipped as bloat or against existing invariants: new animations (pass 1 choreography is complete and reduced-motion safe), spacing-token changes (History 16px invariant), restyling cards.

## 4. Findings

| ID | Category | Severity | Where (`app.css`, line in current file) | Observed | Fix | Status |
|---|---|---|---|---|---|---|
| P2-01 | Color/contrast | High | `.seg__btn[aria-pressed]`, `.add-save`, `.ui-btn--primary`, `.fab`, `.calc-fab`, `.calc__key--eq`, `.sidebar-add-btn` (override block 2550–2565) | White on cyan in Dark ≈ 1.95–2.1:1; white on the emerald gradient end (`#10B981`) in Light ≈ 2.5–3.4:1 | `--on-accent` / `--accent-fill` tokens (lines 24–31 and dark block): dark `#04121F` text on cyan; Light gradient `#0B7A50→#0A8558` with white | Fixed |
| P2-02 | Color/contrast | High | `.money-in`, `.money-out`, `.brand-kicker`, `.eyebrow`, pressed `.chip`, `.live-dot` (2532–2547) | Light: amounts 3.3–4.4:1, eyebrow/kicker ≈3.9–4.1, "Up to date" ≈3.5–3.9 | `--ok-ink`, `--err-ink`, `--accent-ink`, `--live-ink` tokens | Fixed |
| P2-03 | Color/contrast | Medium | `:root --tab-active-text` (line 31) | Active tab label ≈3.6–4.0:1 on its tinted pill (shared value from `site.css`) | Overridden in Money's `:root` only; Dark keeps the shared value (higher specificity) | Fixed |
| P2-04 | Color/contrast | Medium | `:root --soft` (line 13) | Subheading (`.view-heading__sub`) 4.37:1 at 820px Light | `#44695A` → `#3A5E4F` | Fixed |
| P2-05 | Surface depth | Medium | `--glass-dock` (lines 17, 55) | 0.94 alpha still let card text show through the mobile tab bar | 0.985 in both themes | Fixed |
| P2-06 | Layout/overflow | High | `@media (max-width: 340px)` (2576) | "Accounts" label 47.9–48.8px in a 46.7–48.3px slot → clipped; failing test. An earlier `max-width:360px` block already sets the label to .64rem, so shrinking more was the wrong fix | Tab bar inset 4px, padding `4px 1px` at ≤340px | Fixed |
| P2-07 | Ergonomics | Medium | `.theme-icon-btn/.mobile-theme-btn` (251), `.seg__btn` (967), `.chip` (999) | 40×40, 42px, 42px targets | 44px | Fixed |
| P2-08 | Ergonomics/readability | Low | `.chart svg text` (2569) | 9.5px (≈8.5px rendered), 70% opacity, 4.0:1 | 11.5px viewBox units, opacity 1, tabular-nums | Fixed |
| P2-09 | Spacing | Low | `.sechead__t .money-in` (2566) | Day-header totals ran together: "− ৳ 80 + ৳ 900" | `margin-inline-start: .6em` | Fixed |
| P2-10 | Motion | — | theme toggle | Colors flipped within one frame (16ms) | None needed | Verified OK |
| P2-11 | Layout | Info | `.calc-fab`, `.fab` | Fixed floating buttons cover text at some scroll positions (e.g. "You'll receive" at 360px); calculator also sits above open sheets (`--z-calc` 250 > `--z-sheet` 200) | **Intentionally unchanged**: draggable by design, `browser-calc.py` contract | Left |

Also deliberate: dark-mode red amounts changed from `#FB7185` to a paler `#FDA4AF` to pass AA (history list measured 4.2:1).

## 5. Intentionally left untouched

- Calculator / FAB stacking and placement (P2-11).
- Category chip row scrolls sideways with no edge fade (possible future affordance).
- Desktop "Budget this month" empty card is tall with sparse text.
- Tab labels at ≤360px stay 10.24px (pre-existing).
- Number alignment: `.num` already carries `tnum`; only chart ticks needed it.
- Some contrast flags were measurement artifacts, not defects: keypad keys hidden behind the sticky Save bar, and text sitting directly under the floating buttons at 320px.

## 6. Verification

- `node apps/money/tests/run-all.mjs`: **21/21 passed**, 1 skipped (`check-names.mjs` needs `npm install` for TypeScript; not runnable offline here — please run it locally).
- Pixel contrast after changes: no failures at 360, 820, 1366px. At 320px the only flags are text under floating buttons (artifact).
- Touch targets: nothing under 44px in the six main views at 360px. Add-sheet and other sheet states were not re-measured for target size.
- Screenshots: `audit/shots-before/` and `audit/shots-after/`. Reviewed by eye: desktop Dark Today, Light Plan (both), Light add sheet. The remaining captures were not individually reviewed.
- Not verifiable offline: live Google Fonts and Firebase sync (the harness blocks external origins).

## 7. Follow-up (applied after pass 2)

- P2-12 (Ergonomics, Medium): add-sheet category chips (`.add-category-list .chip`) were 40px tall; now 44px. Grid rows `minmax(44px, auto)` and `max-height: 160px` (was 142px) so all three rows still show. Add sheet re-measured at 360/320px, light and dark: nothing under 44px.
- `sw.js` `CACHE_VERSION` bumped v22 → v23.
- Tests: `node apps/money/tests/run-all.mjs` 21/21 passed (`check-names.mjs` still skipped, needs `npm install`).
