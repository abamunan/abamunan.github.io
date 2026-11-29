# Munan.hub Style Guide ("Field Notebook")

Short reference for building or migrating a page. Component recipes below are the reference (the old live `styleguide.html` page was removed in round 13).

> The look is the **emerald (light) / sky (dark) glass** theme defined in `site.css` section 1. `site.css` is the source of truth: if this guide and `site.css` ever disagree, follow `site.css` and fix the guide. (The class and file names still say "Field Notebook" for historical reasons.)

## 1. Page skeleton

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Page name | Munan.hub</title>
    <meta name="description" content="One clear sentence.">
    <link rel="icon" type="image/png" href="icon.png">

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Figtree:wght@400;500;600;700&family=Hind+Siliguri:wght@400;600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">

    <script src="theme.js"></script>   <!-- blocking, first: sets dark/light before paint -->
    <script src="owner.js"></script>
    <link rel="stylesheet" href="site.css?v=3">
</head>
<body class="v2">
    <a class="skip" href="#main">Skip to content</a>
    <main id="main">
        <header class="page-head">
            <div class="wrap">
                <ol class="crumbs"><li><a href="index.html">Home</a></li><li aria-hidden="true">/</li><li aria-current="page">This page</li></ol>
                <span class="kicker">Section name</span>
                <h1 class="page-title">One clear title</h1>
                <p class="page-lead">One sentence that says what this page is for.</p>
            </div>
        </header>
        <div class="wrap"> ...content... </div>
    </main>
    <script src="nav.js"></script>     <!-- injects the navbar -->
    <script src="footer.js"></script>  <!-- injects the footer -->
</body>
</html>
```

Rules
- Exactly one `<h1>` per page.
- Never write navbar or footer HTML by hand. `nav.js` and `footer.js` inject them.
- Do not load `style.css` on a migrated page. Load `site.css` only.
- When `site.css` changes, bump the number in `site.css?v=3`.
- Keep `theme.js` first. It must be a normal blocking script.

## 2. Colour

Defined once in `site.css` (`:root` = light, `:root[data-theme="dark"]` = dark). Never write colours in a page.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F3F8F5` | `#060913` | Page background (with the fixed `--bg-gradient` glow) |
| `--paper` | `rgba(255,255,255,.75)` | `rgba(13,21,40,.70)` | Cards, panels, inputs (translucent) |
| `--ink` | `#07251A` | `#F8FAFC` | Main text, solid surfaces |
| `--muted` | `#3D6253` | `#94A3B8` | Body copy, secondary text |
| `--soft` | `#5C8274` | `#64748B` | Placeholders, meta text (see contrast note, section 12) |
| `--line` | `rgba(16,185,129,.16)` | `rgba(56,189,248,.15)` | All borders |
| `--lagoon` | `#0D8255` | `#38BDF8` | Brand accent: links, active states, focus ring (emerald in light, sky in dark) |
| `--lagoon-tint` | `rgba(13,130,85,.10)` | `rgba(56,189,248,.12)` | Icon tiles, hover, tags |
| `--lagoon-glow` | `rgba(13,130,85,.35)` | `rgba(56,189,248,.35)` | Button glow |
| `--marker` | `#10B981` | `#22D3EE` | Highlight: kicker bar, active-tab underline, gradient partner of `--lagoon` |
| `--on-ink` | `#FFFFFF` | `#060913` | Text on `--ink` surfaces; `--on-accent` is the same value |
| `--on-marker` | `#11221D` | `#11221D` | Text on `--marker` |

- **`--marker` is a fill, not a text colour** on light backgrounds. Put `--on-marker` text on top of it.
- Status colours (each has a `-bg` pair): `--ok` `#0D8255` / `#34D399`, `--warn` `#D97706` / `#FBBF24`, `--err` `#E11D48` / `#FB7185`, `--info` `#0284C7` / `#60A5FA` (light / dark).
- Glass surfaces: `--glass-surface`, `--glass-card`, `--glass-card-hover`, `--glass-border`, `--glass-border-subtle`, `--glass-shadow`, `--glass-shadow-hover`, `--glass-blur`. Tabs and hero: `--tab-active-bg/-text/-shadow`, `--hero-bg/-border/-shadow`.
- Legacy aliases still work and map to the tokens above: `--accent`, `--card-bg`, `--card-border`, `--text-main`, `--text-muted`, `--text-soft`, `--nav-bg`.
- One brand for the whole site. A tool may use a different colour only for its small icon tile.

