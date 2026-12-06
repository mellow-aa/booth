(() => {
'use strict';

const CFG = window.TRACKER_CONFIG || { items: [] };
const KEY = 'booth-v1';
const HELPER = String(CFG.helperName || 'Joseph');
const PAYS = { cash: 'Cash', card: 'Card', app: 'Venmo / app' };
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const fileIn = document.getElementById('restore-file');

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => (c < 0 ? '-$' : '$') + (Math.abs(c || 0) / 100).toFixed(2);
const cents = v => Math.round((parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0) * 100);
const dollarsIn = c => c ? (c / 100).toFixed(2) : '';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = (a, k) => a.reduce((n, x) => n + (x[k] || 0), 0);
const pad2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const dayName = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };
const timeOf = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// ---------- data ----------
// State: items, sales, events. Every sale belongs to one event (one outing).
function seed() {
  const items = (CFG.items || []).map(i => ({
    id: uid(), cat: String(i.category || 'Other'), name: String(i.name || 'Item'),
    price: Math.round((Number(i.price) || 0) * 100), have: Math.max(0, parseInt(i.have, 10) || 0)
  }));
  return migrate({ v: 3, items, sales: [], events: [], cur: null, pin: String(CFG.setupPin || ''), lastBackup: 0, askPay: false, showDeal: false, tax: 0 });
}
function migrate(s) {
  if (!Array.isArray(s.events)) {
    // Older versions grouped sales by day. Turn each day into an event.
    s.events = [];
    const days = s.days || {};
    const seen = {};
    for (const x of s.sales) {
      if (!seen[x.day]) {
        const d = days[x.day] || {};
        seen[x.day] = { id: 'd' + x.day, name: d.name || 'Sales ' + dayName(x.day), day: x.day, used: x.day, start: x.t, cash0: d.start || 0, cost: d.cost || 0, note: d.note || '' };
        s.events.push(seen[x.day]);
      }
      x.ev = seen[x.day].id;
    }
    delete s.days;
    s.cur = null; s.askPay = false; s.showDeal = false;
  }
  if (typeof s.askPay !== 'boolean') s.askPay = false;
  if (typeof s.showDeal !== 'boolean') s.showDeal = false;
  if (typeof s.tax !== 'number') s.tax = 0;
  if (!Array.isArray(s.cats)) {
    s.cats = (Array.isArray(CFG.categories) ? CFG.categories : []).map(String);
    for (const i of s.items) if (!s.cats.includes(i.cat)) s.cats.push(i.cat);
  }
  for (const x of s.sales) if (!x.pay) x.pay = 'cash';
  s.v = 3;
  return s;
}
function valid(s) { return s && Array.isArray(s.items) && Array.isArray(s.sales); }
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (valid(s)) return migrate(s); } catch (e) {}
  const s = seed(); write(s); return s;
}
function write(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
let S = load();
function persist() { if (!write(S)) toast('Could not save! Tell ' + HELPER + '.', null, true); }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

const cats = () => { const out = (S.cats || []).slice(); for (const i of S.items) if (!out.includes(i.cat)) out.push(i.cat); return out; };
const usedCats = () => cats().filter(c => S.items.some(i => i.cat === c));
const colorOf = c => 'c' + (Math.max(0, cats().indexOf(c)) % 7);
const find = id => S.items.find(x => x.id === id);
const evById = id => S.events.find(e => e.id === id);
const evSales = id => S.sales.filter(x => x.ev === id);
const evTotal = id => sum(evSales(id), 'amt');
// The current event only counts if it was used today. A new day starts a new event.
function curEvent() { const e = evById(S.cur); return e && e.used === dayKey() ? e : null; }
function startEvent(name) {
  const k = dayKey();
  const e = { id: uid(), name: name || 'Sales ' + dayName(k), day: k, used: k, start: Date.now(), cash0: 0, cost: 0, note: '' };
  S.events.push(e); S.cur = e.id; return e;
}
function ensureEvent() { return curEvent() || startEvent(''); }
const recentEvents = () => S.events.slice().sort((a, b) => b.start - a.start);

// ---------- screen state ----------
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
let skipped = false; try { skipped = sessionStorage.getItem('booth-skip') === '1'; } catch (e) {}
let screen = (isIOS && !standalone && !skipped) ? 'install' : 'sell';
let pinOK = false, pinBuf = '', pinMode = 'enter', pinMsg = '', editId = null, pending = null;
let pay = 'cash', basket = {}, viewEv = null, catScope = 'ev', fromPast = false, addCat = null;
let offlineReady = false, toastTimer = null, lastTap = { id: null, t: 0 };

function go(s) { screen = s; if (s === 'sell') pinOK = false; render(); window.scrollTo(0, 0); }

// ---------- shared pieces ----------
function offBadge() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return '';
  return `<span id="off" class="off${offlineReady ? ' ok' : ''}">${offlineReady ? '✓ Works offline' : 'Getting ready…'}</span>`;
}
const payRow = () => S.askPay ? `<div class="payrow"><span>Paid with</span>${Object.keys(PAYS).map(p => `<button class="${pay === p ? 'on' : ''}" data-a="pay" data-v="${p}">${PAYS[p]}</button>`).join('')}</div>` : '';
function leftTag(i) {
  if (i.have <= 0) return '<span class="tl">None left</span>';
  if (i.have <= 5) return `<span class="tl lowb">Only ${i.have} left</span>`;
  return `<span class="tl">${i.have} left</span>`;
}
function tile(i, mode) {
  const cls = ['tile', colorOf(i.cat)];
  if (i.have <= 0) cls.push('out');
  if (!i.price) cls.push('noprice');
  const picked = mode === 'deal' ? (basket[i.id] || 0) : 0;
  if (picked) cls.push('picked');
  return `<button class="${cls.join(' ')}" id="t-${esc(i.id)}" data-a="${mode === 'deal' ? 'dpick' : 'sell'}" data-v="${esc(i.id)}">
    ${picked ? `<span class="pk">×${picked}</span>` : ''}
    <span class="tn">${esc(i.name)}</span>
    <span class="tp">${i.price ? money(i.price) : 'No price yet'}</span>
    ${leftTag(i)}</button>`;
}
const tilesBy = mode => usedCats().map(c => `<h2>${esc(c)}</h2><div class="grid">${S.items.filter(i => i.cat === c).map(i => tile(i, mode)).join('')}</div>`).join('');

