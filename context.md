# Bible rules (always follow)

1. **After every finished task, update `context.md` and return the updated zip with all project files.**
2. **Before any CSS change, UI change or new feature, use the UI UX Pro Max skill first** (read its `SKILL.md`, search the matching rules, then write code). If the skill is not available, ask the owner to upload `ui-ux-pro-max-skill-main.zip` before starting.

## Change log
- 2026-12-28: Built chat, WhatsApp-style UI, themes, reply/react/edit/delete, PWA + offline, notifications, block, voice messages.
- 2026-12-28: Added bible rule 1.
- 2026-12-28: Deep audit written to `AUDIT.md`. No app code or rules changed.
- 2026-12-28: Phase 1 (S1-S8): invite-only, request/accept, strict rules, `replyTo`, audio check, private notifications. Config moved to `firebase-config.js`.
- 2026-12-28: Phase 2: end-to-end encryption (`e2ee.js`) for text, voice, reactions, chat preview and local cache. One device per user, safety code button.
- 2026-12-28: E2EE checked: all content writes are encrypted, syntax check and Node crypto round-trip passed. No app code changed. Live Firebase and phone test still pending.
- 2026-12-28: Script moved to `app.js`, CSP added, named Firebase app `adda` (separate login session), replaced device signs out on reopen. Not tested in a browser. Hosting advice: separate origin, not a path under the portfolio.
- 2026-12-28: Separate Adda password: private key stored encrypted (PBKDF2 + AES-GCM), asked on every open, auto-lock after 2 min in background. Older keys are replaced. Not browser tested.
- 2026-12-28: http redirects to https (fixes "Not found": no encryption over http). New premium theme for PC and mobile. Owner config filled in. Hosted at munan.me/adda. UI not browser tested.
- 2026-12-28: "Not found" fix (profile save errors now shown, invite checked first), "People on Adda" list (new `directory` rule), outbox + pending tick, load older, last seen date, synced delete-for-me, in-app browser warning, back button, voice player, typing throttle, presence on background, notification opens chat. Tested with a mock Firebase in headless Chromium only. New rules must be published.
- 2026-12-28: Premium CSS layer added at the end of the style block (UI UX Pro Max guidance; kept Hind Siliguri, navy and gold). Cache bumped to adda-v8. No JS or rules changed. Not browser tested.
- 2026-12-28: Separate PC and mobile layout tuning (wider desktop, centred messages, active chat highlight, empty state, safe areas). Cache adda-v9. Not browser tested.
- 2026-12-28: UX pass: per-chat drafts (memory only), no auto keyboard on phones, jump-to-latest button, Esc and Ctrl+K, right-click message menu, text selection on PC, tap outside to close dialogs. Cache adda-v10. Not browser tested.
- 2026-12-28: UX pass 2: in-chat search bar, toasts, confirm before delete for everyone, tap quote to jump, offline notice, stale draft after edit fixed. Cache adda-v11. Not browser tested.
- 2026-12-28: UI UX Pro Max audit: in-flight guard on Add, sign-out confirm, voice loading state, keyboard access to message menu, input labels. Cache adda-v12. Not browser tested.
- 2026-12-28: One Adda password for all devices: locked key stored in `vault/{uid}`. Reset makes a new key and hides older messages (`users/{uid}/since`). Cache adda-v13. New rules must be published. Not browser tested.
- 2026-12-28: Closed-app push: Cloudflare Worker (`worker.js`), empty Web Push, `push/{uid}` rule, `push-config.js`, setup in `PUSH_SETUP.md`. Typing indicator already existed. Cache adda-v14. New rules must be published. Worker tested with mocks only.
- 2026-12-28: Auto-lock changed: 10 min of inactivity (was 2 min in background). Cache adda-v15. Not browser tested.

- 2026-12-28: All files moved to the root folder (`worker.js`).
- 2026-12-28: Push fix: `push-config.js` url was missing `https://`; every push now shows a notification; old device addresses are removed. Forgot password now waits 24 hours (`resets/{uid}`, enforced by rules), then clears chats. Cache adda-v16. New rules must be published. Not tested on live Firebase.
- 2026-12-28: Push error pop-up now shows the failing step and reason. Cache adda-v17.
- 2026-12-28: Emoji popup rebuilt (`emoji.js`, `emoji-data.js`): bigger sheet, 40 default quick reactions, all emoji with search, skin tones and keyboard input, customise screen (saved per device in `adda_rx`), full-width Close bar at the bottom. The message box emoji button uses the same popup. Cache adda-v18. No rules changed. Tested in headless Chromium only, not on a phone or live Firebase.
- 2026-12-28: Reply smoothness: tapping a quote scrolls to and highlights the original (loads older messages if needed), swipe to reply ignores vertical scrolling and springs back, reply bar no longer covers the last message. Cache adda-v19. Tested in headless Chromium only.

---