## 3. Type

| Role | Font | Notes |
|---|---|---|
| Headings | Bricolage Grotesque 600-800 | `var(--display)`, tight letter-spacing |
| Body / UI | Figtree 400-700 | `var(--body)`, 16px, line-height 1.6 |
| Bangla | Hind Siliguri | Already in both font stacks |
| Code | JetBrains Mono / DM Mono | `var(--mono)`, tools only |

## 4. Components (class names)

| Need | Use |
|---|---|
| Page title block | `.page-head` `.kicker` `.page-title` `.page-lead` `.crumbs` |
| Long text | `.prose` (max 720px) |
| Card / panel | `.panel` (plain), `.tracker` (feature card), `.post`, `.comic` |
| Rows | `.util-list` > `.util` or `.link-row` with `.tile`, `.row-title`, `.row-desc`, `.go` |
| Buttons | `.btn-solid` (lagoon-to-marker gradient, glow) `.btn-line` `.btn-ghost` `.btn-sm`, add `.btn-danger` to a solid button. 48px tall, `.btn-sm` 40px |
| Form | `.field` + `label` + `.input` / `.select` / `.textarea`, `.hint`, `.field-error`, `.check`, `.switch`, `.dropzone`, `.form-row` |
| Table | `.table-wrap` > `table.table` (`.num` for numbers) |
| Tabs | `.tabs` > `.tab[aria-selected]`, panels `.tab-panel[hidden]`; `.tabs.pills` for pill style |
| Feedback | `.alert .alert-ok / -warn / -err / -info`, `.toast-stack` > `.toast`, `.progress`, `.badge`, `.spinner` |
| Dialog | `.modal` > `.modal-card` (+ `.modal-actions`) |
| Numbers | `.stat` |
| Layout | `.wrap`, `.grid-2`, `.grid-3`, `.flex`, `.gap-1..3`, `.mt-1..4` |
| Owner-only element | add attribute `data-owner-only` (hidden unless the owner is signed in) |

Hover pattern for anything clickable: border turns ink, lifts 3px, arrow circle (`.go`) fills with `--marker` and rotates.

## 5. Spacing and shape
- Content width 1120px (`--wrap`, `.wrap`), side padding 24px (18px under 480px).
- Section top padding 72px (`.section`).
- Border: 1.5px solid `--line`. Surfaces are translucent glass (`--paper`, `--glass-*`). Shadows are soft and tinted (`--glass-shadow`); solid buttons carry a glow (`--lagoon-glow`).
- Radius tokens: `--r-card` 24px, `--r-panel` 28px, `--r-tile` 16px, `--r-input` 14px. A few components use fixed values (`.tracker` and `.util-list` 20px, `.table-wrap` 16px). Buttons and chips are fully round.
- Inputs are at least 46px tall; tabs 46px (pills 40px).

## 6. Accessibility checklist
- Visible focus ring (built in). Do not remove outlines.
- Buttons at least 40px tall. Icon-only buttons need `aria-label`.
- Every input has a `<label>`. Errors use `.field-error` and `aria-invalid="true"`.
- Images have `alt`, `width`, `height`.
- Do not rely on colour alone (add an icon or text).
- Respect `prefers-reduced-motion` (built in).

## 7. Owner-only pieces
- `owner.js` exposes `MunanOwner.isOwner(user)` (owner email **and** verified email).
- This only shows or hides things. Real protection must be Firestore rules (see `firestore.rules`).