// ---------- views ----------
function installView() {
  const share = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  return `<div class="hero"><img src="icon-192.png" alt=""><div><h1>Booth Sales</h1><div class="note">Your sales tracker</div></div></div>
  <p class="lead">Let's put this on your home screen. Do this once, while you have Wi-Fi.</p>
  <ol class="steps">
    <li>Make sure you are in <b>Safari</b> (the blue compass app). If you opened this from a text message, tap the compass button or <b>Open in Safari</b> first.</li>
    <li>Find the <b>Share</b> button ${share} (a square with an arrow pointing up).<br><small>On some iPhones it is already at the bottom of the screen. If you don't see it, tap the small button right next to the web address. It looks like <b>three lines</b> (two long, one short), or a <b>puzzle piece</b>, or <span class="k">•••</span>. Then tap <b>Share</b>.</small></li>
    <li>In the Share menu, scroll down and tap <b>Add to Home Screen</b>.<br><small>Don't see it? Scroll to the very bottom and tap <b>Edit Actions</b>, then add it.</small></li>
    <li>If you see <b>Open as Web App</b>, leave it turned on. Then tap <b>Add</b> in the top corner.</li>
    <li>Go to your home screen and tap the new <b>Booth Sales</b> icon. Open it once while you still have Wi-Fi. After that it works anywhere, even with no signal.</li>
  </ol>
  <p class="note">From now on, always open it from the home screen icon, not from Safari.</p>
  <button class="skip" data-a="skip">Use it here in Safari instead (for testing only)</button>`;
}

function sellView() {
  const e = curEvent(), list = e ? evSales(e.id) : [];
  let h = `<header class="hd"><button class="evbtn" data-a="events"><small>Selling at</small><b>${e ? esc(e.name) : 'No event yet'}</b><span>${e ? 'Change ›' : 'Tap to start one ›'}</span></button><div class="hdr">${offBadge()}${e ? '<button class="endev" data-a="endev" data-confirm="Tap again to end">End event</button>' : ''}</div></header>
  <div class="tot"><div class="big">${money(sum(list, 'amt'))}</div><div class="sub">${sum(list, 'qty')} sold here</div></div>`;
  if (S.sales.length && Date.now() - (S.lastBackup || Math.min(...S.sales.map(x => x.t))) > 7 * 864e5) h += `<button class="banner" data-a="backup">It's been a while. Tap here to send ${esc(HELPER)} a backup.</button>`;
  if (!S.items.length) return h + `<p class="empty">No items yet. Tap Setup to add some.</p>` + barView();
  h += payRow() + (S.showDeal ? '<button class="btn alt dealbtn" data-a="deal">Deal or discount</button>' : '') + `<p class="hint">Tap a square each time you sell one.</p>` + tilesBy('sell');
  return h + barView();
}
const barView = () => `<div class="spacer"></div><nav class="bar b4"><button class="nb go" data-a="events">+ New<br>event</button><button class="nb" data-a="report">Totals</button><button class="nb" data-a="past">Past<br>events</button><button class="nb" data-a="setup">Setup</button></nav>`;

