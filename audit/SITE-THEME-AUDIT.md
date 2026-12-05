# Munan.hub Site Theme Audit

## Scope and status

This is the read-only Round A audit. No source, CSS, HTML, or JS files were changed. The baseline screenshot set is in `audit/shots-before/`.

**Decision proposed for approval:** unify all pages on one shared Money Tracker-derived token system. Use `site.css` as the token and base-component layer, loaded before page/app CSS. This is the smallest consistent change: every public page already loads `site.css`, and apps already cascade `site.css` → `apps/shared/ui.css` → app CSS.

**Open proposal decisions:**

- **Icon tiles:** alternate by section or type, not per tool. Use green for primary productivity, finance, and document tools; use cyan for media, AI, network, and sharing tools. In light mode the cyan surface and text are a shared cyan-tinted token pair: pale cyan surface plus dark teal/cyan ink (`--tile-cyan-bg`, `--tile-cyan-ink`) with AA contrast. In dark mode the pair uses Money's cyan/blue glass and `--live-ink`.
- **`diary-classic.html`:** unify it with the shared system by default. It will lose the sepia parchment palette and warm legacy skin; keep the same reading and diary interactions, but replace the exclusive visual language with Money's light/dark surfaces and AA-safe tokens.

## Baseline verification

| Check | Result |
|---|---|
| Money Tracker baseline suite | `21/22 passed, 1 failed`: `browser-plan.py` timed out waiting for a selector |
| Baseline screenshots | 136 full-page captures: 34 HTML pages × light/dark × 360px/1366px |
| Horizontal overflow at 360px/1366px | 3 baseline cases: `apps/diary` light/dark and `diary.html` light |
| CSS literal count outside `:root` blocks (CSS files) | 371 literal occurrences in 13 product CSS files; `audit/theme-tokens.css` adds 85 audit-only literals |
| Live theme system | `theme.js` exists on most public/pages, but `birthdaywish.html`, `diary.html`, and `invert-colors.html` do not load it |

## HTML page inventory

| HTML page | Stylesheets loaded | Fonts requested | Theme mechanism | Inline hard-coded colour occurrences |
|---|---|---|---|---|
| `about.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `birthdaywish.html` | None | Dancing Script, Poppins, Hind Siliguri | None | 16 |
| `blog.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `booklet-maker.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 1 |
| `bot1.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 3 |
| `contact.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `contactRep.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 2 |
| `dashboard.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `diary-classic.html` | Font Awesome, `site.css?v=3`, `app.css?v=3`, `diary-page.css?v=4` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `diary.html` | None | None | None | 0 |
| `drive-folder-fetch.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 8 |
| `du-zoology-cg-planner.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 23 |
| `english-tracker.html` | Font Awesome, `site.css?v=3`, `app.css?v=3`, `english-tracker-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 16 |
| `index.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 25 |
| `invert-colors.html` | None | Figtree, Hind Siliguri, JetBrains Mono | Loads `theme.js` but no shared stylesheet | 18 |
| `login.html` | Font Awesome, `site.css?v=3`, `login-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 2 |
| `notes.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 3 |
| `part1.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `pdf-toolkit.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 7 |
| `photo-resizer.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 3 |
| `poster-splitter.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 4 |
| `privacy.html` | Font Awesome, `site.css?v=3`, `legal-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `projects.html` | Font Awesome, `site.css?v=3`, `projects-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `reader.html` | Font Awesome, `site.css?v=3`, `reader-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 1 |
| `resolution-changer.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 1 |
| `styleguide.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `terms.html` | Font Awesome, `site.css?v=3`, `legal-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 9 |
| `tools.html` | Font Awesome, `site.css?v=3`, `tools-page.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `TypeMaster.html` | Font Awesome, `site.css?v=3`, `tool.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 2 |
| `webcomic.html` | Font Awesome, `site.css?v=3` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `apps/diary/index.html` | `/site.css?v=3`, `/apps/shared/ui.css`, `/apps/diary/app.css` | Plus Jakarta Sans, Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `apps/health/index.html` | `/site.css?v=3`, `/apps/shared/ui.css`, `/apps/health/app.css` | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 1 |
| `apps/money/index.html` | `/site.css?v=3`, `/apps/shared/ui.css`, `/apps/money/app.css` | Plus Jakarta Sans, Bricolage Grotesque, Figtree, Hind Siliguri, JetBrains Mono | `theme.js` | 1 |
| `garments-accounts/garments-accounts.html` | Font Awesome, `../site.css?v=3`, `../app.css?v=3`, garments CSS | Bricolage Grotesque, Figtree, Hind Siliguri | `theme.js` | 6 |

## Money token map

Use Money Tracker pass-2 values as the canonical shared values.

| Role | Money source | Proposed shared token |
|---|---|---|
| Page background | `--bg`, `--bg-gradient` in `site.css` | Keep current shared names, replace old body gradient where needed only with token |
| Light ink/muted/soft | `#07251A`, `#2B4E40`, `#3A5E4F` | `--ink`, `--muted`, `--soft` |
| Dark ink/muted/soft | `#F8FAFC`, `#CBD5E1`, `#8FA3BE` | `--ink`, `--muted`, `--soft` |
| Light glass surfaces | `rgba(244,251,247,.80)`, `rgba(255,255,255,.82)` | `--glass-surface`, `--glass-card` |
| Dark glass surfaces | `rgba(11,20,40,.76)`, `rgba(13,23,46,.80)` | `--glass-surface`, `--glass-card` |
| Dock | `rgba(248,253,250,.985)` light / `rgba(10,18,36,.985)` dark | `--glass-dock` |
| Inner card surface | Pass-2 white/mint or navy gradients | `--surface-inner`, `--surface-inner-hover` |
| Inner border | Light mint/green tint; dark cyan tint | `--border-inner` |
| Brand green | `#0D8255` / `#38BDF8` by theme | `--lagoon` |
| Marker/cyan | `#10B981` light / `#22D3EE` dark | `--marker` |
| Accent fill | Emerald gradient light / cyan gradient dark | `--accent-fill` |
| Text on accent | `#FFFFFF` light / `#04121F` dark | `--on-accent` |
| Accent text | `#085D3C` light / `#38BDF8` dark | `--accent-ink` |
| Success text | `#0A6B46` light / `#34D399` dark | `--ok-ink` |
| Danger text | `#A90F36` light / `#FDA4AF` dark | `--err-ink` |
| Live/cyan text | `#A7F3D0` light / `#22D3EE` dark | `--live-ink` |
| Alert surfaces | Pass-2 semantic gradients | `--alert-err-bg`, `--alert-warn-bg` |
| Hero | `053D2F→065F46→0D9488` light / `081024→0E1F44→0D3256` dark | `--hero-bg` |
| Card/inner radii | `22px`, `16px` | `--box-radius`, `--inner-radius` |
| Spacing | `16px`, `12px`, `20px`, `14px 16px` | `--box-gap`, `--inner-gap`, `--card-pad`, `--row-pad` |
| Motion | Spring, 160ms, 260ms | `--ease-spring`, `--dur-fast`, `--dur-med` |
| Legacy radius aliases | Existing 24/28/16/14px scale | Preserve aliases only until migrated |