## 8. Tool pages (Round 4)
- Body: `<body class="v2 tool">`; load `site.css?v=3` then `tool.css?v=3`.
- `tool.css` maps the old variable names (`--accent`, `--card-bg`, `--card-border`, `--text-main`, `--text-muted`, ...) to the new tokens, so tool-specific layout CSS can keep its names.
- Header: `.page-head` with `.crumbs`, `.kicker`, `.page-title`, `.page-lead`, then `<p class="tool-note">` for the one-line privacy note.
- Embedded pages (`invert-colors.html`) have no navbar and keep a small copy of the tokens in their own `:root`.
- Do not name a page class `.skip`, `.panel`, `.empty`, `.stat`, `.tab` or `.table` without checking `site.css` first.

## 9. Standalone tools and the reader (Round 5)
- Standalone tools (`booklet-maker`, `poster-splitter`, `resolution-changer`) use the same skeleton as section 8: `<body class="v2 tool">`, `site.css?v=3` then `tool.css?v=3`, `nav.js` then `footer.js`.
- Layout: `.tool-wrap` > `.tool-split` > a `.panel` (the tool) + a side column (`.tool-steps` of `.tool-step`, or a `.panel.tool-howto`). It stacks under 960px.
- Option buttons the script toggles with `.active`: `.tool-seg` (grid of pills) or `.tool-chips` (row of pills). Preview image or canvas: `.tool-preview`.
- Drop zone: `<div class="dropzone drop">`; if the script toggles a drag class, style it in the page (`.drop.drag`).
- Errors and warnings the script shows with a `.show` class: give the element `alert alert-err` / `alert-warn` and set `display:none` / `display:flex` on `.show` in the page.
- Bangla pages: `<html lang="bn">`, add `rc`-style overrides so headings use Hind Siliguri at a real weight (700) with `letter-spacing:0` and `line-height:1.25`. Load Hind Siliguri 400;500;600;700.
- A `<footer>` element in a page is removed by `footer.js`. Put the privacy sentence in `.tool-note` instead.
- Do not name a page class `.panel` when it must be `position:fixed` (site `.panel + .panel` adds a top margin). The reader uses `.rd-panel`.
- Reader (`reader.html`) is a full-viewport app: `<body class="v2 reader">`, `site.css` only (no `tool.css`, no `nav.js`). Its own bar has the logo, title, reading-mode buttons, and a theme toggle. Paper / Sepia / Dark only filter the document frame; they are a reader feature, not a site palette.

## 10. Personal apps (Round 6)
- Apps (`diary`, `english-tracker`, `garments-accounts`) use `<body class="v2 app app-xx">`, `theme.js` -> `owner.js` -> `site.css?v=3` -> `app.css?v=3`, then `nav.js` (and `footer.js` only on pages that scroll normally, not on fixed-sidebar apps). Exception: `garments-accounts` has its own header and **no navbar or footer** (it does not load `nav.js` or `footer.js`). It lives in its own folder, `garments-accounts/`, so it loads the shared files with a `../` prefix (`../theme.js`, `../owner.js`, `../site.css`, `../app.css`, `../firebase-config.js`, `../icon.png`) and its own `garments-accounts-page.css`, `garments-calc.css` and `garments-calc.js` from the folder. It links back with `../login.html` / `../index.html`, and sets `gat_return` to `garments-accounts/garments-accounts.html` (a path from the site root, as `auth.js` expects). See section 13.
- The shared navbar hides while scrolling down and reappears while scrolling up on every page, including apps. Do not add an opt-out attribute.
- `app.css` maps each page's old variable names to the site tokens under `body.app-diary`, `body.app-et`, `body.app-ga`. Add a new block there for a new app instead of defining colours in the page.
- Text on a brand-coloured background: `color: var(--on-accent)` (white in light, dark ink in dark). Never plain `#fff`.
- Danger / success / warning use `--err`, `--ok`, `--warn`. Page-level `:root` colour blocks are not allowed.
- App chrome sits below the navbar: use `var(--nav-h)` for sticky or fixed offsets.
- Page classes that share a name with `site.css` (`.stat .hero .toast .wrap .section .empty .field .hint .badge`): the page rule must set every property it needs, and `app.css` resets leaks. Prefer a page prefix for new classes.