function eventsView() {
  const e = curEvent();
  const rec = recentEvents().filter(x => !e || x.id !== e.id).slice(0, 3);
  return `<button class="back" data-a="go" data-v="sell">‹ Cancel</button>
  <h1>Start a new event</h1>
  ${e ? `<p class="note">This ends <b>${esc(e.name)}</b>. Its sales stay saved under Past events.</p>` : ''}
  <label for="e-name">Where are you selling?</label>
  <input id="e-name" autocomplete="off" placeholder="Example: Christmas Bazaar">
  <button class="btn" data-a="newev">Start selling here</button>
  ${rec.length ? `<h2>Or keep going at an earlier event</h2><p class="note">Only for a market that lasts more than one day.</p>${rec.map(x => `<button class="item" data-a="pickev" data-v="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>${esc(dayName(x.day))}</small></span><span class="amt">${money(evTotal(x.id))} ›</span></button>`).join('')}` : ''}
  <div class="spacer"></div>`;
}

function pastView() {
  const list = recentEvents();
  let h = `<button class="back" data-a="go" data-v="sell">‹ Back to selling</button><h1>Past events</h1>
  <div class="card"><div class="lbl">All time</div><div class="big">${money(sum(S.sales, 'amt'))}</div><div class="sub">${sum(S.sales, 'qty')} items sold at ${list.length} event${list.length === 1 ? '' : 's'}</div></div>`;
  if (!list.length) return h + `<p class="empty">No events yet. Tap + New event to start one.</p><div class="spacer"></div>`;
  const cur = curEvent();
  h += `<p class="note">Tap an event to see everything that sold there.</p>` + list.map(x => { const sl = evSales(x.id); return `<button class="item" data-a="viewev" data-v="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>${esc(dayName(x.day))} · ${sum(sl, 'qty')} sold${cur && cur.id === x.id ? ' · now' : ''}</small></span><span class="amt">${money(sum(sl, 'amt'))} ›</span></button>`; }).join('');
  return h + `<button class="btn alt" data-a="backup">Send backup to ${esc(HELPER)}</button><div class="spacer"></div>`;
}

function dealLines() {
  return Object.entries(basket).map(([id, q]) => { const i = find(id); return i ? { i, q } : null; }).filter(Boolean);
}
function dealView() {
  const lines = dealLines(), n = lines.reduce((a, l) => a + l.q, 0), reg = lines.reduce((a, l) => a + l.q * l.i.price, 0);
  return `<button class="back" data-a="dcancel">‹ Cancel deal</button>
  <h1>Deal or discount</h1>
  <p class="lead sm">Tap each thing they are buying. Tap twice if they buy two.</p>
  ${tilesBy('deal')}
  <div class="spacer"></div>
  <nav class="bar"><div class="dsum"><b>${n} picked</b><small>Regular price ${money(reg)}</small></div><button class="nb go" data-a="dnext"${n ? '' : ' disabled'}>Next ›</button></nav>`;
}
function dealPayView() {
  const lines = dealLines(), reg = lines.reduce((a, l) => a + l.q * l.i.price, 0);
  if (!lines.length) { screen = 'deal'; return dealView(); }
  const quick = [5, 10, 15, 20, 25, 30].map(d => d * 100);
  return `<button class="back" data-a="deal">‹ Back to picking</button>
  <h1>What did they pay?</h1>
  <ul class="list">${lines.map(l => `<li><div><b>${l.q} × ${esc(l.i.name)}</b><small>${esc(l.i.cat)} · regular ${money(l.q * l.i.price)}</small></div><button class="x" data-a="dunpick" data-v="${esc(l.i.id)}">Take 1 off</button></li>`).join('')}</ul>
  <p class="note">Regular price for all of it: <b>${money(reg)}</b></p>
  ${payRow()}
  <label for="d-amt">They paid ($)</label>
  <input id="d-amt" inputmode="decimal" placeholder="${(reg / 100).toFixed(2)}">
  <div class="quick wrap">${quick.map(c => `<button data-a="damt" data-v="${c}">${money(c).replace('.00', '')}</button>`).join('')}</div>
  <button class="btn" data-a="drecord">Record this sale</button>
  <div class="spacer"></div>`;
}

