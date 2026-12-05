(() => {
'use strict';

const API = String((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').replace(/\/$/, '');
const NOEL = document.createElement('div');
const $ = (s, r = document) => r.querySelector(s) || NOEL;   // olmayan oge ozelliklerinde hata vermesin
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const DAY_NAMES = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const KIND_LABEL = { switch: 'Röle / Priz', sensor: 'Sensör', switch_sensor: 'Röle + Sensör' };
const hasSwitch = (k) => k === 'switch' || k === 'switch_sensor';
const hasSensor = (k) => k === 'sensor' || k === 'switch_sensor';

let token = '';
try { token = localStorage.getItem('token') || ''; } catch { /* depolama kapali */ }
let me = null;
let state = null;
let currentView = 'home';
let pollTimer = null, histTimer = null, ncTimer = null;
let histHours = 24;
let histData = null;
let setupMode = false;

// kullanici hedef sicakligi degistirirken sunucudan gelen eski deger ezmesin
let localHedef = null, editUntil = 0, sendTimer = null;
let calPoints = [];

// cihazlar
let devices = [];
const devCards = new Map();
const devRows = new Map();
let detailKey = null, detailCtx = null;
let presets = [];
let kinds = [];

// ------------------------------------------------------------ yardimcilar
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

let toastTimer = null;
function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = '';
  t.append(el('span', 't-ic', isErr ? '!' : '✓'), el('span', 't-tx', msg));
  t.className = 'show' + (isErr ? ' err' : '');
  t.onclick = () => { t.className = ''; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, isErr ? 4200 : 2800);
}

async function api(path, method = 'GET', body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Sunucuya ulaşılamadı');
  }
  let data = null;
  try { data = await res.json(); } catch { /* bos govde */ }
  if (res.status === 401 && token && !path.startsWith('/api/auth')) {
    logout(true);
    throw new Error('Oturum süresi doldu');
  }
  if (!res.ok) throw new Error((data && data.error) || ('Hata ' + res.status));
  return data;
}

const fmt1 = (n) => (typeof n === 'number' ? n.toFixed(1) : '--.-');
function fmtAge(sec) {
  if (sec < 90) return sec + ' sn önce';
  if (sec < 5400) return Math.round(sec / 60) + ' dk önce';
  return Math.round(sec / 3600) + ' sa önce';
}
function fmtEvery(sec) { return sec < 120 ? sec + ' sn' : Math.round(sec / 60) + ' dk'; }
const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const isAdmin = () => !!(me && me.role === 'admin');

// ------------------------------------------------------------ giris / cikis
async function showLogin() {
  stopPolling();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#l-err').textContent = '';
  try {
    const s = await api('/api/auth/status');
    setupMode = !!s.needsSetup;
  } catch (e) {
    setupMode = false;
    $('#l-err').textContent = e.message + ' (' + (API || 'adres yok') + ')';
  }
  $('#login-sub').textContent = setupMode ? 'İlk kurulum: yönetici hesabını oluştur' : 'Hesabınla giriş yap';
  $('#l-btn').textContent = setupMode ? 'Hesap oluştur' : 'Giriş yap';
  $('#l-pass').autocomplete = setupMode ? 'new-password' : 'current-password';
}

function logout(silent) {
  token = '';
  try { localStorage.removeItem('token'); } catch { /* yoksay */ }
  me = null; state = null; devices = [];
  devCards.forEach((c) => c.root.remove());
  devCards.clear();
  showLogin();
  if (!silent) toast('Çıkış yapıldı');
}

async function onLogin(ev) {
  ev.preventDefault();
  const btn = $('#l-btn');
  btn.disabled = true;
  $('#l-err').textContent = '';
  try {
    const r = await api(setupMode ? '/api/auth/register' : '/api/auth/login', 'POST', {
      email: $('#l-email').value.trim(),
      password: $('#l-pass').value,
    });
    token = r.token;
    try { localStorage.setItem('token', token); } catch { /* yoksay */ }
    $('#l-pass').value = '';
    await startApp();
  } catch (e) {
    $('#l-err').textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

function goHash() {
  const h = location.hash.replace('#', '');
  if (me && ['home', 'dev', 'cam', 'prog', 'set'].includes(h)) { showView(h); history.replaceState(null, '', location.pathname + location.search); }
}
async function startApp() {
  const r = await api('/api/me');
  me = r.user;
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#acc-email').textContent = me.email;
  $('#acc-api').textContent = API;
  $('#users-card').hidden = !isAdmin();
  $('#sys-card').hidden = !isAdmin();
  $('#loader-card').hidden = !isAdmin();
  $('#log-card').hidden = !isAdmin();
  $('#srv-card').hidden = !isAdmin();
  $('#cmd-card').hidden = !isAdmin();
  if (isAdmin()) cmdInit();
  $('#st-log').hidden = !isAdmin();
  $('#dev-add-btn').hidden = !isAdmin();
  if (r.homes[0]) { $('#home-name').textContent = r.homes[0].name; $('#nav-home').textContent = r.homes[0].name; }
  showView('home');
  if (!wLayout) wInit();
  await poll();
  loadHistory();
  loadStats();
  loadAlertPrefs();
  pushRefresh();
  ncLoad();
  goHash();
  loadSchedules();
  if (isAdmin()) { loadUsers(); sysCheck(false, true); }
  startPolling();
}

// ------------------------------------------------------------ gorunumler
function showView(name) {
  currentView = name;
  document.body.dataset.view = name;
  $$('.view').forEach((v) => { v.hidden = v.id !== 'v-' + name; });
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
  if (name === 'home') { loadHistory(); loadStats(); }
  if (name === 'dev') { if (detailKey) closeDetail(); loadDevices(); }
  if (name === 'prog') { buildTargets(); loadSchedules(); }
  if (name === 'dev') ledGuideBuild();
  if (name === 'set') { fillSettings(true); if (isAdmin()) { loadUsers(); sysCheck(false, false); if ($('#v-set').dataset.tab === 'gunluk') logLoad(); if ($('#v-set').dataset.tab === 'sistem') srvLoad(); } }
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------ durum cekme
function startPolling() {
  stopPolling();
  pollTimer = setInterval(() => { if (!document.hidden) poll(); }, 3000);
  ncTimer = setInterval(() => { if (!document.hidden) ncLoad(); }, 60000);
  histTimer = setInterval(() => { if (!document.hidden && currentView === 'home') { loadHistory(); loadStats(); } }, 60000);
}
function stopPolling() {
  clearInterval(ncTimer); clearInterval(pollTimer); clearInterval(histTimer); }

async function poll() {
  try {
    state = await api('/api/state');
    render();
    if (currentView === 'dev') loadDevices();
    else if (currentView === 'home' && wHasDevs() && !wEditing) loadDevices(true);
    else if (isAdmin() && Date.now() - (poll.lastChk || 0) > 60000) { poll.lastChk = Date.now(); fwRefresh().then(newDevLoad); }   // sekme noktasi icin
    pollFail = 0;
  } catch (e) {
    const c = $('#conn');
    c.textContent = e.message;
    c.className = 'conn bad';
    if (++pollFail >= 2) renderAlerts([{ title: 'Sunucuya ulaşılamıyor', body: 'TX6 kapalı, Wi-Fi\'sız veya sunucu durmuş olabilir. Telefonun ev Wi-Fi\'ında olduğunu kontrol et; TX6 ışığı yanıyorsa birkaç dakika bekle.' }]);
  }
}
let pollFail = 0;

function setBadge(id, text, cls) {
  const b = $(id);
  b.textContent = text;
  b.className = 'badge' + (cls ? ' ' + cls : '');
}

function render() {
  if (!state) return;
  const s = state;
  $('#home-name').textContent = s.home.name;
  $('#nav-home').textContent = s.home.name;
  $('#nav-conn').textContent = s.mqtt ? 'Sunucu bağlı' : 'Sunucu–MQTT bağlantısı yok';
  $('#nav-conn').style.color = s.mqtt ? '' : 'var(--bad)';
  const c = $('#conn');
  c.textContent = s.mqtt ? '' : 'Sunucu–MQTT bağlantısı yok';
  c.className = 'conn' + (s.mqtt ? '' : ' bad');

  // "online" sunucuda hesaplanir: olcum araligina gore (pilli unite uyurken de dogru olur)
  const stale = !s.oda.online || s.oda.t === null;
  $('#temp').textContent = s.oda.t === null ? '--.-' : fmt1(s.oda.t);
  $('#temp').style.opacity = stale ? '0.45' : '1';
  $('#stale').textContent = s.oda.err ? 'Sensör hatası: ölçüm alınamıyor' : 'Veri güncel değil';
  $('#stale').hidden = !stale;
  $('#last-seen').textContent = s.oda.age === null ? ''
    : 'Son ölçüm ' + fmtAge(s.oda.age) + (s.oda.iv && s.oda.iv > 30 ? ' · ' + fmtEvery(s.oda.iv) + ' bir' : '');
  const bb = $('#b-batt');
  if (s.oda.bp !== null) {
    bb.hidden = false;
    bb.textContent = 'Pil %' + s.oda.bp + (s.oda.b !== null ? ' · ' + s.oda.b.toFixed(2) + ' V' : '');
    bb.className = 'badge ' + (s.oda.bp <= 15 ? 'bad' : s.oda.bp <= 30 ? 'hot' : 'ok');
  } else {
    bb.hidden = true;
  }
  $('#hum').textContent = s.oda.h !== null ? 'Nem %' + Math.round(s.oda.h) : (s.oda.sensor ? 'Sensör: ' + s.oda.sensor.toUpperCase() : '');

  setBadge('#b-oda', s.oda.online ? 'Oda ünitesi bağlı' : 'Oda ünitesi çevrimdışı', s.oda.online ? 'ok' : 'bad');
  if (!s.kombi.online) setBadge('#b-kombi', 'Kombi çevrimdışı', 'bad');
  else if (s.kombi.durum === 'ON') setBadge('#b-kombi', 'Kombi çalışıyor', 'hot');
  else setBadge('#b-kombi', 'Kombi duruyor', '');
  document.body.dataset.heat = !s.kombi.online ? 'off' : s.kombi.durum === 'ON' ? 'on' : 'idle';
  document.body.dataset.mode = s.away ? 'away' : s.ayar.mode;
  const hr = new Date().getHours();
  $('#greet').textContent = hr < 6 ? 'İyi geceler' : hr < 12 ? 'Günaydın' : hr < 18 ? 'İyi günler' : 'İyi akşamlar';

  if (Date.now() > editUntil) {
    localHedef = s.hedef;
    $('#hedef').textContent = fmt1(s.hedef);
  }
  $('#t-hum').textContent = s.oda.h !== null ? '%' + Math.round(s.oda.h) : '--';
  $('#t-mode').textContent = s.away ? 'Tatil' : s.ayar.mode === 'off' ? 'Kapalı' : 'Otomatik';
  if (s.oda.bp !== null) { $('#t4-k').textContent = 'Pil'; $('#t4-v').textContent = '%' + s.oda.bp; }
  else if (s.oda.t !== null) {
    const d = s.hedef - s.oda.t;
    $('#t4-k').textContent = d > 0.05 ? 'Hedefe' : d < -0.05 ? 'Hedefin üstü' : 'Fark';
    $('#t4-v').textContent = Math.abs(d) < 0.05 ? 'Hedefte' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1).replace('.', ',') + '°';
  }
  renderDial();
  wRenderSys();
  $$('#seg-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === s.ayar.mode));

  renderAway(s.away);
  const al = (s.alerts || []).slice();
  if (isAdmin() && s.zaman && Math.abs(s.zaman - Date.now()) > 5 * 60 * 1000) al.push({ title: 'Sunucu saati yanlış', body: 'TX6 saati telefonla ' + Math.round(Math.abs(s.zaman - Date.now()) / 60000) + ' dakika farklı. Program ve grafik saatleri şaşar; TX6 ayarlarından tarih ve saati otomatik yap.' });
  renderAlerts(al);
  $('#cal-raw').textContent = s.oda.raw !== null ? s.oda.raw.toFixed(2) + ' °C' : '--';
  $('#cal-cur').textContent = s.oda.t !== null ? s.oda.t.toFixed(2) + ' °C' : '--';
  fillSettings(false);
}

function fillSettings(force) {
  if (!state) return;
  const a = state.ayar;
  const set = (id, v) => { const e = $(id); if (force || document.activeElement !== e) e.value = v; };
  set('#set-sensor', a.sensor);
  set('#set-hist', a.hist);
  set('#set-iv', a.iv);
  set('#cal-offset', a.offset);
  set('#cal-gain', a.gain);
}

// ------------------------------------------------------------ kadran (hedef sıcaklık halkası)
const DIAL = { cx: 150, cy: 150, r: 118, a0: 135, sweep: 270, min: 5, max: 35 };
function dPt(a) { const t = (a * Math.PI) / 180; return [DIAL.cx + DIAL.r * Math.cos(t), DIAL.cy + DIAL.r * Math.sin(t)]; }
function dAng(v) { return DIAL.a0 + (DIAL.sweep * (clamp(v, DIAL.min, DIAL.max) - DIAL.min)) / (DIAL.max - DIAL.min); }
function dArc(a1, a2) {
  const [x1, y1] = dPt(a1), [x2, y2] = dPt(a2);
  return 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'A' + DIAL.r + ' ' + DIAL.r + ' 0 ' + (a2 - a1 > 180 ? 1 : 0) + ' 1 ' + x2.toFixed(1) + ' ' + y2.toFixed(1);
}
function renderDial() {
  const svg = $('#dial');
  if (!svg || !state) return;
  const tgt = localHedef !== null ? localHedef : state.hedef;
  const cur = state.oda.t;
  $('#d-track').setAttribute('d', dArc(DIAL.a0, DIAL.a0 + DIAL.sweep));
  const at = dAng(tgt);
  const [kx, ky] = dPt(at);
  ['#d-knob', '#d-halo'].forEach((id) => { $(id).setAttribute('cx', kx.toFixed(1)); $(id).setAttribute('cy', ky.toFixed(1)); });
  const gap = $('#d-gap'), dot = $('#d-cur');
  if (cur === null || cur === undefined) { gap.setAttribute('d', ''); dot.setAttribute('cx', -20); dot.setAttribute('cy', -20); }
  else {
    const ac = dAng(cur);
    const lo = Math.min(ac, at), hi = Math.max(ac, at);
    gap.setAttribute('d', hi - lo > 1 ? dArc(lo, hi) : '');
    gap.setAttribute('class', 'd-gap' + (cur > tgt ? ' down' : ''));
    const [cx, cy] = dPt(ac);
    dot.setAttribute('cx', cx.toFixed(1)); dot.setAttribute('cy', cy.toFixed(1));
  }
  svg.setAttribute('aria-valuenow', String(tgt));
  svg.setAttribute('aria-valuetext', fmt1(tgt) + ' derece');
}
function setHedefAbs(v) {
  const base = localHedef === null ? (state ? state.hedef : 21) : localHedef;
  adjustHedef(clamp(v, DIAL.min, DIAL.max) - base);
}
function dialFromPointer(e) {
  const box = $('#dial').getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * 300 - DIAL.cx;
  const y = ((e.clientY - box.top) / box.height) * 252 - DIAL.cy;
  let deg = (Math.atan2(y, x) * 180) / Math.PI;
  deg = (deg - DIAL.a0 + 720) % 360;
  if (deg > DIAL.sweep) deg = deg > DIAL.sweep + (360 - DIAL.sweep) / 2 ? 0 : DIAL.sweep;
  setHedefAbs(Math.round((DIAL.min + (deg / DIAL.sweep) * (DIAL.max - DIAL.min)) * 2) / 2);
}
function initDial() {
  const svg = $('#dial');
  if (!svg) return;
  let drag = false;
  svg.addEventListener('pointerdown', (e) => {
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 300 - DIAL.cx, y = ((e.clientY - box.top) / box.height) * 252 - DIAL.cy;
    const dist = Math.hypot(x, y);
    if (dist < 78 || dist > 150) return;       // yalnızca halka üzerinde
    drag = true; svg.setPointerCapture(e.pointerId); svg.focus(); dialFromPointer(e);
  });
  svg.addEventListener('pointermove', (e) => { if (drag) dialFromPointer(e); });
  const end = () => { drag = false; };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.5 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.5 : 0;
    if (d) { e.preventDefault(); adjustHedef(d); }
  });
}

// ------------------------------------------------------------ hedef ve mod
function adjustHedef(d) {
  const base = localHedef === null ? (state ? state.hedef : 21) : localHedef;
  localHedef = clamp(round1(base + d), 5, 35);
  $('#hedef').textContent = fmt1(localHedef);
  renderDial();
  editUntil = Date.now() + 4000;
  clearTimeout(sendTimer);
  sendTimer = setTimeout(async () => {
    try {
      const r = await api('/api/hedef', 'POST', { value: localHedef });
      if (state) state.hedef = r.hedef;
      editUntil = Date.now() + 1500;
    } catch (e) { toast(e.message, true); editUntil = 0; }
  }, 700);
}

async function setMode(mode) {
  try {
    const r = await api('/api/ayar', 'POST', { mode });
    if (state) state.ayar = r.ayar;
    render();
    toast(mode === 'auto' ? 'Otomatik mod' : 'Termostat kapatıldı');
  } catch (e) { toast(e.message, true); }
}

// ------------------------------------------------------------ uyarilar ve bildirimler
// bildirim merkezi: etkin uyarilar (state.alerts) + sunucudaki gecmis (/api/bildirimler)
let ncAlerts = [], ncItems = [], ncTab = 'etkin';
const LVL_RANK = { kritik: 0, uyari: 1, bilgi: 2 };
const ncSeen = () => { try { return Number(localStorage.getItem('ev.nc.seen')) || 0; } catch { return 0; } };
const ncMarkSeen = () => { try { localStorage.setItem('ev.nc.seen', String(Date.now())); } catch { /* yok say */ } };
function relTime(ts) {
  if (!ts) return '';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return 'az önce';
  if (sec < 3600) return Math.round(sec / 60) + ' dk önce';
  const d = new Date(ts), n = new Date();
  const hm = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === n.toDateString()) return hm;
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'dün ' + hm;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) + ' ' + hm;
}
function ncBell() {
  const b = $('#nc-btn'), nb = $('#nc-nb');
  const n = ncAlerts.length, unread = ncItems.filter((x) => x.ts > ncSeen()).length;
  nb.hidden = !(n || unread);
  nb.textContent = n ? String(n) : '';
  nb.classList.toggle('dot', !n && unread > 0);
  b.classList.toggle('has-crit', ncAlerts.some((a) => a.lvl === 'kritik'));
  b.setAttribute('aria-label', n ? n + ' etkin uyarı' : 'Bildirimler');
}
function renderAlerts(list) {
  list = list.slice().sort((x, y) => (LVL_RANK[x.lvl || 'uyari'] - LVL_RANK[y.lvl || 'uyari']));
  ncAlerts = list;
  ncBell();
  if (!$('#nc').hidden) ncRender();
  const b = $('#alert-banner');
  b.hidden = list.length === 0;
  b.textContent = '';
  if (!list.length) return;
  const one = list.length === 1;
  b.dataset.lvl = list[0].lvl === 'kritik' ? 'kritik' : 'uyari';
  const head = el('button', 'al-head');
  head.type = 'button';
  const mid = el('span', 'al-mid');
  mid.append(el('span', 'al-sum', one ? list[0].title : list.length + ' etkin uyarı'),
    el('span', 'al-sub', one ? list[0].body : list.map((a) => a.title).join(' · ')));
  head.append(el('span', 'al-ic', '!'), mid, el('span', 'al-chev', '›'));
  head.onclick = () => ncOpen('etkin');
  b.append(head);
}
async function ncLoad() {
  try { ncItems = (await api('/api/bildirimler')).items || []; } catch { return; }
  ncBell();
  if (!$('#nc').hidden) ncRender();
}
function ncRow(x, active) {
  const lvl = x.kind === 'off' ? 'bilgi' : (x.lvl || 'uyari');
  const r = el(active ? 'button' : 'div', 'nc-row');
  if (active) r.type = 'button';
  r.dataset.lvl = lvl;
  const mid = el('span', 'nc-mid');
  mid.append(el('span', 'nc-t', x.title), el('span', 'nc-b', x.body || ''));
  const ts = active ? x.at : x.ts;
  r.append(el('span', 'nc-ic', lvl === 'bilgi' ? '✓' : '!'), mid, el('span', 'nc-tm', relTime(ts)));
  if (!active && x.ts > ncSeenAtOpen) r.classList.add('new');
  if (active) r.onclick = () => ncGo(x.go);
  return r;
}
let ncSeenAtOpen = 0;
function ncRender() {
  const box = $('#nc-list');
  box.textContent = '';
  $$('#nc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === ncTab));
  $('#nc-clear').hidden = !(ncTab === 'gecmis' && isAdmin() && ncItems.length);
  const rows = ncTab === 'etkin' ? ncAlerts : ncItems;
  if (!rows.length) {
    const e = el('div', 'nc-empty');
    e.append(el('div', 'nc-ok', ncTab === 'etkin' ? '✓' : '–'),
      el('b', '', ncTab === 'etkin' ? 'Her şey yolunda' : 'Henüz bildirim yok'),
      el('span', '', ncTab === 'etkin' ? 'Etkin uyarı yok. Cihazlar ve sunucu normal çalışıyor.' : 'Bir uyarı oluştuğunda ve düzeldiğinde burada listelenir.'));
    box.append(e);
    return;
  }
  rows.forEach((x) => box.append(ncRow(x, ncTab === 'etkin')));
}
function ncOpen(tab) {
  ncTab = tab || (ncAlerts.length ? 'etkin' : ncTab);
  ncSeenAtOpen = ncSeen();
  $('#nc').hidden = false;
  ncRender();
  ncLoad().then(() => { ncMarkSeen(); ncBell(); });
}
function ncClose() { $('#nc').hidden = true; ncMarkSeen(); ncBell(); }
function ncGo(view) {
  ncClose();
  if (!view) return;
  showView(view);
  if (view === 'set') { const sb = document.querySelector('#set-tabs [data-st="sistem"]'); if (sb) sb.click(); }
}

const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function pushSub() {
  const reg = await navigator.serviceWorker.ready;
  return { reg, sub: await reg.pushManager.getSubscription() };
}
function pushUi(kind, t, d) {
  $('#push-state').className = 'push-state ' + kind;
  $('#ps-t').textContent = t; $('#ps-d').textContent = d;
}
async function pushRefresh() {
  const tg = $('#push-toggle'), ts = $('#push-test');
  if (!pushSupported()) {
    pushUi('', 'Bu tarayıcıda anlık bildirim yok', 'iPhone’da önce uygulamayı ana ekrana ekle. Uyarılar yine uygulamada görünür.');
    tg.hidden = true; ts.hidden = true;
    return;
  }
  if (Notification.permission === 'denied') {
    pushUi('bad', 'Bildirim izni engellenmiş', 'Tarayıcının site ayarlarından bildirimlere izin ver.');
    tg.hidden = true; ts.hidden = true;
    return;
  }
  try {
    const { sub } = await pushSub();
    tg.hidden = false;
    tg.textContent = sub ? 'Bu cihazda kapat' : 'Bu cihazda aç';
    ts.hidden = !sub;
    if (sub) pushUi('on', 'Bu cihazda bildirimler açık', 'Uygulama kapalıyken de uyarılar anında gelir.');
    else pushUi('', 'Bu cihazda bildirimler kapalı', 'Açarsan donma, bağlantı kopması gibi durumlarda haber alırsın.');
  } catch (e) { pushUi('bad', 'Bildirim durumu okunamadı', ''); }
}
async function pushToggle() {
  try {
    const { reg, sub } = await pushSub();
    if (sub) {
      await api('/api/push/subscribe', 'DELETE', { endpoint: sub.endpoint });
      await sub.unsubscribe();
      toast('Bildirimler kapatıldı');
    } else {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Bildirim izni verilmedi', true); return pushRefresh(); }
      const k = await api('/api/push/key');
      const ns = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(k.key) });
      await api('/api/push/subscribe', 'POST', { subscription: ns.toJSON() });
      toast('Bildirimler açıldı');
    }
  } catch (e) { toast(e.message || 'Bildirim açılamadı', true); }
  pushRefresh();
}
async function pushTest() {
  try {
    const r = await api('/api/push/test', 'POST', {});
    toast(r.sent > 0 ? 'Test bildirimi gönderildi' : 'Gönderilemedi', r.sent === 0);
  } catch (e) { toast(e.message, true); }
}
async function loadAlertPrefs() {
  try {
    const r = await api('/api/alerts');
    const box = $('#alert-prefs');
    box.textContent = '';
    const groups = [];
    r.defs.filter((d) => d.key !== 'sistem' || isAdmin()).forEach((d) => {
      let g = groups.find((x) => x.n === (d.grp || 'Diğer'));
      if (!g) groups.push(g = { n: d.grp || 'Diğer', items: [] });
      g.items.push(d);
    });
    groups.forEach((g) => {
      const wrap = el('div', 'pref-grp');
      wrap.append(el('div', 'pref-h', g.n));
      g.items.forEach((d) => {
        const lab = el('label', 'pref');
        const tx = el('span', 'pf-tx'), t = el('span', 'pf-t');
        t.append(el('i', 'pf-lv' + (d.lvl === 'kritik' ? ' kritik' : '')), document.createTextNode(d.title || d.label));
        tx.append(t, el('span', 'pf-d', d.desc || ''));
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = r.prefs[d.key];
        cb.onchange = async () => {
          try { await api('/api/alerts', 'POST', { prefs: { [d.key]: cb.checked } }); } catch (e) { toast(e.message, true); cb.checked = !cb.checked; }
        };
        lab.append(tx, cb);
        wrap.append(lab);
      });
      box.append(wrap);
    });
  } catch (e) { /* yoksay */ }
}

