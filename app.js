(() => {
'use strict';

const CFG = window.TRACKER_CONFIG || { items: [] };
const KEY = 'booth-v1';
const HELPER = String(CFG.helperName || 'Joseph');
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const fileIn = document.getElementById('restore-file');

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => '$' + ((c || 0) / 100).toFixed(2);
const cents = v => Math.round((parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0) * 100);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = (a, k) => a.reduce((n, x) => n + (x[k] || 0), 0);
const pad2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const dayName = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };
const timeOf = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// ---------- data ----------
function seed() {
  const items = (CFG.items || []).map(i => ({
    id: uid(),
    cat: String(i.category || 'Other'),
    name: String(i.name || 'Item'),
    price: Math.round((Number(i.price) || 0) * 100),
    have: Math.max(0, parseInt(i.have, 10) || 0)
  }));
  return { v: 1, items, sales: [], pin: String(CFG.setupPin || ''), lastBackup: 0, created: Date.now() };
}
function valid(s) { return s && Array.isArray(s.items) && Array.isArray(s.sales); }
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (valid(s)) return s; } catch (e) {}
  const s = seed(); write(s); return s;
}
function write(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
let S = load();
function persist() { if (!write(S)) toast('Could not save! Tell ' + HELPER + '.', null, true); }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

const cats = () => { const out = []; for (const i of S.items) if (!out.includes(i.cat)) out.push(i.cat); return out; };
const colorOf = c => 'c' + (Math.max(0, cats().indexOf(c)) % 7);
const today = () => S.sales.filter(x => x.day === dayKey());
const find = id => S.items.find(x => x.id === id);

// ---------- screen state ----------
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
let skipped = false; try { skipped = sessionStorage.getItem('booth-skip') === '1'; } catch (e) {}
let screen = (isIOS && !standalone && !skipped) ? 'install' : 'sell';
let pinOK = false, pinBuf = '', pinMode = 'enter', pinMsg = '', editId = null, pending = null;
let offlineReady = false, toastTimer = null, lastTap = { id: null, t: 0 };

function go(s) { screen = s; if (s === 'sell') pinOK = false; render(); window.scrollTo(0, 0); }

// ---------- views ----------
function installView() {
  const share = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  return `<div class="hero"><img src="icon-192.png" alt=""><div><h1>Booth Sales</h1><div class="note">Your sales tracker</div></div></div>
  <p class="lead">Let's put this on your home screen. Do this once, while you have Wi-Fi.</p>
  <ol class="steps">
    <li>Make sure you are in <b>Safari</b> (the blue compass app). If you opened this from a text message, tap the compass button or <b>Open in Safari</b> first.</li>
    <li>Tap the <span class="k">•••</span> button next to the web address at the bottom of the screen.<br><small>Older iPhone? Tap the Share button ${share} instead and skip to step 3's second part.</small></li>
    <li>Tap <b>Share</b> ${share}, then scroll down and tap <b>Add to Home Screen</b>.</li>
    <li>Leave <b>Open as Web App</b> turned on, then tap <b>Add</b> in the top corner.</li>
    <li>Go to your home screen and tap the new <b>Booth Sales</b> icon. Open it once while you still have Wi-Fi. After that it works anywhere, even with no signal.</li>
  </ol>
  <p class="note">From now on, always open it from the home screen icon, not from Safari.</p>
  <button class="skip" data-a="skip">Use it here in Safari instead (for testing only)</button>`;
}

function tile(i) {
  const cls = ['tile', colorOf(i.cat)];
  if (i.have <= 0) cls.push('out');
  if (!i.price) cls.push('noprice');
  return `<button class="${cls.join(' ')}" id="t-${esc(i.id)}" data-a="sell" data-v="${esc(i.id)}">
    <span class="tn">${esc(i.name)}</span>
    <span class="tp">${i.price ? money(i.price) : 'No price yet'}</span>
    <span class="tl">${i.have <= 0 ? 'None left' : i.have + ' left'}</span></button>`;
}

function offBadge() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return '';
  return `<span id="off" class="off${offlineReady ? ' ok' : ''}">${offlineReady ? '✓ Works offline' : 'Getting ready…'}</span>`;
}