function saleGroups(list) {
  const groups = [], byDeal = {};
  for (const s of list) {
    if (s.deal) { if (!byDeal[s.deal]) { byDeal[s.deal] = { key: 'g:' + s.deal, t: s.t, pay: s.pay, lines: [], amt: 0, deal: true }; groups.push(byDeal[s.deal]); } byDeal[s.deal].lines.push(s); byDeal[s.deal].amt += s.amt; }
    else groups.push({ key: s.id, t: s.t, pay: s.pay, lines: [s], amt: s.amt, deal: false });
  }
  return groups;
}
function evText(e) {
  const list = evSales(e.id), tot = sum(list, 'amt');
  let t = 'Booth sales: ' + e.name + ' (' + dayName(e.day) + ')\n';
  t += 'Total: ' + money(tot) + ' (' + sum(list, 'qty') + ' items)\n';
  for (const p of Object.keys(PAYS)) { const a = sum(list.filter(x => x.pay === p), 'amt'); if (a && a !== tot) t += '  ' + PAYS[p] + ': ' + money(a) + '\n'; }
  if (e.cost) t += 'Costs: ' + money(e.cost) + '\nProfit: ' + money(tot - e.cost) + '\n';
  const by = {}; for (const s of list) { const n = s.name + ' (' + s.cat + ')'; by[n] = (by[n] || 0) + s.qty; }
  t += '\nSold:\n' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, q]) => '  ' + q + ' ' + n).join('\n') + '\n';
  if (e.note) t += '\nNotes: ' + e.note + '\n';
  return t;
}
function reportView() {
  const e = evById(viewEv) || curEvent() || recentEvents()[0];
  let h = fromPast ? `<button class="back" data-a="past">‹ Back to past events</button>` : `<button class="back" data-a="go" data-v="sell">‹ Back to selling</button>`;
  if (!e) return h + `<h1>Totals</h1><p class="empty">No sales yet. Tap a square on the selling screen to start.</p>` + allTimeBlock();
  viewEv = e.id;
  const list = evSales(e.id), tot = sum(list, 'amt');
  const cashIn = sum(list.filter(x => x.pay === 'cash'), 'amt');
  const payLines = Object.keys(PAYS).map(p => { const a = sum(list.filter(x => x.pay === p), 'amt'); return a && a !== tot ? `<div class="kv"><span>${PAYS[p]}</span><b>${money(a)}</b></div>` : ''; }).join('');
  const by = {};
  for (const s of list) { const key = s.cat + '|' + s.name; (by[key] = by[key] || { cat: s.cat, name: s.name, q: 0, a: 0 }); by[key].q += s.qty; by[key].a += s.amt; }
  const rows = Object.values(by).sort((a, b) => b.q - a.q);
  const pool = catScope === 'all' ? S.sales : list;
  h += `<p class="note">${esc(dayName(e.day))}${curEvent() && curEvent().id === e.id ? ' · selling here now' : ''}</p>
  <h1>${esc(e.name)}</h1>
  <div class="card"><div class="big">${money(tot)}</div><div class="sub">${sum(list, 'qty')} items sold</div>${payLines}</div>
  <h2>By category</h2><div class="seg"><button data-a="scope" data-v="ev" class="${catScope === 'ev' ? 'on' : ''}">This event</button><button data-a="scope" data-v="all" class="${catScope === 'all' ? 'on' : ''}">All time</button></div>
  <table class="cats"><thead><tr><td>Category</td><td class="n">Sold</td><td class="n">Earned</td><td class="n">Left</td></tr></thead><tbody>${cats().map(c => { const sl = pool.filter(x => x.cat === c); return `<tr><td>${esc(c)}</td><td class="n">${sum(sl, 'qty')}</td><td class="n">${money(sum(sl, 'amt'))}</td><td class="n">${sum(S.items.filter(i => i.cat === c), 'have')}</td></tr>`; }).join('')}</tbody>
  <tfoot><tr><td>Total</td><td class="n">${sum(pool, 'qty')}</td><td class="n">${money(sum(pool, 'amt'))}</td><td class="n">${sum(S.items, 'have')}</td></tr></tfoot></table>`;
  h += rows.length ? `<h2>What sold here</h2><table>${rows.map(r => `<tr><td>${esc(r.name)}<br><small>${esc(r.cat)}</small></td><td class="n">${r.q} sold</td><td class="n">${money(r.a)}</td></tr>`).join('')}</table>` : `<p class="empty">Nothing sold at this event yet.</p>`;
  const groups = saleGroups(list).reverse();
  if (groups.length) h += `<h2>Every sale</h2><p class="note">Made a mistake or a return? Tap Remove and it puts the items back.</p><ul class="list">${groups.map(g => `<li><div><b>${g.deal ? 'Deal: ' : ''}${g.lines.map(s => (s.qty > 1 ? s.qty + ' × ' : '') + esc(s.name)).join(', ')}</b><small>${timeOf(g.t)}${S.askPay || g.pay !== 'cash' ? ' · ' + (PAYS[g.pay] || 'Cash') : ''}</small></div><span class="amt">${money(g.amt)}</span><button class="x" data-a="unsell" data-v="${esc(g.key)}" data-confirm="Sure?">Remove</button></li>`).join('')}</ul>`;
  h += `<details class="more"${e.cash0 || e.cost || e.note ? ' open' : ''}><summary>Event name, cash box, booth fee and notes</summary>
  <label for="r-name">Event name</label><input id="r-name" data-f="name" value="${esc(e.name)}" autocomplete="off">
  <label for="r-start">Cash in your box when you started ($)</label><input id="r-start" data-f="cash0" inputmode="decimal" value="${dollarsIn(e.cash0)}" placeholder="0.00">
  <div class="kv big2"><span>Cash you should have now</span><b id="r-should">${money(e.cash0 + cashIn)}</b></div>
  <label for="r-cost">Booth fee and other costs ($)</label><input id="r-cost" data-f="cost" inputmode="decimal" value="${dollarsIn(e.cost)}" placeholder="0.00">
  <div class="kv big2"><span>Profit</span><b id="r-profit">${money(tot - e.cost)}</b></div>
  ${S.tax > 0 ? `<div class="kv"><span>Sales tax to set aside (${S.tax}%)</span><b>${money(Math.round(tot - tot / (1 + S.tax / 100)))}</b></div><small>Assumes your prices already include tax.</small>` : ''}
  <label for="r-note">Notes</label><textarea id="r-note" data-f="note" rows="4" placeholder="Custom orders, who wants what, ideas for next time…">${esc(e.note)}</textarea>
  </details>
  <button class="btn alt" data-a="sharetext">Share this event's report</button>`;
  if (curEvent() && curEvent().id === e.id) h += `<button class="btn danger" data-a="endev" data-confirm="Tap again to end it">End this event</button>`;
  h += `<button class="btn alt" data-a="past">See past events</button>`;
  return h + allTimeBlock();
}
const allTimeBlock = () => `<h2>All time</h2><div class="big sm">${money(sum(S.sales, 'amt'))}</div><div class="sub">${sum(S.sales, 'qty')} items sold · ${S.events.length} events · ${sum(S.items, 'have')} left in stock</div>
  <button class="btn" data-a="backup">Send backup to ${esc(HELPER)}</button><div class="spacer"></div>`;
