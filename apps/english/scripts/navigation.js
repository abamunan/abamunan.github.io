'use strict';
/* ===== Navigation Handling ===== */
const panes = [...document.querySelectorAll('.pane')];
const subs = { today: 'log', practice: 'quiz', progress: 'overview', library: 'reports' };
let curPane = 'home', prevPane = 'home';

window.goTab = function(t, s) {
  if (!document.querySelector('.pane[data-pane="' + t + '"]')) return;
  if (t === 'settings' && curPane !== 'settings') prevPane = curPane;
  curPane = t;
  if (s && subs[t]) subs[t] = s;
  paintNav();
  window.scrollTo(0, 0);
};

function paintNav() {
  panes.forEach(p => {
    const k = p.dataset.pane, on = k === curPane;
    p.hidden = !on;
    if (!on || !subs[k]) return;
    p.querySelectorAll('.sub').forEach(x => x.hidden = x.dataset.sub !== subs[k]);
    p.querySelectorAll('.subnav button').forEach(b => {
      const a = b.dataset.subtab === subs[k];
      b.classList.toggle('on', a);
      b.setAttribute('aria-selected', a);
    });
  });
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.go === curPane));
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { window.goTab(g.dataset.go, g.dataset.subtabGo); return; }
  const s = e.target.closest('.subnav button');
  if (s) { subs[curPane] = s.dataset.subtab; paintNav(); return; }
  if (e.target.closest('#backBtn')) window.goTab(prevPane === 'settings' ? 'home' : prevPane);
  if (e.target.closest('#syncStatusBtn')) window.goTab('settings');
});

// Toast Notifications
const sayStatus = $('sayMsg'), toastEl = $('toast');
let toastTimer = null;
new MutationObserver(() => {
  const listenOpen = curPane === 'today' && subs.today === 'listen';
  if (listenOpen || !sayStatus.textContent.trim()) return;
  toastEl.textContent = sayStatus.textContent;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2400);
}).observe(sayStatus, { childList: true, characterData: true, subtree: true });

paintNav();
load(today);
applyLang();

let lastScrollY = window.scrollY;
let scrollTicking = false;
function updateAppHeader() {
  const header = document.querySelector('.top');
  if (!header) return;
  const currentY = window.scrollY;
  const delta = currentY - lastScrollY;
  if (currentY <= 24) {
    header.classList.remove('top-hidden');
  } else if (delta > 5) {
    header.classList.add('top-hidden');
  } else if (delta < -5) {
    header.classList.remove('top-hidden');
  }
  lastScrollY = currentY;
  scrollTicking = false;
}
window.addEventListener('scroll', () => {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(updateAppHeader);
}, { passive: true });

function refreshToday() {
  const current = iso(new Date());
  if (current === today) return;
  today = current;
  render();
}
setInterval(refreshToday, 60000);
document.addEventListener('visibilitychange', refreshToday);