## 11. Fullscreen PWA trackers
- Money Tracker and Health Tracker live in `apps/money/` and `apps/health/`. Each is a single-page app with its own `index.html`, `app.css`, `manifest.json` and `sw.js`, and uses `apps/shared/ui.css` for common components. They keep their own top bar and bottom tab bar, so no shared navbar and no `app` class (it adds a navbar offset).
- The old `moneytracker.html`, `healthtracker.html`, `mt*.css/js`, `ht*.css/js` and `manifest-*.json` files were removed. The root `app.css` is only for `diary`, `english-tracker` and `garments-accounts`; do not put tracker CSS there.
- Charts read colours from CSS variables (`getComputedStyle`), never hex.
- Amber uses `--warn`; text on brand colours uses `--on-accent`; text on the top bar uses `--on-bar`.

## 12. Accessibility and housekeeping (Round 8)
- Every form control needs a name: a wrapping or `for=` `<label>`, or `aria-label`. Icon-only buttons need `aria-label` (or `title`).
- Pages with a navbar get a skip link and `<main id="main">`; fixed-layout apps may use `role="main"` on their content container.
- Contrast: `--ink`, `--muted`, `--lagoon`, `--ok`, `--warn`, `--err` and `--info` are meant for text on `--bg` and cards. `--soft` measured about 4.2:1 (light) and 3.9:1 (dark) on cards, which is below WCAG AA (4.5:1) for small text, so use it only for placeholders or large/decorative text; use `--muted` for text people must read (private apps do this: `body.app-ga { --text-soft: var(--muted); }`). New colours must be checked against AA in both themes.
- `style.css` no longer exists. New pages must not define their own `:root` colour blocks or load other font families.
- When `site.css`, `app.css` or `tool.css` changes, bump `?v=` in every page (currently `?v=3`).
- Firebase config lives only in `firebase-config.js` (exports `app`, `auth`, `db`). Never paste the config object into a page or script; `import { auth, db } from "./firebase-config.js"` (from `apps/*`: `../../firebase-config.js`).

## 13. Garments Accounts app notes
Specific to `garments-accounts/` (UI audit round); follow these when changing it.
- **Files:** `garments-accounts.html` (markup and inline JS), `garments-accounts-page.css` (layout and the `UI AUDIT — GROUP n` blocks), `garments-calc.css` / `garments-calc.js` (floating calculator). Bump the `?v=` on its own CSS/JS links when they change.
- **Theme:** header button `#themeBtn` is wired with `MunanTheme.bindToggle` (same saved choice as every page). Inside this app `--text-soft` is mapped to `--muted` and `--card-bg-solid` is defined for `body.app-ga`; do not add hard-coded colours.
- **Ledger lists (Sales, Expenses, Stock, Accounts):** on phones (up to 639px) each row becomes a card, labelled from `data-label` on every `<td>`; from 640px it is a scrollable table with a sticky first column. Numeric columns are flagged `num:true` in `TAB_CONFIGS`, which puts class `num` on the `<th>`/`<td>` (right-aligned, tabular figures); do not align columns with `nth-child`.
- **Touch and forms:** controls are at least 44px on touch widths or coarse pointers; inputs are 16px so iOS does not zoom.
- **Loading:** until the first database answer arrives a ledger shows shimmer rows (`.skel-row`), never "No entries yet". The safety timer ends the loading look after 8s.
- **Motion:** one easing and duration (`--ga-ease`, `--ga-dur`, `--ga-transition`), only colour, opacity and transform. A new entry gets `.row-new`, a deleted one slides out as `.row-gone`, a summary number that changed gets `.val-flash`; filtering, sorting and the first draw never animate. All of it is off under `prefers-reduced-motion`.
- **Calculator:** on PC (900px and wider) the icon is always on screen; removing it hides it for 10 minutes. On phones it is hidden until Settings -> Add calculator, and removing it turns it off again until re-added. Settings -> Add calculator brings it back on both.
