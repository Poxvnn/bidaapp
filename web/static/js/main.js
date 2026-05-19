/* ─── Theme ──────────────────────────────────────────────────────────────── */
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
}

/* ─── Sidebar ────────────────────────────────────────────────────────────── */
function toggleSidebar() {
  const cur = document.documentElement.getAttribute('data-sidebar') || 'expanded';
  const next = cur === 'collapsed' ? 'expanded' : 'collapsed';
  document.documentElement.setAttribute('data-sidebar', next);
  localStorage.setItem('sidebar', next);
}

/* ─── Page lifecycle (cleaned up on Turbo navigation) ─────────────────────
 * Pattern: each <script> in a page sets up its handlers/timers via
 *   pageReady(fn) / pageInterval(fn, ms)
 * On every Turbo navigation, we abort the previous page's listeners and clear
 * all timers, so the next page's script starts with a clean slate.
 *
 * Anything registered against `_pageSignal` is automatically removed on nav.
 */
window._pageController = window._pageController || new AbortController();
window._pageTimers     = window._pageTimers     || [];

function _resetPageScope() {
  // Cancel all listeners registered with the current signal
  try { window._pageController.abort(); } catch {}
  window._pageController = new AbortController();
  // Clear page-scoped timers
  (window._pageTimers || []).forEach(id => { clearInterval(id); clearTimeout(id); });
  window._pageTimers = [];
}

function pageInterval(fn, ms) {
  const id = setInterval(fn, ms);
  window._pageTimers.push(id);
  return id;
}
function pageTimeout(fn, ms) {
  const id = setTimeout(fn, ms);
  window._pageTimers.push(id);
  return id;
}

// Helper: register an init function for the CURRENT page (keyed by pathname).
// Re-runs on every visit to that path, regardless of whether the script
// itself was re-evaluated by Turbo. The registration persists across nav.
window._pageReadyMap = window._pageReadyMap || {};

function pageReady(fn) {
  window._pageReadyMap[location.pathname] = fn;
  // If turbo:load has already fired for the current visit (script loaded late),
  // run immediately so this page's init still kicks off.
  if (window._currentTurboPath === location.pathname) {
    try { fn(); } catch (e) { console.error(e); }
  }
}

// Turbo lifecycle: reset scope BEFORE swapping content, dispatch init AFTER.
document.addEventListener('turbo:before-render', _resetPageScope);
document.addEventListener('turbo:before-cache',  _resetPageScope);
document.addEventListener('turbo:load', () => {
  window._currentTurboPath = location.pathname;
  const fn = window._pageReadyMap[location.pathname];
  if (fn) { try { fn(); } catch (e) { console.error(e); } }
});

/* ─── Toast ─────────────────────────────────────────────────────────────── */
const Toast = {
  _show(msg, type) {
    const icons = {
      ok:   '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>',
      err:  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
      warn: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    };
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = `<div class="toast-icon">${icons[type]}</div><span>${msg}</span>`;
    const container = document.getElementById('toast-container');
    container.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; el.style.transition = 'all .3s'; setTimeout(() => el.remove(), 300); }, 3000);
  },
  ok:   (msg) => Toast._show(msg, 'ok'),
  err:  (msg) => Toast._show(msg, 'err'),
  warn: (msg) => Toast._show(msg, 'warn'),
};

/* ─── Ripple effect (water-shadow on click) ─────────────────────────────── */
// Delegated globally — any element with class `js-ripple` gets a ripple.
// Sidebar links opt in by adding the class (or via blanket selector below).
document.addEventListener('click', (e) => {
  const target = e.target.closest('.sidebar-link, .js-ripple, .ss-side-section .ss-existing-row, .mr-tab');
  if (!target) return;
  // Need a positioning context
  const cs = getComputedStyle(target);
  if (cs.position === 'static') target.style.position = 'relative';
  // Make sure ripple is clipped to the element bounds
  if (cs.overflow !== 'hidden') target.style.overflow = 'hidden';

  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.6;
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  ripple.style.width  = size + 'px';
  ripple.style.height = size + 'px';
  // Position so the ripple's CENTER sits exactly on the click point
  ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
  ripple.style.top  = (e.clientY - rect.top  - size / 2) + 'px';
  target.appendChild(ripple);
  setTimeout(() => ripple.remove(), 700);
}, true);

/* ─── Overlay ────────────────────────────────────────────────────────────── */
function openOverlay(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.add('open'); el.style.display = 'flex'; }
}

function closeOverlay(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('overlay')) {
    e.target.classList.remove('open');
    e.target.style.display = 'none';
  }
});

/* ─── API helpers ────────────────────────────────────────────────────────── */
async function _req(method, url, data) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (data !== undefined) opts.body = JSON.stringify(data);
  const res = await fetch(url, opts);
  return res.json();
}

const GET = (url)        => _req('GET', url);
const POST = (url, data) => _req('POST', url, data);
const PUT = (url, data)  => _req('PUT', url, data);
const DEL = (url)        => _req('DELETE', url);

/* ─── Formatters ─────────────────────────────────────────────────────────── */
function fmtCurrency(n) {
  if (n === null || n === undefined) return '0đ';
  return Number(n).toLocaleString('vi-VN') + 'đ';
}

function fmtDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút ${s} giây`;
  return `${s} giây`;
}

function fmtTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
