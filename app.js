'use strict';
// Kategorien: hier ändern, wenn ihr andere wollt.
const CATS = ['Einkaufen', 'Tanken'], OTHER = 'Sonstiges';   // unter Sonstiges tippt man selbst etwas ein
const FILE = '/contents/ausgaben.json';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('kosten.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('kosten.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('kosten.' + k); }
};
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const euro = c => (c / 100).toLocaleString('de-DE', {style: 'currency', currency: 'EUR'});
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const monthName = m => new Date(m + '-15T12:00').toLocaleDateString('de-DE', {month: 'long', year: 'numeric'});
const shift = (m, n) => { const d = new Date(m + '-15T12:00'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const sum = a => a.reduce((s, e) => s + e.cents, 0);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

let auth = store.get('auth', null);
let month = today().slice(0, 7), filter = null, editing = null, problem = '';

// ---------- Daten ----------
function apply(entries, ops) {
  const map = new Map(entries.map(e => [e.id, e]));
  for (const o of ops) o.del ? map.delete(o.del) : map.set(o.put.id, o.put);
  return [...map.values()];
}
const entries = () => apply(store.get('data', []), store.get('ops', []));
function change(op) {
  store.set('ops', [...store.get('ops', []), {op: uid(), ...op}]);
  render(); sync();
}

let busy = false, again = false;
async function sync() {
  if (!auth) return;
  if (busy) { again = true; return; }
  busy = true;
  try { await exchange(); problem = ''; }
  catch (e) {
    problem = e.message === 'zugang' ? 'Zugang abgelaufen – bitte neu anmelden'
      : 'offline';
    if (e.message === 'zugang') { auth = null; store.del('auth'); start(problem); }
  }
  busy = false;
  render();
  if (again) { again = false; sync(); }
}
async function exchange() {
  for (let i = 0; i < 6; i++) {
    const r = await gh(auth, FILE);
    if (r.status === 401) throw Error('zugang');
    if (!r.ok) throw Error('laden ' + r.status);          // nie über eine fehlende Datei schreiben
    const f = await r.json();
    const server = JSON.parse(new TextDecoder().decode(unb64(f.content))).ausgaben;
    if (!Array.isArray(server)) throw Error('format');
    const ops = store.get('ops', []);
    if (!ops.length) { store.set('data', server); return; }
    const merged = apply(server, ops);
    const body = new TextEncoder().encode(JSON.stringify({ausgaben: merged}, null, 1));
    const w = await gh(auth, FILE, {method: 'PUT', body: JSON.stringify({message: 'Ausgaben aktualisiert', content: b64(body), sha: f.sha})});
    if (w.ok) {
      const done = new Set(ops.map(o => o.op));
      store.set('data', merged);
      store.set('ops', store.get('ops', []).filter(o => !done.has(o.op)));
      return;
    }
    if (w.status !== 409 && w.status !== 422) throw Error('speichern ' + w.status);
    await new Promise(ok => setTimeout(ok, 200 + Math.random() * 500));   // gleichzeitig gespeichert: neu laden, nochmal
  }
  throw Error('konflikt');
}

// ---------- Anzeige ----------
function render() {
  if (!auth) return;
  const all = entries(), now = today().slice(0, 7);
  const cur = all.filter(e => e.date.startsWith(month));
  $('month').textContent = monthName(month);
  $('next').disabled = month >= now;
  $('total').textContent = euro(sum(cur));
  const open = store.get('ops', []).length;
  $('status').textContent = problem === 'offline'
    ? open ? `Offline – ${open === 1 ? '1 Änderung' : open + ' Änderungen'} auf dem Handy gesichert` : 'Offline – letzter Stand'
    : problem || (open ? 'Wird gespeichert …' : cur.length ? '' : 'Noch keine Ausgaben');
  $('copy').hidden = !cur.length;

  const by = {};
  for (const e of cur) by[e.cat] = (by[e.cat] || 0) + e.cents;
  if (filter && !by[filter]) filter = null;
  $('cats').replaceChildren(...Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, v]) => {
    const b = el('button', 'row cat'), bar = el('i');
    bar.style.width = v / sum(cur) * 100 + '%';
    b.setAttribute('aria-pressed', filter === c);
    b.append(bar, el('span', 'name', c), el('span', 'sum', euro(v)));
    b.onclick = () => { filter = filter === c ? null : c; render(); };
    return b;
  }));

  const shown = cur.filter(e => !filter || e.cat === filter).sort((a, b) => b.date.localeCompare(a.date) || b.t - a.t);
  $('list').replaceChildren(...(shown.length ? [el('h2', '', filter || 'Einträge')] : []), ...shown.map(e => {
    const b = el('button', 'row');
    b.append(el('span', 'day', e.date.slice(8) + '.' + e.date.slice(5, 7) + '.'), el('span', 'name', e.cat), el('span', 'sum', euro(e.cents)));
    b.onclick = () => openSheet(e);
    return b;
  }));

  const ms = {};
  for (const e of all) { const m = e.date.slice(0, 7); ms[m] = (ms[m] || 0) + e.cents; }
  const others = Object.keys(ms).filter(m => m !== month).sort().reverse();
  $('months').replaceChildren(...(others.length ? [el('h2', '', 'Andere Monate')] : []), ...others.map(m => {
    const b = el('button', 'row');
    b.append(el('span', 'name', monthName(m)), el('span', 'sum', euro(ms[m])));
    b.onclick = () => go(m);
    return b;
  }));
}
function go(m) { month = m; filter = null; render(); scrollTo(0, 0); }

