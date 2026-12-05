# Munan.hub Design System

Money Tracker is the visual source of truth for Munan.hub.

## Direction

The product feels calm, premium, and fast:

- Emerald/mint surfaces in light mode
- Navy-black/cyan surfaces in dark mode
- 22px cards, 16px inner radii
- 16px card spacing and 12px inner spacing
- Glass docks for navbar/footer and fixed overlays
- Solid or minimally translucent surfaces for long content and tables
- Spring easing for tactility and restrained movement

## Theme tokens

The complete token sets live in `site.css` under `:root` and
`:root[data-theme="dark"]`.

Important pass-2 tokens:

- `--muted`, `--soft`
- `--glass-surface`, `--glass-card`, `--glass-card-hover`, `--glass-dock`
- `--surface-inner`, `--surface-inner-hover`, `--border-inner`
- `--accent-fill`, `--on-accent`, `--accent-ink`
- `--ok-ink`, `--err-ink`, `--live-ink`
- `--hero-bg`, `--hero-border`, `--hero-shadow`
- `--alert-err-bg`, `--alert-warn-bg`
- `--box-gap`, `--inner-gap`, `--card-pad`, `--row-pad`
- `--box-radius`, `--inner-radius`
- `--ease-spring`, `--dur-fast`, `--dur-med`

Do not use raw colors in component CSS. Token definitions may contain literals.

## Components

Primary buttons use `--accent-fill` with `--on-accent`. Secondary controls use
`--surface-inner` and `--glass-border`. Destructive actions use `--err`.

Cards use `--glass-card`, `--glass-border`, `--glass-shadow`, and
`--box-radius`. Long-form panels are solid enough to preserve AA text contrast.

The navbar and footer are small floating glass docks. They use
`--glass-dock`, 0.985 opacity in the pass-2 theme, `--glass-border`,
`--glass-shadow`, and `backdrop-filter`.

## Icon tiles

Icon tiles use only two hue families:

- Green/teal for productivity, finance, documents, and learning
- Cyan for media, AI, network, sharing, and web-facing tools

In light mode cyan tiles use an AA-safe cyan-tinted surface and dark cyan/teal
ink. In dark mode they use the dark cyan accent system.

## Typography

- Bricolage Grotesque: headings and brand
- Figtree: body, UI, and controls
- Hind Siliguri: Bangla
- JetBrains Mono: numeric/code-only content

## Accessibility

- 44px minimum touch targets
- `:focus-visible` ring on every interactive element
- No horizontal overflow at 320, 360, 820, or 1366px
- Reduced-motion support
- Text/icons must meet AA against rendered backgrounds