function updateEvCalc() {
  const e = evById(viewEv); if (!e) return; const list = evSales(e.id), tot = sum(list, 'amt');
  const a = $('#r-should'); if (a) a.textContent = money(e.cash0 + sum(list.filter(x => x.pay === 'cash'), 'amt'));
  const b = $('#r-profit'); if (b) b.textContent = money(tot - e.cost);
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
  <p class="note">Change prices and how many you have right here. Everything saves by itself.</p>`;
  cats().forEach((c, n) => {
    if (!S.items.some(i => i.cat === c)) { h += `<h2>${esc(c)}</h2><p class="note">Nothing here yet.</p><button class="addin" data-a="addto" data-v="${n}">+ Add to ${esc(c)}</button>`; return; }
    h += `<h2>${esc(c)}</h2><div class="catp"><label for="cp-${n}">Same price for all ${esc(c)}</label><div class="row2"><input id="cp-${n}" inputmode="decimal" placeholder="$ price"><button class="mini" data-a="catprice" data-v="${n}">Set all</button></div></div>`;
    h += S.items.filter(i => i.cat === c).map(i => `<div class="inv">
      <div class="invtop"><b>${esc(i.name)}</b><button class="go" data-a="edit" data-v="${esc(i.id)}">Rename / delete</button></div>
      <div class="invrow">
        <label class="pr">$<input class="price-in" data-id="${esc(i.id)}" inputmode="decimal" value="${dollarsIn(i.price)}" placeholder="0.00" aria-label="Price for ${esc(i.name)}"></label>
        <div class="cnt"><button class="sq sm" data-a="inc" data-v="${esc(i.id)}|-1" aria-label="One less">−</button><b id="c-${esc(i.id)}">${i.have}</b><button class="sq sm" data-a="inc" data-v="${esc(i.id)}|1" aria-label="One more">+</button></div>
        <button class="mini" data-a="inc" data-v="${esc(i.id)}|10">+10</button>
      </div></div>`).join('') + `<button class="addin" data-a="addto" data-v="${n}">+ Add to ${esc(c)}</button>`;
  });
  h += `<button class="btn" data-a="newitem">+ Add a new item</button>
  <h2>Backup</h2>
  <p class="note">Sends a copy of everything to ${esc(HELPER)}, so nothing is lost if this phone breaks.</p>
  <button class="btn alt" data-a="backup">Send backup</button>
  <button class="btn alt" data-a="restore">Restore from a backup file</button>
  <details class="more"><summary>Extra options</summary>
  <div class="kv"><span>Cash / card buttons on the selling screen</span><button class="tog${S.askPay ? ' on' : ''}" data-a="togpay" aria-pressed="${S.askPay}">${S.askPay ? 'On' : 'Off'}</button></div>
  <div class="kv"><span>Deal button (like 3 for $10)</span><button class="tog${S.showDeal ? ' on' : ''}" data-a="togdeal" aria-pressed="${S.showDeal}">${S.showDeal ? 'On' : 'Off'}</button></div>
  <label for="s-tax">Sales tax % <small>(leave blank if you don't need it)</small></label><input id="s-tax" inputmode="decimal" value="${S.tax || ''}" placeholder="0">
  <p class="note">Only shows how much of your sales to set aside. It does not change your prices.</p>
  <button class="btn alt" data-a="newpin">Change Setup PIN</button>
  </details>
  <div class="spacer"></div>`;
  return h;
}

function editView() {
  const isNew = editId === 'new';
  const i = isNew ? { name: '', cat: addCat || cats()[0] || 'Pens', price: 0, have: 0 } : find(editId);
  if (!i) { editId = null; return setupView(); }
  if (isNew) { const ex = S.items.find(x => x.cat === i.cat && x.price); if (ex) i.price = ex.price; }
  const cs = cats(); if (!cs.includes(i.cat)) cs.push(i.cat);
  return `<button class="back" data-a="go" data-v="setup">‹ Cancel</button>
  <h1>${isNew ? 'New item' : esc(i.name)}</h1>
  <label for="f-name">Name</label><input id="f-name" value="${esc(i.name)}" autocomplete="off" placeholder="Example: Teacher pen">
  <label for="f-cat">Category</label><select id="f-cat">${cs.map(c => `<option value="${esc(c)}"${c === i.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
  <label for="f-newcat">Or type a new category</label><input id="f-newcat" autocomplete="off" placeholder="Example: Tumblers">
  <label for="f-price">Price for one ($)</label><input id="f-price" inputmode="decimal" value="${dollarsIn(i.price)}" placeholder="0.00">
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
  const v = { install: installView, sell: sellView, events: eventsView, deal: dealView, dealpay: dealPayView, report: reportView, past: pastView, pin: pinView, setup: setupView, edit: editView, restore: restoreView }[screen] || sellView;
  app.innerHTML = v();
}

// ---------- toast ----------
function toast(msg, undoKey, warn) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = `<div class="tst${warn ? ' warn' : ''}" role="status"><span>${esc(msg)}</span>${undoKey ? `<button class="undo" data-a="undo" data-v="${esc(undoKey)}">Undo</button>` : ''}</div>`;
  toastTimer = setTimeout(() => { toastEl.innerHTML = ''; }, undoKey ? 10000 : 4000);
}

// ---------- actions ----------
function sell(id) {
  const now = Date.now();
  if (lastTap.id === id && now - lastTap.t < 350) return;
  lastTap = { id, t: now };
  const i = find(id); if (!i) return;
  if (!i.price) { toast(i.name + ' has no price yet. Open Setup, or ask ' + HELPER + '.', null, true); return; }
  const e = ensureEvent();
  const s = { id: uid(), t: now, day: dayKey(), ev: e.id, item: i.id, name: i.name, cat: i.cat, qty: 1, amt: i.price, pay };
  S.sales.push(s);
  i.have = Math.max(0, i.have - 1);
  const paidWith = pay; pay = 'cash';
  persist(); render();
  const el = document.getElementById('t-' + id); if (el) el.classList.add('hit');
  try { if (navigator.vibrate) navigator.vibrate(30); } catch (x) {}
  toast('✓ Sold 1 ' + i.name + '  ' + money(i.price) + (paidWith !== 'cash' ? ' (' + PAYS[paidWith] + ')' : ''), s.id);
}
function removeSales(key, msg) {
  const isGroup = key.startsWith('g:');
  const gone = S.sales.filter(x => isGroup ? x.deal === key.slice(2) : x.id === key);
  if (!gone.length) return;
  S.sales = S.sales.filter(x => !gone.includes(x));
  for (const s of gone) { const i = find(s.item); if (i) i.have += s.qty; }
  persist(); render();
  toast(msg + ' Items put back.');
}
function recordDeal() {
  const lines = dealLines(); if (!lines.length) return;
  const reg = lines.reduce((a, l) => a + l.q * l.i.price, 0);
  const raw = $('#d-amt').value.trim();
  const paid = raw ? cents(raw) : reg;
  if (!paid && !reg) { toast('Type what they paid first.', null, true); $('#d-amt').focus(); return; }
  const e = ensureEvent();
  const gid = uid(), t = Date.now(), day = dayKey(); let left = paid;
  const totalQ = lines.reduce((a, x) => a + x.q, 0);
  lines.forEach((l, n) => {
    const share = n === lines.length - 1 ? left : Math.round(reg ? paid * (l.q * l.i.price) / reg : paid * l.q / totalQ);
    left -= share;
    S.sales.push({ id: uid(), t, day, ev: e.id, item: l.i.id, name: l.i.name, cat: l.i.cat, qty: l.q, amt: share, pay, deal: gid });
    l.i.have = Math.max(0, l.i.have - l.q);
  });
  basket = {}; pay = 'cash'; persist(); go('sell');
  toast('✓ Deal: ' + totalQ + ' items for ' + money(paid), 'g:' + gid);
}

function pinDigit(v) {
  if (v === 'del') { pinBuf = pinBuf.slice(0, -1); pinMsg = ''; render(); return; }
  if (pinBuf.length >= 4) return;
  pinBuf += v; pinMsg = '';
  if (pinBuf.length < 4) { render(); return; }
  if (pinMode === 'new') { S.pin = pinBuf; persist(); pinBuf = ''; pinOK = true; go('setup'); toast('New PIN saved: ' + S.pin); return; }
  if (pinBuf === S.pin) { pinBuf = ''; pinOK = true; go('setup'); return; }
  pinBuf = ''; pinMsg = 'Wrong PIN. Try again.'; render();
  const d = document.getElementById('dots'); if (d) d.classList.add('shake');
}

function saveItem() {
  const nameEl = $('#f-name'); const name = nameEl.value.trim();
  if (!name) { nameEl.classList.add('bad'); nameEl.focus(); return; }
  const cat = $('#f-newcat').value.trim() || $('#f-cat').value || 'Other';
  if (!S.cats.includes(cat)) S.cats.push(cat);
  const price = cents($('#f-price').value);
  const have = Math.max(0, parseInt($('#f-have').value, 10) || 0);
  if (editId === 'new') S.items.push({ id: uid(), name, cat, price, have });
  else { const i = find(editId); if (!i) return; Object.assign(i, { name, cat, price, have }); }
  persist(); editId = null; go('setup'); toast('Saved ✓');
}

// ---------- backup and sharing ----------
const csvCell = v => { const t = String(v == null ? '' : v); const risky = /^[=+\-@]/.test(t); return risky || /[",\n]/.test(t) ? '"' + (risky ? "'" : '') + t.replace(/"/g, '""') + '"' : t; };
const csv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
function salesCSV() {
  const rows = [['Date', 'Time', 'Event', 'Item', 'Category', 'Qty', 'Amount', 'Paid with', 'Deal']];
  for (const s of S.sales) { const e = evById(s.ev); rows.push([s.day, timeOf(s.t), e ? e.name : '', s.name, s.cat, s.qty, (s.amt / 100).toFixed(2), PAYS[s.pay] || 'Cash', s.deal ? 'Yes' : '']); }
  return csv(rows);
}
function stockCSV() {
  const rows = [['Category', 'Item', 'Price', 'Have', 'Sold all time', 'Earned all time']];
  for (const i of S.items) { const sl = S.sales.filter(x => x.item === i.id); rows.push([i.cat, i.name, (i.price / 100).toFixed(2), i.have, sum(sl, 'qty'), (sum(sl, 'amt') / 100).toFixed(2)]); }
  return csv(rows);
}
async function shareOut(opts, okMsg) {
  try { if (navigator.share && (!opts.files || (navigator.canShare && navigator.canShare(opts)))) { await navigator.share(opts); toast(okMsg); return true; } }
  catch (e) { if (e && e.name === 'AbortError') return false; }
  return null;
}
async function backup() {
  const data = JSON.stringify({ app: 'booth-sales', v: 3, exported: Date.now(), state: S });
  const name = 'booth-backup-' + dayKey() + '.json';
  const e = curEvent();
  const text = 'Booth backup ' + dayName(dayKey()) + ': ' + (e ? e.name + ' ' + money(evTotal(e.id)) + ', ' : '') + 'all time ' + money(sum(S.sales, 'amt')) + '.';
  let files = null;
  try {
    files = [new File([data], name, { type: 'application/json' }),
      new File([salesCSV()], 'booth-sales-' + dayKey() + '.csv', { type: 'text/csv' }),
      new File([stockCSV()], 'booth-inventory-' + dayKey() + '.csv', { type: 'text/csv' })];
  } catch (x) {}
  let r = files ? await shareOut({ files, title: name, text }, 'Backup sent ✓') : null;
  if (r === null && files) r = await shareOut({ files: [files[0]], title: name, text }, 'Backup sent ✓');
  if (r === false) return;
  if (r === null) {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000); toast('Backup file saved ✓');
  }
  S.lastBackup = Date.now(); persist(); if (screen === 'sell') render();
}
async function shareEvent() {
  const e = evById(viewEv); if (!e) return;
  const text = evText(e);
  const r = await shareOut({ text }, 'Shared ✓');
  if (r === null) { try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into Notes.'); } catch (x) { toast('Sharing is blocked on this device.', null, true); } }
}

fileIn.addEventListener('change', () => {
  const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try { const b = JSON.parse(String(r.result)); if (!b || b.app !== 'booth-sales' || !valid(b.state)) throw new Error('bad'); pending = b; go('restore'); }
    catch (e) { toast('That file is not a Booth Sales backup.', null, true); }
  };
  r.readAsText(f);
});

const act = {
  skip: () => { try { sessionStorage.setItem('booth-skip', '1'); } catch (e) {} go('sell'); },
  go: v => go(v),
  sell: v => sell(v),
  pay: v => { pay = PAYS[v] ? v : 'cash'; document.querySelectorAll('.payrow button').forEach(b => b.classList.toggle('on', b.dataset.v === pay)); },
  undo: v => { clearTimeout(toastTimer); toastEl.innerHTML = ''; removeSales(v, 'Undone.'); },
  unsell: v => removeSales(v, 'Removed.'),
  events: () => go('events'),
  newev: () => { const n = $('#e-name').value.trim(); if (!n) { $('#e-name').classList.add('bad'); $('#e-name').focus(); return; } startEvent(n); persist(); go('sell'); toast('Now selling at ' + n); },
  pickev: v => { const e = evById(v); if (!e) return; e.used = dayKey(); S.cur = e.id; persist(); go('sell'); toast('Back at ' + e.name); },
  report: () => { viewEv = null; catScope = 'ev'; fromPast = false; go('report'); },
  viewev: v => { viewEv = v; catScope = 'ev'; fromPast = screen === 'past'; go('report'); },
  past: () => go('past'),
  endev: () => { const e = curEvent(); if (!e) return; S.cur = null; persist(); go('sell'); toast(e.name + ' ended. It is saved in Past events.'); },
  scope: v => { catScope = v === 'all' ? 'all' : 'ev'; const y = scrollY; render(); scrollTo(0, y); },
  sharetext: () => { shareEvent(); },
  deal: () => { if (screen !== 'dealpay') basket = {}; go('deal'); },
  dcancel: () => { basket = {}; pay = 'cash'; go('sell'); },
  dpick: v => { const i = find(v); if (!i) return; if (!i.price) { toast(i.name + ' has no price yet.', null, true); return; } basket[v] = (basket[v] || 0) + 1; const y = scrollY; render(); scrollTo(0, y); },
  dnext: () => { if (dealLines().length) go('dealpay'); },
  dunpick: v => { if (basket[v] > 1) basket[v]--; else delete basket[v]; if (!dealLines().length) go('deal'); else render(); },
  damt: v => { $('#d-amt').value = (Number(v) / 100).toFixed(2); },
  drecord: () => recordDeal(),
  setup: () => { if (!S.pin) { pinOK = true; go('setup'); } else { pinMode = 'enter'; pinBuf = ''; pinMsg = ''; go('pin'); } },
  pd: v => pinDigit(v),
  newpin: () => { pinMode = 'new'; pinBuf = ''; pinMsg = ''; go('pin'); },
  edit: v => { editId = v; go('edit'); },
  newitem: () => { addCat = null; editId = 'new'; go('edit'); },
  addto: v => { addCat = cats()[Number(v)] || null; editId = 'new'; go('edit'); },
  step: v => { const f = $('#f-have'); f.value = Math.max(0, (parseInt(f.value, 10) || 0) + Number(v)); },
  inc: v => { const [id, n] = v.split('|'); const i = find(id); if (!i) return; i.have = Math.max(0, i.have + Number(n)); persist(); const el = document.getElementById('c-' + id); if (el) el.textContent = i.have; },
  catprice: v => {
    const c = cats()[Number(v)]; const inp = document.getElementById('cp-' + v); if (!c || !inp) return;
    const p = cents(inp.value); if (!p) { inp.focus(); return; }
    S.items.forEach(i => { if (i.cat === c) i.price = p; }); persist(); render(); toast('All ' + c + ' are now ' + money(p));
  },
  togpay: () => { S.askPay = !S.askPay; persist(); render(); $('details.more').open = true; },
  togdeal: () => { S.showDeal = !S.showDeal; persist(); render(); $('details.more').open = true; },
  saveitem: () => saveItem(),
  delitem: () => { S.items = S.items.filter(x => x.id !== editId); editId = null; persist(); go('setup'); toast('Item deleted'); },
  backup: () => { backup(); },
  restore: () => fileIn.click(),
  dorestore: () => { S = migrate(pending.state); pending = null; persist(); pinOK = true; go('setup'); toast('Backup restored ✓'); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  if (b.dataset.confirm && !b.dataset.armed) {
    const old = b.textContent; b.dataset.armed = '1'; b.textContent = b.dataset.confirm;
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = old; } }, 3000);
    return;
  }
  const f = act[b.dataset.a]; if (f) f(b.dataset.v);
});

// Event details on the Totals screen save as she types.
document.addEventListener('input', e => {
  const el = e.target; const f = el.dataset && el.dataset.f; if (!f) return;
  const ev = evById(viewEv); if (!ev) return;
  if (f === 'cash0' || f === 'cost') ev[f] = cents(el.value);
  else if (f === 'name') { const n = el.value.trim(); if (n) ev.name = n.slice(0, 80); }
  else ev[f] = el.value.slice(0, 2000);
  persist(); updateEvCalc();
});
// Prices and tax in Setup save when she taps away.
document.addEventListener('change', e => {
  const el = e.target;
  if (el.classList && el.classList.contains('price-in')) {
    const i = find(el.dataset.id); if (!i) return;
    i.price = cents(el.value); el.value = dollarsIn(i.price); persist(); toast(i.name + ' is now ' + money(i.price));
  } else if (el.id === 's-tax') {
    const n = Math.max(0, Math.min(30, parseFloat(el.value) || 0)); S.tax = Math.round(n * 1000) / 1000; el.value = S.tax || ''; persist(); toast(S.tax ? 'Sales tax set to ' + S.tax + '%' : 'Sales tax turned off');
  }
});

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'e-name') act.newev(); });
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
