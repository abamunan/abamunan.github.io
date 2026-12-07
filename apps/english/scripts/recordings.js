'use strict';
/* ===== Local Recorder Archive ===== */
const REC = {};
let mrec = null, mstr = null, rKey = null;
let recDbPromise = null;
function recDb() {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  if (!recDbPromise) recDbPromise = new Promise(resolve => {
    const request = indexedDB.open('english-tracker-recordings', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recordings', { keyPath: 'date' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return recDbPromise;
}
async function saveRecording(date, blob) {
  const db = await recDb();
  if (!db) return false;
  return new Promise(resolve => {
    const tx = db.transaction('recordings', 'readwrite');
    tx.objectStore('recordings').put({ date, blob, savedAt: Date.now() });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
async function loadRecording(date) {
  const db = await recDb();
  if (!db) return null;
  return new Promise(resolve => {
    const request = db.transaction('recordings').objectStore('recordings').get(date);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

async function recUI() {
  const y = addDays(cur, -1);
  const selected = REC[cur] || await loadRecording(cur);
  const yesterday = REC[y] || await loadRecording(y);
  const a = (l, item, date) => {
    const u = typeof item === 'string' ? item : item && URL.createObjectURL(item.blob);
    return u ? `<div><div class="note">${l}</div><audio controls src="${u}" style="width: 100%; margin-top: 4px"></audio><button type="button" class="ghost sm" data-download-rec="${esc(date)}" style="margin-top:6px">Download</button></div>` : '';
  };
  $('rpl').innerHTML = a('Selected Day (' + cur + ')', selected, cur) + a('Yesterday (' + y + ')', yesterday, y);
  $('rpl').querySelectorAll('[data-download-rec]').forEach(btn => {
    btn.onclick = async () => {
      const item = REC[btn.dataset.downloadRec] || await loadRecording(btn.dataset.downloadRec);
      if (!item) return;
      const url = typeof item === 'string' ? item : URL.createObjectURL(item.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `english-speaking-${btn.dataset.downloadRec}.webm`;
      link.click();
      if (typeof item !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  });
}

$('rbtn').onclick = async () => {
  const m = $('rmsg');
  if (mrec && mrec.state === 'recording') {
    mrec.stop();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    m.textContent = 'Audio recording is not supported in this browser.';
    return;
  }
  try {
    mstr = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    const n = e && e.name;
    m.textContent = (n === 'NotAllowedError' || n === 'SecurityError') ? 'Microphone access blocked. Please allow mic permissions in your browser.' : 'No microphone detected.';
    return;
  }
  const ch = [];
  rKey = cur;
  mrec = new MediaRecorder(mstr);
  mrec.ondataavailable = ev => { if (ev.data && ev.data.size) ch.push(ev.data); };
  mrec.onstop = () => {
    mstr.getTracks().forEach(t => t.stop());
    const b = new Blob(ch, { type: mrec.mimeType || 'audio/webm' });
    if (REC[rKey]) URL.revokeObjectURL(REC[rKey]);
    REC[rKey] = URL.createObjectURL(b);
    saveRecording(rKey, b).then(ok => {
      m.textContent = ok ? 'Saved locally for future comparison. Use Download to keep a copy.' : 'Saved in memory only. Browser storage was unavailable.';
    });
    $('rbtn').textContent = '● Record';
    recUI();
  };
  mrec.start();
  $('rbtn').textContent = '⏹ Stop Recording';
  m.textContent = 'Recording in progress...';
};
