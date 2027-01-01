/* The Wall — moderator desk. Every action is re-authorised by the API; this UI holds no secrets. */
(() => {
'use strict';
const API = window.BOARD_CONFIG.apiBase;
const API_ORIGIN = new URL(API, location.href).origin;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
const FONTS = ['default', 'handwritten', 'typewriter', 'bubble', 'groovy', 'retro', 'script', 'editorial', 'gothic', 'comic', 'wildcard', 'graffiti', 'spooky', 'archive', 'pixel', 'fancy', 'jelly', 'western', 'sketch', 'chrome', 'noir', 'whisper', 'blocky', 'neon', 'legend', 'turbo'];
const SOFT = new Set(['drawing', 'contains_link', 'contains_email', 'contains_phone_or_number_string']);
const MOON = '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" fill="currentColor"/></svg>';

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
async function api(path, { method = 'GET', body } = {}) {
  const headers = {}; if (method !== 'GET') headers['X-Board-Request'] = '1';
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, { method, headers, credentials: 'include', body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Request failed'), { status: res.status });
  return data;
}
const toast = (m, kind = '') => { const t = el('div', { class: `toast ${kind}`, text: m }); $('#toasts').append(t); setTimeout(() => t.remove(), 4000); };
const when = (ms) => new Date(ms).toLocaleString();

// ----- Eastern Time helpers (DST-correct) -----
const etFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function etOffsetMs(date) { const p = Object.fromEntries(etFmt.formatToParts(date).map((x) => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(date.getTime() / 60000) * 60000; }
function utcToEtInput(iso) { const p = Object.fromEntries(etFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; }
function etInputToUtc(v) {
  const [d, t] = v.split('T'); const [Y, M, D] = d.split('-').map(Number); const [h, m] = t.split(':').map(Number);
  const wall = Date.UTC(Y, M - 1, D, h, m); let guess = wall;
  for (let i = 0; i < 3; i++) guess = wall - etOffsetMs(new Date(guess));
  return new Date(guess).toISOString();
}

let role = 'moderator', page = 1, logPage = 1;

async function boot() {
  try { const me = await api('/mod/me'); enter(me.moderator); } catch { $('#login').hidden = false; $('#desk').hidden = true; $('#logout').hidden = true; }
}
function enter(m) {
  role = m.role; $('#login').hidden = true; $('#desk').hidden = false; $('#logout').hidden = false;
  $('#who').textContent = `${m.label} (${m.role})`;
  loadStats(); loadQueue(); loadSettings();
}
$('#login-form').onsubmit = async (e) => {
  e.preventDefault(); const err = $('#login-error'); err.hidden = true;
  try { const r = await api('/mod/login', { method: 'POST', body: { code: $('#code').value } }); $('#code').value = ''; enter(r.moderator); }
  catch (x) { err.textContent = x.message; err.hidden = false; }
};
$('#logout').onclick = async () => { await api('/mod/logout', { method: 'POST', body: {} }).catch(() => {}); location.reload(); };

for (const b of $$('#modtabs [role=tab]')) b.onclick = () => {
  $$('#modtabs [role=tab]').forEach((x) => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
  for (const t of ['queue', 'reports', 'users', 'activity', 'settings', 'logs']) $('#tab-' + t).hidden = t !== b.dataset.tab;
  if (b.dataset.tab === 'users') loadUsers();
  if (b.dataset.tab === 'activity') loadActivity();
  if (b.dataset.tab === 'logs') loadLogs();
  if (b.dataset.tab === 'reports') loadReports();
};

async function loadStats() {
  try {
    const s = await api('/mod/stats'), c = s.counts, box = $('#stats'); box.textContent = '';
    const stat = (n, l, hot) => el('div', { class: `stat${hot ? ' hot' : ''}` }, el('b', { text: String(n) }), l);
    $('#rep-count').textContent = s.open_reports ? `(${s.open_reports})` : '';
    box.append(stat(c.pending, 'pending', c.pending > 0), stat(c.pending_drawings, 'drawings waiting'), stat(s.open_reports || 0, 'reported notes', (s.open_reports || 0) > 0), stat(c.approved, 'on the wall'), stat(c.rejected, 'rejected'), stat(c.deleted, 'deleted'),
      stat(s.mature, '18+ notes'), stat(s.last_24h, 'new in 24h'), stat(s.users, 'accounts'), stat(s.closed ? 'CLOSED' : 'open', 'board'));
  } catch (e) { toast(e.message, 'bad'); }
}

function noteView(n) {
  const d = el('div', { class: `note c-${COLORS.includes(n.color) ? n.color : 'yellow'}` });
  d.style.setProperty('--rot', '0deg'); d.style.setProperty('--note-size', '170px');
  if (n.status === 'deleted') { d.textContent = '(content erased)'; return d; }
  if (n.type === 'drawing') { d.classList.add('drawing'); d.append(el('img', { src: API_ORIGIN + n.image, alt: 'drawing awaiting review' })); }
  else { d.classList.add(`f-${FONTS.includes(n.font) ? n.font : 'default'}`); d.style.setProperty('--fs', '22px'); d.append(el('span', { class: 'note-text', text: n.text || '' })); if (n.bg) d.style.setProperty('--bg', n.bg); if (n.ink) d.style.color = n.ink; }
  return d;
}
async function act(id, action, extra = {}) {
  try { await api(`/mod/notes/${id}/action`, { method: 'POST', body: { action, ...extra } }); toast(`Done: ${action.replace('_', ' ')}`, 'good'); loadQueue(); loadStats(); }
  catch (e) { toast(e.message, 'bad'); }
}
function card(n) {
  const acts = el('div', { class: 'acts' });
  if (n.status !== 'approved' && n.status !== 'deleted') acts.append(el('button', { class: 'btn good', text: 'Approve', onclick: () => act(n.id, 'approve') }));
  if (n.status !== 'rejected' && n.status !== 'deleted') acts.append(el('button', { class: 'btn warn', text: 'Reject', onclick: () => act(n.id, 'reject') }));
  if (n.status !== 'deleted') {
    acts.append(el('button', { class: 'btn', text: n.mature ? 'Unmark 18+' : 'Mark 18+', onclick: () => act(n.id, n.mature ? 'unmark_mature' : 'mark_mature') }));
    acts.append(el('button', { class: 'btn danger', text: 'Delete', onclick: () => { if (confirm('Delete this note permanently? Its content is erased.')) act(n.id, 'delete'); } }));
  }
  return el('article', { class: 'card' },
    el('div', { class: 'stagebox' }, noteView(n)),
    el('div', {}, el('span', { class: 'status-pill', text: n.status }), ' ', n.mature ? el('span', { class: 'flag soft', text: '18+' }) : null, ' ', n.flags.map((f) => el('span', { class: `flag${SOFT.has(f) ? ' soft' : ''}`, text: f.replace(/_/g, ' ') }))),
    el('div', { class: 'meta' }, `${n.id} · by ${n.author} · ${when(n.created_at)}`, n.reviewed_by ? ` · reviewed by ${n.reviewed_by}` : ''),
    acts);
}
async function loadQueue() {
  const qs = new URLSearchParams({ status: $('#f-status').value, type: $('#f-type').value, q: $('#f-q').value, page });
  if ($('#f-flagged').checked) qs.set('flagged', '1'); if ($('#f-mature').checked) qs.set('mature', '1');
  const box = $('#queue'); box.textContent = 'Loading…';
  try {
    const r = await api(`/mod/queue?${qs}`); box.textContent = '';
    if (!r.notes.length) box.append(el('p', { text: 'Nothing here. ✓' }));
    for (const n of r.notes) box.append(card(n));
    $('#pageno').textContent = `Page ${r.page}`; $('#prev').disabled = r.page <= 1; $('#next').disabled = !r.has_more;
  } catch (e) { box.textContent = ''; if (e.status === 401) location.reload(); else box.append(el('p', { class: 'error', text: e.message })); }
}
$('#filters').onsubmit = (e) => { e.preventDefault(); page = 1; loadQueue(); };
$('#prev').onclick = () => { page--; loadQueue(); }; $('#next').onclick = () => { page++; loadQueue(); };

const REASON = { hateful: 'hateful or threatening', harassment: 'bullying or harassment', sexual: 'sexual or graphic', personal_info: 'personal info', spam: 'spam or ads', other: 'something else' };
async function resolve(id, action) {
  if (action === 'remove' && !confirm('Take this note down? It will be rejected and removed from the wall.')) return;
  try { await api(`/mod/reports/${id}/resolve`, { method: 'POST', body: { action } }); toast(action === 'dismiss' ? 'Dismissed — note stays up.' : 'Note removed.', 'good'); loadReports(); loadStats(); }
  catch (e) { toast(e.message, 'bad'); }
}
/**
 * Users tab: grant or remove the two account flags.
 *   moderator  - moderator designation
 *   badge      - recognised member
 * Both show the mark and unlock everything; neither opens this desk.
 */
async function loadUsers() {
  const box = $('#users'); box.textContent = 'Loading…';
  const term = $('#usr-q').value.trim();
  try {
    const r = await api(`/mod/users?q=${encodeURIComponent(term)}`);
    box.textContent = '';
    if (!r.users.length) {
      box.append(el('p', { text: term ? 'No account matches that.' : 'Nobody carries a flag yet. Search for an account to grant one.' }));
      return;
    }
    for (const u of r.users) box.append(userCard(u));
  } catch (e) {
    box.textContent = '';
    if (e.status === 401) location.reload(); else box.append(el('p', { class: 'error', text: e.message }));
  }
}

function userCard(u) {
  const row = (label, key, on, note) => {
    const btn = el('button', {
      class: `btn ${on ? 'danger' : 'good'}`,
      text: on ? `Remove ${label}` : `Grant ${label}`,
      onclick: async () => {
        btn.disabled = true;
        try {
          const r = await api('/mod/users/flags', { method: 'POST', body: { username: u.username, [key]: !on } });
          toast(`${r.user.username}: ${label} ${r.user[key] ? 'granted' : 'removed'}`, 'good');
          loadUsers();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
      },
    });
    return el('div', { class: 'acts' },
      el('span', { class: on ? 'flag' : 'flag soft', text: `${label}: ${on ? 'yes' : 'no'}` }),
      btn,
      el('span', { class: 'meta', text: note }));
  };
  return el('article', { class: 'card' },
    el('div', {}, el('b', { text: u.username }), ' ',
      el('span', { class: 'meta', text: u.display_name !== u.username ? u.display_name : '' })),
    el('div', { class: 'meta', text: `${u.approved} approved note${u.approved === 1 ? '' : 's'}` }),
    row('moderator', 'is_mod', u.is_mod, 'account flag only'),
    row('badge', 'is_badged', u.is_badged, 'recognised member'));
}

$('#usr-filter').addEventListener('submit', (e) => { e.preventDefault(); loadUsers(); });

async function loadReports() {
  const box = $('#reports'); box.textContent = 'Loading…';
  try {
    const r = await api(`/mod/reports?status=${$('#rep-status').value}`); box.textContent = '';
    if (!r.reports.length) box.append(el('p', { text: 'No reports here. ✓' }));
    for (const n of r.reports) {
      const open = $('#rep-status').value === 'open';
      box.append(el('article', { class: 'card' },
        el('div', { class: 'stagebox' }, noteView(n)),
        el('div', {}, el('span', { class: 'flag', text: `${n.reports} report${n.reports === 1 ? '' : 's'}` }), ' ', el('span', { class: 'status-pill', text: n.status === 'pending' ? 'held for review' : n.status }), ' ',
          n.reasons.map((x) => el('span', { class: 'flag soft', text: `${REASON[x.reason] || x.reason} ×${x.count}` }))),
        n.details.length ? el('div', { class: 'meta' }, 'Reporter notes: ', n.details.join(' / ')) : null,
        el('div', { class: 'meta' }, `${n.id} · by ${n.author} · last report ${when(n.last_report)}`),
        open ? el('div', { class: 'acts' },
          el('button', { class: 'btn good', text: 'Keep note', onclick: () => resolve(n.id, 'dismiss') }),
          el('button', { class: 'btn danger', text: 'Remove note', onclick: () => resolve(n.id, 'remove') })) : null));
    }
  } catch (e) { box.textContent = ''; if (e.status === 401) location.reload(); else box.append(el('p', { class: 'error', text: e.message })); }
}
$('#rep-status').onchange = loadReports;
async function loadSettings() {
  try {
    const s = await api('/mod/settings');
    $('#closing-now').textContent = `Currently ${s.closed ? 'CLOSED' : 'set to close'}: ${s.closing_at_display}`;
    $('#closing-input').value = utcToEtInput(s.closing_at); $('#auto-approve').checked = s.text_auto_approve;
    const admin = s.role === 'admin'; $('#save-settings').disabled = !admin; $('#closing-input').disabled = !admin; $('#auto-approve').disabled = !admin;
    if (!admin) $('#settings-msg').textContent = 'Only admin codes can change settings.';
  } catch (e) { toast(e.message, 'bad'); }
}
$('#save-settings').onclick = async () => {
  const v = $('#closing-input').value; if (!v) return;
  try {
    const s = await api('/mod/settings', { method: 'PUT', body: { closing_at: etInputToUtc(v), text_auto_approve: $('#auto-approve').checked } });
    $('#closing-now').textContent = `Currently ${s.closed ? 'CLOSED' : 'set to close'}: ${s.closing_at_display}`;
    $('#settings-msg').textContent = 'Saved.'; loadStats();
  } catch (e) { $('#settings-msg').textContent = e.message; }
};
async function loadLogs() {
  try {
    const r = await api(`/mod/logs?page=${logPage}`), tb = $('#logtable tbody'); tb.textContent = '';
    for (const l of r.logs) tb.append(el('tr', {}, el('td', { text: when(l.created_at) }), el('td', { text: l.moderator || '—' }), el('td', { text: l.action }), el('td', { text: l.note_id || '' }), el('td', { text: l.detail || '' })));
    $('#lpage').textContent = `Page ${r.page}`; $('#lprev').disabled = r.page <= 1; $('#lnext').disabled = !r.has_more;
  } catch (e) { toast(e.message, 'bad'); }
}
$('#lprev').onclick = () => { logPage--; loadLogs(); }; $('#lnext').onclick = () => { logPage++; loadLogs(); };
boot();
window.__mod = { etInputToUtc, utcToEtInput };
/**
 * Activity tab: posts per day, Dec 31 to Feb 1 (Eastern), as a stacked bar chart
 * drawn in plain SVG. Hover or tap a bar for that day's numbers.
 */
async function loadActivity() {
  const box = $('#act-chart'); box.textContent = 'Loading…';
  let r;
  try { r = await api('/mod/stats/daily'); } catch (e) { box.textContent = e.message; return; }
  const days = r.days, NS = 'http://www.w3.org/2000/svg';
  const W = 760, H = 260, L = 34, B = 30, T = 14, R = 8, pw = W - L - R, ph = H - T - B;
  const max = Math.max(1, ...days.map((d) => d.total));
  const step = max <= 5 ? 1 : max <= 12 ? 2 : max <= 30 ? 5 : max <= 60 ? 10 : Math.ceil(max / 50) * 10;
  const top = Math.ceil(max / step) * step, bw = pw / days.length;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'actsvg');
  const add = (tag, a, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.append(e); return e; };
  for (let v = 0; v <= top; v += step) {
    const y = T + ph - (v / top) * ph;
    add('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' });
    add('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'ax' }, String(v));
  }
  const today = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const label = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${mon[m - 1]} ${d}`; };
  const tip = $('#act-sum'), base = tip.textContent;
  days.forEach((d, i) => {
    const x = L + i * bw + bw * 0.15, w = bw * 0.7;
    let y = T + ph;
    const no = (d.rejected || 0) + (d.deleted || 0);
    for (const [n, cls] of [[d.approved || 0, 'ok'], [d.pending || 0, 'pend'], [no, 'no']]) {
      if (!n) continue;
      const h = (n / top) * ph; y -= h;
      add('rect', { x, y, width: w, height: h, class: `bar ${cls}` });
    }
    if (d.total) add('text', { x: x + w / 2, y: y - 3, 'text-anchor': 'middle', class: 'val' }, String(d.total));
    if (i % 4 === 0 || i === days.length - 1) add('text', { x: x + w / 2, y: H - 10, 'text-anchor': 'middle', class: 'ax' }, label(d.date));
    if (d.date === today) add('rect', { x: L + i * bw, y: T, width: bw, height: ph, class: 'today' });
    const hit = add('rect', { x: L + i * bw, y: T, width: bw, height: ph + B, class: 'hit', tabindex: 0 });
    const say = `${label(d.date)}: ${d.total} post${d.total === 1 ? '' : 's'} (${d.approved || 0} approved, ${d.pending || 0} waiting, ${no} rejected/removed${d.drawings ? `, ${d.drawings} drawing${d.drawings === 1 ? '' : 's'}` : ''})`;
    add('title', {}, say); hit.append(svg.lastChild);
    const show = () => { tip.textContent = say; }, hide = () => { tip.textContent = base; };
    hit.addEventListener('pointerenter', show); hit.addEventListener('focus', show);
    hit.addEventListener('pointerleave', hide); hit.addEventListener('blur', hide);
  });
  const total = days.reduce((a, d) => a + d.total, 0);
  box.replaceChildren(svg, el('p', { class: 'small', text: `${total} post${total === 1 ? '' : 's'} so far.` }));
}
})();
