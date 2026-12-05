# Round D: Tool Pages Report

## Changed

- Unified tool surfaces, active segmented controls, cards, and primary fills with shared Money tokens.
- Increased small tool controls to 44px where touched, including presets, PDF rail tabs, reader-style ranges, and gear controls.
- Replaced the birthday wish page's pink/private palette and script fonts with the shared light/dark system and Bricolage/Figtree/Hind typography.
- Mapped the invert-colors iframe to shared `site.css` tokens.
- Reworked the English Fluency Tracker hero, cards, top dock, badges, and accent fills around shared glass and hero tokens.
- Replaced DU Zoology CG Planner private hero/table palette accents with shared hero, success, warning, info, and danger tokens.
- Kept canvas/export colours used for printed image output separate; these are generated output formats, not interface palettes.
- Bumped tool stylesheet cache links and English app/page stylesheet versions.

## Verification

| Check | Result |
|---|---|
| Money Tracker suite | 22/22 passed |
| Health Tracker suite | 163/163 passed |
| Diary suite | Exit success |
| Tool screenshots | 88 captures: 11 pages × light/dark × 320, 360, 820, 1366px |
| Horizontal overflow | 0 cases across all 88 captures |
| Theme toggle/persistence | Shared theme system verified from the existing index and app pages; tool-specific live toggle reviewed by shared script usage |
| Touch targets | Mobile-size tool controls were reviewed; primary shared controls use 44px; TypeMaster remained gated by the existing login flow |

## Left Alone

- Tool business logic, canvas rendering, file conversion, Firebase auth, IDs, and data hooks were not changed.
- Live Google Fonts, Firebase network sync, real phone hardware, and external PDF/image APIs remain unverified offline.
