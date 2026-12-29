# Closed-app notifications (free, no card)

1. **Keys.** In any browser, press F12, open Console, paste and run:
```js
const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']);
console.log('PUBLIC:',btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''));
console.log('SECRET:',JSON.stringify(await crypto.subtle.exportKey('jwk',k.privateKey)));
```
2. **Worker.** dash.cloudflare.com → Workers & Pages → create a Hello World Worker named `adda-push` → Edit code → paste `worker.js` → Deploy.
3. Worker → Settings → Variables and Secrets:
   - `DB_URL` = the `databaseURL` in `firebase-config.js` (no `/` at the end)
   - `ORIGIN` = `https://munan.me` (no path, no `/` at the end)
   - `VAPID_PUBLIC` = the PUBLIC value
   - `VAPID_JWK` = the SECRET value, type **Secret**. Never put it in GitHub.
4. Put the Worker URL and PUBLIC value in `push-config.js`.
5. Firebase console: publish the new `database.rules.json`.
6. Upload the files to GitHub. On each phone, open Adda and tap 🔔.

**Test:** phone B taps 🔔, then close Adda on B. Send from A. B should show "New message".

- iPhone: needs iOS 16.4+ and Add to Home Screen.
- Android: turn off battery restriction for the browser if alerts arrive late. A force-stopped browser gets nothing.
- PC: the browser must still be running in the background.
- Signing out turns push off for that device.