// ------------------------------------------------------------ tatil modu ve istatistik
function fmtUp(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h > 0 ? h + ' sa ' + (m ? m + ' dk' : '') : m + ' dk';
}
function renderAway(a) {
  const on = !!a;
  $('#away-off').hidden = on;
  $('#away-on').hidden = !on;
  $('#away-state').textContent = on
    ? 'Açık · ' + a.hedef.toFixed(1) + ' °C · ' + new Date(a.until).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' tarihine kadar'
    : '';
}
async function startAway() {
  try {
    const r = await api('/api/away', 'POST', { hours: parseFloat($('#away-hours').value), hedef: parseFloat($('#away-hedef').value) });
    if (state) { state.away = r.away; state.hedef = r.hedef; }
    localHedef = null; editUntil = 0;
    render();
    toast('Tatil modu açıldı');
  } catch (e) { toast(e.message, true); }
}
async function stopAway() {
  try {
    const r = await api('/api/away', 'DELETE');
    if (state) { state.away = null; state.hedef = r.hedef; }
    localHedef = null; editUntil = 0;
    render();
    toast('Tatil modu bitti, önceki ayarlar geri geldi');
  } catch (e) { toast(e.message, true); }
}
let statsDays = 7;
async function loadStats() {
  try {
    const r = await api('/api/stats?days=' + statsDays);
    const max = Math.max(60, ...r.stats.map((d) => d.heatMin));
    $('#stats-total').textContent = 'Toplam ' + fmtUp(r.totalHeatMin) + ' · günlük ortalama ' + fmtUp(Math.round(r.totalHeatMin / r.stats.length));
    const pad = (n) => String(n).padStart(2, '0'), nw = new Date();
    const today = nw.getFullYear() + '-' + pad(nw.getMonth() + 1) + '-' + pad(nw.getDate());
    const td = r.stats.find((d) => d.date === today);
    $('#t-heat').textContent = td ? fmtUp(td.heatMin) : '--';
    const list = $('#stats-list');
    list.textContent = '';
    r.stats.forEach((d) => {
      const row = el('div', 'stat-row');
      const [, mo, da] = d.date.split('-');
      row.append(el('span', '', da + '.' + mo));
      const bar = el('div', 'stat-bar');
      const fill = document.createElement('i');
      fill.style.width = Math.round((d.heatMin / max) * 100) + '%';
      bar.append(fill);
      row.append(bar, el('span', 'stat-val', fmtUp(d.heatMin) + (d.avgT !== null ? ' · ' + d.avgT.toFixed(1).replace('.', ',') + '°' : '')));
      list.append(row);
    });
  } catch (e) { /* sessizce yoksay */ }
}

// ------------------------------------------------------------ grafik
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

async function loadHistory() {
  try {
    histData = await api('/api/history?hours=' + histHours);
    drawChart();
  } catch { /* poll zaten hatayi gosteriyor */ }
}

function drawChart() {
  drawChartOn($('#chart'), histData, histHours,
    [{ key: 'hedef', color: 'cold', dash: [5, 4] }, { key: 't', color: 'accent' }], 'kombi');
}

// Genel cizgi grafik: series = [{ key, color: 'accent'|'cold', dash }], shadeKey = dolgulu bolge anahtari
function drawChartOn(cv, data, hours, series, shadeKey) {
  if (!cv || cv.offsetParent === null) return;
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const muted = cssVar('--muted'), line = cssVar('--line');
  const colors = { accent: cssVar('--heat'), cold: cssVar('--cold') };
  g.font = '11px system-ui, sans-serif';
  const pts = data ? data.points : [];
  const vals = [];
  pts.forEach((p) => series.forEach((s) => { if (p[s.key] !== null && p[s.key] !== undefined) vals.push(p[s.key]); }));
  if (pts.length < 2 || !vals.length) {
    g.fillStyle = muted; g.textAlign = 'center';
    g.fillText('Henüz yeterli veri yok', w / 2, h / 2);
    return;
  }
  const L = 34, R = 8, T = 8, B = 20;
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  if (hi - lo < 3) { const m = (hi + lo) / 2; lo = Math.floor(m - 1.5); hi = lo + 3; }
  const t0 = pts[0].ts, t1 = pts[pts.length - 1].ts + data.bucket;
  const X = (ts) => L + ((ts - t0) / (t1 - t0)) * (w - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (h - T - B);

  g.strokeStyle = line; g.fillStyle = muted; g.lineWidth = 1; g.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, y = Y(v);
    g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke();
    g.fillText(v.toFixed(v % 1 ? 1 : 0), L - 5, y + 4);
  }
  if (shadeKey) {
    g.fillStyle = colors.accent; g.globalAlpha = 0.16;
    pts.forEach((p) => { if (p[shadeKey]) g.fillRect(X(p.ts), T, Math.max(1, X(p.ts + data.bucket) - X(p.ts)), h - T - B); });
    g.globalAlpha = 1;
  }
  g.fillStyle = muted;
  const long = hours > 48;
  const lab = (ts) => {
    const d = new Date(ts * 1000);
    return long ? d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' })
      : d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  };
  [0, 0.5, 1].forEach((f) => {
    g.textAlign = f === 0 ? 'left' : f === 1 ? 'right' : 'center';
    g.fillText(lab(t0 + (t1 - t0) * f), L + (w - L - R) * f, h - 5);
  });
  series.forEach((s) => {
    g.strokeStyle = colors[s.color] || colors.accent; g.lineWidth = 2; g.setLineDash(s.dash || []); g.beginPath();
    let pen = false, prev = null;
    pts.forEach((p) => {
      if (p[s.key] === null || p[s.key] === undefined) { pen = false; return; }
      if (prev !== null && p.ts - prev > data.bucket * 3) pen = false;
      const x = X(p.ts + data.bucket / 2), y = Y(p[s.key]);
      if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
      prev = p.ts;
    });
    g.stroke(); g.setLineDash([]);
  });
}

// ------------------------------------------------------------ ayarlar
async function saveSettings() {
  const hist = parseFloat($('#set-hist').value);
  const iv = parseInt($('#set-iv').value, 10);
  try {
    const r = await api('/api/ayar', 'POST', { sensor: $('#set-sensor').value, hist, iv });
    state.ayar = r.ayar;
    toast('Kaydedildi. Cihaz birkaç saniyede uygular.');
  } catch (e) { toast(e.message, true); }
}

async function applyCal(offset, gain, msg) {
  try {
    const r = await api('/api/ayar', 'POST', { offset, gain });
    state.ayar = r.ayar;
    fillSettings(true);
    toast(msg || 'Kalibrasyon uygulandı');
  } catch (e) { toast(e.message, true); }
}

function renderCalPoints() {
  const ul = $('#cal-points');
  ul.textContent = '';
  calPoints.forEach((p, i) => {
    const li = el('li');
    li.appendChild(el('span', '', `Nokta ${i + 1}: ham ${p.raw.toFixed(2)} → referans ${p.ref.toFixed(2)} °C`));
    ul.appendChild(li);
  });
}

function calAdd() {
  const ref = parseFloat($('#cal-ref').value.replace(',', '.'));
  if (!Number.isFinite(ref)) return toast('Referans sıcaklığı gir', true);
  if (!state || state.oda.raw === null) return toast('Sensörden ham değer gelmiyor', true);
  if (calPoints.length >= 2) calPoints.shift();
  calPoints.push({ raw: state.oda.raw, ref });
  $('#cal-ref').value = '';
  renderCalPoints();
}