function sellView() {
  const t = today();
  let h = `<header class="hd"><div><div class="lbl">Today</div><div class="big">${money(sum(t, 'amt'))}</div><div class="sub">${sum(t, 'qty')} sold today</div></div>${offBadge()}</header>`;
  const week = 7 * 864e5;
  if (S.sales.length && Date.now() - (S.lastBackup || 0) > week) h += `<button class="banner" data-a="backup">It's been a while. Tap here to send ${esc(HELPER)} a backup.</button>`;
  if (!S.items.length) return h + `<p class="empty">No items yet. Ask ${esc(HELPER)} to set them up.</p>` + barView();
  h += `<p class="hint">Tap a square each time you sell one.</p>`;
  for (const c of cats()) {
    h += `<h2>${esc(c)}</h2><div class="grid">${S.items.filter(i => i.cat === c).map(tile).join('')}</div>`;
  }
  return h + barView();
}
const barView = () => `<div class="spacer"></div><nav class="bar"><button class="nb" data-a="go" data-v="report">Today's totals</button><button class="nb" data-a="setup">Setup</button></nav>`;

function reportView() {
  const t = today();
  const by = {};
  for (const s of t) { const k = s.cat + '|' + s.name; (by[k] = by[k] || { cat: s.cat, name: s.name, q: 0, a: 0 }); by[k].q += s.qty; by[k].a += s.amt; }
  const rows = Object.values(by).sort((a, b) => b.q - a.q);
  const days = {};
  for (const s of S.sales) { (days[s.day] = days[s.day] || { q: 0, a: 0 }); days[s.day].q += s.qty; days[s.day].a += s.amt; }
  const dk = Object.keys(days).sort().reverse().filter(k => k !== dayKey());
  let h = `<button class="back" data-a="go" data-v="sell">‹ Back to selling</button>
  <h1>Today</h1><div class="big">${money(sum(t, 'amt'))}</div><div class="sub">${sum(t, 'qty')} items sold</div>`;
  h += rows.length ? `<h2>What sold today</h2><table>${rows.map(r => `<tr><td>${esc(r.name)}<br><small>${esc(r.cat)}</small></td><td class="n">${r.q} sold</td><td class="n">${money(r.a)}</td></tr>`).join('')}</table>` : `<p class="empty">Nothing sold yet today.</p>`;
  if (t.length) h += `<h2>Every sale today</h2><p class="note">Made a mistake? Tap Remove and it puts the item back.</p><ul class="list">${t.slice().reverse().map(s => `<li><div><b>${esc(s.name)}</b><small>${esc(s.cat)} · ${timeOf(s.t)}</small></div><span class="amt">${money(s.amt)}</span><button class="x" data-a="unsell" data-v="${esc(s.id)}" data-confirm="Sure?">Remove</button></li>`).join('')}</ul>`;
  if (dk.length) h += `<h2>Past days</h2><ul class="list">${dk.map(k => `<li><div><b>${esc(dayName(k))}</b><small>${days[k].q} sold</small></div><span class="amt">${money(days[k].a)}</span></li>`).join('')}</ul>`;
  h += `<h2>All time</h2><div class="big sm">${money(sum(S.sales, 'amt'))}</div><div class="sub">${sum(S.sales, 'qty')} items sold · ${sum(S.items, 'have')} left in stock</div>
  <button class="btn" data-a="backup">Send backup to ${esc(HELPER)}</button><div class="spacer"></div>`;
  return h;
}

function pinView() {
  const title = pinMode === 'new' ? 'Pick a new 4-number PIN' : 'Type your PIN to open Setup';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return `<button class="back" data-a="go" data-v="${pinMode === 'new' ? 'setup' : 'sell'}">‹ Cancel</button>
  <h1 class="ctr">${title}</h1>
  <div class="dots" id="dots">${[0, 1, 2, 3].map(n => `<i class="${n < pinBuf.length ? 'on' : ''}"></i>`).join('')}</div>
  <p class="msg">${esc(pinMsg)}</p>
  <div class="pad">${keys.map(k => k === '' ? '<button class="blank" tabindex="-1" aria-hidden="true"></button>' : k === 'del' ? '<button data-a="pd" data-v="del" aria-label="Delete">⌫</button>' : `<button data-a="pd" data-v="${k}">${k}</button>`).join('')}</div>`;
}

function setupView() {
  let h = `<button class="back" data-a="go" data-v="sell">‹ Back to selling</button><h1>Setup</h1>
  <p class="note">Tap an item to change its price or how many you have.</p>`;
  for (const c of cats()) {
    h += `<h2>${esc(c)}</h2>` + S.items.filter(i => i.cat === c).map(i => `<button class="item" data-a="edit" data-v="${esc(i.id)}"><span><b>${esc(i.name)}</b><small>${i.price ? money(i.price) : 'No price yet'} · ${i.have} left</small></span><span class="go">Change ›</span></button>`).join('');
  }
  h += `<button class="btn" data-a="edit" data-v="new">+ Add a new item</button>
  <h2>Backup</h2>
  <p class="note">Sends a copy of everything to ${esc(HELPER)}, so nothing is lost if this phone breaks.</p>
  <button class="btn alt" data-a="backup">Send backup</button>
  <button class="btn alt" data-a="restore">Restore from a backup file</button>
  <h2>PIN</h2>
  <button class="btn alt" data-a="newpin">Change Setup PIN</button>
  <div class="spacer"></div>`;
  return h;
}