// ---------- Eintragen ----------
function parse(s) {
  s = s.replace(/[\s€]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(s)) return 0;
  const c = Math.round(parseFloat(s) * 100);
  return c <= 10000000 ? c : 0;
}
function openSheet(e) {
  editing = e || null;
  $('sheetTitle').textContent = e ? 'Ausgabe ändern' : 'Neue Ausgabe';
  $('amount').value = e ? (e.cents / 100).toFixed(2).replace('.', ',') : '';
  $('date').max = today();
  $('date').value = e ? e.date : today();
  $('del').hidden = !e;
  $('sheetMsg').textContent = '';
  const own = !!e && !CATS.includes(e.cat);
  $('pick').replaceChildren(...[...CATS, OTHER].map(c => {
    const b = el('button', '', c);
    b.setAttribute('aria-pressed', !!e && (c === OTHER ? own : e.cat === c));
    b.onclick = c === OTHER ? () => { b.setAttribute('aria-pressed', true); $('own').hidden = false; $('ownName').focus(); } : () => save(c);
    return b;
  }));
  $('own').hidden = !own;
  $('ownName').value = own && e.cat !== OTHER ? e.cat : '';
  $('sheet').showModal();
  $('amount').focus();
}
// Gleiche Schreibweise wie beim letzten Mal, damit „friseur“ und „Friseur“ zusammenzählen
function ownCat(s) {
  s = s.trim().replace(/\s+/g, ' ') || OTHER;
  return [...CATS, OTHER, ...entries().map(e => e.cat)].find(c => c.toLowerCase() === s.toLowerCase()) || s;
}
function save(cat) {
  const cents = parse($('amount').value), date = $('date').value;
  if (!cents) { $('sheetMsg').textContent = 'Bitte erst einen Betrag eingeben, z. B. 12,50'; $('amount').focus(); return; }
  if (!date || date > today()) { $('sheetMsg').textContent = 'Bitte ein Datum bis heute wählen'; return; }
  const old = editing, e = {id: old ? old.id : uid(), cents, cat, date, t: old ? old.t : Date.now()};
  $('sheet').close();
  month = date.slice(0, 7);
  change({put: e});
  toast(`${euro(cents)} · ${cat}`, () => change(old ? {put: old} : {del: e.id}));
}
let timer;
function toast(text, undo) {
  $('toast').firstElementChild.textContent = text;
  $('toast').lastElementChild.hidden = !undo;
  $('toast').lastElementChild.onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

// ---------- Anmelden ----------
function start(msg) {
  $('login').hidden = !!auth;
  $('app').hidden = !auth;
  if (msg) $('loginMsg').textContent = msg;
  if (auth) { render(); sync(); }
}
$('loginForm').onsubmit = async ev => {
  ev.preventDefault();
  const b = $('loginBtn');
  b.disabled = true; b.textContent = 'Einen Moment …'; $('loginMsg').textContent = '';
  try {
    const r = await fetch('access.json', {cache: 'no-store'}).catch(() => { throw Error('Keine Verbindung'); });
    if (!r.ok) throw Error('Die App ist noch nicht eingerichtet');
    const box = await r.json();
    auth = await unlock(box, $('pw').value).catch(() => { throw Error('Passwort stimmt nicht'); });
    store.set('auth', auth);
    navigator.storage?.persist?.();
    $('pw').value = '';
    start();
  } catch (e) { $('loginMsg').textContent = e.message; }
  b.disabled = false; b.textContent = 'Anmelden';
};

$('prev').onclick = () => go(shift(month, -1));
$('next').onclick = () => go(shift(month, 1));
$('add').onclick = () => openSheet();
$('own').onsubmit = ev => { ev.preventDefault(); save(ownCat($('ownName').value)); };
$('close').onclick = () => $('sheet').close();
$('del').onclick = () => { const e = editing; $('sheet').close(); change({del: e.id}); toast('Gelöscht', () => change({put: e})); };
addEventListener('online', sync);
// Beim Öffnen und Zurückkehren immer der aktuelle Monat
function wake() {
  if (document.hidden || !auth) return;
  if (!$('sheet').open) { month = today().slice(0, 7); filter = null; scrollTo(0, 0); }
  render(); sync();
}
document.addEventListener('visibilitychange', wake);
addEventListener('pageshow', e => { if (e.persisted) wake(); });
let lastDay = today();
setInterval(() => {
  if (today() !== lastDay) { lastDay = today(); wake(); }        // Mitternacht bei offener App
  else if (store.get('ops', []).length) sync();                  // Offline-Einträge nachschicken
}, 20000);

// Aktueller Monat als Tabelle: Datum, Kategorie, Betrag
$('copy').onclick = async () => {
  const rows = entries().filter(e => e.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date) || a.t - b.t);
  const text = rows.map(e => [e.date.split('-').reverse().join('.'), /^[=+\-@]/.test(e.cat) ? "'" + e.cat : e.cat, (e.cents / 100).toFixed(2).replace('.', ',')].join('\t')).join('\n');
  try { await navigator.clipboard.writeText(text); toast(`${rows.length} ${rows.length === 1 ? 'Eintrag' : 'Einträge'} kopiert`); }
  catch { toast('Kopieren hat nicht geklappt'); }
};

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !$('sheet').open && !$('pw').value) location.reload(); });   // neue Version sofort zeigen
}
start();