function calApply1() {
  if (!calPoints.length) return toast('Önce bir nokta kaydet', true);
  const p = calPoints[calPoints.length - 1];
  const gain = state.ayar.gain;
  applyCal(Math.round((p.ref - p.raw * gain) * 1000) / 1000, gain, 'Offset uygulandı');
}

function calApply2() {
  if (calPoints.length < 2) return toast('İki nokta kaydetmelisin', true);
  const [a, b] = calPoints;
  if (Math.abs(b.raw - a.raw) < 3) return toast('Noktalar en az 3 °C farklı olmalı', true);
  const gain = (b.ref - a.ref) / (b.raw - a.raw);
  if (gain < 0.5 || gain > 1.5) return toast('Hesaplanan eğim mantıksız (' + gain.toFixed(3) + '), ölçümleri kontrol et', true);
  const offset = a.ref - a.raw * gain;
  applyCal(Math.round(offset * 1000) / 1000, Math.round(gain * 10000) / 10000, 'İki nokta kalibrasyonu uygulandı');
}

// ------------------------------------------------------------ cihazlar
async function loadDevices(lite) {
  try {
    const r = await api('/api/devices');
    devices = r.devices;
    if (lite !== true) await fwRefresh();
    renderDevices();
    if (lite !== true) newDevLoad();
    wApply();
  } catch { /* poll baglanti hatasini gosteriyor */ }
}

function renderDevices() {
  const box = $('#dev-list');
  const entries = [];
  if (state) entries.push({ key: 'oda' }, { key: 'kombi' });
  devices.forEach((d) => entries.push({ key: 'd' + d.id, d }));
  const keys = new Set(entries.map((e) => e.key));
  for (const [k, r] of devRows) if (!keys.has(k)) { r.root.remove(); devRows.delete(k); }
  const ids = new Set(devices.map((d) => d.id));
  for (const [id] of devCards) if (!ids.has(id)) devCards.delete(id);
  devices.forEach((d) => {
    let c = devCards.get(d.id);
    if (!c) { c = buildDevCard(d); devCards.set(d.id, c); }
    updateDevCard(c, d);
  });
  entries.forEach((e, i) => {
    let r = devRows.get(e.key);
    if (!r) { r = buildDevRow(e); devRows.set(e.key, r); }
    if (box.children[i] !== r.root) box.insertBefore(r.root, box.children[i] || null);
    updateDevRow(r, e);
  });
  if (detailKey && detailKey[0] === 'd' && !ids.has(parseInt(detailKey.slice(1), 10))) closeDetail();
  renderDetail();
}

function curDev(id) { return devices.find((x) => x.id === id); }

// ------------------------------------------------------------ cihaz satiri ve cihaz detayi
const ICONS = {
  oda: '<path d="M10 4a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0z"/>',
  kombi: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .2 1.3.9 2 1.7 2C10.5 8 11 5.5 12 3z"/>',
  switch: '<path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4"/>',
  sensor: '<path d="M4 17l5-6 4 3 7-9"/><path d="M4 21h16"/>',
};
const svgIcon = (k) => { const w = el('span', 'dr-ic'); w.innerHTML = '<svg viewBox="0 0 24 24">' + (ICONS[k] || ICONS.switch) + '</svg>'; return w; };
const fnum = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');

function buildDevRow(e) {
  const root = el('button', 'devrow');
  root.type = 'button';
  const ic = svgIcon(e.key === 'oda' ? 'oda' : e.key === 'kombi' ? 'kombi' : hasSwitch(e.d.kind) ? 'switch' : 'sensor');
  const mid = el('div', 'dr-mid');
  const name = el('div', 'dr-name');
  const sub = el('div', 'dr-sub');
  mid.append(name, sub);
  const badge = el('span', 'badge');
  const chev = el('span', 'dr-chev', '›');
  root.append(ic, mid, badge, chev);
  root.onclick = () => openDetail(e.key);
  return { root, name, sub, badge };
}

function updateDevRow(r, e) {
  let online = false, sub = '', name = '', dot = false;
  if (e.key === 'oda' && state) {
    const o = state.oda;
    name = 'Oda ünitesi'; online = o.online;
    sub = o.t !== null ? fnum(o.t) + ' °C' + (o.h !== null ? ' · Nem %' + Math.round(o.h) : '') + (o.bp !== null ? ' · Pil %' + o.bp : '') : (o.err ? 'Sensör hatası' : 'Ölçüm yok');
    dot = !!(fwInfo.oda && fwInfo.oda.updateAvailable && fwInfo.oda.online);
  } else if (e.key === 'kombi' && state) {
    const k = state.kombi;
    name = 'Kombi ünitesi'; online = k.online;
    sub = !k.online ? 'Bağlantı yok' : k.durum === 'ON' ? 'Çalışıyor' : 'Duruyor';
    dot = !!(fwInfo.kombi && fwInfo.kombi.updateAvailable && fwInfo.kombi.online);
  } else if (e.d) {
    const d = e.d;
    name = d.name; online = d.online;
    const parts = [];
    if (hasSwitch(d.kind)) parts.push(d.sw === 'ON' ? 'Açık' : d.sw === 'OFF' ? 'Kapalı' : 'Durum bilinmiyor');
    if (d.t !== null) parts.push(fnum(d.t) + ' °C');
    if (d.h !== null) parts.push('Nem %' + Math.round(d.h));
    if (d.p !== null) parts.push(Math.round(d.p) + ' W');
    sub = parts.join(' · ') || KIND_LABEL[d.kind];
    const fr = d.driver === 'native' ? fwInfo['cihaz:' + d.slug] : null;
    dot = !!(isAdmin() && fr && fr.updateAvailable && fr.online);
  }
  r.name.textContent = name;
  r.sub.textContent = online ? sub : 'Çevrimdışı' + (sub && !/Bağlantı|yok/.test(sub) ? ' · ' + sub : '');
  r.badge.textContent = online ? 'çevrimiçi' : 'çevrimdışı';
  r.badge.className = 'badge ' + (online ? 'ok' : 'bad') + (dot ? ' has-dot' : '');
  r.root.classList.toggle('off', !online);
}

function kvRow(label) {
  const row = el('div', 'kv');
  const v = el('b', '', '--');
  row.append(el('span', '', label), v);
  return { row, v };
}

function hwCard(devKey, label) {
  const card = el('div', 'card');
  card.append(el('div', 'label', 'Donanım ayarı'));
  const mount = el('div', 'hw-box open');
  card.append(mount);
  hwOpen(devKey, mount, label);
  return card;
}

function fwCard(devKey) {
  const card = el('div', 'card');
  card.append(el('div', 'label', 'Cihaz yazılımı'));
  const kInst = kvRow('Kurulu sürüm'), kAv = kvRow('Sunucudaki sürüm');
  const msg = el('p', 'small muted');
  const btn = el('button', 'btn primary', 'Güncelle');
  btn.onclick = () => { const row = fwInfo[devKey]; if (row) updSend(row); };
  card.append(kInst.row, kAv.row, msg, btn);
  return { card, kInst: kInst.v, kAv: kAv.v, msg, btn, key: devKey };
}

function buildDetail(key, body) {
  const ctx = { key, rows: {}, fw: null };
  const adm = isAdmin();
  if (key === 'oda' || key === 'kombi') {
    const st = el('div', 'card');
    st.append(el('div', 'label', 'Durum'));
    const names = key === 'oda' ? ['Bağlantı', 'Sıcaklık', 'Nem', 'Pil', 'Sensör', 'Son ölçüm'] : ['Bağlantı', 'Röle', 'Son haber'];
    names.forEach((n) => { const r = kvRow(n); ctx.rows[n] = r; st.append(r.row); });
    body.append(st);
    if (key === 'oda') { body.append($('#card-sensor'), $('#card-cal')); if (adm) body.append(hwCard('oda', 'Oda ünitesi')); }
    else body.append(el('p', 'muted small', 'Oda ünitesinden 5 dakika ölçüm gelmezse kombi güvenlik için kendiliğinden kapanır.'));
    if (adm) { ctx.fw = fwCard(key); body.append(ctx.fw.card); }
  } else {
    const c = devCards.get(parseInt(key.slice(1), 10));
    if (c) body.append(c.root);
  }
  return ctx;
}

function renderDetail() {
  if (!detailKey) return;
  const key = detailKey, ctx = detailCtx;
  let name = '', online = false;
  if (key === 'oda' && state) {
    const o = state.oda; name = 'Oda ünitesi'; online = o.online;
    const R = ctx.rows;
    R['Bağlantı'].v.textContent = o.online ? 'Bağlı' : 'Çevrimdışı';
    R['Sıcaklık'].v.textContent = o.t !== null ? fnum(o.t) + ' °C' : '--';
    R['Nem'].v.textContent = o.h !== null ? '%' + Math.round(o.h) : '--';
    R['Pil'].v.textContent = o.bp !== null ? '%' + o.bp + (o.b !== null ? ' · ' + fnum(o.b, 2) + ' V' : '') : 'Prizden çalışıyor';
    R['Sensör'].v.textContent = o.err ? 'Hata: ölçüm alınamıyor' : (o.sensor ? o.sensor.toUpperCase() : '--');
    R['Son ölçüm'].v.textContent = o.age === null ? '--' : fmtAge(o.age);
    $('#lab-iv').hidden = o.bp === null;
  } else if (key === 'kombi' && state) {
    const k = state.kombi; name = 'Kombi ünitesi'; online = k.online;
    const R = ctx.rows;
    R['Bağlantı'].v.textContent = k.online ? 'Bağlı' : 'Çevrimdışı';
    R['Röle'].v.textContent = !k.online ? 'Bilinmiyor' : k.durum === 'ON' ? 'Açık (kombi çalışıyor)' : 'Kapalı';
    R['Son haber'].v.textContent = k.age === undefined || k.age === null ? '--' : fmtAge(k.age);
  } else if (key[0] === 'd') {
    const d = curDev(parseInt(key.slice(1), 10));
    if (d) { name = d.name; online = d.online; }
  }
  $('#dd-name').textContent = name;
  const bd = $('#dd-badge');
  bd.textContent = online ? 'çevrimiçi' : 'çevrimdışı';
  bd.className = 'badge ' + (online ? 'ok' : 'bad');
  $('#dd-rename').hidden = !(isAdmin() && key[0] === 'd');
  if (ctx && ctx.fw) {
    const row = fwInfo[ctx.fw.key];
    const F = ctx.fw;
    F.kInst.textContent = row && row.installed ? 'v' + row.installed : 'bilinmiyor';
    F.kAv.textContent = row && row.available ? 'v' + row.available : 'dosya yok';
    const busy = row && updBusy[row.device] && Date.now() - updBusy[row.device] < 180000 && row.installed !== row.available;
    const can = !!(row && row.updateAvailable && row.online);
    F.btn.hidden = !can && !busy;
    F.btn.disabled = !!busy;
    F.btn.textContent = busy ? 'Güncelleniyor…' : 'Güncelle v' + (row ? row.available : '');
    F.msg.textContent = !row ? '' : busy ? 'Cihaz yeni yazılımı indiriyor, bir dakika kadar sürer.'
      : can ? 'Yeni sürüm var. Güncellerken röle kısa süre kapanabilir.'
      : !row.online ? 'Cihaz çevrimdışı.' : 'Yazılım güncel.';
  }
}

function openDetail(key) {
  detailKey = key;
  $('#dev-main').hidden = true;
  $('#dev-detail').hidden = false;
  const body = $('#dd-body');
  body.textContent = '';
  detailCtx = buildDetail(key, body);
  renderDetail();
  window.scrollTo(0, 0);
}

function closeDetail() {
  const stash = $('#stash');
  ['card-sensor', 'card-cal'].forEach((id) => { const c = $('#' + id); if (c) stash.appendChild(c); });
  detailKey = null; detailCtx = null;
  $('#dd-body').textContent = '';
  $('#dev-detail').hidden = true;
  $('#dev-main').hidden = false;
}

function askText(title, val) {
  return new Promise((resolve) => {
    const dlg = $('#dlg'), inp = $('#dlg-input'), form = dlg.querySelector('form');
    $('#dlg-title').textContent = title;
    inp.value = val || '';
    dlg.hidden = false;
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
    const done = (v) => { dlg.hidden = true; form.onsubmit = null; $('#dlg-cancel').onclick = null; resolve(v); };
    form.onsubmit = (ev) => { ev.preventDefault(); done(inp.value.trim() || null); };
    $('#dlg-cancel').onclick = () => done(null);
  });
}

async function renameDevice(d) {
  const n = await askText('Cihazın yeni adı', d.name);
  if (!n || n === d.name) return;
  try { await api('/api/devices/' + d.id, 'PATCH', { name: n }); toast('Ad değişti'); loadDevices(); } catch (e) { toast(e.message, true); }
}


function buildDevCard(d) {
  const root = el('div', 'card dev');
  const head = el('div', 'row between');
  const left = el('div');
  const name = el('div', 'dev-name');
  const sub = el('div', 'muted small');
  left.append(name, sub);
  const badge = el('span', 'badge');
  head.append(left, badge);

  const vals = el('div', 'dev-vals');
  const sw = el('button', 'btn dev-sw');
  const acts = el('div', 'actions dev-acts');
  const bHist = el('button', 'mini', 'Grafik');
  const bInfo = el('button', 'mini', 'Bağlantı bilgisi');
  const bName = el('button', 'mini', 'Adı değiştir');
  const bDel = el('button', 'mini del', 'Sil');
  const bUpd = el('button', 'mini upd', 'Güncelle');
  const bHw = el('button', 'mini', 'Donanım ayarı');
  const hwBox = el('div', 'hw-box');
  acts.append(bUpd, bHist, bHw, bInfo, bName, bDel);
  const canvas = document.createElement('canvas');
  canvas.className = 'dev-chart';
  canvas.hidden = true;
  const info = el('pre', 'dev-info');
  info.hidden = true;
  const tm = el('div', 'dev-timer');
  const tmInfo = el('span', 'tm-info');
  tm.append(tmInfo);
  [['30 dk', 30], ['1 sa', 60], ['2 sa', 120], ['4 sa', 240]].forEach(([label, min]) => {
    const b = el('button', 'mini', label);
    b.dataset.min = min;
    b.onclick = async () => {
      const cur = curDev(c.id);
      const action = cur && cur.sw === 'ON' ? 'OFF' : 'ON';
      try { await api(`/api/devices/${c.id}/zamanlayici`, 'POST', { minutes: min, action }); loadDevices(); toast(label + ' sonra ' + (action === 'OFF' ? 'kapanacak' : 'açılacak')); } catch (e) { toast(e.message, true); }
    };
    tm.append(b);
  });
  const tmCancel = el('button', 'mini del', 'İptal');
  tmCancel.onclick = async () => { try { await api(`/api/devices/${c.id}/zamanlayici`, 'DELETE'); loadDevices(); } catch (e) { toast(e.message, true); } };
  tm.append(tmCancel);
  root.append(head, vals, sw, tm, acts, hwBox, canvas, info);

  const c = { id: d.id, root, name, sub, badge, vals, sw, tm, tmInfo, tmCancel, bHist, bInfo, bName, bDel, bUpd, bHw, hwBox, canvas, info, chartOpen: false, chartAt: 0 };
  bUpd.onclick = () => { const cur = curDev(c.id); const row = cur && fwInfo['cihaz:' + cur.slug]; if (row) updSend(row); };
  bHw.onclick = () => { const cur = curDev(c.id); if (cur) hwOpen('cihaz:' + cur.slug, hwBox, cur.name); };
  vals.hidden = !hasSensor(d.kind);
  sw.hidden = !hasSwitch(d.kind);
  tm.hidden = !hasSwitch(d.kind);
  bHist.hidden = !hasSensor(d.kind);

  sw.onclick = async () => {
    const cur = curDev(c.id);
    const cmd = cur && cur.sw === 'ON' ? 'OFF' : 'ON';
    sw.disabled = true;
    try {
      await api(`/api/devices/${c.id}/komut`, 'POST', { payload: cmd });
      setTimeout(loadDevices, 600);
    } catch (e) { toast(e.message, true); }
    setTimeout(() => { sw.disabled = false; }, 1200);
  };
  bHist.onclick = () => {
    c.chartOpen = !c.chartOpen;
    canvas.hidden = !c.chartOpen;
    bHist.textContent = c.chartOpen ? 'Grafiği gizle' : 'Grafik';
    if (c.chartOpen) refreshDevChart(c);
  };
  bInfo.onclick = async () => {
    if (!info.hidden) { info.hidden = true; return; }
    try {
      const r = await api(`/api/devices/${c.id}/setup`);
      info.textContent = setupText(r.setup);
      info.hidden = false;
    } catch (e) { toast(e.message, true); }
  };
  bName.onclick = () => { const cur = curDev(c.id); if (cur) renameDevice(cur); };
  bDel.onclick = async () => {
    const cur = curDev(c.id);
    if (!confirm((cur ? cur.name : 'Bu cihaz') + ' silinsin mi?')) return;
    try { await api(`/api/devices/${c.id}`, 'DELETE'); toast('Cihaz silindi'); closeDetail(); loadDevices(); } catch (e) { toast(e.message, true); }
  };
  return c;
}

