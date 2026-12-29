# Adda: Deep Audit (28 Dec 2026)

## Verdict

UI-er base bhalo, XSS pai nai (shob message `textContent` diye boshe). Kintu **ei obosthay kauke share kora thik na**: je kono Google account dhari lok spam korte pare ar online status dekhte pare. Ar ekhon eta WhatsApp/Messenger-er cheye **kom** private, karon ora personal chat-e default end-to-end encryption (E2EE) dey, Adda dey na (Firebase console-e tumi shob message porte paro).

**Kivabe check korechi:** 7 ta file porechi, ar `database.rules.json` ke `targaryen` (third-party rules simulator, official emulator na) diye test korechi. Live Firebase project ba phone-e test hoy nai.

---

## P0: Must change (security ar privacy)

| # | Somossha | Fix |
|---|---|---|
| S1 | Je kono Google user sign in kore app use korte pare | **Invite-only**: `allowed/{email}` list, shudhu console theke add hobe. Shob rule-e check, sathe `email_verified` |
| S2 | Stranger permission chara message pathate ar tomar chat list-e entry dhukate pare (test: ALLOWED) | **Request → Accept** flow: `requests/{to}/{from}`, `contacts/{uid}/{peer}`. Contact na hole kono write na |
| S3 | Gmail jana thakle je keu uid ber kore online/last seen dekhte pare (test: ALLOWED). Block korleo dekhte pay | `presence` shudhu accepted ar non-blocked contact porbe |
| S4 | `chats`, `users`, `presence`, `messages`-er extra field-e size/type check nai. 100 KB junk likha jay (test: ALLOWED) | Protiti field-e `.validate`, baki shob `$other: false` |
| S5 | Voice-er jaygay je kono URL boshano jay. Play chaple tomar **IP leak** (test: ALLOWED) | Rule ar code dutotei shudhu `data:audio/` accept |
| S6 | "Delete for everyone" korleo reply-te quote copy theke jay | Text copy na rekhe `replyTo: msgId` rakha |
| S7 | Stranger nijer naam "Mom" dite pare (impersonation) | S2 + request-e verified email dekhano, naam-er length limit |
| S8 | Lock screen notification-e pura message dekhay | Default "New message", content dekhano optional |
| S9 | `username.github.io`-er **shob repo ek-i origin**. Tomar onno kono project-er script Adda-r cached message ar login data porte pare | Adda-r jonno alada free GitHub **Organization** (`xyz.github.io`), ba custom domain (paid) |

Note: S9 live korar **age** thik koro, pore domain bodlale shobaike abar install ar login korte hobe.

---

## P1: Bugs (must fix)

- **B1** `firebaseConfig` ekhono placeholder, tai app cholbe na.
- **B2** Offline ba slow net-e message na gelew ✓ dekhay. Pending 🕓, sent ✓, seen ✓✓ lagbe.
- **B3** Offline-e pathano message app bondho korle hariye jay. IndexedDB outbox lagbe.
- **B4** Shudhu last 100 message dekha jay. Upore scroll korle aro load hobe.
- **B5** "last seen 3:00 PM" date chara, 5 din ager holeo.
- **B6** Protibar chat list draw-te shob contact-er naam abar download hoy. Draw overlap korle purono list boshte pare, ar search filter muche jay.
- **B7** iPhone-e voice play fail korte pare (`play()` network fetch-er pore call hoy). Codec specify kora nai, tai Android-iPhone cross-play test lagbe. iPhone-er bitrate beshi hole 500k limit-e reject hote pare.
- **B8** Ek phone/tab bondho korle onno device online thakleo "offline" dekhay. App background-e gele "online" theke jete pare.
- **B9** Messenger/Facebook-er in-app browser-e Google login block hoy. "Chrome/Safari-te kholo" message dorkar.
- **B10** "Delete for me" shudhu oi device-e. `hidden/{uid}` node-e sync koro.
- **B11** Protiti keystroke-e typing write hoy. Throttle koro.

---

## P2: Smoothness (WhatsApp feel)

1. Android **back button** chat list-e firbe (ekhon app theke ber hoye jay).
2. Send-er por keyboard khola thakbe.
3. Puro list re-render na kore shudhu notun/bodlano bubble update.
4. Tap-e menu na, **long-press**-e.
5. Multi-line `textarea`, auto-grow.
6. iPhone keyboard-er jonno `visualViewport` height fix.
7. `alert/prompt/confirm` bad diye toast, bottom sheet, in-chat search bar.
8. Chat list-e time, tick, draft. Chat-e "↓ new messages" button, "Yesterday" separator, clickable link.
9. Service worker: cache-first + background update (ekhon age network-er jonno wait kore), purono cache delete, "Update available" banner.
10. Notification tap korle oi chat-i khulbe.

---

## Privacy features (must add)

1. **E2EE** (free, browser-er WebCrypto):
   - ECDH P-256 + HKDF + AES-GCM. Text, voice, chat preview shob encrypt.
   - Public key `users/{uid}/pub`-e. **Safety code** milie verify, key bodlale warning.
   - Private key IndexedDB-te. Passphrase diye encrypted backup, na hole phone bodlale purono chat porte parba na.
   - Rules-e text limit 2000 theke ~9000 korte hobe (Bangla + base64 boro hoy), audio-r `data:audio/` check-o bodlabe (ciphertext hobe, tai decrypt-er por client check).
2. **App lock**: PIN / fingerprint. Eta screen lock, encryption na.
3. Last seen, read receipt, typing **off korar toggle**.
4. **Disappearing messages** (client-side delete, rules-e expired message delete allow).
5. **App Check** (reCAPTCHA Enterprise, free quota 10,000 assessments/month).
6. **CSP** meta tag.
7. Chat clear, account ar data delete (ekhon `emails` entry delete-i kora jay na).
8. GitHub ar Google account-e **2FA**.

**Sot limit:** E2EE-r poreo WhatsApp-er cheye shob dik-e private bola jabe na. Forward secrecy thakbe na. Web app-er code GitHub theke ashe, tai je repo control kore se code bodlate pare. Google metadata (ke kar sathe, kokhon, IP) dekhte pay. Advantage: phone number lage na, contact upload nai, ad nai, invite-only, data tomar project-e.

---

## Free plan-er limit

- Realtime Database: 100 simultaneous connection, 1 GB stored, 10 GB/month download. Friends-er jonno jothesto. Purono voice auto-delete rakho.
- **App bondho thakle notification**: Cloud Functions-e Blaze (card) lage. Free bikolpo: **Cloudflare Workers** (100,000 request/day) theke Web Push. Secret key Worker-e thakbe, GitHub repo-te kokhono na. iPhone-e Home Screen-e install lagbe.
- Cloud Storage Blaze-only. Photo nai, tai dorkar nai.
- Firebase SDK 10.12.2 → 13.x upgrade (latest 13.5.1), test soho.

---

## Roadmap

| Phase | Kaj |
|---|---|
| 1 | S1–S9 (notun rules + invite/request), B1. Share korar age must |
| 2 | E2EE. Ekhono live data nai, tai data model ekhon bodlano shobcheye shoja |
| 3 | B2–B11 + P2 smoothness |
| 4 | Closed-app push, app lock, disappearing messages, App Check |