function editView() {
  const isNew = editId === 'new';
  const i = isNew ? { name: '', cat: cats()[0] || 'Pens', price: 0, have: 0 } : find(editId);
  if (!i) { editId = null; return setupView(); }
  if (isNew) { const ex = S.items.find(x => x.cat === i.cat && x.price); if (ex) i.price = ex.price; }
  const cs = cats(); if (!cs.includes(i.cat)) cs.push(i.cat);
  return `<button class="back" data-a="go" data-v="setup">‹ Cancel</button>
  <h1>${isNew ? 'New item' : esc(i.name)}</h1>
  <label for="f-name">Name</label><input id="f-name" value="${esc(i.name)}" autocomplete="off" placeholder="Example: Teacher pen">
  <label for="f-cat">Category</label><select id="f-cat">${cs.map(c => `<option value="${esc(c)}"${c === i.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
  <label for="f-newcat">Or type a new category</label><input id="f-newcat" autocomplete="off" placeholder="Example: Tumblers">
  <label for="f-price">Price for one ($)</label><input id="f-price" inputmode="decimal" value="${i.price ? (i.price / 100).toFixed(2) : ''}" placeholder="0.00">
  <label for="f-have">How many you have right now</label>
  <div class="stepper"><button class="sq" data-a="step" data-v="-1" aria-label="One less">−</button><input id="f-have" type="number" inputmode="numeric" min="0" value="${i.have}"><button class="sq" data-a="step" data-v="1" aria-label="One more">+</button></div>
  <div class="quick">${[5, 10, 25].map(n => `<button data-a="step" data-v="${n}">Made ${n} more</button>`).join('')}</div>
  <button class="btn" data-a="saveitem">Save</button>
  ${isNew ? '' : `<button class="btn danger" data-a="delitem" data-confirm="Tap again to delete it">Delete this item</button>`}
  <div class="spacer"></div>`;
}

function restoreView() {
  if (!pending) return setupView();
  const st = pending.state;
  return `<button class="back" data-a="go" data-v="setup">‹ Cancel</button><h1>Restore this backup?</h1>
  <p>Saved ${esc(new Date(pending.exported || 0).toLocaleString())}</p>
  <p>${st.items.length} items · ${sum(st.sales, 'qty')} sales · ${money(sum(st.sales, 'amt'))} all time</p>
  <p class="note"><b>This replaces everything on this phone</b> with what is in the backup.</p>
  <button class="btn" data-a="dorestore">Yes, restore it</button>
  <button class="btn alt" data-a="go" data-v="setup">No, cancel</button>`;
}

function render() {
  if ((screen === 'setup' || screen === 'edit' || screen === 'restore') && S.pin && !pinOK) screen = 'sell';
  const v = { install: installView, sell: sellView, report: reportView, pin: pinView, setup: setupView, edit: editView, restore: restoreView }[screen] || sellView;
  app.innerHTML = v();
}

// ---------- toast ----------
function toast(msg, undoId, warn) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = `<div class="tst${warn ? ' warn' : ''}" role="status"><span>${esc(msg)}</span>${undoId ? `<button class="undo" data-a="undo" data-v="${esc(undoId)}">Undo</button>` : ''}</div>`;
  toastTimer = setTimeout(() => { toastEl.innerHTML = ''; }, undoId ? 10000 : 4000);
}

// ---------- actions ----------
function sell(id) {
  const now = Date.now();
  if (lastTap.id === id && now - lastTap.t < 350) return; // ignore accidental double tap
  lastTap = { id, t: now };
  const i = find(id); if (!i) return;
  if (!i.price) { toast(i.name + ' has no price yet. Open Setup, or ask ' + HELPER + '.', null, true); return; }
  const s = { id: uid(), t: now, day: dayKey(), item: i.id, name: i.name, cat: i.cat, qty: 1, amt: i.price };
  S.sales.push(s);
  i.have = Math.max(0, i.have - 1);
  persist(); render();
  const el = document.getElementById('t-' + id); if (el) el.classList.add('hit');
  try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) {}
  toast('✓ Sold 1 ' + i.name + ' (' + i.cat + ')  ' + money(i.price), s.id);
}
function unsell(sid, quiet) {
  const k = S.sales.findIndex(x => x.id === sid); if (k < 0) return;
  const s = S.sales.splice(k, 1)[0];
  const i = find(s.item); if (i) i.have += s.qty;
  persist(); render();
  toast(quiet ? 'Undone. ' + s.name + ' put back.' : 'Removed. ' + s.name + ' put back.');
}

function pinDigit(v) {
  if (v === 'del') { pinBuf = pinBuf.slice(0, -1); pinMsg = ''; render(); return; }
  if (pinBuf.length >= 4) return;
  pinBuf += v; pinMsg = '';
  if (pinBuf.length < 4) { render(); return; }
  if (pinMode === 'new') {
    S.pin = pinBuf; persist(); pinBuf = ''; pinOK = true; go('setup'); toast('New PIN saved: ' + S.pin); return;
  }
  if (pinBuf === S.pin) { pinBuf = ''; pinOK = true; go('setup'); return; }
  pinBuf = ''; pinMsg = 'Wrong PIN. Try again.'; render();
  const d = document.getElementById('dots'); if (d) d.classList.add('shake');
}

function saveItem() {
  const nameEl = $('#f-name'); const name = nameEl.value.trim();
  if (!name) { nameEl.classList.add('bad'); nameEl.focus(); return; }
  const cat = $('#f-newcat').value.trim() || $('#f-cat').value || 'Other';
  const price = cents($('#f-price').value);
  const have = Math.max(0, parseInt($('#f-have').value, 10) || 0);
  if (editId === 'new') S.items.push({ id: uid(), name, cat, price, have });
  else { const i = find(editId); if (!i) return; Object.assign(i, { name, cat, price, have }); }
  persist(); editId = null; go('setup'); toast('Saved ✓');
}

async function backup() {
  const t = today();
  const data = JSON.stringify({ app: 'booth-sales', v: 1, exported: Date.now(), state: S });
  const name = 'booth-backup-' + dayKey() + '.json';
  const text = 'Booth backup ' + dayName(dayKey()) + ': today ' + money(sum(t, 'amt')) + ', all time ' + money(sum(S.sales, 'amt')) + '.';
  let file = null; try { file = new File([data], name, { type: 'application/json' }); } catch (e) {}
  try {
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name, text });
      S.lastBackup = Date.now(); persist(); render(); toast('Backup sent ✓');
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  S.lastBackup = Date.now(); persist(); render(); toast('Backup file saved ✓');
}

fileIn.addEventListener('change', () => {
  const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const b = JSON.parse(String(r.result));
      if (!b || b.app !== 'booth-sales' || !valid(b.state)) throw new Error('bad');
      pending = b; go('restore');
    } catch (e) { toast('That file is not a Booth Sales backup.', null, true); }
  };
  r.readAsText(f);
});

const act = {
  skip: () => { try { sessionStorage.setItem('booth-skip', '1'); } catch (e) {} go('sell'); },
  go: v => go(v),
  sell: v => sell(v),
  undo: v => { clearTimeout(toastTimer); toastEl.innerHTML = ''; unsell(v, true); },
  unsell: v => unsell(v),
  setup: () => { if (!S.pin) { pinOK = true; go('setup'); } else { pinMode = 'enter'; pinBuf = ''; pinMsg = ''; go('pin'); } },
  pd: v => pinDigit(v),
  newpin: () => { pinMode = 'new'; pinBuf = ''; pinMsg = ''; go('pin'); },
  edit: v => { editId = v; go('edit'); },
  step: v => { const f = $('#f-have'); f.value = Math.max(0, (parseInt(f.value, 10) || 0) + Number(v)); },
  saveitem: () => saveItem(),
  delitem: () => { S.items = S.items.filter(x => x.id !== editId); editId = null; persist(); go('setup'); toast('Item deleted'); },
  backup: () => { backup(); },
  restore: () => fileIn.click(),
  dorestore: () => { S = pending.state; pending = null; persist(); pinOK = true; go('setup'); toast('Backup restored ✓'); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  if (b.dataset.confirm && !b.dataset.armed) {
    const old = b.textContent; b.dataset.armed = '1'; b.textContent = b.dataset.confirm;
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = old; } }, 3000);
    return;
  }
  const f = act[b.dataset.a]; if (f) f(b.dataset.v);
});

// Re-check the date when she reopens the app the next day
document.addEventListener('visibilitychange', () => { if (!document.hidden && screen === 'sell') render(); });

// ---------- offline ----------
function markOffline() {
  caches.keys().then(k => { offlineReady = k.some(x => x.startsWith('booth-')); const el = document.getElementById('off'); if (el) { el.className = 'off' + (offlineReady ? ' ok' : ''); el.textContent = offlineReady ? '✓ Works offline' : 'Getting ready…'; } }).catch(() => {});
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(markOffline).catch(() => {});
}

render();
})();