function updateDevCard(c, d) {
  if (hasSwitch(d.kind)) {
    const t = d.timer;
    if (t) {
      const left = Math.max(0, Math.ceil((t.at - Date.now()) / 60000));
      c.tmInfo.textContent = 'Zamanlayıcı: ' + (left <= 1 ? '1 dakikadan az' : fmtUp(left)) + ' sonra ' + (t.action === 'OFF' ? 'kapanacak' : 'açılacak');
    } else {
      c.tmInfo.textContent = 'Zamanlayıcı:';
    }
    c.tmCancel.hidden = !t;
  }
  c.name.textContent = d.name;
  c.sub.textContent = KIND_LABEL[d.kind] + ' · ' + (d.driver === 'mqtt' ? 'Hazır cihaz' : 'Kendi cihazım');
  c.badge.textContent = d.online ? 'çevrimiçi' : 'çevrimdışı';
  c.badge.className = 'badge ' + (d.online ? 'ok' : 'bad');

  const hasPower = d.p !== null || d.e !== null;
  if (hasSensor(d.kind) || d.t !== null) {
    c.vals.textContent = d.t !== null ? d.t.toFixed(1) + ' °C' : '--';
    if (d.h !== null) c.vals.appendChild(el('small', '', 'Nem %' + Math.round(d.h)));
    c.vals.classList.toggle('w-off', !d.online);
  } else if (!hasPower) c.vals.textContent = '';
  if (hasPower) {
    if (!(hasSensor(d.kind) || d.t !== null)) c.vals.textContent = '';
    const parts = [];
    if (d.p !== null) parts.push(Math.round(d.p) + ' W');
    if (d.v !== null) parts.push(Math.round(d.v) + ' V');
    if (d.i !== null) parts.push(d.i.toFixed(2).replace('.', ',') + ' A');
    if (d.e !== null) parts.push('Toplam ' + d.e.toFixed(1).replace('.', ',') + ' kWh');
    c.vals.appendChild(el('small', '', parts.join(' · ')));
    c.vals.classList.toggle('w-off', !d.online);
  }
  if (hasSwitch(d.kind)) {
    c.sw.textContent = d.sw === 'ON' ? 'AÇIK' : d.sw === 'OFF' ? 'KAPALI' : 'DURUM BİLİNMİYOR · AÇ';
    c.sw.classList.toggle('on', d.sw === 'ON');
  }
  const adm = isAdmin();
  c.bInfo.hidden = !adm; c.bName.hidden = !adm; c.bDel.hidden = !adm;
  const fr = d.driver === 'native' ? fwInfo['cihaz:' + d.slug] : null;
  const canUpd = !!(adm && fr && fr.updateAvailable && fr.online);
  const busy = fr && updBusy[fr.device] && Date.now() - updBusy[fr.device] < 180000 && fr.installed !== fr.available;
  c.bUpd.hidden = !canUpd && !busy;
  c.bUpd.disabled = !!busy;
  c.bUpd.textContent = busy ? 'Güncelleniyor…' : 'Güncelle v' + (fr ? fr.available : '');
  c.badge.classList.toggle('has-dot', canUpd);
  c.bHw.hidden = !(adm && fr && fr.installed);

  if (c.chartOpen && Date.now() - c.chartAt > 60000) refreshDevChart(c);
}

async function refreshDevChart(c) {
  c.chartAt = Date.now();
  try {
    const data = await api(`/api/devices/${c.id}/history?hours=24`);
    const useT = data.points.some((p) => p.t !== null);
    drawChartOn(c.canvas, data, 24, [{ key: useT ? 't' : 'h', color: 'accent' }], null);
  } catch { /* yoksay */ }
}

function setupText(s) {
  const L = [];
  const host = s.mqtt_host || '(sunucu adresin)';
  if (s.driver === 'native') {
    L.push('Cihaz kodu: ' + s.slug);
    L.push('MQTT sunucusu: ' + host + '  (port ' + s.mqtt_port + ' TLS, yerel testte 1883)');
    L.push('MQTT kullanıcı: ' + s.mqtt_user);
    L.push('MQTT parola: sunucudaki device-credentials.txt içinde');
    L.push('');
    L.push('Cihaza "Genel cihaz" yazılımını yükle (yükleyici uygulaması), sonra telefonla kurulum sayfasına bu bilgileri yaz.');
  } else {
    L.push('Cihazın MQTT ayarlarına şunları gir:');
    L.push('Sunucu: ' + host + '  Port: ' + s.mqtt_port + ' (TLS açık), yerel testte 1883');
    L.push('Kullanıcı: ' + s.mqtt_user);
    L.push('Parola: sunucudaki device-credentials.txt içinde');
  }
  L.push('');
  L.push('Konular:');
  Object.entries(s.topics).forEach(([k, v]) => { if (v) L.push('  ' + k + ': ' + v); });
  return L.join('\n');
}

async function ensurePresets() {
  if (presets.length) return;
  const r = await api('/api/device-presets');
  presets = r.presets;
  kinds = r.kinds;
  const k = $('#df-kind');
  k.textContent = '';
  kinds.forEach((x) => { const o = el('option', '', x.name); o.value = x.id; k.appendChild(o); });
  const p = $('#df-preset');
  p.textContent = '';
  presets.forEach((x) => { const o = el('option', '', x.name); o.value = x.id; p.appendChild(o); });
}

function renderPresetFields() {
  const P = presets.find((p) => p.id === $('#df-preset').value);
  const box = $('#df-fields');
  box.textContent = '';
  if (!P) return;
  P.fields.forEach((f) => {
    const lab = el('label', '', f.label);
    let inp;
    if (f.type === 'select') {
      inp = document.createElement('select');
      f.options.forEach((o) => { const op = el('option', '', o.l); op.value = o.v; inp.appendChild(op); });
      if (f.def) inp.value = f.def;
    } else {
      inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = f.placeholder || f.def || '';
      if (f.def) inp.value = f.def;
      if (f.required) inp.required = true;
    }
    inp.dataset.key = f.key;
    lab.appendChild(inp);
    box.appendChild(lab);
  });
}

function updateDriverUi() {
  const mq = $('#df-driver').value === 'mqtt';
  $('#df-mqtt').hidden = !mq;
  $('#df-hint').textContent = mq
    ? 'Cihazı kendi ayar sayfasından bu sunucuya MQTT ile bağlaman gerekir. Eklemeden sonra bağlantı bilgilerini göstereceğim.'
    : 'Eklenince bir "cihaz kodu" verilir. Bu kodu cihazın kurulum sayfasındaki "Cihaz kodu" alanına yazman yeter (Genel cihaz yazılımı).';
  if (mq) renderPresetFields();
}

async function openDevForm(driver) {
  try { await ensurePresets(); } catch (e) { return toast(e.message, true); }
  hideAddPanels();
  $('#dev-form').reset();
  $('#dev-new-info').hidden = true;
  $('#df-driver').value = driver === 'mqtt' ? 'mqtt' : 'native';
  $('#dev-form').hidden = false;
  updateDriverUi();
  $('#df-name').focus();
}

function hideAddPanels() {
  ['#dev-add-menu', '#dev-pair-wrap', '#sonoff-card', '#dev-form'].forEach((i) => { $(i).hidden = true; });
}

async function openLoader() {
  const w = window.open('', '_blank');
  try {
    const r = await api('/api/yukleyici/bilet', 'POST', {});
    if (w) w.location = r.url; else location.href = r.url;
  } catch (e) { if (w) w.close(); toast(e.message, true); }
}

const SN_INFO = {
  bilinmiyor: 'Modelini öğrenmek için cihazın kutusuna veya üstündeki etikete bak (örn. "Sonoff S26", "Sonoff Basic R2"). eWeLink uygulamasında cihazı açıp Ayarlar > Cihaz bilgisi de modeli gösterir. Modeli bana yazarsan sana uygun kurulumu çıkarırım. Çoğu ESP8266 tabanlı priz ve röle bu sisteme geçirilebilir.',
  basic: 'ESP8266/8285 çipli. Şebekeden tamamen çıkarıp kapağı aç, 4 pinli sıraya USB-TTL (3,3 V) bağla. Önce "Yükleyiciyi aç" ile Genel cihaz yazılımını yükle, sonra "Röle olarak ekle".',
  mini: 'ESP8285 çipli, küçük. Pinler lehim noktasıdır (3V3, GND, TX, RX, GPIO0), kablo lehimlemen gerekir. İstersen DIY modu ile Wi-Fi üzerinden de yüklenebilir. İlk deneme için en kolayı Basic.',
  th: 'ESP8266 çipli, sıcaklık/nem sensörlü. Röle + sensör olarak eklenir. Seri bağlantıyla yükle, ardından "Röle olarak ekle" ve türü "Röle + Sensör" seç.',
  s26: 'ESP8266 çipli prizler. Kapağı açmak gerekir (vidasız klipsli). Seri bağlantı için 4 pad var. Şebekede asla USB-TTL takma.',
  pow: 'Güç ölçüm çipi bizim yazılımda desteklenmiyor. Tasmota ile çalışır; "Tasmota, Shelly veya başka MQTT cihazı" seçeneğini kullan.',
  tuya: 'Çoğunda Tuya özel çipi var, ESP8266 değil. Çipe bağlı olarak Tasmota/ESPHome yüklenebilir. Modeli bana yaz, çipine bakalım.',
  esp32: 'ESP32 çipli yeni nesiller için bizim yazılım henüz yok. Tasmota32 ile MQTT üzerinden eklenebilir.',
};
function updateSonoff() { $('#sn-info').textContent = SN_INFO[$('#sn-model').value] || ''; }

function closeDevForm() { $('#dev-form').hidden = true; }

async function addDevice(ev) {
  ev.preventDefault();
  const driver = $('#df-driver').value;
  const body = { name: $('#df-name').value.trim(), kind: $('#df-kind').value, driver };
  if (driver === 'mqtt') {
    body.preset = $('#df-preset').value;
    body.params = {};
    $$('#df-fields input, #df-fields select').forEach((i) => { body.params[i.dataset.key] = i.value; });
  }
  try {
    const r = await api('/api/devices', 'POST', body);
    closeDevForm();
    $('#dev-new-text').textContent = '"' + r.device.name + '" eklendi.\n\n' + setupText(r.setup);
    $('#dev-new-info').hidden = false;
    loadDevices();
  } catch (e) { toast(e.message, true); }
}

// ------------------------------------------------------------ program
function daysText(days) {
  const k = days.join(',');
  if (k === '1,2,3,4,5,6,7') return 'Her gün';
  if (k === '1,2,3,4,5') return 'Hafta içi';
  if (k === '6,7') return 'Hafta sonu';
  return days.map((d) => DAY_NAMES[d - 1]).join(' ');
}

async function loadSchedules() {
  try {
    const r = await api('/api/schedules');
    const ul = $('#sched-list');
    ul.textContent = '';
    if (!r.schedules.length) { ul.appendChild(el('li', 'empty', 'Henüz program yok')); return; }
    r.schedules.forEach((s) => {
      const li = el('li', 'sched' + (s.enabled ? '' : ' off'));
      const left = el('div');
      left.appendChild(el('div', 'sched-time', s.time));
      const parts = [daysText(s.days)];
      if (s.device_id) {
        const d = devices.find((x) => x.id === s.device_id);
        parts.unshift(d ? d.name : 'Silinmiş cihaz');
        parts.push(s.action === 'ON' ? 'Aç' + (s.minutes ? ' · ' + s.minutes + ' dk sonra kapanır' : '') : 'Kapat');
      } else parts.unshift('Termostat');
      if (s.hedef !== null) parts.push(s.hedef.toFixed(1) + ' °C');
      if (s.mode === 'off') parts.push('Termostat kapalı');
      if (s.mode === 'auto') parts.push('Otomatik');
      left.appendChild(el('div', 'sched-desc', parts.join(' · ')));
      const act = el('div', 'actions');
      const tg = el('button', 'mini', s.enabled ? 'Durdur' : 'Başlat');
      tg.onclick = async () => { try { await api('/api/schedules/' + s.id, 'PATCH', { enabled: !s.enabled }); loadSchedules(); } catch (e) { toast(e.message, true); } };
      const del = el('button', 'mini del', 'Sil');
      del.onclick = async () => { if (!confirm('Bu program silinsin mi?')) return; try { await api('/api/schedules/' + s.id, 'DELETE'); loadSchedules(); } catch (e) { toast(e.message, true); } };
      act.append(tg, del);
      li.append(left, act);
      ul.appendChild(li);
    });
  } catch (e) { toast(e.message, true); }
}

function buildDayPicker() {
  const box = $('#day-pick');
  box.textContent = '';
  DAY_NAMES.forEach((n, i) => {
    const d = el('div', 'day' + (i < 5 ? ' on' : ''), n);
    d.dataset.day = String(i + 1);
    d.onclick = () => d.classList.toggle('on');
    box.appendChild(d);
  });
}


// ---- cihaz uzerindeki LED ve buton rehberi (cihaz ekleme ve cihaz listesi ekranlari)
const LED_GUIDE = [
  ['Dahili LED (kartın kendi LED\'i)', [
    ['Çok hızlı yanıp söner (saniyede 5)', 'Wi-Fi\'a bağlanmaya çalışıyor. Şifre yanlışsa veya modem uzaksa sürer.'],
    ['İki kısa yanıp sönme, sonra ara', 'Wi-Fi\'a bağlandı ama sunucuya (TX6) ulaşamıyor veya eşleşme bekliyor. Sunucu adresini ve TX6\'nın açık olduğunu kontrol et.'],
    ['Yavaş yanıp söner (saniyede 1)', 'Kurulum modu: telefonda "AkilliEv-…" Wi-Fi ağına bağlan, açılan sayfaya Wi-Fi ve sunucu bilgilerini yaz.'],
    ['3 saniyede bir kısa parlama', 'Her şey yolunda: Wi-Fi ve sunucuya bağlı.'],
    ['Sürekli yanık', 'Bağlı ve röle açık (röleli cihazlarda).'],
    ['Hiç yanmıyor', 'Cihaz kapalı, LED pini ayarlı değil veya kartın LED\'i başka pinde. Donanım ayarından "Dahili durum LED pini"ni kontrol et (ESP-01: 1, ESP-01S: 2).'],
  ]],
  ['Röle LED\'leri (isteğe bağlı, iki tane)', [
    ['"Açık" LED\'i yanıyor', 'Röle açık (kombi çalışıyor). Oda ünitesinde: kombi açık.'],
    ['"Kapalı" LED\'i yanıyor', 'Röle kapalı (kombi duruyor).'],
    ['İkisi de sönük', 'Oda ünitesinde: kombiden haber yok. Diğer cihazlarda LED bağlı değil veya cihaz kapalı.'],
    ['Pin ayarı', 'Donanım ayarında "Röle AÇIK LED pini" ve "Röle KAPALI LED pini". Aynı pini ikisine de yazarsan tek pinle iki LED sürülür (biri pinden GND\'ye, diğeri 3V3\'ten pine bağlanır).'],
  ]],
  ['Buton (isteğe bağlı)', [
    ['Vur türü', 'Kısa basış rölenin durumunu değiştirir. Kombide elle değiştirince 1 saat (ayarlanabilir) elle kalır, tekrar basınca otomatiğe döner.'],
    ['Tut türü', 'Butona basılı tuttuğun sürece röle açık kalır, bırakınca kapanır.'],
    ['Kurulum ağını açma', 'Vur türünde 6 saniye, tut türünde 10 saniye basılı tut.'],
    ['Bağlantı', 'Butonun bir ucu seçtiğin pine, diğer ucu GND\'ye. Tür ve pin, cihazın Donanım ayarlarından seçilir.'],
  ]],
];
function ledGuideBuild() {
  document.querySelectorAll('.led-guide .led-body').forEach((box) => {
    if (box.childElementCount) return;
    LED_GUIDE.forEach(([title, rows]) => {
      box.appendChild(el('h4', '', title));
      const dl = el('dl', 'led-dl');
      rows.forEach(([k, v]) => { dl.append(el('dt', '', k), el('dd', '', v)); });
      box.appendChild(dl);
    });
  });
}