- 2026-12-29: App lock is optional (menu, App lock; password needed to switch; per account per device; off keeps a non-exportable key in IndexedDB `open_{uid}`; sign out turns lock on). Added `guide.html` (user guide, linked from menu and sign-in). Terms section 2 updated. UI UX Pro Max skill used. Cache adda-v36. No rules changed.

# Adda: one-to-one chat web app

## Goal
Smooth WhatsApp/Messenger-like private chat, more private than those apps, hosted on GitHub Pages, using Firebase on the free Spark plan. No photo sending.

## Stack
- Single `index.html` (HTML, CSS, vanilla JS module)
- Firebase JS SDK 10.12.2 from gstatic: Google Auth + Realtime Database
- PWA: `manifest.json`, `sw.js` (network first, cache fallback), two icons

## Files
| File | Purpose |
|---|---|
| index.html | UI and CSP |
| app.js | All app logic |
| AUDIT.md | Findings (S1-S9, B1-B11), privacy plan, roadmap (Banglish) |
| firebase-config.js | Owner's Firebase config; do not overwrite once filled |
| emoji.js | Emoji popup: quick reactions, full list, customise |
| emoji-data.js | All emoji with search words (generated from emojibase-data, MIT) |
| tips.js | Icon name on press and hold (touch, pen); a hold does not press the button |
| e2ee.js | ECDH P-256 + HKDF + AES-GCM; private key stored password-locked in IndexedDB and `vault/{uid}` |
| database.rules.json | Realtime Database security rules (paste in Firebase console) |
| guide.html | Short user guide |
| sw.js | Offline app shell, notification click |
| manifest.json, icon-192.png, icon-512.png | Install to Home Screen |

## Features
Start chat by friend's Gmail, online / last seen, typing, sent and seen ticks, unread count, reply (tap or swipe), reactions, copy, edit, delete for me / everyone, emoji, date separators, chat and message search, light/dark mode and custom colors, block, voice message (max 30 s), notifications, offline reading.

## Database layout
- `push/{uid}/{deviceId}` = push endpoint URL (owner writes; accepted contacts read)
- `users/{uid}` = {name, pub, since?}
- `resets/{uid}` = time of a password reset request (owner only)
- `vault/{uid}` = {pub, salt, iv, box} (password-locked private key, owner only)
- `directory/{uid}` = {name, email} (all invited users can read)
- `hidden/{uid}/{msgId}` = true (delete for me)
- Message text, `last`, reactions and audio are ciphertext (base64 of iv + AES-GCM)
- `emails/{email with . as ,}` = uid
- `presence/{uid}` = {online, last}
- `allowed/{email with . as ,}` = true (added in console only)
- `requests/{toUid}/{fromUid}` = {email, name, time}
- `contacts/{uid}/{peerUid}` = true
- `chats/{uid}/{peerUid}` = {last, time, unread}
- `messages/{chatId}/{msgId}` = {from, text, time, replyTo?, a?, sec?, edited?, del?, r/{uid}}
- `audio/{chatId}/{msgId}` = data URL
- `typing/{chatId}/{uid}`, `seen/{chatId}/{uid}`, `blocks/{uid}/{peerUid}`
- `chatId` = the two UIDs sorted and joined with `_`

## Setup
1. Firebase project: enable Google sign-in, create Realtime Database (Singapore is closest to Bangladesh).
2. Paste `database.rules.json` into the Rules tab and publish.
3. Put the web app config into `firebase-config.js`.
- In the console Data tab add `allowed/yourname@gmail,com` = `true` (boolean, lowercase, dots as commas) for yourself and each friend.
- Use a separate GitHub organization for Pages, and authorize that `orgname.github.io` domain (S9).
4. Upload all files to one GitHub repo folder, enable Pages.
5. Add `yourusername.github.io` to Auth authorized domains.

## Limitations
- Closed-app push needs the setup in `PUSH_SETUP.md`; it shows only "New message", and tapping opens the chat list.
- Offline shows cached chats (last 100 messages per chat); only downloaded photos/voice open offline; unsent offline messages are lost if the app is closed.
- E2EE: the Firebase owner sees ciphertext, but still sees who, when, sizes, read and online status. Whoever controls the GitHub repo could change the code. No forward secrecy. A forgotten password means old messages cannot be read. Anyone who gets `vault` can try to guess the password, so use a long one. Reset does not erase ciphertext from the database.
- All `username.github.io` project sites share one origin, so host Adda under a separate GitHub organization.
- Spark plan: 100 simultaneous connections.

## Status
Phases 1 and 2 written. Syntax check and crypto round-trip passed; rules simulator, live Firebase and phone tests not done on the current code.

## Next (proposed roadmap)
1. Phase 1: S1-S8 done in code. Owner still has to do S9 and B1, then test.
2. Phase 2: end-to-end encryption (before real data exists).
3. Phase 3: B2-B11 and smoothness items.
4. Phase 4: closed-app push (Cloudflare Workers), app lock, disappearing messages, App Check.

