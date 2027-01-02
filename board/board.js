/* The Wall — Blind Eye sticky note board (front end). No dependencies. */
(() => {
'use strict';

const CFG = window.BOARD_CONFIG || {};
const API = CFG.apiBase;
const API_ORIGIN = new URL(API, location.href).origin;
const abs = (u) => (u && u.startsWith('/board/') ? API_ORIGIN + u : u); // API returns image paths
const NOTE = 170; // sticky note size in board units (must match --note-size in board.css)
const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
const COLOR_HEX = { yellow: '#ffe97a', pink: '#ffb3d1', blue: '#a9d8ff', green: '#b6f0b0', purple: '#d3bdff', orange: '#ffc58f' };
const FONT_IDS = ['default', 'handwritten', 'typewriter', 'bubble', 'groovy', 'retro', 'script', 'editorial', 'gothic', 'comic', 'wildcard', 'graffiti', 'spooky', 'archive', 'pixel', 'fancy', 'jelly', 'western', 'sketch', 'chrome', 'noir', 'whisper', 'blocky', 'neon', 'legend', 'turbo'];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}

// ---------- API ----------
async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  let payload;
  if (method !== 'GET') headers['X-Board-Request'] = '1';
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch(API + path, { method, headers, body: payload, credentials: 'include' }); }
  catch { throw Object.assign(new Error("Can't reach the wall right now. Check your connection and try again."), { status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { /* non-json */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Something went wrong.'), { status: res.status, data: data || {} });
  return data;
}

function toast(msg, kind = '', ms = 4200) {
  const t = el('div', { class: `toast ${kind}`, text: msg });
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
function fmtWait(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
}

// ---------- state ----------
// Accounts that get a shortcut to the mod desk on their profile. The desk itself
// still asks for a moderator access code; this is only a link.
const MOD_DESK_USERS = ['nelkwondo'];
// Phones: measure the part of the screen that is really visible (browser toolbars
// and the keyboard shrink it) so dialogs can be sized in px to fit it. board.css
// reads --vv-top, --vv-bot and --vv-h.
(function trackVisibleViewport() {
  const root = document.documentElement, vv = window.visualViewport;
  const set = () => {
    const h = vv ? vv.height : innerHeight, t = vv ? vv.offsetTop : 0;
    const full = Math.max(innerHeight, root.clientHeight);
    root.style.setProperty('--vv-h', Math.round(h) + 'px');
    root.style.setProperty('--vv-top', Math.round(t) + 'px');
    root.style.setProperty('--vv-bot', Math.max(0, Math.round(full - t - h)) + 'px');
  };
  set();
  vv?.addEventListener('resize', set); vv?.addEventListener('scroll', set);
  addEventListener('resize', set); addEventListener('orientationchange', () => setTimeout(set, 300));
})();
// Phones: every dialog also gets an exact px height (its content, capped at the
// visible screen). iOS Safari did not reliably apply fit-content + max-height to
// dialogs, which left the bottom of sign in, the leaderboard and the rest cut off;
// "leave a note", which already had a fixed height, was fine. Re-fits whenever a
// dialog opens, its content changes, or the visible screen changes size.
(function fitPhoneDialogs() {
  const phone = matchMedia('(max-width: 700px)');
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.documentElement.append(probe);
  const fit = (d) => {
    if (!d.open || !phone.matches) { d.style.height = ''; d.style.maxHeight = ''; return; }
    const cs = getComputedStyle(probe);
    const vh = window.visualViewport ? window.visualViewport.height : innerHeight;
    const avail = Math.floor(vh - 20 - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
    d.style.height = 'fit-content'; // measure the content at its natural size first
    let natural = 6; // top + bottom border
    for (const c of d.children) {
      if (c.hidden || getComputedStyle(c).display === 'none') continue;
      natural += c.classList.contains('dlg-body') ? c.scrollHeight : c.offsetHeight;
    }
    const h = d.id === 'dlg-compose' ? avail : Math.min(natural, avail);
    d.style.maxHeight = avail + 'px';
    d.style.height = h + 'px';
  };
  const queue = new Set(); let raf = 0;
  const later = (d) => { queue.add(d); if (!raf) raf = requestAnimationFrame(() => { raf = 0; for (const x of queue) fit(x); queue.clear(); }); };
  const all = () => document.querySelectorAll('dialog').forEach(later);
  const watch = () => document.querySelectorAll('dialog').forEach((d) => {
    new MutationObserver(() => later(d)).observe(d, { attributes: true, attributeFilter: ['open', 'hidden', 'class'], childList: true, subtree: true, characterData: true });
    d.addEventListener('load', () => later(d), true); // images in the profile / leaderboard
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  window.visualViewport?.addEventListener('resize', all);
  addEventListener('resize', all); phone.addEventListener?.('change', all);
})();
const S = {
  view: { cx: 0, cy: 0, scale: 1 }, vw: 800, vh: 600,
  notes: new Map(), els: new Map(), sig: new Map(), mine: new Set(),
  state: null, loadedRect: null, lastSync: 0, loadSeq: 0,
  placing: null, draft: null, cooldownEnd: 0, tsWidgets: {},
};
const stage = $('#stage'), world = $('#world'), overlay = $('#overlay'), octx = overlay.getContext('2d');

// ================= view / camera =================
function contentBox() {
  const sb = S.state?.bounds;
  if (!sb || !sb.count) return { minX: -400, maxX: 400, minY: -400, maxY: 400 };
  return { minX: sb.minX, maxX: sb.maxX, minY: sb.minY, maxY: sb.maxY };
}
function limits() {
  const b = contentBox(), pad = 500;
  const w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
  return { b, minScale: clamp(Math.min(S.vw / w, S.vh / h) * 0.5, 0.05, 0.35), maxScale: 5 };
}
function clampView() {
  const v = S.view, L = limits();
  v.scale = clamp(v.scale, L.minScale, L.maxScale);
  v.cx = clamp(v.cx, L.b.minX - 300, L.b.maxX + 300);
  v.cy = clamp(v.cy, L.b.minY - 300, L.b.maxY + 300);
}
let rafApply = 0;
function applyView() {
  clampView();
  if (rafApply) return;
  rafApply = requestAnimationFrame(() => {
    rafApply = 0;
    const { cx, cy, scale } = S.view;
    const tx = S.vw / 2 - cx * scale, ty = S.vh / 2 - cy * scale;
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    const g = 40 * scale;
    stage.style.backgroundSize = `${g}px ${g}px`;
    stage.style.backgroundPosition = `${tx}px ${ty}px`;
    if (S.placing) drawOverlay();
    scheduleLoad();
  });
}
function toBoard(clientX, clientY) {
  const r = stage.getBoundingClientRect();
  return { x: S.view.cx + (clientX - r.left - S.vw / 2) / S.view.scale, y: S.view.cy + (clientY - r.top - S.vh / 2) / S.view.scale };
}
function zoomAt(factor, sx = S.vw / 2, sy = S.vh / 2) {
  const v = S.view, L = limits();
  const bx = v.cx + (sx - S.vw / 2) / v.scale, by = v.cy + (sy - S.vh / 2) / v.scale;
  v.scale = clamp(v.scale * factor, L.minScale, L.maxScale);
  v.cx = bx - (sx - S.vw / 2) / v.scale; v.cy = by - (sy - S.vh / 2) / v.scale;
  applyView();
}
/**
 * Frame the sticky notes that are actually on the wall, not the board's origin.
 * Fits the whole cluster when it can; if the wall ever grows too big to fit at a
 * readable zoom, it centres on where the notes are densest (their average
 * position) instead of the empty middle of a sprawling bounding box.
 */
function recenter(animate = true) {
  const sb = S.state?.bounds, L = limits(), half = 85, margin = S.vw < 700 ? 24 : 60;
  const floor = S.vw < 700 ? 0.3 : 0.35;
  let t;
  if (sb && sb.count) {
    const w = sb.maxX - sb.minX + 2 * (half + margin), h = sb.maxY - sb.minY + 2 * (half + margin);
    const fit = Math.min(S.vw / w, S.vh / h);
    t = { cx: (sb.minX + sb.maxX) / 2, cy: (sb.minY + sb.maxY) / 2, scale: clamp(fit, L.minScale, 1) };
    if (fit < floor) {
      let sx = 0, sy = 0, k = 0;
      for (const n of S.notes.values()) { sx += Number(n.x); sy += Number(n.y); k++; }
      if (k) { t.cx = sx / k; t.cy = sy / k; }
      t.scale = Math.max(floor, L.minScale);
    }
  } else t = { cx: 0, cy: 0, scale: S.vw < 700 ? 0.8 : 1 };
  if (!animate) { Object.assign(S.view, t); return applyView(); }
  const from = { ...S.view }, t0 = performance.now(), dur = 380;
  (function step(now) {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    for (const p of ['cx', 'cy', 'scale']) S.view[p] = from[p] + (t[p] - from[p]) * e;
    applyView();
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
function resize() {
  const r = stage.getBoundingClientRect();
  S.vw = r.width; S.vh = r.height;
  const dpr = window.devicePixelRatio || 1;
  overlay.width = Math.round(r.width * dpr); overlay.height = Math.round(r.height * dpr);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  applyView();
}

// ---- pointer gestures: drag to pan, pinch to zoom, tap to place ----
const ptrs = new Map();
let drag = null, pinch = null;
const hideHint = () => $('#hint').classList.add('gone');
stage.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  stage.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: S.view.cx, cy: S.view.cy, moved: 0, t: performance.now() };
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: S.view.scale,
      bx: S.view.cx + (mx - S.vw / 2) / S.view.scale, by: S.view.cy + (my - S.vh / 2) / S.view.scale };
    drag = null;
  }
  hideHint(); stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) { if (S.placing && !S.placing.fixed && e.pointerType === 'mouse') moveGhost(e.clientX, e.clientY, false); return; }
  p.x = e.clientX; p.y = e.clientY;
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    const L = limits();
    S.view.scale = clamp(pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, L.minScale, L.maxScale);
    S.view.cx = pinch.bx - (mx - S.vw / 2) / S.view.scale; S.view.cy = pinch.by - (my - S.vh / 2) / S.view.scale;
    applyView();
  } else if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    S.view.cx = drag.cx - dx / S.view.scale; S.view.cy = drag.cy - dy / S.view.scale;
    applyView();
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  const wasTap = drag && drag.moved < 8 && performance.now() - drag.t < 600 && ptrs.size === 1;
  ptrs.delete(e.pointerId);
  if (e.type === 'pointerup' && wasTap && S.placing) moveGhost(e.clientX, e.clientY, true);
  else if (e.type === 'pointerup' && wasTap) { const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.note[data-id]'); if (t) openNote(t.dataset.id); }
  pinch = null;
  if (ptrs.size === 1) { const [p] = [...ptrs.values()]; drag = { x: p.x, y: p.y, cx: S.view.cx, cy: S.view.cy, moved: 99, t: 0 }; }
  else { drag = null; stage.classList.remove('dragging'); }
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
stage.addEventListener('wheel', (e) => {
  e.preventDefault(); hideHint();
  const r = stage.getBoundingClientRect();
  zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
stage.addEventListener('keydown', (e) => {
  const step = 90 / S.view.scale;
  const k = e.key;
  if (k === 'ArrowLeft') S.view.cx -= step; else if (k === 'ArrowRight') S.view.cx += step;
  else if (k === 'ArrowUp') S.view.cy -= step; else if (k === 'ArrowDown') S.view.cy += step;
  else if (k === '+' || k === '=') return zoomAt(1.25);
  else if (k === '-' || k === '_') return zoomAt(0.8);
  else if (k === '0') return recenter();
  else if (k === 'Enter' && S.placing) { $('#place-ok').click(); return; }
  else if ((k === 'r' || k === 'R') && !S.placing) { openNearest(); return; }
  else return;
  e.preventDefault(); applyView();
});
$('#zoom-in').onclick = () => zoomAt(1.3);
$('#zoom-out').onclick = () => zoomAt(1 / 1.3);
$('#recenter').onclick = () => recenter();
window.addEventListener('resize', resize);

// ================= notes: render + load =================
const textSize = (t) => {
  const len = [...t].length, lines = t.split('\n').length;
  let s = len <= 10 ? 34 : len <= 20 ? 28 : len <= 35 ? 23 : len <= 55 ? 19 : 17;
  if (lines >= 4) s = Math.min(s, 18); else if (lines === 3) s = Math.min(s, 22);
  return s;
};
const safeFont = (f) => (FONT_IDS.includes(f) ? f : 'default');
const safeColor = (c) => (COLORS.includes(c) ? c : 'yellow');

function buildNote(n, { slap = false } = {}) {
  const d = el('div', { class: `note c-${safeColor(n.color)}`, 'data-id': n.id });
  d.style.left = `${Number(n.x)}px`; d.style.top = `${Number(n.y)}px`;
  d.style.setProperty('--rot', `${Number(n.rotation) || 0}deg`);
  if (n.hidden) {
    d.classList.add('hidden-mature');
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'A hidden 18+ note');
    d.innerHTML = '<span class="tag18">18+</span>';
  } else if (n.type === 'drawing') {
    d.classList.add('drawing');
    const img = el('img', { alt: 'A drawing on a sticky note', loading: 'lazy', decoding: 'async', draggable: 'false' });
    img.src = abs(n.image);
    d.append(img);
  } else {
    d.classList.add(`f-${safeFont(n.font)}`);
    d.style.setProperty('--fs', `${textSize(n.text || '')}px`);
    d.append(el('span', { class: 'note-text', text: n.text || '' }));
    if (n.bg) d.style.setProperty('--bg', n.bg);
    if (n.ink) d.style.color = n.ink;
  }
  if (S.mine.has(n.id) && n.pending) { d.classList.add('mine-pending'); d.append(el('span', { class: 'tag', text: 'waiting for review' })); }
  d.style.setProperty('--jd', `-${(Math.random() * 0.6).toFixed(2)}s`);
  if (slap) { d.classList.add('slap'); d.addEventListener('animationend', (e) => { if (e.animationName === 'slap') d.classList.remove('slap'); }); }
  return d;
}
function putNote(n, opts) {
  const sig = JSON.stringify([n.hidden, n.text, n.image, n.font, n.color, n.x, n.y, n.rotation, !!n.pending]);
  if (S.sig.get(n.id) === sig && S.els.has(n.id)) return false;
  S.els.get(n.id)?.remove();
  const d = buildNote(n, opts);
  world.append(d);
  S.notes.set(n.id, n); S.els.set(n.id, d); S.sig.set(n.id, sig);
  return true;
}
function dropNote(id) {
  S.els.get(id)?.remove();
  S.notes.delete(id); S.els.delete(id); S.sig.delete(id); S.mine.delete(id);
}
function viewRect(margin = 0) {
  const w = S.vw / S.view.scale, h = S.vh / S.view.scale;
  return { minX: S.view.cx - w / 2 - w * margin, maxX: S.view.cx + w / 2 + w * margin, minY: S.view.cy - h / 2 - h * margin, maxY: S.view.cy + h / 2 + h * margin };
}
const inside = (outer, inner) => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;
const rectQuery = (r) => `minX=${Math.floor(r.minX)}&maxX=${Math.ceil(r.maxX)}&minY=${Math.floor(r.minY)}&maxY=${Math.ceil(r.maxY)}`;

async function loadView(force = false) {
  if (!force && S.loadedRect && inside(S.loadedRect, viewRect(0))) return;
  const rect = viewRect(0.6), seq = ++S.loadSeq;
  try {
    const data = await api(`/notes?${rectQuery(rect)}`);
    if (seq !== S.loadSeq) return;
    S.loadedRect = rect; S.lastSync = data.now;
    for (const n of data.notes) putNote(n);
    cullFar();
  } catch (e) { if (!S.state) toast(e.message, 'bad'); }
}
let loadTimer = 0;
function scheduleLoad() { clearTimeout(loadTimer); loadTimer = setTimeout(() => loadView(), 220); }
function cullFar() {
  if (S.notes.size < 1200) return;
  const keep = viewRect(2.5);
  for (const [id, n] of S.notes) if (n.x < keep.minX || n.x > keep.maxX || n.y < keep.minY || n.y > keep.maxY) dropNote(id);
}
async function poll() {
  if (document.hidden || !S.loadedRect || !S.lastSync) return;
  try {
    const data = await api(`/notes?${rectQuery(S.loadedRect)}&since=${Math.max(0, S.lastSync - 1500)}`);
    S.lastSync = data.now;
    let changed = false;
    for (const id of data.removed) if (S.notes.has(id)) { dropNote(id); changed = true; }
    for (const n of data.notes) if (putNote(n)) changed = true;
    if (changed) refreshState(true);
  } catch { /* transient */ }
}
setInterval(poll, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); refreshState(true); } });

// ================= bootstrap state =================
async function refreshState(quiet = false) {
  try {
    const prev = S.state;
    S.state = await api('/state');
    renderChrome();
    detectLab(); detectUnlock(prev);
    return S.state;
  } catch (e) { if (!quiet) toast(e.message, 'bad'); }
}
function detectUnlock(prev) {
  const v = S.state?.viewer; if (!v) return;
  const key = 'be_seen_fonts';
  const seen = store.get(key);
  const n = v.unlocked.length;
  if (seen === null) { store.set(key, String(n)); return; }
  if (n > Number(seen)) {
    const fresh = S.state.fonts.filter((f) => v.unlocked.includes(f.id)).slice(Number(seen));
    toast(`🎉 New font${fresh.length === 1 ? '' : 's'} unlocked: ${fresh.map((f) => f.label).join(', ')}!`, 'unlock', 6500);
  }
  store.set(key, String(Math.max(n, Number(seen))));
}

function detectLab() {
  const lab = S.state?.viewer?.color_lab; if (!lab) return;
  const prev = store.get('be_seen_lab'), now = lab.unlocked ? '1' : '0';
  if (prev === '0' && now === '1') toast('🎨 Color lab unlocked! Open “leave a note” to design your own colors.', 'unlock', 8000);
  store.set('be_seen_lab', prev === '1' ? '1' : now);
}

function renderChrome() {
  const st = S.state, v = st.viewer;
  $('#account-label').textContent = v.user ? v.user.username : 'sign in'; $('#account-label').classList.toggle('keepcase', !!v.user);
  if (v.user?.is_mod) $('#account-label').append(modMark());
  $('#btn-account').setAttribute('aria-label', v.user ? `Account: ${v.user.username}` : 'Sign in or create an account');
  $('#auth-mature').replaceChildren(...matureSetting());
  const b = $('#banner');
  if (st.closed) { b.hidden = false; b.textContent = `The wall closed on ${st.closing_at_display}. It's now a read-only archive — explore everything people left.`; }
  else b.hidden = true;
  $('#about-closing').textContent = st.closed ? `The Wall closed on ${st.closing_at_display}.` : `The Wall closes on ${st.closing_at_display}. After that it stays online as a read-only archive.`;
  const chip = $('#progress-chip');
  const total = st.fonts.length;
  const nh = v.next_heart_font;
  const ptxt = v.next_font
    ? `fonts ${v.unlocked.length}/${total}. ${v.next_font.remaining} more note${v.next_font.remaining === 1 ? '' : 's'} unlocks ${v.next_font.label}`
    : nh ? `fonts ${v.unlocked.length}/${total}. ${nh.remaining} more like${nh.remaining === 1 ? '' : 's'} or save${nh.remaining === 1 ? '' : 's'} unlocks ${nh.label}`
      : `all ${total} fonts unlocked`;
  chip.title = ptxt; chip.setAttribute('aria-label', ptxt);
  S.cooldownEnd = Date.now() + v.cooldown_seconds * 1000;
  tickCooldown();
  if ($('#dlg-profile').open && !document.activeElement?.closest?.('#profile-body input')) renderProfile();
}
function tickCooldown() {
  const btn = $('#btn-new'), st = S.state;
  if (!st) return;
  const left = Math.max(0, Math.ceil((S.cooldownEnd - Date.now()) / 1000));
  if (st.closed) { btn.disabled = true; $('#new-label').textContent = 'Archive · closed'; }
  else if (left > 0) { btn.disabled = true; $('#new-label').textContent = S.vw < 381 ? `⏱ ${fmtWait(left)}` : `Next note in ${fmtWait(left)}`; }
  else { btn.disabled = false; $('#new-label').textContent = '+ Leave a note'; }
}
setInterval(tickCooldown, 1000);

// ---- "while you wait" prompt after posting ----
const dlgWait = $('#dlg-wait');
function tickWait() {
  if (!dlgWait?.open) return;
  const left = Math.max(0, Math.ceil((S.cooldownEnd - Date.now()) / 1000));
  $('#wait-time').textContent = fmtWait(left);
  if (!left) dlgWait.close();
}
function openWait(msg) {
  $('#wait-msg').textContent = msg;
  dlgWait.showModal(); tickWait();
}
setInterval(tickWait, 1000);
$('#wait-stay').onclick = () => dlgWait.close();
dlgWait.addEventListener('click', (e) => { if (e.target === dlgWait) dlgWait.close(); });

// ================= look closer + report =================
const dlgNote = $('#dlg-note');
let viewing = null;
function openNote(id) {
  const n = S.notes.get(id);
  if (!n || n.hidden) return;
  viewing = id;
  const v = buildNote(n); v.classList.add('preview'); v.classList.remove('mine-pending', 'slap');
  $('#note-view').replaceChildren(v);
  showReport(false);
  const mine = S.mine.has(id);
  $('#report-open').hidden = mine;
  setReact({ likes: null, liked: false, saved: false });
  api(`/notes/${id}/stats`).then((r) => { if (viewing === id) setReact(r); }).catch(() => {});
  const au = $('#note-author'); au.hidden = !n.author; au.textContent = n.author || '';
  if (n.author && n.author_mod) au.append(modMark());
  au.setAttribute('aria-label', n.author ? `View ${n.author}'s profile` : '');
  dlgNote.showModal();
}
function openNearest() {
  let best = null, bd = Infinity;
  for (const [id, n] of S.notes) { if (n.hidden) continue; const d = Math.hypot(n.x - S.view.cx, n.y - S.view.cy); if (d < bd) { bd = d; best = id; } }
  if (best) openNote(best);
}
function showReport(on) {
  $('#report-form').hidden = !on; $('#report-send').hidden = !on; $('#report-back').hidden = !on;
  $('#report-open').hidden = on || S.mine.has(viewing); $('#note-close').hidden = on;
  $('#report-error').hidden = true; $('#note-view').hidden = on;
  if (on) { $$('#report-form input[name=reason]').forEach((r) => { r.checked = false; }); $('#report-detail').value = ''; }
}
function setReact(r) {
  $('#note-like').setAttribute('aria-pressed', String(!!r.liked)); $('#note-save').setAttribute('aria-pressed', String(!!r.saved));
  $('#like-count').textContent = r.likes == null ? '–' : String(r.likes);
  $('#note-like').setAttribute('aria-label', r.liked ? 'Unlike this note' : 'Like this note');
  $('#note-save').setAttribute('aria-label', r.saved ? 'Remove from saved' : 'Save this note');
  $('#note-save .lbl').textContent = r.saved ? 'saved' : 'save';
}
const reactState = () => ({ likes: $('#like-count').textContent === '–' ? null : Number($('#like-count').textContent), liked: $('#note-like').getAttribute('aria-pressed') === 'true', saved: $('#note-save').getAttribute('aria-pressed') === 'true' });
async function react(kind) {
  const id = viewing, was = reactState(), on = !(kind === 'like' ? was.liked : was.saved);
  const opt = { ...was }; if (kind === 'like') { opt.liked = on; if (was.likes != null) opt.likes = Math.max(0, was.likes + (on ? 1 : -1)); } else opt.saved = on;
  setReact(opt);
  try {
    const r = await api(`/notes/${id}/${kind}`, { method: 'POST', body: { on } });
    if (viewing === id) setReact(kind === 'like' ? { ...reactState(), liked: r.liked, likes: r.likes } : { ...reactState(), saved: r.saved });
  } catch (e) { if (viewing === id) setReact(was); toast(e.message, 'bad'); }
}
$('#note-like').onclick = () => react('like');
$('#note-save').onclick = () => react('save');

// ---- saved list ----
const dlgSaved = $('#dlg-saved');
async function loadSaved() {
  const box = $('#saved-list'); box.textContent = 'Loading…';
  try {
    const r = await api('/me/saved'); box.textContent = '';
    if (!r.notes.length) box.append(el('p', { class: 'small', text: 'Nothing saved yet. Tap a note and hit “save”.' }));
    for (const n of r.notes) {
      const mini = el('div', { class: 'mini', style: `--bg:${COLOR_HEX[safeColor(n.color)]}` });
      if (n.image) mini.append(el('img', { src: abs(n.image), alt: 'drawing' })); else mini.textContent = '✎';
      box.append(el('div', { class: 'mynote' }, mini,
        el('button', { class: 'savedgo', title: 'Find it on the wall', onclick: () => goToNote(n) },
          el('span', { class: 'txt', text: n.type === 'text' ? n.text : '(drawing)' }), n.author ? el('small', { text: ` — ${n.author}` }) : null),
        el('button', { class: 'btn', 'aria-label': 'Remove from saved', text: '×', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await api(`/notes/${n.id}/save`, { method: 'POST', body: { on: false } }); loadSaved(); } catch (err) { toast(err.message, 'bad'); e.currentTarget.disabled = false; }
        } })));
    }
  } catch (e) { box.textContent = e.message; }
}
function goToNote(n) {
  dlgSaved.close();
  Object.assign(S.view, { cx: Number(n.x), cy: Number(n.y), scale: Math.max(S.view.scale, S.vw < 700 ? 0.8 : 1) });
  applyView(); loadView();
  setTimeout(() => { if (!S.notes.has(n.id)) S.notes.set(n.id, n); openNote(n.id); }, 450);
}
$('#btn-saved').onclick = () => { dlgSaved.showModal(); loadSaved(); };
dlgSaved.addEventListener('click', (e) => { if (e.target === dlgSaved) dlgSaved.close(); });

$('#note-author').onclick = () => { const name = $('#note-author').textContent; dlgNote.close(); openUser(name); };
$('#report-open').onclick = () => showReport(true);
async function openUser(name) {
  if (S.state?.viewer.user && S.state.viewer.user.username.toLowerCase() === name.toLowerCase()) return openProfile();
  const dlg = $('#dlg-user'), body = $('#user-body'); body.textContent = 'Loading…'; if (!dlg.open) dlg.showModal();
  try {
    const u = await api(`/users/${encodeURIComponent(name)}`);
    const label = (id) => S.state?.badges.find((b) => b.id === id)?.label || id;
    body.replaceChildren(
      el('h3', { class: 'uname' }, u.username, u.is_mod ? modMark() : null),
      u.display_name && u.display_name !== u.username ? el('p', { class: 'small', text: u.display_name }) : null,
      el('p', {}, `${u.count} approved note${u.count === 1 ? '' : 's'}`, ` · ${u.likes || 0} like${u.likes === 1 ? '' : 's'}`, u.rank ? ` · ranked #${u.rank}` : ''),
      u.badges.length ? el('div', {}, u.badges.map((id) => el('span', { class: 'badge', text: label(id) }))) : el('p', { class: 'small', text: 'No badges yet.' }));
  } catch (e) { body.textContent = e.status === 404 ? 'That profile could not be found.' : e.message; }
}
$('#dlg-user').addEventListener('click', (e) => { if (e.target === $('#dlg-user')) $('#dlg-user').close(); });
$('#report-back').onclick = () => showReport(false);
$('#note-close').onclick = () => dlgNote.close();
dlgNote.addEventListener('click', (e) => { if (e.target === dlgNote) dlgNote.close(); });
$('#report-send').onclick = async () => {
  const reason = $('#report-form input[name=reason]:checked')?.value, err = $('#report-error');
  if (!reason) { err.textContent = 'Pick a reason first.'; err.hidden = false; return; }
  const btn = $('#report-send'); btn.disabled = true;
  try {
    const r = await api(`/notes/${viewing}/report`, { method: 'POST', body: { reason, detail: $('#report-detail').value.trim() || undefined } });
    dlgNote.close();
    toast('Thanks — a moderator will take a look.', 'good');
    if (r.held) { dropNote(viewing); }
  } catch (e) { err.textContent = e.message; err.hidden = false; }
  finally { btn.disabled = false; }
};

// ================= theme (light / dark) =================
function setTheme(dark, save) {
  document.documentElement.toggleAttribute('data-theme', false);
  if (dark) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme');
  const b = $('#btn-theme'); b.setAttribute('aria-pressed', String(dark));
  b.setAttribute('aria-label', dark ? 'Light mode' : 'Dark mode');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#000000' : '#000000');
  if (save) { try { localStorage.setItem('wall-theme', dark ? 'dark' : 'light'); } catch (e) { /* ignore */ } }
}
setTheme(document.documentElement.getAttribute('data-theme') === 'dark', false);
$('#btn-theme').onclick = () => setTheme(document.documentElement.getAttribute('data-theme') !== 'dark', true);

// ================= 18+ setting =================
// Lives in the profile (signed in) and the sign-in window (anonymous), not the
// top bar. 18+ notes are shown by default; this turns them off or back on.
async function setMature(on) {
  try {
    await api('/prefs', { method: 'POST', body: { mature: on } });
    await refreshState();
    await loadView(true);
    toast(on ? '18+ notes are visible. (A display setting. It doesn’t verify age.)' : '18+ notes are hidden.');
  } catch (e) { toast(e.message, 'bad'); }
}
let matureSeq = 0;
function matureSetting() {
  const id = `mature-${++matureSeq}`;
  const box = el('input', { type: 'checkbox', id });
  box.checked = !!S.state?.mature;
  box.onchange = () => setMature(box.checked);
  return [
    el('h3', { text: '18+ notes' }),
    el('label', { class: 'check', for: id }, box, 'Show notes marked 18+ (swearing). A display setting, not age verification.'),
  ];
}

// ================= dialogs =================
for (const d of $$('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
}
$('#btn-about').onclick = () => $('#dlg-about').showModal();

// ================= compose =================
const dlgCompose = $('#dlg-compose');
const draftDefault = () => ({ color: 'yellow', tab: 'write', font: 'default', mature: false, custom: { on: false, target: 'bg', bg: COLOR_HEX.yellow, ink: '#1a1a1a' } });
let draft = draftDefault();

function buildColorRow() {
  const row = $('#color-row'); row.textContent = '';
  for (const c of COLORS) {
    const b = el('button', { type: 'button', class: `swatch c-${c}`, role: 'radio', 'aria-checked': String(draft.color === c), 'aria-label': c, title: c });
    b.onclick = () => { draft.color = c; $$('.swatch', row).forEach((x) => x.setAttribute('aria-checked', String(x === b))); syncPreview(); };
    row.append(b);
  }
}
function buildFontRow() {
  const row = $('#font-row'); row.textContent = '';
  const v = S.state.viewer;
  for (const f of S.state.fonts) {
    const locked = !v.unlocked.includes(f.id);
    const b = el('button', { type: 'button', class: `fontbtn f-${f.id}${locked ? ' locked' : ''}`, role: 'radio', 'aria-checked': String(draft.font === f.id), 'aria-disabled': locked ? 'true' : false },
      f.label, el('small', { text: locked ? `🔒 ${lockText(f)}` : 'unlocked' }));
    b.onclick = () => {
      if (locked) return toast(`${f.label} ${lockHow(f)}`);
      draft.font = f.id; $$('.fontbtn', row).forEach((x) => x.setAttribute('aria-checked', String(x === b))); syncPreview();
    };
    row.append(b);
  }
  const n = v.next_font, h = v.next_heart_font, grp = (x) => (x.ids?.length > 1 ? x.label : `“${x.label}”`);
  $('#font-next').textContent = [
    n ? `${n.remaining} more approved note${n.remaining === 1 ? '' : 's'} unlocks ${grp(n)}.` : null,
    h ? (v.user ? `♥ ${h.remaining} more like${h.remaining === 1 ? '' : 's'} or save${h.remaining === 1 ? '' : 's'} from other accounts unlocks ${grp(h)}.` : 'Create an account to unlock fonts from likes and saves.') : null,
  ].filter(Boolean).join(' ') || 'You’ve unlocked every font. Nice.';
}
const lockText = (f) => (f.hearts != null ? `${f.hearts} likes + saves` : `${f.at} approved notes`);
const lockHow = (f) => (f.hearts != null ? `unlocks when your notes get ${f.hearts} likes + saves from other accounts.` : `unlocks after ${f.at} approved notes.`);
// ---------- color lab (earned): custom note + text colors with a wheel and sliders ----------
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function hsv2rgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); let h = 0;
  if (d) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return [(h + 360) % 360, mx ? d / mx : 0, mx];
}
function contrastOf(a, b) {
  const L = (hx) => { const c = hex2rgb(hx).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const [hi, lo] = [L(a), L(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05);
}
function renderLab() {
  const box = $('#lab'), lab = S.state.viewer.color_lab; box.textContent = '';
  if (!lab) return;
  if (!lab.unlocked) {
    const bar = (n, need) => el('div', { class: 'bar-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': need, 'aria-valuenow': Math.min(n, need) }, el('div', { class: 'bar-fill', style: `width:${Math.min(100, (n / need) * 100)}%` }));
    box.append(el('div', { class: 'lab-locked' },
      el('b', { text: '🎨 color lab' }), ' 🔒',
      el('p', { class: 'small', text: lab.needs_account ? 'Make your own sticky note and text colors with a color wheel. Create an account, then earn it:' : 'Make your own sticky note and text colors with a color wheel. Earn it:' }),
      el('div', { class: 'small', text: `${Math.min(lab.notes, lab.notes_needed)} / ${lab.notes_needed} approved notes` }), bar(lab.notes, lab.notes_needed),
      el('div', { class: 'small', text: `${Math.min(lab.hearts, lab.hearts_needed)} / ${lab.hearts_needed} likes + saves from other accounts` }), bar(lab.hearts, lab.hearts_needed)));
    return;
  }
  const cu = draft.custom;
  box.innerHTML = `<label class="check"><input type="checkbox" id="lab-on"> 🎨 use custom colors</label>
  <div id="lab-panel" hidden>
    <div class="lab-target" role="group" aria-label="What to color"><button type="button" class="btn" data-t="bg" aria-pressed="true">sticky note</button><button type="button" class="btn" data-t="ink" aria-pressed="false">text</button></div>
    <div class="lab-row">
      <div class="wheelwrap"><canvas id="wheel" width="150" height="150" aria-label="Color wheel. Drag to pick hue and saturation"></canvas><span id="wheel-thumb"></span></div>
      <div class="sliders">
        <label>hue <input type="range" id="sl-h" min="0" max="360"></label>
        <label>saturation <input type="range" id="sl-s" min="0" max="100"></label>
        <label>brightness <input type="range" id="sl-v" min="0" max="100"></label>
        <label>hex <input id="lab-hex" maxlength="7" spellcheck="false" autocomplete="off"></label>
      </div>
    </div>
    <p id="lab-read" class="small" aria-live="polite"></p>
    <button type="button" class="btn" id="lab-reset">reset colors</button>
  </div>`;
  const on = $('#lab-on'), panel = $('#lab-panel'), cvs = $('#wheel'), ctx = cvs.getContext('2d', { willReadFrequently: true }), R = 75;
  let hsv = rgb2hsv(...hex2rgb(cu[cu.target || 'bg'])), lastV = -1;
  const drawWheel = () => {
    const img = ctx.createImageData(150, 150);
    for (let y = 0; y < 150; y++) for (let x = 0; x < 150; x++) {
      const dx = x - R + 0.5, dy = y - R + 0.5, r = Math.hypot(dx, dy), i = (y * 150 + x) * 4;
      if (r > R) continue;
      const [rr, gg, bb] = hsv2rgb(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, r / R, hsv[2]);
      img.data[i] = rr; img.data[i + 1] = gg; img.data[i + 2] = bb; img.data[i + 3] = r > R - 1 ? 160 : 255;
    }
    ctx.putImageData(img, 0, 0); lastV = hsv[2];
  };
  const effBg = () => (cu.on ? cu.bg : COLOR_HEX[draft.color]), effInk = () => (cu.on ? cu.ink : '#1a1a1a');
  const paint = (fromHex) => {
    const hex = rgb2hex(...hsv2rgb(...hsv)); cu[cu.target] = fromHex ?? hex;
    const h = hsv[0], s = hsv[1], v = hsv[2], base = rgb2hex(...hsv2rgb(h, 1, 1));
    $('#sl-h').value = Math.round(h); $('#sl-s').value = Math.round(s * 100); $('#sl-v').value = Math.round(v * 100);
    $('#sl-s').style.background = `linear-gradient(90deg, ${rgb2hex(...hsv2rgb(h, 0, v))}, ${rgb2hex(...hsv2rgb(h, 1, v))})`;
    $('#sl-v').style.background = `linear-gradient(90deg, #000, ${base})`;
    if (document.activeElement !== $('#lab-hex')) $('#lab-hex').value = cu[cu.target];
    const a = (h * Math.PI) / 180, th = $('#wheel-thumb');
    th.style.left = `${R + Math.cos(a) * s * R}px`; th.style.top = `${R + Math.sin(a) * s * R}px`; th.style.background = hex;
    if (Math.abs(lastV - v) > 0.004) drawWheel();
    const ratio = contrastOf(effBg(), effInk());
    $('#lab-read').textContent = `readability ${ratio.toFixed(1)}:1 · ${ratio >= 4.5 ? 'great' : ratio >= 3 ? 'ok' : 'too low, pull the note and text colors further apart'}`;
    $('#lab-read').classList.toggle('bad', ratio < 3);
    syncPreview();
  };
  const loadTarget = () => { hsv = rgb2hsv(...hex2rgb(cu[cu.target])); paint(cu[cu.target]); };
  on.checked = cu.on; panel.hidden = !cu.on;
  on.onchange = () => { cu.on = on.checked; panel.hidden = !cu.on; if (cu.on) { cu.bg = cu.bg || COLOR_HEX[draft.color]; loadTarget(); } else syncPreview(); };
  $$('.lab-target .btn', box).forEach((b) => { b.onclick = () => { cu.target = b.dataset.t; $$('.lab-target .btn', box).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); loadTarget(); }; });
  const wheelPick = (e) => {
    const r = cvs.getBoundingClientRect(), dx = e.clientX - r.left - R, dy = e.clientY - r.top - R, d = Math.min(R, Math.hypot(dx, dy));
    hsv = [((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, d / R, hsv[2]]; paint();
  };
  let drag = false;
  cvs.onpointerdown = (e) => { drag = true; cvs.setPointerCapture(e.pointerId); wheelPick(e); };
  cvs.onpointermove = (e) => { if (drag) wheelPick(e); };
  cvs.onpointerup = cvs.onpointercancel = () => { drag = false; };
  const sl = () => { hsv = [Number($('#sl-h').value), Number($('#sl-s').value) / 100, Number($('#sl-v').value) / 100]; paint(); };
  ['#sl-h', '#sl-s', '#sl-v'].forEach((id) => $(id).addEventListener('input', sl));
  $('#lab-hex').addEventListener('input', (e) => {
    let v = e.target.value.trim().toLowerCase(); if (v && v[0] !== '#') v = '#' + v;
    if (/^#[0-9a-f]{6}$/.test(v)) { hsv = rgb2hsv(...hex2rgb(v)); paint(v); }
  });
  $('#lab-hex').addEventListener('blur', () => { $('#lab-hex').value = cu[cu.target]; });
  $('#lab-reset').onclick = () => { cu.bg = COLOR_HEX[draft.color]; cu.ink = '#1a1a1a'; loadTarget(); };
  drawWheel(); if (cu.on) loadTarget();
}
const textVal = () => $('#note-text').value.replace(/\r\n?/g, '\n').trim();
function syncPreview() {
  const p = $('.note.preview');
  const t = textVal();
  p.className = `note preview c-${draft.color} f-${draft.font}`;
  if (draft.custom?.on) { p.style.setProperty('--bg', draft.custom.bg); p.style.color = draft.custom.ink; } else { p.style.removeProperty('--bg'); p.style.removeProperty('color'); }
  p.firstElementChild.textContent = t || 'say something to the wall…';
  p.style.setProperty('--fs', `${textSize(t || 'say something to the wall…') * 0.8}px`);
  const len = [...$('#note-text').value.trim()].length;
  const cnt = $('#char-count'); cnt.textContent = `${len} / 75`;
  cnt.parentElement.classList.toggle('over', len > 75);
  $('#draw-canvas').style.setProperty('--bg', COLOR_HEX[draft.color]);
}
$('#note-text').addEventListener('input', syncPreview);

function setTab(tab) {
  draft.tab = tab;
  for (const [id, name] of [['tab-write', 'write'], ['tab-draw', 'draw']]) {
    const b = $('#' + id); b.setAttribute('aria-selected', String(tab === name)); b.tabIndex = tab === name ? 0 : -1;
  }
  $('#pane-write').hidden = tab !== 'write'; $('#pane-draw').hidden = tab !== 'draw';
}
$('#tab-write').onclick = () => setTab('write');
$('#tab-draw').onclick = () => setTab('draw');
for (const t of $$('[role=tablist]')) t.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = $$('[role=tab]', t), i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  next.click(); next.focus();
});

// ---- drawing surface ----
const dc = $('#draw-canvas'), dctx = dc.getContext('2d');
const INKS = ['#111111', '#c62828', '#1565c0', '#2e7d32'];
const pen = { tool: 'pen', size: 7, ink: INKS[0], down: false, last: null };
function clearCanvas() { dctx.clearRect(0, 0, dc.width, dc.height); }
function canvasPos(e) {
  const r = dc.getBoundingClientRect();
  return { x: (e.clientX - r.left) * dc.width / r.width, y: (e.clientY - r.top) * dc.height / r.height };
}
function strokeTo(p) {
  dctx.globalCompositeOperation = pen.tool === 'eraser' ? 'destination-out' : 'source-over';
  dctx.strokeStyle = dctx.fillStyle = pen.ink;
  dctx.lineWidth = pen.tool === 'eraser' ? pen.size * 2.2 : pen.size;
  dctx.lineCap = dctx.lineJoin = 'round';
  dctx.beginPath();
  if (pen.last) { dctx.moveTo(pen.last.x, pen.last.y); dctx.lineTo(p.x, p.y); dctx.stroke(); }
  else { dctx.arc(p.x, p.y, dctx.lineWidth / 2, 0, Math.PI * 2); dctx.fill(); }
  pen.last = p;
}
dc.addEventListener('pointerdown', (e) => { e.preventDefault(); dc.setPointerCapture(e.pointerId); pen.down = true; pen.last = null; strokeTo(canvasPos(e)); });
dc.addEventListener('pointermove', (e) => {
  if (!pen.down) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) strokeTo(canvasPos(ev));
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) dc.addEventListener(t, () => { pen.down = false; pen.last = null; });
for (const b of $$('[data-tool]')) b.onclick = () => { pen.tool = b.dataset.tool; $$('[data-tool]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
for (const b of $$('[data-size]')) b.onclick = () => { pen.size = Number(b.dataset.size); $$('[data-size]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
INKS.forEach((c, i) => {
  const b = el('button', { type: 'button', class: 'ink', 'aria-pressed': String(i === 0), 'aria-label': `Ink color ${i + 1}` });
  b.style.setProperty('--ink-c', c);
  b.onclick = () => { pen.ink = c; pen.tool = 'pen'; $$('[data-tool]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tool === 'pen'))); $$('.ink').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
  $('#ink-row').append(b);
});
$('#draw-clear').onclick = clearCanvas;
const hasInk = () => { const d = dctx.getImageData(0, 0, dc.width, dc.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true; return false; };
function exportDrawing() {
  const off = document.createElement('canvas'); off.width = dc.width; off.height = dc.height;
  const c = off.getContext('2d'); c.fillStyle = COLOR_HEX[draft.color]; c.fillRect(0, 0, off.width, off.height); c.drawImage(dc, 0, 0);
  return new Promise((res) => off.toBlob(res, 'image/png'));
}

function composeError(msg) { const e = $('#compose-error'); e.hidden = !msg; e.textContent = msg || ''; }
function openCompose(prefillError) {
  const st = S.state;
  if (!st) return;
  if (st.closed) return toast('The wall is closed — archive mode.');
  if (Math.ceil((S.cooldownEnd - Date.now()) / 1000) > 0) return toast('You can add another note soon.');
  draft = { ...draftDefault(), ...(S.draft ? { color: S.draft.color, font: st.viewer.unlocked.includes(S.draft.font) ? S.draft.font : 'default', custom: S.draft.custom || draftDefault().custom } : {}) };
  buildColorRow(); buildFontRow(); renderLab(); setTab('write'); composeError(prefillError);
  if (!S.draft) { $('#note-text').value = ''; clearCanvas(); $('#note-mature').checked = false; }
  syncPreview();
  dlgCompose.showModal();
  dlgCompose.querySelector('.dlg-body').scrollTop = 0;
  // on touch screens, wait for a tap before raising the keyboard over the sheet
  if (!matchMedia('(pointer: coarse)').matches) $('#note-text').focus();
}
$('#btn-new').onclick = () => { S.draft = null; openCompose(); };
$('#compose-cancel').onclick = () => { S.draft = null; dlgCompose.close(); };
$('#compose-next').onclick = async () => {
  composeError('');
  const mature = $('#note-mature').checked;
  if (draft.tab === 'write') {
    const t = textVal(), len = [...t].length;
    if (!len) return composeError('Write something first — or switch to Draw.');
    if (len > 75) return composeError('That’s over 75 characters. Trim it a little.');
    if (t.split('\n').length > 5) return composeError('Use at most 5 lines.');
    const cu = draft.custom;
    if (cu.on && contrastOf(cu.bg, cu.ink) < 3) return composeError('That text is too hard to read on that note color. Pull the two colors further apart.');
    S.draft = { type: 'text', text: t, color: draft.color, font: draft.font, mature, custom: cu, bg: cu.on ? cu.bg : undefined, ink: cu.on ? cu.ink : undefined };
  } else {
    if (!hasInk()) return composeError('Draw something first — or switch to Write.');
    const blob = await exportDrawing();
    if (!blob) return composeError('Couldn’t read your drawing. Try again.');
    S.draft = { type: 'drawing', blob, color: draft.color, mature, font: 'default' };
  }
  dlgCompose.close();
  startPlacement();
};

// ================= placement =================
function isValidSpot(x, y) {
  const lim = S.state.limits;
  if (Math.abs(x) > lim.absBound || Math.abs(y) > lim.absBound) return false;
  if (!S.state.bounds.count && S.notes.size === 0) return Math.abs(x) <= lim.initialHalfSize && Math.abs(y) <= lim.initialHalfSize;
  for (const n of S.notes.values()) if (Math.hypot(n.x - x, n.y - y) <= lim.maxDistance) return true;
  return false;
}
function startPlacement() {
  const d = S.draft;
  const ghostNote = { id: 'ghost', type: d.type, x: 0, y: 0, rotation: -2, color: d.color, bg: d.bg, ink: d.ink, font: d.font, text: d.text, image: d.blob ? URL.createObjectURL(d.blob) : null };
  const g = buildNote(ghostNote); g.classList.add('ghost'); g.hidden = true;
  world.append(g);
  S.placing = { ghost: g, x: null, y: null, valid: false, fixed: false, busy: false };
  stage.classList.add('placing');
  $('#placebar').hidden = false;
  $('#place-ok').disabled = true;
  $('#place-msg').textContent = 'Tap where your note should stick. The shaded area is where it can go.';
  mountTurnstile('place');
  // make sure the shaded area is on screen
  const c = [...S.notes.values()][0];
  if (c && !isValidSpot(S.view.cx, S.view.cy)) { const near = nearestNote(S.view.cx, S.view.cy); if (near) { S.view.cx = near.x; S.view.cy = near.y; } }
  applyView(); drawOverlay();
}
function nearestNote(x, y) {
  let best = null, bd = Infinity;
  for (const n of S.notes.values()) { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = n; } }
  return best;
}
function moveGhost(clientX, clientY, fix) {
  const P = S.placing; if (!P || P.busy) return;
  if (P.fixed && !fix) return;
  const { x, y } = toBoard(clientX, clientY);
  P.x = Math.round(x); P.y = Math.round(y); P.valid = isValidSpot(P.x, P.y);
  if (fix) P.fixed = true;
  P.ghost.hidden = false;
  P.ghost.style.left = `${P.x}px`; P.ghost.style.top = `${P.y}px`;
  P.ghost.classList.toggle('bad', !P.valid);
  $('#place-ok').disabled = !(P.fixed && P.valid);
  if (fix) $('#place-msg').textContent = P.valid ? 'Looks good — stick it, or tap elsewhere to move it.' : 'Too far from the other notes. Tap inside the shaded area.';
}
function drawOverlay() {
  octx.clearRect(0, 0, S.vw, S.vh);
  if (!S.placing) return;
  const { scale, cx, cy } = S.view, R = S.state.limits.maxDistance * scale;
  const sx = (x) => S.vw / 2 + (x - cx) * scale, sy = (y) => S.vh / 2 + (y - cy) * scale;
  const shapes = [];
  if (!S.state.bounds.count && S.notes.size === 0) {
    const h = S.state.limits.initialHalfSize * scale;
    shapes.push((c, grow) => c.rect(sx(0) - h - grow, sy(0) - h - grow, 2 * (h + grow), 2 * (h + grow)));
  } else {
    const vr = viewRect(0.5 + 500 / Math.max(1, S.vw / scale));
    for (const n of S.notes.values()) {
      if (n.x < vr.minX - 500 || n.x > vr.maxX + 500 || n.y < vr.minY - 500 || n.y > vr.maxY + 500) continue;
      shapes.push((c, grow) => { c.moveTo(sx(n.x) + R + grow, sy(n.y)); c.arc(sx(n.x), sy(n.y), R + grow, 0, Math.PI * 2); });
    }
  }
  const paint = (style, grow, comp) => {
    octx.globalCompositeOperation = comp; octx.fillStyle = style; octx.beginPath();
    for (const s of shapes) s(octx, grow);
    octx.fill();
  };
  paint('rgba(36,94,219,.65)', 2.5, 'source-over');   // outline band
  paint('#000', 0, 'destination-out');                // cut the middle
  paint('rgba(36,94,219,.07)', 0, 'source-over');     // soft tint
  octx.globalCompositeOperation = 'source-over';
}
function endPlacement() {
  const P = S.placing; if (!P) return;
  if (P.ghost.querySelector('img')) URL.revokeObjectURL(P.ghost.querySelector('img').src);
  P.ghost.remove(); S.placing = null;
  stage.classList.remove('placing'); $('#placebar').hidden = true; octx.clearRect(0, 0, S.vw, S.vh);
}
$('#place-cancel').onclick = () => { endPlacement(); S.draft = null; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.placing && !document.querySelector('dialog[open]')) { endPlacement(); S.draft = null; } });
$('#place-ok').onclick = async () => {
  const P = S.placing, d = S.draft;
  if (!P || !P.valid || P.busy) return;
  const tsToken = S.tsWidgets.place?.token?.();
  if (CFG.turnstileSiteKey && !tsToken) return toast('Please finish the quick bot check first.');
  P.busy = true; $('#place-ok').disabled = true; $('#place-msg').textContent = 'Sticking it on…';
  try {
    let res;
    if (d.type === 'text') {
      res = await api('/notes', { method: 'POST', body: { content: d.text, color: d.color, bg: d.bg, ink: d.ink, font: d.font, x: P.x, y: P.y, mature: d.mature, turnstile: tsToken } });
    } else {
      const f = new FormData();
      f.append('image', d.blob, 'drawing.png'); f.append('color', d.color); f.append('x', P.x); f.append('y', P.y);
      f.append('mature', d.mature ? '1' : '0'); if (tsToken) f.append('turnstile', tsToken);
      res = await api('/notes/drawing', { method: 'POST', form: f });
    }
    endPlacement(); S.draft = null;
    const n = res.note;
    let done;
    if (res.status === 'approved') { putNote(n, { slap: true }); done = 'Stuck! Your note is on the wall.'; }
    else {
      S.mine.add(n.id); putNote({ ...n, pending: true }, { slap: true });
      done = d.type === 'drawing' ? 'Sent for review — it’ll join the wall once a person approves it.' : 'Sent for review — it’ll appear once a person approves it.';
    }
    await refreshState(); await loadView(true);
    if (Math.ceil((S.cooldownEnd - Date.now()) / 1000) > 0 && !S.state?.closed) setTimeout(() => openWait(done), 700);
    else toast(done, 'good', 6000);
  } catch (e) {
    const c = e.data?.code;
    S.tsWidgets.place?.reset?.();
    if (c === 'too_far' || c === 'out_of_bounds') { P.busy = false; P.fixed = false; $('#place-msg').textContent = e.message; toast(e.message, 'bad'); }
    else if (c === 'blocked' || c === 'font_locked') { endPlacement(); toast(e.message, 'bad', 6000); openCompose(e.message); }
    else { endPlacement(); S.draft = null; toast(e.message, 'bad', 6000); refreshState(true); }
  }
};

// ================= Turnstile (optional) =================
function mountTurnstile(name, selector = `#turnstile-${name}`) {
  if (!CFG.turnstileSiteKey) return;
  const host = $(selector); if (!host) return;
  const render = () => {
    host.textContent = '';
    let token = null;
    const id = window.turnstile.render(host, { sitekey: CFG.turnstileSiteKey, callback: (t) => { token = t; }, 'expired-callback': () => { token = null; } });
    S.tsWidgets[name] = { token: () => token, reset: () => { token = null; try { window.turnstile.reset(id); } catch { /* ignore */ } } };
  };
  if (window.turnstile) return render();
  if (!document.getElementById('ts-script')) {
    const s = el('script', { id: 'ts-script', src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true });
    document.head.append(s);
  }
  const t = setInterval(() => { if (window.turnstile) { clearInterval(t); render(); } }, 200);
}

// ================= auth =================
const dlgAuth = $('#dlg-auth');
let resetToken = null;
function setAuthMode(mode) {
  S.authMode = mode;
  const titles = { login: 'Sign in', register: 'Create account', forgot: 'Reset your password', reset: 'Choose a new password' };
  $('#auth-title').textContent = titles[mode];
  for (const m of ['login', 'register', 'forgot', 'reset']) $('#form-' + m).hidden = m !== mode;
  $('#auth-tabs').hidden = !(mode === 'login' || mode === 'register');
  $$('#auth-tabs [role=tab]').forEach((t) => { const on = t.dataset.mode === mode; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  $('#auth-lede').hidden = !(mode === 'login' || mode === 'register');
  authMsg(''); authError('');
  if (mode === 'register') mountTurnstile('register'); if (mode === 'forgot') mountTurnstile('forgot');
}
const authError = (m) => { const e = $('#auth-error'); e.hidden = !m; e.textContent = m || ''; };
const authMsg = (m) => { const e = $('#auth-msg'); e.hidden = !m; e.textContent = m || ''; };
function openAuth(mode = 'login') { setAuthMode(mode); if (!dlgAuth.open) dlgAuth.showModal(); }
for (const b of $$('#auth-tabs [role=tab], #dlg-auth .link[data-mode]')) b.onclick = () => setAuthMode(b.dataset.mode);
$('#btn-account').onclick = () => {
  if (S.state?.viewer.user) openProfile(); else openAuth('login');
};
async function submitAuth(form, path, bodyFn, onOk) {
  const btn = $('button[type=submit]', form);
  authError(''); btn.disabled = true;
  try { const body = bodyFn(Object.fromEntries(new FormData(form))); const r = await api(path, { method: 'POST', body }); await onOk(r); }
  catch (e) { authError(e.message); S.tsWidgets.register?.reset?.(); S.tsWidgets.forgot?.reset?.(); }
  finally { btn.disabled = false; }
}
$('#form-login').onsubmit = (e) => { e.preventDefault(); submitAuth(e.target, '/auth/login', (f) => f, async () => {
  dlgAuth.close(); e.target.reset(); await refreshState(); await loadView(true); toast('Welcome back!', 'good');
  if (S.state.viewer.claimable) setTimeout(() => toast(`You have ${S.state.viewer.claimable} anonymous note(s) from this browser — claim them in your profile.`, '', 7000), 800);
}); };
$('#form-register').onsubmit = (e) => { e.preventDefault(); submitAuth(e.target, '/auth/register', (f) => ({ ...f, turnstile: S.tsWidgets.register?.token?.() }), async () => {
  dlgAuth.close(); e.target.reset(); await refreshState(); await loadView(true); toast('Account created. Welcome to the wall!', 'good');
  if (S.state.viewer.claimable) setTimeout(() => toast(`Tip: open your profile to claim your ${S.state.viewer.claimable} earlier anonymous note(s).`, '', 7000), 800);
}); };
$('#form-forgot').onsubmit = (e) => { e.preventDefault(); submitAuth(e.target, '/auth/forgot', (f) => ({ ...f, turnstile: S.tsWidgets.forgot?.token?.() }), async (r) => authMsg(r.message)); };
$('#form-reset').onsubmit = (e) => { e.preventDefault(); submitAuth(e.target, '/auth/reset', (f) => ({ password: f.password, token: resetToken }), async () => {
  resetToken = null; e.target.reset(); setAuthMode('login'); authMsg('Password updated — sign in with your new password.');
}); };

// ================= profile / progress =================
const dlgProfile = $('#dlg-profile');
function openProfile() { renderProfile(); if (!dlgProfile.open) dlgProfile.showModal(); loadMyNotes(true); loadAccount(); }
$('#progress-chip').onclick = openProfile;
function renderProfile() {
  const st = S.state, v = st.viewer, body = $('#profile-body'); body.textContent = '';
  $('#profile-title').textContent = v.user ? 'Your profile' : 'Your progress';
  if (v.user) body.append(el('p', {}, el('b', { text: v.user.display_name }), el('span', { class: 'small keepcase', text: `  @${v.user.username}` }), v.user.is_mod ? modMark() : null));
  if (v.user && MOD_DESK_USERS.includes(v.user.username.toLowerCase()))
    body.append(el('a', { class: 'btn primary moddesk', href: '/board/mod/', text: 'open the mod desk →' }));
  else body.append(el('p', { class: 'small', text: 'You’re posting anonymously. Your progress is tied to this browser.' }),
    el('button', { class: 'btn primary', onclick: () => { dlgProfile.close(); openAuth('register'); }, text: 'Create an account to keep it everywhere' }));

  const goal = v.next_font ? v.next_font.at : st.fonts[st.fonts.length - 1].at;
  const pct = v.next_font ? Math.round((v.approved_count / goal) * 100) : 100;
  body.append(el('div', { class: 'sect' },
    el('h3', { text: `${v.approved_count} approved note${v.approved_count === 1 ? '' : 's'}${v.pending_count ? ` · ${v.pending_count} in review` : ''}` }),
    el('div', { class: 'bar-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Progress to next font' }, el('div', { class: 'bar-fill', style: `width:${pct}%` })),
    el('p', { class: 'small', text: v.next_font ? `${v.approved_count} / ${goal} approved notes — ${v.next_font.remaining} more to unlock ${v.next_font.ids?.length > 1 ? v.next_font.label : `“${v.next_font.label}”`}.` : 'Every font unlocked.' }),
    el('p', { class: 'small', text: v.user ? `♥ ${v.hearts || 0} like${v.hearts === 1 ? '' : 's'} + save${v.hearts === 1 ? '' : 's'} from other accounts${v.next_heart_font ? ` · ${v.next_heart_font.remaining} more unlocks ${v.next_heart_font.ids.length > 1 ? v.next_heart_font.label : `“${v.next_heart_font.label}”`}` : ''}` : 'Fonts that unlock from likes and saves need an account.' }),
    el('div', {}, v.badges.map((id) => el('span', { class: 'badge', text: st.badges.find((b) => b.id === id)?.label }))),
    el('div', { class: 'fontgrid' }, st.fonts.map((f) => {
      const open = v.unlocked.includes(f.id);
      return el('div', { class: `fontcard${open ? '' : ' locked'}` }, el('div', { class: `sample f-${f.id}`, text: 'Aa Hello' }), el('small', { text: open ? f.label : `🔒 ${f.label} · ${f.hearts != null ? `♥ ${f.hearts}` : `${f.at} notes`}` }));
    })),
  ));
  body.append(el('div', { class: 'sect mature-sect' }, ...matureSetting()));
  if (!v.user) return;

  // settings
  const nameInput = el('input', { id: 'pf-name', maxlength: 30, value: v.user.display_name });
  const lbBox = el('input', { type: 'checkbox', id: 'pf-lb' }); lbBox.checked = v.user.leaderboard_visible;
  const msg = el('p', { class: 'small', role: 'status' });
  body.append(el('div', { class: 'sect' }, el('h3', { text: 'Settings' }),
    el('label', { for: 'pf-name' }, 'Display name', nameInput),
    el('label', { class: 'check', for: 'pf-lb' }, lbBox, 'Show me on the public leaderboard (your progress and fonts are kept either way)'),
    el('button', { class: 'btn', text: 'Save', onclick: async () => {
      try { await api('/me', { method: 'PATCH', body: { display_name: nameInput.value, leaderboard_visible: lbBox.checked } }); msg.textContent = 'Saved.'; refreshState(true); }
      catch (e) { msg.textContent = e.message; }
    } }), msg));

  accountSection(body);

  if (v.claimable) {
    const pw = el('input', { type: 'password', id: 'pf-claim-pw', autocomplete: 'current-password' });
    const cm = el('p', { class: 'small', role: 'status' });
    body.append(el('div', { class: 'sect' }, el('h3', { text: 'Claim anonymous notes' }),
      el('p', { class: 'small', text: `This browser has ${v.claimable} note(s) from before you signed in. Enter your password to move them (and their progress) onto this account. This can only be done once per browser.` }),
      el('label', { for: 'pf-claim-pw' }, 'Password', pw),
      el('button', { class: 'btn primary', text: 'Claim my notes', onclick: async () => {
        try { const r = await api('/claim', { method: 'POST', body: { password: pw.value } }); toast(`Claimed ${r.moved} note(s)!`, 'good'); await refreshState(); loadMyNotes(true); }
        catch (e) { cm.textContent = e.message; }
      } }), cm));
  }
  const list = el('div', { id: 'mynotes' });
  body.append(el('div', { class: 'sect' }, el('h3', { text: 'My notes' }), list, el('div', { id: 'mynotes-more' })));
  body.append(el('div', { class: 'sect' }, el('button', { class: 'btn', text: 'Sign out', onclick: async () => {
    try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* ignore */ }
    dlgProfile.close(); await refreshState(); await loadView(true); toast('Signed out.');
  } })));
}
/**
 * Username / email / password changes. Each posts its own endpoint and each
 * re-asks for the current password, which is what the API requires: a borrowed
 * session shouldn't be able to rename the account or move its recovery address.
 */
function accountSection(body) {
  const wrap = el('div', { class: 'sect' }, el('h3', { text: 'Account' }));
  wrap.append(el('p', { class: 'small', id: 'acct-current', text: 'Loading\u2026' }));

  const row = (title, fields, path, bodyFn, okMsg, after) => {
    const pw = el('input', { type: 'password', autocomplete: 'current-password' });
    const msg = el('p', { class: 'small', role: 'status' });
    const btn = el('button', { class: 'btn', type: 'button', text: 'Save' });
    btn.onclick = async () => {
      msg.className = 'small'; msg.textContent = ''; btn.disabled = true;
      try {
        await api(path, { method: 'POST', body: { ...bodyFn(), current_password: pw.value } });
        pw.value = ''; if (after) after();
        // a successful save re-renders the profile (renderChrome), which would wipe an
        // inline message - so success goes to the toast, and only errors stay inline.
        toast(okMsg, 'good');
        await refreshState(true);
        await loadAccount();
      } catch (e) {
        msg.className = 'error'; msg.textContent = e.message;
      } finally { btn.disabled = false; }
    };
    return el('details', { class: 'acct-row' },
      el('summary', { text: title }),
      ...fields,
      el('label', {}, 'Current password', pw),
      btn, msg);
  };

  const uIn = el('input', { maxlength: 20, autocomplete: 'off', spellcheck: 'false' });
  const eIn = el('input', { type: 'email', autocomplete: 'off' });
  const pIn = el('input', { type: 'password', autocomplete: 'new-password' });

  wrap.append(
    row('Change username', [el('label', {}, 'New username', uIn,
        el('span', { class: 'small', text: '3\u201320 letters, numbers or underscores. Your notes and leaderboard spot follow the new name; old profile links stop working.' }))],
      '/auth/change-username', () => ({ username: uIn.value }),
      'Username updated.', () => { uIn.value = ''; }),

    row('Change email', [el('label', {}, 'New email', eIn,
        el('span', { class: 'small', text: 'Only used for password resets. We\u2019ll tell the old address it changed.' }))],
      '/auth/change-email', () => ({ email: eIn.value }),
      'Email updated.', () => { eIn.value = ''; }),

    row('Change password', [el('label', {}, 'New password', pIn,
        el('span', { class: 'small', text: 'At least 10 characters. Your other devices get signed out.' }))],
      '/auth/change-password', () => ({ password: pIn.value }),
      'Password updated \u2014 other devices signed out.', () => { pIn.value = ''; }),
  );
  body.append(wrap);
}

/** Current username + email, fetched only when the profile is open (never in /state). */
async function loadAccount() {
  const n = $('#acct-current');
  if (!n || !S.state?.viewer.user) return;
  try {
    const r = await api('/me/account');
    n.textContent = '';
    n.append(el('span', { class: 'keepcase', text: '@' + r.username }), ' \u00b7 ', r.email);
  } catch {
    n.textContent = '';
  }
}

let myBefore = null;
async function loadMyNotes(reset) {
  const list = $('#mynotes'); if (!list || !S.state?.viewer.user) return;
  if (reset) { list.textContent = ''; myBefore = null; }
  try {
    const r = await api(`/me/notes${myBefore ? `?before=${myBefore}` : ''}`);
    if (reset && !r.notes.length) list.append(el('p', { class: 'small', text: 'Nothing yet — leave your first note!' }));
    for (const n of r.notes) {
      const mini = el('div', { class: 'mini', style: `--bg:${COLOR_HEX[safeColor(n.color)]}` });
      if (n.image) mini.append(el('img', { src: abs(n.image), alt: 'drawing' })); else mini.textContent = '✎';
      list.append(el('div', { class: 'mynote' }, mini, el('div', { class: 'txt', text: n.type === 'text' ? n.text : '(drawing)' }),
        el('span', { class: `status ${n.status}`, text: n.status === 'pending' ? 'in review' : n.status })));
    }
    myBefore = r.next_before;
    const more = $('#mynotes-more'); more.textContent = '';
    if (myBefore) more.append(el('button', { class: 'btn', text: 'Load more', onclick: () => loadMyNotes(false) }));
  } catch (e) { list.append(el('p', { class: 'error', text: e.message })); }
}

/** The Blind Eye mark that follows a moderator's name. Two files, swapped by
 *  theme, so it reads on the cream wall and the near-black one alike. */
function modMark() {
  return el('img', {
    class: 'modmark', src: 'mod-light.png', width: 62, height: 64,
    alt: 'Blind Eye moderator', title: 'Blind Eye moderator',
  });
}

// ================= leaderboard =================
const dlgLb = $('#dlg-leaderboard');
$('#btn-leaderboard').onclick = () => { dlgLb.showModal(); loadLeaderboard(1); };
async function loadLeaderboard(page) {
  const body = $('#lb-body'); body.textContent = 'Loading…';
  try {
    const [r, me] = await Promise.all([api(`/leaderboard?page=${page}&per=15`), api('/leaderboard/me').catch(() => ({ me: null }))]);
    body.textContent = '';
    if (!r.entries.length) { body.append(el('p', { text: 'No one is on the board yet. Be the first to leave a mark!' })); return; }
    const badgeLabel = (id) => S.state?.badges.find((b) => b.id === id)?.label || id;
    const rowBadges = (e) => e.badges.map((id) => el('span', { class: 'badge', text: badgeLabel(id) }));
    const rest = r.entries;
    const list = el('div', { role: 'list' });
    for (const e of rest) {
      const mine = S.state?.viewer.user && e.username === S.state.viewer.user.username;
      list.append(el('div', { class: `lbrow${e.rank <= 3 ? ` r${e.rank}` : ''}${mine ? ' me' : ''}`, role: 'listitem' },
        el('div', { class: 'rank', text: `#${e.rank}` }),
        el('div', { class: 'u' }, e.username, e.is_mod ? modMark() : null, el('small', { text: e.display_name !== e.username ? `  ${e.display_name}` : '' }), el('div', {}, rowBadges(e))),
        el('div', { class: 'c' }, el('b', { text: String(e.count) }), el('span', { class: 'cl', text: e.count === 1 ? 'post' : 'posts' }))));
    }
    body.append(list);
    if (me.me) body.append(el('p', { class: 'small', text: `You’re ranked #${me.me.rank} with ${me.me.count} approved notes.` }));
    else if (S.state?.viewer.user && !S.state.viewer.user.leaderboard_visible) body.append(el('p', { class: 'small', text: 'You’ve hidden yourself from the leaderboard (profile → settings).' }));
    else if (!S.state?.viewer.user) body.append(el('p', { class: 'small', text: 'Anonymous contributors don’t appear here. Create an account to join the board.' }));
    body.append(el('div', { class: 'pager' },
      el('button', { class: 'btn', text: '← Prev', disabled: page <= 1, onclick: () => loadLeaderboard(page - 1) }),
      el('span', { text: `Page ${r.page} / ${r.pages}` }),
      el('button', { class: 'btn', text: 'Next →', disabled: page >= r.pages, onclick: () => loadLeaderboard(page + 1) })));
  } catch (e) { body.textContent = ''; body.append(el('p', { class: 'error', text: e.message }), el('button', { class: 'btn', text: 'Try again', onclick: () => loadLeaderboard(page) })); }
}

// ================= init =================
async function init() {
  resize();
  const params = new URLSearchParams(location.search);
  if (params.has('reset')) { resetToken = params.get('reset'); history.replaceState({}, '', location.pathname); }
  const st = await refreshState();
  if (!st) { $('#loading').textContent = 'The wall is unreachable right now. Please try again in a moment.'; return; }
  recenter(false);
  await loadView(true);
  $('#loading').classList.add('gone');
  setTimeout(() => $('#loading').remove(), 600);
  if (matchMedia('(pointer: coarse)').matches) $('#hint').textContent = 'drag to explore · pinch to zoom';
  setTimeout(hideHint, 7000);
  if (resetToken) openAuth('reset');
  stage.focus({ preventScroll: true });
}
init();

// test hook (harmless): lets automated tests read internal state
window.__board = { S, isValidSpot, openNote, recenter, openWait };
})();