let schedTarget = 'th';
function buildTargets() {
  const box = $('#s-target');
  if (!box) return;
  box.textContent = '';
  const items = [['th', 'Termostat (kombi)']];
  devices.filter((d) => d.kind === 'switch' || d.kind === 'switch_sensor').forEach((d) => items.push([String(d.id), d.name]));
  if (!items.some(([id]) => id === schedTarget)) schedTarget = 'th';
  items.forEach(([id, name]) => {
    const b = el('button', 'chip' + (id === schedTarget ? ' on' : ''), name);
    b.type = 'button';
    b.onclick = () => { schedTarget = id; buildTargets(); };
    box.appendChild(b);
  });
  $('#s-box-th').hidden = schedTarget !== 'th';
  $('#s-box-dev').hidden = schedTarget === 'th';
}

async function addSchedule(ev) {
  ev.preventDefault();
  const days = $$('#day-pick .day.on').map((d) => Number(d.dataset.day));
  let body;
  if (schedTarget === 'th') {
    const hedef = $('#s-hedef').value;
    body = { days, time: $('#s-time').value, hedef: hedef === '' ? null : parseFloat(hedef), mode: $('#s-mode').value || null };
  } else {
    const mn = $('#s-min').value;
    body = { days, time: $('#s-time').value, device_id: Number(schedTarget), action: $('#s-action').value, minutes: $('#s-action').value === 'ON' && mn !== '' ? parseFloat(mn) : null };
  }
  try {
    await api('/api/schedules', 'POST', body);
    toast('Program eklendi');
    loadSchedules();
  } catch (e) { toast(e.message, true); }
}

// ------------------------------------------------------------ kullanicilar
async function loadUsers() {
  try {
    const r = await api('/api/users');
    const ul = $('#user-list');
    ul.textContent = '';
    r.users.forEach((u) => {
      const li = el('li');
      li.appendChild(el('span', '', u.email + (u.role === 'admin' ? ' (yönetici)' : '')));
      if (u.id !== me.id) {
        const del = el('button', 'mini del', 'Sil');
        del.onclick = async () => { if (!confirm(u.email + ' silinsin mi?')) return; try { await api('/api/users/' + u.id, 'DELETE'); loadUsers(); } catch (e) { toast(e.message, true); } };
        li.appendChild(del);
      }
      ul.appendChild(li);
    });
  } catch { /* yonetici degilse sessiz */ }
}

async function addUser(ev) {
  ev.preventDefault();
  try {
    await api('/api/users', 'POST', { email: $('#u-email').value.trim(), password: $('#u-pass').value });
    $('#u-email').value = ''; $('#u-pass').value = '';
    toast('Kullanıcı eklendi');
    loadUsers();
  } catch (e) { toast(e.message, true); }
}



// ------------------------------------------------------------ sunucu durumu (yonetici)
let srvTimer = null;
const srvDur = (sec) => { const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60); return (d ? d + ' gün ' : '') + (h || d ? h + ' sa ' : '') + m + ' dk'; };
const fmtMB = (b) => b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1048576) + ' MB';
async function srvLoad() {
  if (!isAdmin() || $('#v-set').hidden || $('#v-set').dataset.tab !== 'sistem') { clearInterval(srvTimer); srvTimer = null; return; }
  const box = $('#srv-rows');
  try {
    const r = await api('/api/sistem');
    const diff = Math.round((r.zaman - Date.now()) / 1000);
    const warn = (b) => (b ? ' ⚠' : '');
    const rows = [
      ['TX6', 'Açık, ' + srvDur(r.uptimeSistem) + ' önce açıldı'],
      ['Sunucu yazılımı', 'Çalışıyor, ' + srvDur(r.uptimeSunucu)],
      ['MQTT aracısı', r.mqtt ? 'Bağlı' : 'Kapalı ⚠'],
      ['İşlemci', r.cpu === null ? 'okunamadı' : '%' + r.cpu + (r.cekirdek ? ' · ' + r.cekirdek + ' çekirdek' : '') + warn(r.cpu >= 90)],
      ['Yük ortalaması', r.yuk.join(' · ')],
      ['Sıcaklık', r.sicaklik === null ? 'okunamadı' : r.sicaklik.toFixed(0) + ' °C' + warn(r.sicaklik >= 80)],
      ['Bellek', fmtMB(r.bellek.total - r.bellek.avail) + ' / ' + fmtMB(r.bellek.total) + ' kullanılıyor' + warn(r.bellek.avail / r.bellek.total < 0.08)],
      ['Depolama', r.disk ? fmtMB(r.disk.free) + ' boş / ' + fmtMB(r.disk.total) + warn(r.disk.free / r.disk.total < 0.08) : 'okunamadı'],
      ['Veritabanı', r.db === null ? '-' : fmtMB(r.db)],
      ['Sunucu saati', new Date(r.zaman).toLocaleString('tr-TR') + (r.tz ? ' (' + r.tz + ')' : '') + (Math.abs(diff) > 300 ? ' ⚠ telefondan ' + Math.round(Math.abs(diff) / 60) + ' dk farklı' : '')],
      ['Yazılım', 'Node ' + r.node.replace('v', '') + ' · ' + r.platform],
    ];
    box.textContent = '';
    rows.forEach(([k, v]) => { const row = el('div', 'kv'); row.append(el('span', '', k), el('b', v.includes('⚠') ? 'srv-warn' : '', v)); box.append(row); });
    $('#srv-badge').textContent = 'açık'; $('#srv-badge').className = 'badge ok';
    $('#srv-note').textContent = 'Her 5 saniyede yenilenir. TX6 kapanırsa bu sayfa açılmaz; ana sayfanın üstünde "Sunucuya ulaşılamıyor" uyarısı çıkar.';
  } catch (e) {
    $('#srv-badge').textContent = 'ulaşılamıyor'; $('#srv-badge').className = 'badge bad';
    $('#srv-note').textContent = e.message;
  }
  if (!srvTimer) srvTimer = setInterval(srvLoad, 5000);
}

// ------------------------------------------------------------ olay gunlugu (yonetici)
let logLvl = '';
async function logLoad() {
  if (!isAdmin()) return;
  const box = $('#log-list');
  try {
    const r = await api('/api/gunluk?n=300' + (logLvl[0] === '@' ? '&kaynak=' + logLvl.slice(1) : logLvl ? '&seviye=' + logLvl : ''));
    box.textContent = '';
    if (!r.lines.length) { box.append(el('p', 'muted small', r.yok ? 'Bu kayıt dosyası bu kurulumda yok.' : 'Kayıt yok.')); return; }
    r.lines.forEach((e) => {
      const t = new Date(e.ts).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      box.append(el('div', 'log-row ' + e.l, (e.ts ? t + '  ' : '') + e.m));
    });
  } catch (e) { box.textContent = e.message; }
}

// ------------------------------------------------------------ sistem guncelleme (yonetici)
let sysInfo = null;
async function sysCheck(force, quiet) {
  if (!isAdmin()) return;
  const msg = $('#sys-msg');
  try {
    if (!quiet) msg.textContent = 'Denetleniyor...';
    const r = await api('/api/system/update/check' + (force ? '?force=1' : ''));
    sysInfo = r;
    $('#sys-ver').textContent = 'v' + r.current;
    const dot = document.querySelector('#tabs button[data-view="set"]');
    if (dot) dot.classList.toggle('has-update', !!r.available);
    const sb = document.querySelector('#set-tabs [data-st="sistem"]');
    if (sb) sb.classList.toggle('has-dot', !!r.available);
    $('#sys-apply').hidden = !(r.available && r.canApply);
    const notes = $('#sys-notes');
    notes.hidden = !(r.available && r.notes);
    notes.textContent = r.notes || '';
    if (r.available) msg.textContent = 'Yeni sürüm var: v' + r.latest + (r.canApply ? '' : ' (bu kurulumda panelden güncellenemez)');
    else if (r.error) msg.textContent = r.error;
    else msg.textContent = 'Sistem güncel.';
  } catch (e) {
    if (!quiet) msg.textContent = e.message;
    try { const v = await api('/api/system/version'); $('#sys-ver').textContent = 'v' + v.version; } catch { /* sessiz */ }
  }
}

async function sysApply() {
  if (!sysInfo || !sysInfo.available) return;
  if (!confirm('v' + sysInfo.current + ' -> v' + sysInfo.latest + ' güncellensin mi? Panel bir iki dakika yanıt vermeyebilir.')) return;
  const msg = $('#sys-msg');
  $('#sys-apply').disabled = true;
  $('#sys-check').disabled = true;
  try {
    await api('/api/system/update/apply', 'POST', {});
  } catch (e) {
    msg.textContent = e.message; toast(e.message, true);
    $('#sys-apply').disabled = false; $('#sys-check').disabled = false;
    return;
  }
  msg.textContent = 'Güncelleme başladı, lütfen bekle...';
  const target = sysInfo.latest;
  const t0 = Date.now();
  const tick = async () => {
    let st = null;
    try { st = await api('/api/system/update/status'); } catch { /* sunucu yeniden basliyor */ }
    if (st) {
      if (st.version === target && st.state === 'tamam') {
        msg.textContent = 'Güncellendi (v' + target + '). Sayfa yenileniyor...';
        setTimeout(() => location.reload(), 1200);
        return;
      }
      if (st.state === 'geri-alindi' || st.state === 'hata') {
        msg.textContent = (st.state === 'geri-alindi' ? 'Güncelleme başarısız, eski sürüme dönüldü: ' : 'Hata: ') + st.message;
        toast('Güncelleme tamamlanamadı', true);
        $('#sys-apply').disabled = false; $('#sys-check').disabled = false;
        return;
      }
      if (st.message) msg.textContent = st.message + '...';
    } else {
      msg.textContent = 'Sunucu yeniden başlıyor, bekleniyor...';
    }
    if (Date.now() - t0 > 12 * 60 * 1000) { msg.textContent = 'Beklenenden uzun sürdü. Sayfayı yenile veya TX6\'da bash tx6/durum.sh çalıştır.'; $('#sys-check').disabled = false; return; }
    setTimeout(tick, 3000);
  };
  setTimeout(tick, 4000);
}

// ------------------------------------------------------------ cihaz yazilimi, yeni cihaz kurulumu, donanim ayari
let fwInfo = {};            // cihaz -> /api/firmware satiri (yonetici)
const updBusy = {};         // cihaz -> guncelleme komutu gonderilme zamani
const newCards = new Map(); // gecici kod -> kart
const HW_MAIN = ['ekran', 'gorunum', 'ekran_donus', 'sensor'];
const HW_LABEL = { ekran: 'Ekran', gorunum: 'Ekran teması (görünüm)', ekran_donus: 'Ekranı çevir (derece)', sensor: 'Sensör' };
const THEME_LABEL = { klasik: 'Klasik', buyuk: 'Büyük sıcaklık', detay: 'Detaylı', grafik: 'Grafik', donen: 'Dönen', kayan: 'Kayan yazı' };

// Ayar formu: hazir profil + ana secimler + "Ayrintilar" (pinler). get() -> "anahtar=deger;..."
function hwForm(entry, values) {
  const root = el('div', 'hw');
  const inputs = {};
  const setVal = (k, v) => { const i = inputs[k]; if (i && v !== undefined) i.value = v; };
  if (entry.presets && entry.presets.length) {
    const lab = el('label', '', 'Hazır profil (ekran ve pinleri doldurur)');
    const sel = el('select');
    sel.appendChild(new Option('Profil seç…', ''));
    entry.presets.forEach((p, i) => sel.appendChild(new Option(p.name, String(i))));
    sel.onchange = () => {
      const p = entry.presets[parseInt(sel.value, 10)];
      if (!p) return;
      p.kv.split(';').forEach((x) => { const j = x.indexOf('='); if (j > 0) setVal(x.slice(0, j), x.slice(j + 1)); });
    };
    lab.appendChild(sel);
    root.appendChild(lab);
  }
  const adv = document.createElement('details');
  adv.className = 'hw-adv';
  adv.appendChild(el('summary', '', 'Ayrıntılar (pinler ve diğer ayarlar)'));
  const mk = (o) => {
    const lab = el('label', '', HW_LABEL[o.key] || o.label);
    let inp;
    if (o.choices) {
      inp = el('select');
      o.choices.forEach((c) => inp.appendChild(new Option(o.key === 'gorunum' ? (THEME_LABEL[c] || c) : c, c)));
    } else {
      inp = el('input'); inp.type = 'text'; inp.maxLength = 19;
    }
    inp.value = values && values[o.key] !== undefined ? values[o.key] : o.def;
    inputs[o.key] = inp;
    lab.appendChild(inp);
    return lab;
  };
  const mainOpts = entry.opts.filter((o) => HW_MAIN.includes(o.key));
  mainOpts.sort((a, b) => HW_MAIN.indexOf(a.key) - HW_MAIN.indexOf(b.key));
  mainOpts.forEach((o) => root.appendChild(mk(o)));
  entry.opts.filter((o) => !HW_MAIN.includes(o.key)).forEach((o) => adv.appendChild(mk(o)));
  if (adv.children.length > 1) root.appendChild(adv);
  return { root, get: () => Object.entries(inputs).map(([k, i]) => k + '=' + i.value.trim()).join(';'), set: setVal };
}

async function fwRefresh() {
  if (!isAdmin()) { fwInfo = {}; markTabs(0); return; }
  try {
    const r = await api('/api/firmware');
    fwInfo = {};
    r.devices.forEach((d) => { fwInfo[d.device] = d; });
  } catch { /* sessiz */ }
}

function markTabs(newCount) {
  const upd = Object.values(fwInfo).some((d) => d.updateAvailable && d.online);
  const b = document.querySelector('#tabs button[data-view="dev"]');
  if (b) b.classList.toggle('has-dot', upd || newCount > 0);
  const cb = document.querySelector('#set-tabs [data-st="cihaz"]');
  if (cb) cb.classList.toggle('has-dot', upd);
}

// ---- yeni cihazlar (temel yazilimli, henuz rol verilmemis)
async function newDevLoad() {
  const box = $('#newdev-box');
  if (!box) return;
  if (!isAdmin()) { box.textContent = ''; newCards.clear(); markTabs(0); return; }
  let r;
  try { r = await api('/api/donanim/yeni'); } catch { return; }
  markTabs(r.yeni.length);
  const ids = new Set(r.yeni.map((d) => d.id));
  for (const [id, c] of newCards) if (!ids.has(id)) { c.root.remove(); newCards.delete(id); }
  r.yeni.forEach((d) => {
    let c = newCards.get(d.id);
    if (!c) { c = buildNewCard(d, r); newCards.set(d.id, c); box.appendChild(c.root); }
    c.status.textContent = d.kurdurum && d.kurdurum.ageSec < 600 ? d.kurdurum.text : (d.online ? 'Hazır. Ne olarak kullanılacağını seç.' : 'Çevrimdışı');
    c.badge.textContent = d.online ? 'çevrimiçi' : 'çevrimdışı';
    c.badge.className = 'badge ' + (d.online ? 'ok' : 'bad');
    c.go.disabled = !d.online || c.sending;
  });
}