## Old shared values that differ

| Old value | Location/use | Money replacement |
|---|---:|---|
| `#07251A` | shared ink | Keep as light `--ink` |
| `#94A3B8` dark muted | `site.css` dark text | Replace with `#CBD5E1` |
| `#64748B` dark soft | `site.css` dark text | Replace with `#8FA3BE` |
| `#0D8255` active text on tint | shared tab active text | Replace with `#085D3C` in light |
| `#FB7185` dark danger | shared dark amount/danger | Replace with `#FDA4AF` |
| `rgba(255,255,255,.76)` card | shared light card | Replace with `rgba(255,255,255,.82)` Money card |
| `rgba(11,20,39,.65)` surface | shared dark surface | Replace with `rgba(11,20,40,.76)` |
| `#064E3B→#047857→#0D9488` hero | shared hero | Replace with pass-2 Money hero |
| `#0B132B→#111E3F→#0A1C38` dark hero | shared dark hero | Replace with pass-2 navy/cyan dark hero |
| `#fff`, `#FFFFFF`, `#000` page/app literals | many components | Replace with `--on-accent`, `--ink`, `--bg`, `--on-marker`, or an existing semantic token |

## Distinct hard-coded CSS colours by role

### Background and surface literals

- Repeated neutrals: `#fff`, `#ffffff`, `#000`, `#000000`, `rgba(0,0,0,...)`, `rgba(255,255,255,...)`
- Light pages: `#F3F8F5`, `#D3DBD0`, `#E4E9E1`, `#5B6C64`
- Dark app surfaces: `#060913`, `#081024`, `#0E1F44`, `#0D3256`, `#0B132B`, `#111E3F`, `#0A1C38`, navy and cyan alpha variants
- Legacy glass/solid paper: `rgba(255,255,255,.70-.95)`, `rgba(13,21,40,.70)`, `rgba(11,20,39,.65)`

### Brand and accent literals

- `#0D8255`, `#10B981`, `#0A6F48`, `#0B7A50`, `#0A8558`, `#065F46`, `#053D2F`, `#047857`, `#0D9488`
- `#38BDF8`, `#22D3EE`, `#060913`, cyan and navy alpha variants
- `#085D3C`, `#0A6B46`, `#A7F3D0` pass-2 accent/success/live inks

### Semantic and third-party-looking literals

- Success: `#34D399`, `#16A34A`, `#059669`, green alpha variants
- Danger: `#E11D48`, `#A90F36`, `#DC2626`, `#F87171`, `#FB7185`, `#FDA4AF`
- Warning: `#D97706`, `#F59E0B`, `#FBBF24`, `#FCD34D`, `#D99A12`, `#B45309`, amber alpha variants
- Info: `#0284C7`, `#60A5FA`, blue alpha variants
- Sepia/classic: `#9AA0A6`, `#5B6C64`, `#F5C451`, warm ochre/gray variants in `diary-page.css`
- Garment/English tracker private palettes: additional green, amber, orange, red, and navy literals concentrated in `english-tracker-page.css`, `garments-calc.css`, and `garments-accounts-page.css`

### Literal concentration

| File | Baseline literal occurrences |
|---|---|
| `apps/money/app.css` | 122 |
| `site.css` | 117 |
| `english-tracker-page.css` | 55 |
| `apps/diary/app.css` | 21 |
| `garments-accounts/garments-calc.css` | 22 |
| `diary-page.css` | 14 |
| `garments-accounts/garments-accounts-page.css` | 7 |
| `app.css` | 5 |
| `login-page.css` | 3 |
| `reader-page.css` | 2 |
| `tool.css` | 2 |
| `apps/shared/ui.css` | 1 |
| `audit/theme-tokens.css` | 85 audit reference |

## Screenshot set

Baseline captures are named `<page>_<theme>_<width>x<height>.png` inside `audit/shots-before/`. The set contains 34 pages × 2 themes × 2 widths = 136 images.

Coverage includes standalone pages, public content pages, tools, classic diary, both Diary/Money/Health apps, garments accounts, and the style guide.
