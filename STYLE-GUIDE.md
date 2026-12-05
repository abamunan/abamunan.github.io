# Munan.hub Style Guide

Money Tracker is the source of truth for the Munan.hub visual system.

## Source of truth

- Shared tokens: `:root` and `:root[data-theme="dark"]` in `site.css`
- Shared components: `apps/shared/ui.css` and `site.css`
- Shared theme behavior: `theme.js`
- Shared injection: `nav.js` and `footer.js`
- App-specific layout: `apps/*/app.css` and existing page stylesheets

Money Tracker remains the reference. Do not copy a page-local palette over
the shared system.

## Theme

Use `data-theme="dark"` on `<html>` and `<body>`. The default follows the system
color scheme; an explicit `theme` localStorage value overrides it. Theme
changes must persist and synchronize across tabs.

Load `theme.js` synchronously before styles. Load `site.css` before page/app CSS.

## Core tokens

| Role | Light | Dark |
|---|---|---|
| Base | `--bg`, `--bg-gradient` | Navy-black `--bg-gradient` |
| Text | `--ink`, `--muted`, `--soft` | Matching AA-safe slate text |
| Brand | `--lagoon`, `--marker` | Cyan/blue accents |
| Accent fill | `--accent-fill` | Cyan fill |
| Accent text | `--on-accent` | Dark text on cyan |
| Semantic | `--ok-ink`, `--err-ink`, `--warn`, `--info` | Same meanings, theme-safe inks |
| Surfaces | `--glass-surface`, `--glass-card`, `--glass-dock` | Opaque docks at 0.985 alpha |
| Inner surfaces | `--surface-inner`, `--surface-inner-hover`, `--border-inner` | Same layering roles |
| Shape | `--box-radius: 22px`, `--inner-radius: 16px` | `--r-card` aliases remain for compatibility |
| Spacing | `--box-gap: 16px`, `--inner-gap: 12px`, `--card-pad: 20px` | Symmetrical spacing |
| Motion | `--ease-spring`, `--dur-fast`, `--dur-med` | Reduced-motion support required |

Never add hex/rgb/hsl literals in page CSS. Use tokens. Small tool-icon tile
tints may use only shared green/cyan families.

## Components

- **Navbar/footer:** floating glass dock, inset from viewport edges, 44px
  controls, `--glass-dock`, `--glass-border`, `--glass-shadow`.
- **Cards/panels:** `--glass-card`, `--glass-border`, `--box-radius`,
  `--card-pad`, `--glass-shadow`.
- **Buttons:** primary uses `--accent-fill` and `--on-accent`; secondary uses
  the inner/surface style; ghost is transparent; danger uses `--err`.
- **Inputs:** `--surface-inner`, `--glass-border`, 44px minimum height,
  `--r-input`, visible focus ring.
- **Tabs/chips:** 44px touch height, active accent fill or accent text.
- **Sheets/modals:** `--glass-dock`/`--glass-card`, `--r-sheet`, spring motion,
  backdrop only outside long content.
- **Tables:** solid tokenized surface, 44px touch targets where interactive,
  no horizontal overflow at 320px.
- **Toasts/badges:** shared semantic colors and 44px close/action targets.

## Typography

- Display: Bricolage Grotesque
- Body/UI: Figtree
- Bangla: Hind Siliguri
- Numeric/code: JetBrains Mono where numerals or code need alignment

Do not load Poppins or Dancing Script for ordinary UI. Remove unused font families.

## Content and layout

- Content width: `--wrap: 1120px`
- Reading text: no wider than about 70ch
- Long-form content: solid/AA-safe card surface; no backdrop blur on the text block
- Hover is restrained: border, accent, and 1–5px movement
- Respect `prefers-reduced-motion`

## Accessibility

- Text and icons meet AA on their real rendered backgrounds
- All interactive controls are at least 44×44px on touch layouts
- Every control has a visible `:focus-visible` state
- Inputs have labels or `aria-label`
- Icon-only controls have `aria-label`
- Never convey status by color alone

## Page skeleton

```html
<script src="theme.js"></script>
<link rel="stylesheet" href="site.css?v=6">
<body class="v2">
  <main id="main">
    <!-- content -->
  </main>
  <script src="nav.js"></script>
  <script src="footer.js"></script>
</body>
```