function buildNewCard(d, r) {
  const root = el('div', 'card newdev');
  const head = el('div', 'row between');
  const left = el('div');
  left.append(el('div', 'dev-name', 'Yeni cihaz bulundu'),
    el('div', 'muted small', (d.grup === 'esp12' ? 'ESP-12 (4 MB)' : 'ESP-01 / Sonoff (1 MB)') + ' · temel yazılım v' + (d.fw || '?') + ' · ' + d.id));
  const badge = el('span', 'badge');
  head.append(left, badge);
  const status = el('p', 'small newdev-status');
  const roles = d.roller;
  const c = { root, badge, status, sending: false };
  root.append(head);
  if (!r.destek) { root.append(el('p', 'small', 'Bu kurulumda otomatik cihaz kurulumu kullanılamıyor.')); return c; }
  if (!roles.length) { root.append(el('p', 'small', 'Bu cihaza uygun yazılım dosyası yok. Ayarlar > Sistem güncelleme ile güncelle.')); return c; }
  const lab = el('label', '', 'Bu cihaz ne olarak kullanılacak?');
  const sel = el('select');
  roles.forEach((x) => sel.appendChild(new Option(x.ad, x.key)));
  lab.appendChild(sel);
  const nameLab = el('label', '', 'Cihaz adı');
  const name = el('input'); name.type = 'text'; name.maxLength = 40; name.placeholder = 'Salon prizi';
  nameLab.appendChild(name);
  const formBox = el('div');
  let form = null;
  const roleOf = () => roles.find((x) => x.key === sel.value);
  const draw = () => {
    formBox.textContent = '';
    const entry = r.katalog[sel.value] || { opts: [], presets: [] };
    form = hwForm(entry, null);
    if (entry.presets && entry.presets.length) {      // varsayilan: ilk hazir profil
      const s = form.root.querySelector('select');
      if (s) { s.value = '0'; s.onchange(); }
    }
    formBox.appendChild(form.root);
    nameLab.hidden = roleOf().rol !== 'genel';
  };
  sel.onchange = draw;
  draw();
  const go = el('button', 'btn primary', 'Onayla ve yükle');
  c.go = go;
  go.onclick = async () => {
    const x = roleOf();
    if (x.rol === 'genel' && !name.value.trim()) return toast('Cihaza bir ad ver', true);
    if (!confirm(x.ad + ' olarak kurulsun mu? Yazılım cihaza kablosuz yüklenir, bir dakika kadar sürer ve cihaz yeniden başlar.')) return;
    c.sending = true; go.disabled = true;
    try {
      await api('/api/donanim/kur', 'POST', { id: d.id, key: x.key, ad: name.value.trim(), kv: form.get() });
      status.textContent = 'Komut gönderildi, cihaz yazılımı indiriyor…';
      toast('Kurulum başladı');
      setTimeout(() => { c.sending = false; loadDevices(); }, 90000);
    } catch (e) { c.sending = false; go.disabled = false; toast(e.message, true); }
  };
  const del = el('button', 'mini del', 'Listeden kaldır');
  del.onclick = async () => { try { await api('/api/donanim/yeni/' + encodeURIComponent(d.id), 'DELETE'); newDevLoad(); } catch (e) { toast(e.message, true); } };
  root.append(lab, nameLab, formBox, status, el('div', 'row', ''));
  root.lastChild.append(go, del);
  return c;
}

// ---- calisan cihazin donanim ayari (oda / kombi / cihaz:<kod>) ve guncelleme
async function hwOpen(devKey, mount, label) {
  if (mount.dataset.open) { mount.textContent = ''; delete mount.dataset.open; return; }
  try {
    const r = await api('/api/donanim/' + encodeURIComponent(devKey));
    mount.dataset.open = '1';
    mount.textContent = '';
    if (!r.opts.length) { mount.append(el('p', 'small muted', 'Bu cihazın değiştirilebilir donanım ayarı yok.')); return; }
    if (!r.known) { mount.append(el('p', 'small muted', 'Cihaz henüz ayarlarını bildirmedi. Yazılımı güncelleyip birkaç dakika bekle.')); return; }
    const form = hwForm(r, r.values);
    const st = el('p', 'small');
    const go = el('button', 'btn primary', 'Ayarları uygula');
    go.onclick = async () => {
      if (!confirm((label || r.label) + ' ayarları uygulansın mı? Cihaz yeniden başlar.' + (devKey === 'kombi' || r.rolKey === 'genel' ? ' Röle kısa süre kapanır.' : ''))) return;
      go.disabled = true;
      try {
        const o = await api('/api/donanim/' + encodeURIComponent(devKey), 'POST', { kv: form.get() });
        st.textContent = o.sleepy ? 'Ayar bırakıldı; pilli cihaz uyanınca uygular (birkaç dakika sürebilir).' : 'Ayar gönderildi, cihaz yeniden başlıyor…';
        toast('Ayar gönderildi');
      } catch (e) { toast(e.message, true); }
      setTimeout(() => { go.disabled = false; }, 4000);
    };
    mount.append(form.root, st, go);
  } catch (e) { toast(e.message, true); }
}

async function updSend(row) {
  const warn = row.device === 'kombi' || row.device.startsWith('cihaz:') ? '\n\nGüncellenirken röle kısa süre KAPANIR.' : row.sleepy ? '\n\nPilli cihaz uyuyor: bir sonraki uyanışta güncellenir.' : '';
  if (!confirm(row.label + ' güncellensin mi? (v' + (row.installed || '?') + ' → v' + row.available + ')' + warn)) return;
  try {
    await api('/api/firmware/update', 'POST', { device: row.device, force: row.unknownInstalled });
    updBusy[row.device] = Date.now();
    toast('Güncelleme gönderildi, cihaz indiriyor…');
  } catch (e) { toast(e.message, true); }
  loadDevices();
}

// ------------------------------------------------------------ ana ekran kartlari (boyutu ve yeri secilebilir)
const W_SYS = {
  termostat: { t: 'Termostat', d: 'Kadran, sıcaklık ve hedef', min: 'm' },
  kontrol: { t: 'Hızlı ayar', d: 'Hedefi değiştir, otomatik / kapalı', min: 'm' },
  tatil: { t: 'Tatil modu', d: 'Evden çıkarken', min: 'm' },
  gecmis: { t: 'Sıcaklık geçmişi', d: 'Grafik', min: 'm' },
  isitma: { t: 'Isıtma süresi', d: 'Günlük kombi çalışma süresi', min: 'm' },
  oda: { t: 'Oda sıcaklığı', d: 'Sıcaklık ve nem', min: 's' },
  kombi: { t: 'Kombi durumu', d: 'Çalışıyor veya duruyor', min: 's' },
  tarih: { t: 'Tarih', d: 'Bugün, gün ve hicri tarih', min: 's', info: 1 },
  hava: { t: 'Hava durumu', d: 'Konuma göre anlık ve 4 günlük', min: 's', info: 1 },
  namaz: { t: 'Namaz vakitleri', d: 'Konuma göre günlük vakitler', min: 'm', info: 1 },
};
const W_CAMS = [1, 2, 3, 4];
const W_SIZE = { xs: 'Çok küçük', s: 'Küçük', sm: 'Küçük+', m: 'Orta', ml: 'Orta+', l: 'Büyük', xl: 'Tam' };
const W_ORD = ['xs', 's', 'sm', 'm', 'ml', 'l', 'xl'];
const W_LBL = { tablet: { s: 'S', sm: 'S+', m: 'M', ml: 'M+', l: 'L', xl: 'Tam' }, phone: { xs: '⅓', s: '½', sm: '⅔', m: 'Tam' } };
const wMq = window.matchMedia('(min-width: 900px)');
const wCls = () => (wMq.matches ? 'tablet' : 'phone');
const wPool = {};          // sistem karti -> eleman
const wDevs = new Map();   // cihaz kodu -> kart
const wCams = new Map();
let wLayout = null, wEditing = false;

const wSizes = (id) => {
  const min = id.startsWith('dev:') || id.startsWith('cam:') ? 's' : W_SYS[id].min;
  const all = wCls() === 'phone' ? ['xs', 's', 'sm', 'm'] : ['s', 'sm', 'm', 'ml', 'l', 'xl'];
  const lo = W_ORD.indexOf(min);
  return all.filter((x) => W_ORD.indexOf(x) >= lo);
};
const wBigDev = (s) => (wCls() === 'phone' ? s === 'm' : s === 'ml' || s === 'l' || s === 'xl');
const wNearest = (id, s) => {
  const ok = wSizes(id), i = W_ORD.indexOf(s);
  return ok.reduce((b, x) => (Math.abs(W_ORD.indexOf(x) - i) < Math.abs(W_ORD.indexOf(b) - i) ? x : b), ok[0]);
};

function wDefault() {
  const tablet = wCls() === 'tablet';
  return ['termostat', 'kontrol', 'tatil', 'gecmis', 'isitma'].map((id) => ({ id, s: tablet && id === 'isitma' ? 'xl' : 'm' }));
}
function wValid(id) {
  if (id.startsWith('dev:')) return /^dev:[\w-]+$/.test(id);
  if (id.startsWith('cam:')) return W_CAMS.includes(parseInt(id.slice(4), 10));
  return !!W_SYS[id];
}
function wLoad() {
  let l = null;
  try { l = JSON.parse(localStorage.getItem('ev-layout-' + wCls()) || 'null'); } catch { /* yok say */ }
  if (!Array.isArray(l) || !l.length) l = wDefault();
  l = l.filter((it, i) => it && typeof it.id === 'string' && wValid(it.id) && l.findIndex((x) => x.id === it.id) === i);
  l.forEach((it) => { if (!wSizes(it.id).includes(it.s)) it.s = wNearest(it.id, it.s); });
  wLayout = l;
}
function wSave() { try { localStorage.setItem('ev-layout-' + wCls(), JSON.stringify(wLayout)); } catch { /* yok say */ } }

function wTile(id, title) {
  const r = el('section', 'w wdev');
  r.dataset.w = id;
  const head = el('div', 'w-head');
  const name = el('div', 'w-name', title);
  const dot = el('span', 'w-dot');
  head.append(name, dot);
  const val = el('div', 'w-val');
  const sub = el('div', 'w-sub');
  r.append(head, val, sub);
  return { root: r, name, dot, val, sub };
}

function wDevEl(slug) {
  const d = devices.find((x) => x.slug === slug);
  if (!d) return null;
  let c = wDevs.get(slug);
  if (!c) {
    c = wTile('dev:' + slug, d.name);
    c.id = d.id;
    c.sw = el('button', 'btn w-sw');
    c.sw.type = 'button';
    c.sw.onclick = async () => {
      const cur = curDev(c.id);
      c.sw.disabled = true;
      try { await api(`/api/devices/${c.id}/komut`, 'POST', { payload: cur && cur.sw === 'ON' ? 'OFF' : 'ON' }); setTimeout(() => loadDevices(true), 600); } catch (e) { toast(e.message, true); }
      setTimeout(() => { c.sw.disabled = false; }, 1200);
    };
    c.canvas = el('canvas'); c.canvas.height = 130; c.canvas.hidden = true;
    c.chartAt = 0; c.chartOpen = false;
    c.root.append(c.canvas, c.sw);
    wDevs.set(slug, c);
  }
  wDevUpdate(c, d);
  return c.root;
}
function wDevUpdate(c, d) {
  c.name.textContent = d.name;
  c.dot.classList.toggle('on', !!d.online);
  const sensor = hasSensor(d.kind) || d.t !== null;
  const power = d.p !== null || d.e !== null;
  c.val.textContent = '';
  c.val.classList.toggle('w-off', !d.online);
  const sub = [];
  if (sensor) {
    c.val.textContent = d.t !== null ? d.t.toFixed(1) + '°' : '--';
    if (d.h !== null) sub.push('Nem %' + Math.round(d.h));
  } else if (power && d.p !== null) {
    c.val.textContent = Math.round(d.p) + ' W';
  } else if (hasSwitch(d.kind)) {
    c.val.textContent = d.sw === 'ON' ? 'Açık' : d.sw === 'OFF' ? 'Kapalı' : '--';
  }
  if (power) {
    if (sensor || !hasSwitch(d.kind)) { /* guc ana deger degilse alta */ }
    if (sensor && d.p !== null) sub.push(Math.round(d.p) + ' W');
    if (d.v !== null) sub.push(Math.round(d.v) + ' V');
    if (d.i !== null) sub.push(d.i.toFixed(2).replace('.', ',') + ' A');
    if (d.e !== null) sub.push(d.e.toFixed(1).replace('.', ',') + ' kWh');
  }
  if (!d.online) sub.unshift('çevrimdışı');
  c.sub.textContent = sub.join(' · ');
  c.sw.hidden = !hasSwitch(d.kind);
  c.sw.textContent = d.sw === 'ON' ? 'AÇIK · kapat' : d.sw === 'OFF' ? 'KAPALI · aç' : 'Durum bilinmiyor · aç';
  c.sw.classList.toggle('on', d.sw === 'ON');
  const big = wBigDev(c.root.dataset.s) && sensor;
  c.canvas.hidden = !big;
  c.chartOpen = big;
  if (big && Date.now() - c.chartAt > 60000) refreshDevChart(c);
}

function wCamEl(n) {
  let c = wCams.get(n);
  if (!c) {
    const r = el('section', 'w wcam');
    r.dataset.w = 'cam:' + n;
    const head = el('div', 'w-head');
    head.append(el('div', 'w-name', 'Kamera ' + n), el('span', 'badge', 'yakında'));
    const tile = el('div', 'cam-tile empty');
    tile.innerHTML = '<div class="cam-ph"><svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M15 10.5l6-3v9l-6-3"/></svg><b>Kamera eklenmedi</b></div>';
    r.append(head, tile);
    c = { root: r };
    wCams.set(n, c);
  }
  return c.root;
}

function wSysEl(id) {
  if (wPool[id]) return wPool[id].root || wPool[id];
  if (W_SYS[id] && W_SYS[id].info) {
    const c = bBuild(id);
    wPool[id] = c;
    bRender(); if (id === 'hava') bLoadWx(); if (id === 'namaz') bLoadNz();
    return c.root;
  }
  if (id === 'oda' || id === 'kombi') {
    const c = wTile(id, W_SYS[id].t);
    wPool[id] = c;
    wRenderSys();
    return c.root;
  }
  return null;
}

function wRenderSys() {
  if (!state) return;
  const s = state;
  const o = wPool.oda;
  if (o) {
    o.dot.classList.toggle('on', !!s.oda.online);
    o.val.textContent = s.oda.t === null ? '--.-°' : fmt1(s.oda.t) + '°';
    o.val.classList.toggle('w-off', !s.oda.online || s.oda.t === null);
    o.sub.textContent = (s.oda.h !== null ? 'Nem %' + Math.round(s.oda.h) + ' · ' : '') + 'hedef ' + fmt1(s.hedef) + '°';
  }
  const k = wPool.kombi;
  if (k) {
    k.dot.classList.toggle('on', !!s.kombi.online);
    k.val.textContent = !s.kombi.online ? 'Çevrimdışı' : s.kombi.durum === 'ON' ? 'Çalışıyor' : 'Duruyor';
    k.val.classList.toggle('w-off', !s.kombi.online);
    k.sub.textContent = 'Bugün ' + ($('#t-heat').textContent || '--');
  }
}

// ------------------------------------------------------------ bilgi kartlari: tarih, hava durumu, namaz vakitleri
const B_CITIES = [
  ['İstanbul', 41.0082, 28.9784], ['Ankara', 39.9334, 32.8597], ['İzmir', 38.4237, 27.1428], ['Bursa', 40.1885, 29.061],
  ['Antalya', 36.8969, 30.7133], ['Adana', 37.0, 35.3213], ['Konya', 37.8746, 32.4932], ['Gaziantep', 37.0662, 37.3833],
  ['Kayseri', 38.7312, 35.4787], ['Trabzon', 41.0027, 39.7168], ['Diyarbakır', 37.9144, 40.2306], ['Samsun', 41.2867, 36.33],
];
const B_WX = {
  0: ['☀️', 'Açık'], 1: ['🌤️', 'Çoğunlukla açık'], 2: ['⛅', 'Parçalı bulutlu'], 3: ['☁️', 'Kapalı'], 45: ['🌫️', 'Sisli'], 48: ['🌫️', 'Kırağılı sis'],
  51: ['🌦️', 'Hafif çisenti'], 53: ['🌦️', 'Çisenti'], 55: ['🌦️', 'Yoğun çisenti'], 56: ['🌧️', 'Donan çisenti'], 57: ['🌧️', 'Donan çisenti'],
  61: ['🌧️', 'Hafif yağmur'], 63: ['🌧️', 'Yağmur'], 65: ['🌧️', 'Şiddetli yağmur'], 66: ['🌧️', 'Donan yağmur'], 67: ['🌧️', 'Donan yağmur'],
  71: ['🌨️', 'Hafif kar'], 73: ['🌨️', 'Kar'], 75: ['❄️', 'Yoğun kar'], 77: ['🌨️', 'Kar taneleri'],
  80: ['🌦️', 'Sağanak'], 81: ['🌧️', 'Sağanak'], 82: ['⛈️', 'Şiddetli sağanak'], 85: ['🌨️', 'Kar sağanağı'], 86: ['❄️', 'Kar sağanağı'],
  95: ['⛈️', 'Gök gürültülü fırtına'], 96: ['⛈️', 'Dolu'], 99: ['⛈️', 'Şiddetli dolu'],
};
const B_VAKIT = [['Fajr', 'İmsak'], ['Sunrise', 'Güneş'], ['Dhuhr', 'Öğle'], ['Asr', 'İkindi'], ['Maghrib', 'Akşam'], ['Isha', 'Yatsı']];
let bLoc = { name: 'İstanbul', lat: 41.0082, lon: 28.9784 };
try { const l = JSON.parse(localStorage.getItem('ev-loc') || 'null'); if (l && isFinite(l.lat) && isFinite(l.lon) && typeof l.name === 'string') bLoc = l; } catch { /* yok say */ }
const bKey = () => bLoc.lat.toFixed(2) + ',' + bLoc.lon.toFixed(2);
const bGet = (k) => { try { const c = JSON.parse(localStorage.getItem(k) || 'null'); return c && c.key === bKey() ? c : null; } catch { return null; } };
const bPut = (k, o) => { try { localStorage.setItem(k, JSON.stringify(Object.assign({ key: bKey(), t: Date.now() }, o))); } catch { /* yok say */ } };
let bWx = bGet('ev-wx'), bNz = bGet('ev-nz'), bBusy = {};

