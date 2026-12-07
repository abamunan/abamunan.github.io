
(function() {
  const FB = 'https://www.gstatic.com/firebasejs/10.12.0/';
  const GROUPS = ['meta', 'vocab', 'mist', 'cards', 'reviews'];
  const OTHER = ['days', 'vocab', 'mist', 'cards', 'reviews'];
  // Use incremental reads between periodic full pulls to catch clock-skewed updates.
  const SKEW_MS = 15 * 60 * 1000, FULL_PULL_EVERY_MS = 6 * 60 * 60 * 1000;
  const SYNC_TIMEOUT_MS = 15000;
  const T = {
    ok: 'Synced',
    saving: 'Saving…',
    wait: 'Waiting to sync…',
    off: 'Offline — saved locally',
    err: 'Sync error — will retry'
  };
  const ov = $('cloudOv');
  const dots = [$('syncDot'), $('syncDot2')];

  let fs, am, auth, db, uid = null, ready = false, timer = null, pushing = false, again = false, lastPull = 0, retry = null, failed = false, authWatching = false, firebaseLoading = null, authStateReady = null;
  let lastDays = {}, lastG = {};

  function withTimeout(promise, label) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${SYNC_TIMEOUT_MS / 1000}s`)), SYNC_TIMEOUT_MS);
      })
    ]).finally(() => clearTimeout(timer));
  }

  const status = (k, t) => {
    dots.forEach(d => { if (d) d.className = 'sdot ' + k; });
    $('syncTxt').textContent = t;
    $('syncTxtShort').textContent = t;
  };

  const guestUI = () => {
    uid = null;
    ready = false;
    $('acctEmail').textContent = 'Guest mode — local browser storage';
    $('loginBtn').style.display = 'inline-flex';
    $('signOut').style.display = 'none';
    status('off', T.off);
  };

  const hideOv = () => { if (ov) ov.hidden = true; };
  setTimeout(hideOv, 10000);

  const saveLocal = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { reportStorageError(e); }
  };

  const metaKeys = () => Object.keys(S).filter(k => !OTHER.includes(k) && k[0] !== '_');
  const gData = g => {
    if (g === 'meta') {
      const o = {};
      metaKeys().forEach(k => o[k] = S[k]);
      return o;
    }
    return S[g] || (g === 'vocab' || g === 'mist' ? [] : {});
  };

  const gSet = (g, d) => {
    if (g === 'meta') {
      metaKeys().forEach(k => delete S[k]);
      Object.assign(S, d);
    } else {
      S[g] = d;
    }
  };

  function mergeDays(rd) {
    let n = 0;
    const sz = e => ST.filter(k => e[k]).length * 1000 + (e.text || '').length + (e.talk || '').length;
    Object.keys(rd).forEach(d => {
      const a = S.days[d], b = rd[d];
      if (!b || typeof b !== 'object') return;
      if (!a) { S.days[d] = b; n++; return; }
      const ta = a.ts || 0, tb = b.ts || 0;
      if (tb > ta || (tb === ta && sz(b) > sz(a))) { S.days[d] = b; n++; }
    });
    return n;
  }

  function union(g, d) {
    if (g === 'vocab') {
      S.vocab = S.vocab || [];
      (d || []).forEach(v => {
        if (v && v.w && !S.vocab.some(x => x.w.toLowerCase() === v.w.toLowerCase())) S.vocab.push(v);
      });
    } else if (g === 'mist') {
      S.mist = S.mist || [];
      (d || []).forEach(m => {
        if (m && !S.mist.some(x => x.a === m.a && x.b === m.b)) S.mist.push(m);
      });
    } else if (g === 'cards') {
      S.cards = S.cards || {};
      Object.keys(d || {}).forEach(k => {
        const a = S.cards[k], b = d[k];
        if (b && (!a || b.due > a.due)) S.cards[k] = b;
      });
    } else if (g === 'reviews') {
      S.reviews = S.reviews || {};
      Object.keys(d || {}).forEach(k => {
        const a = S.reviews[k], b = d[k];
        if (b && (!a || (b.saved || '') > (a.saved || ''))) S.reviews[k] = b;
      });
    }
  }

  function mergeConcurrentList(g, remote, base) {
    const local = Array.isArray(S[g]) ? S[g] : [];
    const previous = Array.isArray(base) ? base : [];
    const keyOf = g === 'vocab'
      ? item => item && typeof item.w === 'string' && item.w ? item.w.toLowerCase() : ''
      : item => item && (typeof item.a === 'string' || typeof item.b === 'string') ? `${item.a || ''}\0${item.b || ''}` : '';
    const localKeys = new Set(local.map(keyOf).filter(Boolean));
    const previousKeys = new Set(previous.map(keyOf).filter(Boolean));
    const remoteItems = Array.isArray(remote) ? remote : [];
    const remoteKeys = new Set(remoteItems.map(keyOf).filter(Boolean));
    const merged = local.filter(item => {
      const key = keyOf(item);
      return !(key && previousKeys.has(key) && !remoteKeys.has(key));
    });
    const mergedKeys = new Set(merged.map(keyOf).filter(Boolean));

    remoteItems.forEach(item => {
      const key = keyOf(item);
      if (!key || (previousKeys.has(key) && !localKeys.has(key)) || mergedKeys.has(key)) return;
      merged.push(item);
      mergedKeys.add(key);
    });
    S[g] = merged;
  }

  async function pull() {
    const started = Date.now();
    const sync = S._sync || {};
    const last = Number.isFinite(sync.last) ? sync.last : null;
    const lastFull = Number.isFinite(sync.lastFull) ? sync.lastFull : last;
    const full = last === null || started - last >= 24 * 60 * 60 * 1000 || started - lastFull >= FULL_PULL_EVERY_MS;
    const days = fs.collection(db, 'users', uid, 'english_days');
    const daysQuery = full ? days : fs.query(days, fs.where('updated', '>', last - SKEW_MS));
    const [ds, ...gs] = await withTimeout(Promise.all([
      fs.getDocs(daysQuery),
      ...GROUPS.map(g => fs.getDoc(fs.doc(db, 'users', uid, 'english_meta', g)))
    ]), 'Cloud data load');
    const rd = {};
    ds.docs.forEach(x => {
      const v = x.data();
      try {
        rd[x.id] = JSON.parse(v.json);
        lastDays[x.id] = v.json;
      } catch (e) {}
    });
    let n = mergeDays(rd);
    S._ts = S._ts || {};
    GROUPS.forEach((g, i) => {
      const sn = gs[i];
      if (!sn.exists()) return;
      const v = sn.data();
      let d;
      try { d = JSON.parse(v.json); } catch (e) { return; }
      const previousJson = lastG[g];
      lastG[g] = v.json;
      const lt = S._ts[g], rt = v.updated || 0;
      if (lt === undefined) {
        if (g === 'meta') {
          const ls = S.start;
          gSet('meta', d);
          if (ls && (!S.start || ls < S.start)) S.start = ls;
        } else union(g, d);
        S._ts[g] = rt;
        n++;
      } else if (rt > lt) {
        if (g === 'vocab' || g === 'mist') {
          let base = [];
          try { base = JSON.parse(previousJson || '[]'); } catch (e) {}
          mergeConcurrentList(g, d, base);
        } else {
          gSet(g, d);
        }
        S._ts[g] = rt;
        n++;
      }
    });
    S._sync = { last: started, lastFull: full ? started : lastFull };
    if (!S.start) S.start = today;
    S._uid = uid;
    saveLocal();
    lastPull = Date.now();
    return n;
  }

  async function push() {
    timer = null;
    if (!ready) return;
    if (pushing) { again = true; return; }
    pushing = true;
    status('wait', T.saving);
    try {
      const w = [];
      Object.keys(S.days).forEach(d => {
        const j = JSON.stringify(S.days[d]);
        if (lastDays[d] !== j) {
          w.push(fs.setDoc(fs.doc(db, 'users', uid, 'english_days', d), {
            date: d,
            ts: S.days[d].ts || 0,
            updated: Date.now(),
            json: j
          }).then(() => { lastDays[d] = j; }));
        }
      });
      GROUPS.forEach(g => {
        const j = JSON.stringify(gData(g));
        if (lastG[g] !== j) {
          const t = Date.now();
          w.push(fs.setDoc(fs.doc(db, 'users', uid, 'english_meta', g), {
            updated: t,
            json: j
          }).then(() => {
            lastG[g] = j;
            S._ts = S._ts || {};
            S._ts[g] = t;
          }));
        }
      });
      await Promise.all(w);
      saveLocal();
      failed = false;
      status('ok', T.ok);
    } catch (e) {
      console.error('Sync failed', e);
      failed = true;
      status('err', navigator.onLine ? T.err : T.off);
      clearTimeout(retry);
      retry = setTimeout(push, 15000);
    } finally {
      pushing = false;
    }
    if (again) {
      again = false;
      push();
    }
  }

  window.__onPersist = () => {
    if (!ready) return;
    status('wait', T.wait);
    clearTimeout(timer);
    timer = setTimeout(push, 1200);
  };

  function refreshUI(full) {
    if (S.theme) document.documentElement.dataset.theme = S.theme;
    else if (localStorage.getItem('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
    applyLang();
    full ? load(cur) : render();
  }

  function retryPull() {
    setTimeout(async () => {
      try {
        await pull();
        ready = true;
        failed = false;
        refreshUI(false);
        push();
      } catch (e) {
        console.error('Cloud pull retry failed', e);
        status('err', navigator.onLine ? T.err : T.off);
        retryPull();
      }
    }, 20000);
  }

  async function loadFirebase() {
    if (fs) {
      await withTimeout(authStateReady, 'Firebase authentication');
      return;
    }
    if (!firebaseLoading) {
      firebaseLoading = (async () => {
        const [a, b, c] = await withTimeout(Promise.all([
          import('../../../firebase-config.js'),
          import(FB + 'firebase-auth.js'),
          import(FB + 'firebase-firestore.js')
        ]), 'Firebase SDK load');
        auth = a.auth;
        db = a.db;
        fs = c;
        am = b;
        if (!authWatching) {
          authWatching = true;
          authStateReady = new Promise((resolve, reject) => {
            am.onAuthStateChanged(auth, user => {
              resolve();
              void handleAuthState(user).catch(e => {
                console.error('Auth state handling failed', e);
                status('err', T.err);
              });
            }, reject);
          });
        }
      })();
    }
    try {
      await withTimeout(firebaseLoading, 'Firebase initialization');
      await withTimeout(authStateReady, 'Firebase authentication');
    } finally {
      firebaseLoading = null;
    }
  }

  async function handleAuthState(user) {
    if (!user) {
      guestUI();
      hideOv();
      return;
    }
    if (uid === user.uid) return;
    uid = user.uid;
    $('acctEmail').textContent = user.email || '';
    $('loginBtn').style.display = 'none';
    $('signOut').style.display = 'inline-flex';
    if (S._uid && S._uid !== uid) {
      S = { start: today, days: {}, vocab: [], mist: [], cards: {}, reviews: {}, targets: {}, freeze: {}, goal: 'C1' };
      lastDays = {};
      lastG = {};
    }
    refreshUI(true);
    hideOv();
    try {
      const changed = await pull();
      ready = true;
      if (changed) refreshUI(true);
    } catch (e) {
      console.error('First cloud pull failed', e);
      status('err', navigator.onLine ? T.err : T.off);
      retryPull();
    }
    if (ready) push();
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  $('syncNow').onclick = async () => {
    try {
      if (!fs) await loadFirebase();
      if (!ready) {
        const user = auth.currentUser;
        if (!user) {
          status('off', 'Login required for cloud sync');
          $('acctEmail').textContent = 'Guest mode — login to sync across devices';
          return;
        }
        await handleAuthState(user);
      }
      if (!ready) { await pull(); ready = true; refreshUI(false); }
      clearTimeout(timer);
      await push();
      while (pushing) await sleep(100);
      if (!failed) {
        const n = await pull();
        if (n) refreshUI(false);
        status('ok', T.ok);
      }
    } catch (e) {
      console.error('Manual sync failed', e);
      status('err', navigator.onLine ? T.err : T.off);
    }
  };

  $('signOut').onclick = async () => {
    clearTimeout(timer);
    if (ready) await push();
    while (pushing) await sleep(100);
    if (failed && !confirm('Some changes have not synced to the cloud yet. Sign out anyway?')) return;
    try { await am.signOut(auth); } catch (e) {
      console.error('Sign out failed', e);
      status('err', 'Could not sign out');
      return;
    }
    ready = false;
    failed = false;
    S._uid = null;
    saveLocal();
    guestUI();
    refreshUI(false);
  };

  document.addEventListener('visibilitychange', async () => {
    if (!ready) return;
    if (document.visibilityState === 'hidden') {
      if (timer) { clearTimeout(timer); push(); }
      return;
    }
    if (pushing || timer || Date.now() - lastPull < 60000) return;
    try {
      const n = await pull();
      if (n) refreshUI(false);
    } catch (e) {}
  });

  window.addEventListener('online', () => { if (ready) push(); });

  status('wait', T.wait);
  (async () => {
    try {
      await loadFirebase();
    } catch (e) {
      console.error('Firebase failed to load', e);
      status('err', navigator.onLine ? T.err : T.off);
      hideOv();
      return;
    }
  })();
})();