## Not built
Group chat, forward/star/pin, audio or video calls, disappearing messages, PIN lock, file or photo sending, status.

- 2026-12-28: Motion pass (UI UX Pro Max animation rules): new-message pop, chat list stagger, sheet enter/exit, jump button, toast, search bar, back transition, typing pulse, reduced motion. Cache adda-v20. JS syntax checked only, not browser tested.
- 2026-12-28: Photo sending (compressed JPEG, E2EE, stored in audio/, sec=-1) and chat pin (per device) + mute (new `mutes/{uid}/{peer}` rule, MUST be published). Cache adda-v21. Syntax checked only, not tested.
- 2026-12-29: Composer: photo and mic buttons on the left, emoji button removed (emoji reactions kept). Cache adda-v22. Syntax checked only.
- 2026-12-29: Live themes (aurora, stars, bubbles, snow, hearts) and photo theme from theme/<name>.jpg|png|jpeg (old theme kept if missing). Per device. Cache adda-v23. Syntax checked only.
- 2026-12-29: Chat-wise shared theme (themes/{cid}, via chat menu); sidebar theme button = personal default; light/dark stays personal. New `themes` rule MUST be published. Cache adda-v24. Syntax checked only.
- 2026-12-29: UI emoji replaced with inline SVG mask icons (`data-ic`); emoji reactions kept. Cache adda-v25. Syntax checked only.
- 2026-12-29: Removed C2PA provenance metadata from icon-192.png and icon-512.png (pixels unchanged). Cache adda-v26.
- 2026-12-29: Added bible rule 2 (use UI UX Pro Max skill before CSS or new work).
- 2026-12-29: Two-user headless Chromium test with mock Firebase: request, open, text, photo, viewer, mute, chat theme, pin, delete, reload, back all passed. 29 writes accepted by database.rules.json in targaryen; outsider access denied. No app code changed. Not tested: live Firebase, real phones, voice, push.
- 2026-12-29: Group chat (up to 10, encrypted, groups/{gid}; no member changes yet), smaller photos (WebP/JPEG about 80 KB). New rules MUST be published. Cache adda-v27. Mock browser test 13 steps and rules replay; not tested live.
- 2026-12-29: Group add/remove/leave/rename/delete (admin = creator, cannot leave; no key rotation; new members see history). 10-member limit enforced by slot rules (groups/{g}/s/0-9); v27 test groups must be recreated. Fixed theme listener leak between chats. Cache adda-v28. Mock test (3 users) and rules replay passed; not tested live.
- 2026-12-29: Chat export (HTML with photos/voice; 10/15/30 days, all, custom). Client-side auto-delete: uploads 45 days, everything 90 (rules enforce age; 7-day grace per device before first delete). terms.html added. Cache adda-v29. New rules MUST be published.
- 2026-12-29: Install app button (sign-in screen and chat list) via install.js, with manual steps where the browser gives no prompt. Cache adda-v30. Upload install.js too.
- 2026-12-29: Loading screen (splash with tips) and skeleton placeholders for chat list and messages while Firebase loads; reduced motion respected. Cache adda-v31.
- 2026-12-29: Icon names: mouse over and keyboard focus (CSS), press and hold (new `tips.js`). Layout: New group moved to the chat list header (also stops Add writing its text on the group button), search above Add, chat header order Block | Safety, Search, More, mic on the right and swaps with Send while typing, Sign out and Block tinted red. No existing .js file changed. `tips.js` is not in the sw.js precache list (cached on the next load). Upload it with `index.html`. UI UX Pro Max skill used. Headless Chromium tests with mock Firebase and emulated touch passed; not tested on a real phone or live Firebase.
- 2026-12-29: Data saving: newest 30 messages load, "Load more" fetches 30 older (own live listener per page); photos and voice download only on tap and are kept encrypted on the device (Cache `media-v1`, cleared on sign out). Search covers loaded messages only. UI UX Pro Max skill used. Cache adda-v32. No rules changed. Syntax checked only.
- 2026-12-29: Favicon (`icon-192.png`) on `index.html` and `terms.html`. Terms page restyled (app colours, Hind Siliguri, section cards, auto dark mode, Back to Adda link); one line added about downloaded photos/voice kept on the device. UI UX Pro Max skill used. Cache adda-v33. Not browser tested.
- 2026-12-29: Terms page back link uses a home icon instead of an arrow. UI UX Pro Max skill used. Cache adda-v34. Not browser tested.
- 2026-12-29: Change password (same key re-locked; `vault` rule now also allows a write that keeps the same `pub`, MUST be published). Home header has only a three-dot menu (new group, notifications, theme, password, install, terms, sign out); chat header actions (search, pin, mute, export, theme, safety code, block, group info) are all in its three-dot menu. UI UX Pro Max skill used. Cache adda-v35. Syntax checked only.