async function bJson(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 10000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}

// Internet yokken de calisan yaklasik namaz hesabi (Diyanet acilari: imsak 18, yatsi 17)
function bNamazHesap(lat, lon, date) {
  const R = Math.PI / 180, tz = -date.getTimezoneOffset() / 60;
  const fix = (a, m) => ((a % m) + m) % m;
  const D = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000 + 2440587.5 - lon / 360 - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(g * R) + 0.02 * Math.sin(2 * g * R), 360), e = 23.439 - 0.00000036 * D;
  const ra = fix(Math.atan2(Math.cos(e * R) * Math.sin(L * R), Math.cos(L * R)) / R / 15, 24);
  const eqt = q / 15 - ra, decl = Math.asin(Math.sin(e * R) * Math.sin(L * R)) / R;
  const mid = fix(12 - eqt, 24);
  const ang = (a) => Math.acos(Math.max(-1, Math.min(1, (-Math.sin(a * R) - Math.sin(decl * R) * Math.sin(lat * R)) / (Math.cos(decl * R) * Math.cos(lat * R))))) / R / 15;
  const asrA = -Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl) * R))) / R;
  const asr = Math.acos(Math.max(-1, Math.min(1, (Math.sin(asrA * R) - Math.sin(decl * R) * Math.sin(lat * R)) / (Math.cos(decl * R) * Math.cos(lat * R))))) / R / 15;
  const off = tz - lon / 15;
  const hm = (h) => { h = fix(h + off, 24); let m = Math.round(h * 60); m %= 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  return { Fajr: hm(mid - ang(18)), Sunrise: hm(mid - ang(0.833)), Dhuhr: hm(mid + 0.0833), Asr: hm(mid + asr), Maghrib: hm(mid + ang(0.833)), Isha: hm(mid + ang(17)) };
}

const bToday = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

async function bLoadWx(force) {
  if (bBusy.wx || (!force && bWx && Date.now() - bWx.t < 20 * 60000)) return;
  bBusy.wx = true;
  try {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + bLoc.lat + '&longitude=' + bLoc.lon +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4';
    const j = await bJson(u);
    bPut('ev-wx', { cur: j.current, day: j.daily }); bWx = bGet('ev-wx');
  } catch { /* son bilinen veri kalir */ }
  bBusy.wx = false; bRender();
}
async function bLoadNz() {
  if (bBusy.nz || (bNz && bNz.gun === bToday())) return;
  bBusy.nz = true;
  const d = new Date();
  try {
    const j = await bJson('https://api.aladhan.com/v1/timings/' + String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear() +
      '?latitude=' + bLoc.lat + '&longitude=' + bLoc.lon + '&method=13');
    const tm = {};
    B_VAKIT.forEach(([k]) => { const m = /(\d{1,2}):(\d{2})/.exec(j.data.timings[k]); tm[k] = m[1].padStart(2, '0') + ':' + m[2]; });
    bPut('ev-nz', { gun: bToday(), tm, kaynak: 'diyanet' });
  } catch {
    bPut('ev-nz', { gun: bToday(), tm: bNamazHesap(bLoc.lat, bLoc.lon, d), kaynak: 'hesap' });
  }
  bNz = bGet('ev-nz'); bBusy.nz = false; bRender();
}

function bHeader(now) {
  const dEl = document.getElementById('hd-date'), wEl = document.getElementById('hd-wx');
  if (dEl) {
    const uz = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    const kz = now.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
    if (dEl.dataset.k !== uz) { dEl.dataset.k = uz; dEl.textContent = ''; const a = el('span', 'd-long', uz), b = el('span', 'd-short', kz); dEl.append(a, b); }
  }
  if (wEl) {
    if (!bWx) { wEl.hidden = true; return; }
    const c = bWx.cur, info = B_WX[c.weather_code] || ['🌡️', ''];
    wEl.hidden = false;
    wEl.textContent = '';
    wEl.title = bLoc.name + ' · ' + info[1];
    const dd = bWx.day;
    wEl.append(el('span', 'wx-i', info[0]), el('b', '', Math.round(c.temperature_2m) + '°'),
      el('small', '', dd ? Math.round(dd.temperature_2m_max[0]) + '° / ' + Math.round(dd.temperature_2m_min[0]) + '°' : ''));
  }
}

function bRender() {
  const now = new Date();
  bHeader(now);
  const t = wPool.tarih;
  if (t) {
    t.day.textContent = now.getDate();
    t.mon.textContent = now.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
    t.wk.textContent = now.toLocaleDateString('tr-TR', { weekday: 'long' });
    let h = '';
    try { h = now.toLocaleDateString('tr-TR-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/ (H|AH)$/, ''); } catch { /* yok say */ }
    t.hic.textContent = h;
  }
  const w = wPool.hava;
  if (w) {
    w.city.textContent = bLoc.name;
    w.fc.textContent = '';
    if (!bWx) { w.val.textContent = '--°'; w.sub.textContent = 'Veri bekleniyor (internet gerekir)'; w.ico.textContent = '🌡️'; w.det.textContent = ''; }
    else {
      const c = bWx.cur, info = B_WX[c.weather_code] || ['🌡️', ''];
      w.ico.textContent = info[0];
      w.val.textContent = Math.round(c.temperature_2m) + '°';
      w.sub.textContent = info[1] + ' · hissedilen ' + Math.round(c.apparent_temperature) + '°';
      w.det.textContent = 'Nem %' + Math.round(c.relative_humidity_2m) + ' · rüzgâr ' + Math.round(c.wind_speed_10m) + ' km/sa' + (Date.now() - bWx.t > 3 * 3600e3 ? ' · eski veri' : '');
      const dd = bWx.day;
      for (let i = 0; i < Math.min(4, dd.time.length); i++) {
        const day = new Date(dd.time[i] + 'T12:00');
        const it = el('div', 'fc-day');
        it.append(el('span', '', i === 0 ? 'Bugün' : day.toLocaleDateString('tr-TR', { weekday: 'short' })), el('b', '', (B_WX[dd.weather_code[i]] || ['🌡️'])[0]),
          el('span', '', Math.round(dd.temperature_2m_max[i]) + '° / ' + Math.round(dd.temperature_2m_min[i]) + '°'));
        w.fc.appendChild(it);
      }
    }
  }
  const n = wPool.namaz;
  if (n) {
    n.list.textContent = '';
    if (!bNz) { n.city.textContent = bLoc.name; n.next.textContent = 'Hesaplanıyor…'; n.left.textContent = ''; }
    else {
      n.city.textContent = bLoc.name + ' · ' + (bNz.kaynak === 'diyanet' ? 'Diyanet' : 'yaklaşık hesap');
      const mins = B_VAKIT.map(([k]) => { const [h, m] = bNz.tm[k].split(':').map(Number); return h * 60 + m; });
      const cur = now.getHours() * 60 + now.getMinutes();
      let nx = mins.findIndex((m) => m > cur), left;
      if (nx < 0) { nx = 0; left = mins[0] + 1440 - cur; } else left = mins[nx] - cur;
      n.next.textContent = B_VAKIT[nx][1] + ' vaktine';
      n.left.textContent = (left >= 60 ? Math.floor(left / 60) + ' sa ' : '') + (left % 60) + ' dk';
      B_VAKIT.forEach(([k, ad], i) => {
        const r = el('div', 'nz-row' + (i === nx ? ' next' : ''));
        r.append(el('span', '', ad), el('b', '', bNz.tm[k]));
        n.list.appendChild(r);
      });
    }
  }
}

function bGear(head) {
  const b = el('button', 'mini w-gear', '📍'); b.type = 'button'; b.title = 'Konumu değiştir';
  b.onclick = bSheet; head.appendChild(b);
}
function bBuild(id) {
  const r = el('section', 'w winfo winfo-' + id); r.dataset.w = id;
  if (id === 'tarih') {
    const c = { root: r, day: el('div', 'dt-day'), mon: el('div', 'dt-mon'), wk: el('div', 'dt-wk'), hic: el('div', 'w-sub') };
    const left = el('div', 'dt-box'); left.append(c.day);
    const right = el('div', 'dt-txt'); right.append(c.wk, c.mon, c.hic);
    const row = el('div', 'dt-row'); row.append(left, right);
    r.append(row); return c;
  }
  if (id === 'hava') {
    const head = el('div', 'w-head'); const city = el('div', 'w-name'); head.append(city); bGear(head);
    const main = el('div', 'wx-main'); const ico = el('span', 'wx-ico'); const val = el('div', 'w-val');
    const c = { root: r, city, ico, val, sub: el('div', 'w-sub'), det: el('div', 'w-sub'), fc: el('div', 'wx-fc') };
    const txt = el('div', 'wx-txt'); txt.append(c.sub, c.det);
    main.append(ico, val, txt);
    const body = el('div', 'wx-body'); body.append(main, c.fc);
    r.append(head, body); return c;
  }
  const head = el('div', 'w-head'); const nm = el('div', 'w-name', 'Namaz vakitleri'); head.append(nm); bGear(head);
  const c = { root: r, city: el('div', 'w-sub nz-city'), next: el('span', 'nz-next'), left: el('b', 'nz-left'), list: el('div', 'nz-list') };
  const top = el('div', 'nz-top'); top.append(c.next, c.left);
  r.append(head, top, c.list, c.city); return c;
}

function bSheet() {
  let s = document.getElementById('loc-sheet');
  if (!s) {
    s = el('div', 'w-sheet'); s.id = 'loc-sheet'; s.hidden = true;
    s.innerHTML = '<div class="w-sheet-box" role="dialog" aria-label="Konum"><div class="row between"><div class="label" style="margin:0">Konum</div><button class="mini" id="loc-close" type="button">Kapat</button></div>' +
      '<p class="muted small" id="loc-cur"></p><button class="btn primary" id="loc-gps" type="button">Konumumu bul</button>' +
      '<h4>Şehir seç</h4><div class="chips" id="loc-chips"></div>' +
      '<h4>Başka yer ara</h4><div class="row"><input type="text" id="loc-q" placeholder="İlçe veya şehir adı" autocomplete="off"><button class="btn" id="loc-go" type="button">Ara</button></div><div id="loc-res"></div></div>';
    document.body.appendChild(s);
    const set = (name, lat, lon) => {
      bLoc = { name, lat, lon };
      try { localStorage.setItem('ev-loc', JSON.stringify(bLoc)); } catch { /* yok say */ }
      bWx = bGet('ev-wx'); bNz = bGet('ev-nz'); s.hidden = true; bRender(); bLoadWx(true); bLoadNz(); toast('Konum: ' + name);
    };
    s.addEventListener('click', (e) => { if (e.target === s || e.target.id === 'loc-close') s.hidden = true; });
    B_CITIES.forEach(([n, la, lo]) => { const b = el('button', 'chip', n); b.type = 'button'; b.onclick = () => set(n, la, lo); $('#loc-chips').appendChild(b); });
    $('#loc-gps').onclick = () => {
      if (!navigator.geolocation) { toast('Bu tarayıcı konum vermiyor. Şehir seç.', true); return; }
      navigator.geolocation.getCurrentPosition((p) => set('Konumum', p.coords.latitude, p.coords.longitude),
        () => toast('Konum alınamadı. Güvenli (https) bağlantı ve izin gerekir; şehir seçebilirsin.', true), { timeout: 10000 });
    };
    const ara = async () => {
      const q = $('#loc-q').value.trim(); if (q.length < 2) return;
      const box = $('#loc-res'); box.textContent = 'Aranıyor…';
      try {
        const j = await bJson('https://geocoding-api.open-meteo.com/v1/search?count=6&language=tr&format=json&name=' + encodeURIComponent(q));
        box.textContent = '';
        if (!j.results || !j.results.length) { box.textContent = 'Sonuç yok.'; return; }
        j.results.forEach((r) => {
          const b = el('button', 'w-item'); b.type = 'button'; b.innerHTML = '<b></b><small></small>';
          b.firstChild.textContent = r.name; b.lastChild.textContent = [r.admin1, r.country].filter(Boolean).join(', ');
          b.onclick = () => set(r.name, r.latitude, r.longitude); box.appendChild(b);
        });
      } catch { box.textContent = 'Arama için internet gerekir.'; }
    };
    $('#loc-go').onclick = ara;
    $('#loc-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') ara(); });
  }
  $('#loc-cur').textContent = 'Şu an: ' + bLoc.name;
  s.hidden = false;
}

function bInit() {
  bLoadWx(); bRender();
  setInterval(() => { bRender(); bLoadWx(); if (wPool.namaz) bLoadNz(); }, 30000);
}

function wTools(e, i) {
  const old = e.querySelector(':scope > .w-tools');
  if (old) old.remove();
  if (!wEditing) return;
  const it = wLayout[i];
  const t = el('div', 'w-tools');
  const mv = el('div', 'mv');
  const bl = el('button', '', '◀'); bl.type = 'button'; bl.title = 'Öne al'; bl.disabled = i === 0;
  const br = el('button', '', '▶'); br.type = 'button'; br.title = 'Sona al'; br.disabled = i === wLayout.length - 1;
  bl.onclick = () => wMove(i, -1); br.onclick = () => wMove(i, 1);
  mv.append(bl, br);
  t.append(mv);
  const sizes = wSizes(it.id);
  if (sizes.length > 1) {
    const seg = el('div', 'seg');
    sizes.forEach((sz) => {
      const b = el('button', sz === it.s ? 'on' : '', W_LBL[wCls()][sz]);
      b.type = 'button'; b.title = W_SIZE[sz];
      b.onclick = () => { it.s = sz; wSave(); wApply(); };
      seg.appendChild(b);
    });
    t.append(seg);
  }
  const rm = el('button', 'rm', '✕'); rm.type = 'button'; rm.title = 'Kaldır';
  rm.onclick = () => { wLayout.splice(i, 1); wSave(); wApply(); };
  t.append(rm);
  e.prepend(t);
}
function wMove(i, d) {
  const j = i + d;
  if (j < 0 || j >= wLayout.length) return;
  [wLayout[i], wLayout[j]] = [wLayout[j], wLayout[i]];
  wSave(); wApply();
}

let wRO = null, wMasonRaf = 0;
function wMason() {
  cancelAnimationFrame(wMasonRaf);
  wMasonRaf = requestAnimationFrame(() => {
    const g = $('#wgrid');
    if (!g) return;
    g.classList.add('mason');
    const gap = wMq.matches ? 16 : 12;
    [...g.children].forEach((c) => {
      const v = 'span ' + Math.max(1, Math.ceil((c.offsetHeight + gap) / 4));
      if (c.style.gridRowEnd !== v) c.style.gridRowEnd = v;
    });
  });
}
function wObserve() {
  const g = $('#wgrid');
  if (!g || typeof ResizeObserver === 'undefined') return;
  if (!wRO) wRO = new ResizeObserver(wMason);
  wRO.disconnect();
  [...g.children].forEach((c) => wRO.observe(c));
  wMason();
}

function wApply() {
  const grid = $('#wgrid');
  if (!grid || !wLayout) return;
  const want = [];
  const keep = [];
  wLayout.forEach((it) => {
    let e = null;
    if (it.id.startsWith('dev:')) e = wDevEl(it.id.slice(4));
    else if (it.id.startsWith('cam:')) e = wCamEl(parseInt(it.id.slice(4), 10));
    else e = wSysEl(it.id);
    if (!e) return;
    e.dataset.s = it.s;
    want.push(e); keep.push(it);
  });
  want.forEach((e, i) => { if (grid.children[i] !== e) grid.insertBefore(e, grid.children[i] || null); });
  while (grid.children.length > want.length) grid.lastChild.remove();
  want.forEach((e, i) => wTools(e, wLayout.indexOf(keep[i])));
  // buyuk cihaz kartlarinda grafik
  wLayout.forEach((it) => { if (it.id.startsWith('dev:')) { const c = wDevs.get(it.id.slice(4)); const d = c && devices.find((x) => x.slug === it.id.slice(4)); if (c && d) wDevUpdate(c, d); } });
  wObserve();
  $('#v-home').classList.toggle('editing', wEditing);
  $('#home-add').hidden = !wEditing; $('#home-reset').hidden = !wEditing;
  $('#home-edit').textContent = wEditing ? 'Bitti' : 'Düzenle';
  $('#home-hint').textContent = wEditing ? '◀ ▶ ile sırala, boyutu seç, ✕ ile kaldır.' : '';
  if (!wEditing && wLayout.length === 0) $('#home-hint').textContent = 'Ana ekran boş. Düzenle > Kart ekle ile başla.';
  if (currentView === 'home') { drawChart(); }
}

const wHasDevs = () => !!wLayout && wLayout.some((it) => it.id.startsWith('dev:'));

function wSheet() {
  const box = $('#w-sheet-list');
  box.textContent = '';
  const placed = new Set(wLayout.map((x) => x.id));
  const add = (id, s) => { wLayout.push({ id, s }); wSave(); wApply(); $('#w-sheet').hidden = true; toast('Kart eklendi'); };
  const group = (title, items) => {
    if (!items.length) return;
    box.appendChild(el('h4', '', title));
    items.forEach(([id, name, desc, s]) => {
      const b = el('button', 'w-item');
      b.type = 'button';
      b.innerHTML = '<b></b><small></small>';
      b.firstChild.textContent = name; b.lastChild.textContent = desc || '';
      b.onclick = () => add(id, s);
      box.appendChild(b);
    });
  };
  const sysItems = (info) => Object.entries(W_SYS).filter(([id, m]) => !placed.has(id) && !!m.info === info).map(([id, m]) => [id, m.t, m.d, m.min === 's' ? 's' : 'm']);
  group('Ev ve termostat', sysItems(false));
  group('Bilgi (tarih, hava, namaz)', sysItems(true));
  group('Cihazlar (priz, röle, sensör)', devices.filter((d) => !placed.has('dev:' + d.slug)).map((d) => ['dev:' + d.slug, d.name, KIND_LABEL[d.kind], 's']));
  group('Kameralar', W_CAMS.filter((n) => !placed.has('cam:' + n)).map((n) => ['cam:' + n, 'Kamera ' + n, 'Henüz bağlı değil', 's']));
  if (!box.children.length) box.appendChild(el('p', 'muted small', 'Eklenecek başka kart kalmadı.'));
  $('#w-sheet').hidden = false;
}

function wInit() {
  $$('#wgrid > [data-w]').forEach((e) => { wPool[e.dataset.w] = e; });
  wLoad();
  wApply();
  $('#home-edit').addEventListener('click', () => { wEditing = !wEditing; wApply(); if (wEditing && !devices.length) loadDevices(true); });
  $('#home-add').addEventListener('click', () => { if (!devices.length) loadDevices(true).then(wSheet); else wSheet(); });
  $('#home-reset').addEventListener('click', () => { if (confirm('Ana ekran varsayılan düzene dönsün mü?')) { wLayout = wDefault(); wSave(); wApply(); } });
  $('#w-sheet-close').addEventListener('click', () => { $('#w-sheet').hidden = true; });
  $('#w-sheet').addEventListener('click', (e) => { if (e.target.id === 'w-sheet') $('#w-sheet').hidden = true; });
  wMq.addEventListener('change', () => { wLoad(); wApply(); });
  bInit();
  loadDevices(true);
}

// ------------------------------------------------------------ cihaz eslestirme (yonetici)
let pairTimer = null;
async function pairLoad() {
  if (!isAdmin()) return;
  const card = $('#pair-card');
  try {
    const r = await api('/api/eslestir/durum');
    card.hidden = !r.destek;
    if (!r.destek) return;
    const msg = $('#pair-msg');
    if (r.acik) {
      const m = Math.floor(r.kalanSn / 60), s = String(r.kalanSn % 60).padStart(2, '0');
      msg.textContent = 'Eşleştirme açık, kalan ' + m + ':' + s + '. Şimdi cihazı aç.';
    } else {
      msg.textContent = 'Eşleştirme kapalı.';
    }
    $('#pair-open').hidden = r.acik;
    $('#pair-close').hidden = !r.acik;
    const ul = $('#pair-list');
    ul.textContent = '';
    for (const d of r.son) {
      const li = document.createElement('li');
      const t = new Date(d.t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      li.textContent = d.id + ' (' + d.rol + ') eşleşti, ' + t;
      ul.appendChild(li);
    }
    clearTimeout(pairTimer);
    if (r.acik) pairTimer = setTimeout(pairLoad, 3000);
  } catch { /* sessiz */ }
}
async function pairSet(open) {
  try {
    await api(open ? '/api/eslestir/ac' : '/api/eslestir/kapat', 'POST', open ? { dakika: 10 } : {});
    toast(open ? 'Eşleştirme açıldı' : 'Eşleştirme kapatıldı');
  } catch (e) { toast(e.message, true); }
  pairLoad();
}

// ------------------------------------------------------------ baslangic
function bind() {
  $('#login-form').addEventListener('submit', onLogin);
  $('#sys-check').addEventListener('click', () => sysCheck(true, false));
  // Ayarlar alt sekmeleri ve kamera izgarasi
  const setTab = (t) => {
    $('#v-set').dataset.tab = t;
    $$('#set-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.st === t));
    try { localStorage.setItem('set-tab', t); } catch { /* yok say */ }
    if (t === 'gunluk') logLoad();
    if (t === 'sistem') srvLoad();
  };
  $$('#set-tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.st)));
  let st0 = 'hesap'; try { st0 = localStorage.getItem('set-tab') || st0; } catch { /* yok say */ }
  setTab(st0 !== 'gunluk' && $('#set-tabs [data-st="' + st0 + '"]') ? st0 : 'hesap');
  const camCols = (c) => {
    $('#cam-grid').dataset.cols = c;
    $$('#cam-cols button').forEach((b) => b.classList.toggle('on', b.dataset.c === String(c)));
    try { localStorage.setItem('cam-cols', String(c)); } catch { /* yok say */ }
  };
  $$('#cam-cols button').forEach((b) => b.addEventListener('click', () => camCols(b.dataset.c)));
  try { const c0 = localStorage.getItem('cam-cols'); if (c0) camCols(c0); } catch { /* yok say */ }
  $('#pair-open').addEventListener('click', () => pairSet(true));
  $('#pair-close').addEventListener('click', () => pairSet(false));
  $('#sys-apply').addEventListener('click', sysApply);
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  initDial();
  $$('.steps button').forEach((b) => b.addEventListener('click', () => adjustHedef(parseFloat(b.dataset.d))));
  $$('#seg-mode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $$('#seg-range button').forEach((b) => b.addEventListener('click', () => {
    histHours = parseInt(b.dataset.h, 10);
    $$('#seg-range button').forEach((x) => x.classList.toggle('on', x === b));
    loadHistory();
  }));
  $('#nc-btn').addEventListener('click', () => ncOpen());
  $('#nc-close').addEventListener('click', ncClose);
  $('#nc').addEventListener('click', (e) => { if (e.target === $('#nc')) ncClose(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#nc').hidden) ncClose(); });
  $$('#nc-tabs button').forEach((b) => b.addEventListener('click', () => { ncTab = b.dataset.t; ncRender(); }));
  $('#nc-set').addEventListener('click', () => { ncClose(); showView('set'); const hb = document.querySelector('#set-tabs [data-st="hesap"]'); if (hb) hb.click(); });
  $('#nc-clear').addEventListener('click', async () => { try { await api('/api/bildirimler', 'DELETE'); ncItems = []; ncRender(); ncBell(); } catch (e) { toast(e.message, true); } });
  window.addEventListener('hashchange', goHash);
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.go && me) { showView(e.data.go); ncLoad(); } });
  $('#push-toggle').addEventListener('click', pushToggle);
  $('#push-test').addEventListener('click', pushTest);
  $('#away-start').addEventListener('click', startAway);
  $('#away-stop').addEventListener('click', stopAway);
  $$('#seg-stats button').forEach((b) => b.addEventListener('click', () => {
    statsDays = parseInt(b.dataset.d, 10);
    $$('#seg-stats button').forEach((x) => x.classList.toggle('on', x === b));
    loadStats();
  }));
  $('#sched-form').addEventListener('submit', addSchedule);
  $('#user-form').addEventListener('submit', addUser);
  $('#set-save').addEventListener('click', saveSettings);
  $('#cal-manual').addEventListener('click', () => {
    const o = parseFloat($('#cal-offset').value), g = parseFloat($('#cal-gain').value);
    if (!Number.isFinite(o) || !Number.isFinite(g)) return toast('Geçerli sayı gir', true);
    applyCal(o, g);
  });
  $('#cal-clear').addEventListener('click', () => { calPoints = []; renderCalPoints(); applyCal(0, 1, 'Kalibrasyon sıfırlandı'); });
  $('#cal-add').addEventListener('click', calAdd);
  $('#cal-apply1').addEventListener('click', calApply1);
  $('#cal-apply2').addEventListener('click', calApply2);
  $('#logout').addEventListener('click', () => logout(false));

  $('#dev-add-btn').addEventListener('click', () => { hideAddPanels(); $('#dev-add-menu').hidden = false; });
  $('#dev-add-close').addEventListener('click', hideAddPanels);
  $$('#dev-add-menu .choice').forEach((b) => b.addEventListener('click', () => {
    const w = b.dataset.add;
    if (w === 'native' || w === 'mqtt') return openDevForm(w);
    hideAddPanels();
    if (w === 'temel') { const wrap = $('#dev-pair-wrap'); wrap.appendChild($('#pair-card')); wrap.hidden = false; $('#pair-card').hidden = false; pairLoad(); }
    if (w === 'bos') openLoader();
    if (w === 'sonoff') { $('#sonoff-card').hidden = false; updateSonoff(); }
  }));
  $('#sn-model').addEventListener('change', updateSonoff);
  $('#sn-loader').addEventListener('click', openLoader);
  $('#sn-add').addEventListener('click', async () => { await openDevForm('native'); $('#df-kind').value = $('#sn-model').value === 'th' ? 'switch_sensor' : 'switch'; });
  $('#loader-open').addEventListener('click', openLoader);
  $('#dd-back').addEventListener('click', closeDetail);
  $('#dd-rename').addEventListener('click', () => { const d = detailKey && detailKey[0] === 'd' && curDev(parseInt(detailKey.slice(1), 10)); if (d) renameDevice(d); });
  $('#log-refresh').addEventListener('click', logLoad);
  $('#log-clear').addEventListener('click', async () => { if (!confirm('Günlük temizlensin mi?')) return; try { await api('/api/gunluk', 'DELETE'); logLoad(); } catch (e) { toast(e.message, true); } });
  $('#log-copy').addEventListener('click', () => {
    const t = $$('#log-list .log-row').map((r) => r.textContent).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Kopyalandı'), () => toast('Kopyalanamadı', true));
  });
  $$('#log-lvl button').forEach((b) => b.addEventListener('click', () => { logLvl = b.dataset.l; $$('#log-lvl button').forEach((x) => x.classList.toggle('on', x === b)); logLoad(); }));
  const foldNav = (on) => { document.body.classList.toggle('nav-min', on); try { localStorage.setItem('nav-min', on ? '1' : ''); } catch { /* yok say */ } };
  try { foldNav(!!localStorage.getItem('nav-min')); } catch { /* yok say */ }
  $('#nav-fold').addEventListener('click', () => foldNav(!document.body.classList.contains('nav-min')));
  $('#df-cancel').addEventListener('click', closeDevForm);
  $('#df-driver').addEventListener('change', updateDriverUi);
  $('#df-preset').addEventListener('change', renderPresetFields);
  $('#dev-form').addEventListener('submit', addDevice);
  $('#dev-new-close').addEventListener('click', () => { $('#dev-new-info').hidden = true; });

  window.addEventListener('resize', drawChart);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) poll(); });
  buildDayPicker();
}

async function init() {
  bind();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* yoksay */ });
  }
  if (token) {
    try { await startApp(); return; } catch { /* token gecersiz olabilir */ }
  }
  showLogin();
}

init();

/* ---------- TX6 komutları (yalnız yönetici) ---------- */
let cmdReady = false, termToken = '';
function cmdShow(pre, r) {
  pre.hidden = false;
  pre.textContent = (r.cikti || '(çıktı yok)').trimEnd() + '\n\n[çıkış ' + r.kod + ' · ' + (r.sure / 1000).toFixed(1) + ' sn]';
  pre.scrollTop = pre.scrollHeight;
}
async function cmdInit() {
  if (cmdReady) return; cmdReady = true;
  const grid = $('#cmd-grid'), out = $('#cmd-out');
  try {
    const r = await api('/api/komutlar');
    r.komutlar.forEach((k) => {
      const b = el('button', 'cmd-btn'); b.type = 'button'; b.append(el('b', '', k.ad), el('span', '', k.aciklama));
      b.onclick = async () => {
        if (k.onay && !confirm(k.ad + ' çalıştırılsın mı?\n' + k.aciklama)) return;
        b.disabled = true; out.hidden = false; out.textContent = 'Çalışıyor…';
        try { cmdShow(out, await api('/api/komut', 'POST', { id: k.id })); }
        catch (e) { out.textContent = e.message; if (k.id === 'api-yeniden') out.textContent = 'API yeniden başlıyor…'; }
        b.disabled = false;
      };
      grid.appendChild(b);
    });
  } catch (e) { cmdReady = false; grid.textContent = e.message; }
  const lock = (on) => { $('#term-lock').hidden = on; $('#term-main').hidden = !on; if (!on) termToken = ''; };
  $('#term-open').onclick = async () => {
    try { const r = await api('/api/terminal/ac', 'POST', { sifre: $('#term-pass').value }); termToken = r.token; $('#term-pass').value = ''; lock(true); $('#term-cmd').focus(); }
    catch (e) { toast(e.message, true); }
  };
  $('#term-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#term-open').click(); });
  const run = async () => {
    const inp = $('#term-cmd'), cmd = inp.value.trim(); if (!cmd) return;
    const o = $('#term-out'); inp.value = ''; o.textContent += (o.textContent ? '\n' : '') + '$ ' + cmd + '\n';
    try { const r = await api('/api/terminal/calistir', 'POST', { token: termToken, cmd }); o.textContent += (r.cikti || '').trimEnd() + (r.kod ? '\n[çıkış ' + r.kod + ']' : '') + '\n'; }
    catch (e) { o.textContent += e.message + '\n'; if (/oturumu bitti/.test(e.message)) lock(false); }
    o.scrollTop = o.scrollHeight;
  };
  $('#term-run').onclick = run;
  $('#term-cmd').addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  $('#term-clear').onclick = () => { $('#term-out').textContent = ''; };
  $('#term-close').onclick = async () => { try { await api('/api/terminal/kapat', 'POST', { token: termToken }); } catch { /* yoksay */ } lock(false); };
}

})();

// ------------------------------------------------------------ pano: saat ve tam ekran
(function () {
  const ck = document.getElementById('clock');
  function tick() { if (ck) ck.textContent = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); }
  tick(); setInterval(tick, 20000);

  // ekran acik tut: Wake Lock (yalniz https) + sessiz gizli video (http'de de calisir)
  const KA = 'ev-awake';
  const wide = window.matchMedia('(min-width: 900px)').matches;
  let on = wide;
  try { const v = localStorage.getItem(KA); if (v !== null) on = v === '1'; } catch { /* yok say */ }
  let vid = null, lock = null;
  function mkVid() {
    if (vid) return vid;
    vid = document.createElement('video');
    vid.muted = true; vid.loop = true; vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
    vid.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.02;pointer-events:none;z-index:-1';
    vid.innerHTML = '<source src="keepawake.webm" type="video/webm"><source src="keepawake.mp4" type="video/mp4">';
    vid.addEventListener('pause', () => { if (on && !document.hidden) vid.play().catch(() => {}); });
    document.body.appendChild(vid);
    return vid;
  }
  async function hold() {
    if (!on) return;
    try { await mkVid().play(); } catch { /* ilk dokunusu bekler */ }
    try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* yok say */ }
  }
  function release() { if (vid) vid.pause(); if (lock) { lock.release().catch(() => {}); lock = null; } }
  const tg = document.getElementById('ka-toggle');
  if (tg) {
    tg.checked = on;
    tg.addEventListener('change', () => { on = tg.checked; try { localStorage.setItem(KA, on ? '1' : '0'); } catch { /* yok say */ } if (on) hold(); else release(); });
  }
  ['pointerdown', 'keydown', 'touchend'].forEach((ev) => document.addEventListener(ev, hold, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { lock = null; hold(); } });
  hold();
  const fs = document.getElementById('fs-btn');
  if (fs) {
    if (!document.documentElement.requestFullscreen) fs.remove();
    else fs.addEventListener('click', () => {
      try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* yok say */ }
    });
  }
})();

