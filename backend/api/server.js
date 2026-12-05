'use strict';
/*
  AKILLI EV API
  - MQTT'ye "api" kullanicisi ile baglanir, cihazlarin son durumunu hafizada tutur
  - Telefon/web panel icin REST API sunar (JWT ile giris)
  - Sicaklik gecmisini SQLite'a yazar, haftalik programi calistirir

  MQTT konulari (on ek = evin kodu, ornek "ev1"):
    <on_ek>/oda/sicaklik   oda unitesi -> {"t":21.5,"raw":21.4,"h":45.2,"s":"ds18b20","iv":300,"b":2.87,"bp":64,"rssi":-60}
                           iv = olcum araligi (sn; prizli unite 10, pilli unite 300), b/bp = pil gerilimi ve yuzdesi,
                           sensor hatasinda "t" yerine "err":"sensor". Unite cevrimici sayilma suresi = iv x 2,5 + 30 sn.
    <on_ek>/oda/hedef      "22.0"                                                      (retained)
    <on_ek>/oda/ayar       {"sensor","offset","gain","hist","mode"}                    (retained)
    <on_ek>/oda/online     "online" / "offline"
    <on_ek>/kombi/komut    "ON"/"OFF"  (oda unitesi -> kombi)
    <on_ek>/kombi/durum    "ON"/"OFF"  (kombi gercek durum)
    <on_ek>/kombi/online   "online" / "offline"
    <on_ek>/kombi/bilgi    {"rssi":..,"uptime":..}
    <on_ek>/cihaz/<kod>/komut   "ON"/"OFF"/"TOGGLE"        (panel -> kendi cihazimiz)
    <on_ek>/cihaz/<kod>/durum   "ON"/"OFF"      (retained)  (cihaz -> panel)
    <on_ek>/cihaz/<kod>/olcum   {"t":23.4,"h":45}           (cihaz -> panel)
    <on_ek>/cihaz/<kod>/online  "online"/"offline" (LWT)
    <on_ek>/cihaz/<kod>/bilgi   {"rssi":..,"uptime":..}
    Piyasadaki hazir cihazlar (Tasmota, Shelly, ozel) kendi konularinda kalir, cihaz kaydindaki
    esleme ayarlariyla (command_topic, state_topic ...) okunur ve yonetilir.
*/

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const mqtt = require('mqtt');
const Database = require('./sqlite');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const webpush = require('web-push');
const updater = require('./updater');
const firmware = require('./firmware');
const eslestir = require('./eslestir');
const gunluk = require('./gunluk');
const sistem = require('./sistem');
gunluk.hook();

// ---------------------------------------------------------------- ayarlar
const PORT = parseInt(process.env.PORT || '3000', 10);
const JWT_SECRET = process.env.JWT_SECRET || '';
const MQTT_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const MQTT_USER = process.env.MQTT_USER || 'api';
const MQTT_PASS = process.env.MQTT_PASS || '';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'akilli-ev.db');
const HOME_PREFIX = (process.env.HOME_PREFIX || 'ev1').toLowerCase();
const HOME_TZ = process.env.HOME_TZ || 'Europe/Istanbul';
const CORS_ORIGINS = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const PANEL_DIR = process.env.PANEL_DIR || ''; // dolu ise panel (frontend) dosyalari ayni porttan sunulur
const RETENTION_DAYS = parseInt(process.env.RETENTION_DAYS || '90', 10);
const LOG_EVERY_SEC = 60; // gecmise en sik dakikada bir kayit

if (JWT_SECRET.length < 16) {
  console.error('JWT_SECRET en az 16 karakter olmali (.env dosyasini kontrol et)');
  process.exit(1);
}

const SENSORS = ['ds18b20', 'aht10', 'dht11'];
const DEFAULT_AYAR = { sensor: 'ds18b20', offset: 0, gain: 1, hist: 0.3, mode: 'auto', iv: 300 };

// ---------------------------------------------------------------- veritabani
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS homes (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, prefix TEXT UNIQUE NOT NULL,
  ayar TEXT NOT NULL, hedef REAL NOT NULL DEFAULT 21
);
CREATE TABLE IF NOT EXISTS home_users (
  home_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (home_id, user_id)
);
CREATE TABLE IF NOT EXISTS readings (
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL, ts INTEGER NOT NULL,
  t REAL, raw REAL, h REAL, hedef REAL, kombi INTEGER
);
CREATE INDEX IF NOT EXISTS idx_readings ON readings (home_id, ts);
CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL, days TEXT NOT NULL, time TEXT NOT NULL,
  hedef REAL, mode TEXT, enabled INTEGER NOT NULL DEFAULT 1, last_run TEXT
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY, val TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL, driver TEXT NOT NULL DEFAULT 'native', preset TEXT,
  config TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL,
  UNIQUE (home_id, slug)
);
CREATE TABLE IF NOT EXISTS device_readings (
  device_id INTEGER NOT NULL, ts INTEGER NOT NULL, t REAL, h REAL
);
CREATE INDEX IF NOT EXISTS idx_dev_readings ON device_readings (device_id, ts);
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, home_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL
);
`);

for (const col of ['device_id INTEGER', 'action TEXT', 'minutes REAL']) {
  try { db.exec('ALTER TABLE schedules ADD COLUMN ' + col); } catch { /* sutun zaten var */ }
}

const q = {
  userCount: db.prepare('SELECT COUNT(*) AS n FROM users'),
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userById: db.prepare('SELECT id, email, role FROM users WHERE id = ?'),
  userInsert: db.prepare('INSERT INTO users (email, pass, role, created) VALUES (?, ?, ?, ?)'),
  userList: db.prepare('SELECT id, email, role FROM users ORDER BY id'),
  userDelete: db.prepare('DELETE FROM users WHERE id = ?'),
  homeInsert: db.prepare('INSERT INTO homes (name, prefix, ayar, hedef) VALUES (?, ?, ?, ?)'),
  homeAll: db.prepare('SELECT * FROM homes'),
  homeById: db.prepare('SELECT * FROM homes WHERE id = ?'),
  homesOfUser: db.prepare('SELECT h.* FROM homes h JOIN home_users hu ON hu.home_id = h.id WHERE hu.user_id = ? ORDER BY h.id'),
  homeSetHedef: db.prepare('UPDATE homes SET hedef = ? WHERE id = ?'),
  homeSetAyar: db.prepare('UPDATE homes SET ayar = ? WHERE id = ?'),
  linkUser: db.prepare('INSERT OR IGNORE INTO home_users (home_id, user_id) VALUES (?, ?)'),
  unlinkUser: db.prepare('DELETE FROM home_users WHERE user_id = ?'),
  readingInsert: db.prepare('INSERT INTO readings (home_id, ts, t, raw, h, hedef, kombi) VALUES (?, ?, ?, ?, ?, ?, ?)'),
  readingsPurge: db.prepare('DELETE FROM readings WHERE ts < ?'),
  history: db.prepare(`
    SELECT CAST(ts / CAST(? AS INTEGER) AS INTEGER) * CAST(? AS INTEGER) AS ts,
           AVG(t) AS t, AVG(h) AS h, AVG(hedef) AS hedef, MAX(kombi) AS kombi
    FROM readings WHERE home_id = ? AND ts >= ?
    GROUP BY 1 ORDER BY 1`),
  schedList: db.prepare('SELECT * FROM schedules WHERE home_id = ? ORDER BY time, id'),
  schedAll: db.prepare('SELECT * FROM schedules WHERE enabled = 1'),
  schedInsert: db.prepare('INSERT INTO schedules (home_id, days, time, hedef, mode, enabled, device_id, action, minutes) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)'),
  schedGet: db.prepare('SELECT * FROM schedules WHERE id = ? AND home_id = ?'),
  schedDelete: db.prepare('DELETE FROM schedules WHERE id = ? AND home_id = ?'),
  schedEnable: db.prepare('UPDATE schedules SET enabled = ? WHERE id = ? AND home_id = ?'),
  schedLastRun: db.prepare('UPDATE schedules SET last_run = ? WHERE id = ?'),
  kvSet: db.prepare('INSERT INTO kv (key, val, ts) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET val = excluded.val, ts = excluded.ts'),
  kvGet: db.prepare('SELECT val, ts FROM kv WHERE key = ?'),
  kvDel: db.prepare('DELETE FROM kv WHERE key = ?'),
  subUpsert: db.prepare('INSERT INTO push_subs (user_id, home_id, endpoint, p256dh, auth, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, home_id = excluded.home_id, p256dh = excluded.p256dh, auth = excluded.auth'),
  subsByHome: db.prepare('SELECT * FROM push_subs WHERE home_id = ?'),
  subsByUser: db.prepare('SELECT * FROM push_subs WHERE user_id = ? AND home_id = ?'),
  subsAdmin: db.prepare("SELECT s.* FROM push_subs s JOIN users u ON u.id = s.user_id WHERE s.home_id = ? AND u.role = 'admin'"),
  subDelete: db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?'),
  subDeleteAny: db.prepare('DELETE FROM push_subs WHERE endpoint = ?'),
  kvPrefix: db.prepare("SELECT key, val FROM kv WHERE key LIKE ?"),
  statRows: db.prepare('SELECT ts, t, kombi FROM readings WHERE home_id = ? AND ts >= ? ORDER BY ts'),
  devList: db.prepare('SELECT * FROM devices WHERE home_id = ? ORDER BY id'),
  devAll: db.prepare('SELECT * FROM devices'),
  devById: db.prepare('SELECT * FROM devices WHERE id = ?'),
  devGet: db.prepare('SELECT * FROM devices WHERE id = ? AND home_id = ?'),
  devSlugTaken: db.prepare('SELECT 1 AS x FROM devices WHERE home_id = ? AND slug = ?'),
  devInsert: db.prepare('INSERT INTO devices (home_id, slug, name, kind, driver, preset, config, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
  devRename: db.prepare('UPDATE devices SET name = ? WHERE id = ? AND home_id = ?'),
  devDelete: db.prepare('DELETE FROM devices WHERE id = ? AND home_id = ?'),
  devReadInsert: db.prepare('INSERT INTO device_readings (device_id, ts, t, h) VALUES (?, ?, ?, ?)'),
  devReadDelete: db.prepare('DELETE FROM device_readings WHERE device_id = ?'),
  devReadPurge: db.prepare('DELETE FROM device_readings WHERE ts < ?'),
  devHistory: db.prepare(`
    SELECT CAST(ts / CAST(? AS INTEGER) AS INTEGER) * CAST(? AS INTEGER) AS ts,
           AVG(t) AS t, AVG(h) AS h
    FROM device_readings WHERE device_id = ? AND ts >= ?
    GROUP BY 1 ORDER BY 1`),
};

function parseAyar(text) {
  try { return { ...DEFAULT_AYAR, ...JSON.parse(text) }; } catch { return { ...DEFAULT_AYAR }; }
}

// ---------------------------------------------------------------- yardimcilar
function num(v, min, max) {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return null;
  return n;
}
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

function localNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: HOME_TZ, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t).value;
  const dayMap = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const hour = g('hour') === '24' ? '00' : g('hour');
  return { dow: dayMap[g('weekday')], time: `${hour}:${g('minute')}`, date: `${g('year')}-${g('month')}-${g('day')}` };
}

// ---------------------------------------------------------------- MQTT
const homesByPrefix = new Map(); // prefix -> home satiri
const liveState = new Map(); // prefix -> { topics: { 'oda/sicaklik': {v, ts} } }

function reloadHomes() {
  homesByPrefix.clear();
  for (const h of q.homeAll.all()) homesByPrefix.set(h.prefix, h);
}
reloadHomes();

function st(prefix) {
  if (!liveState.has(prefix)) liveState.set(prefix, { topics: {}, lastLog: 0, lastKv: 0 });
  return liveState.get(prefix);
}

// Pilli oda unitesi 5 dk'da bir yayin yapar ve mesaj retained degildir. API yeniden baslayinca
// panel bos kalmasin diye son olcumu (gercek zamani ile) veritabanindan geri yukle.
function restoreLastOda() {
  for (const home of homesByPrefix.values()) {
    const row = q.kvGet.get(`oda:${home.prefix}`);
    if (row) st(home.prefix).topics['oda/sicaklik'] = { v: row.val, ts: row.ts * 1000 };
  }
}
restoreLastOda();

const client = mqtt.connect(MQTT_URL, {
  username: MQTT_USER,
  password: MQTT_PASS,
  clientId: 'akilli-ev-api-' + Math.random().toString(16).slice(2, 8),
  reconnectPeriod: 3000,
  clean: true,
});

client.on('connect', () => {
  console.log('[mqtt] baglandi:', MQTT_URL);
  client.subscribe(['+/oda/#', '+/kombi/#', '+/cihaz/#'], { qos: 1 });
  if (marketIndex.size) client.subscribe([...marketIndex.keys()], { qos: 1 });
  setTimeout(seedRetained, 3000);
  setTimeout(queryAllTasmota, 4000);
});
client.on('error', (e) => console.error('[mqtt] hata:', e.message));
client.on('offline', () => console.warn('[mqtt] cevrimdisi'));

// Broker'da retained hedef/ayar yoksa (veri kaybi, ilk kurulum) veritabanindakini yayinla
function seedRetained() {
  for (const home of homesByPrefix.values()) {
    const s = st(home.prefix);
    if (!s.topics['oda/hedef']) pub(home.prefix, 'oda/hedef', String(home.hedef), true);
    if (!s.topics['oda/ayar']) pub(home.prefix, 'oda/ayar', JSON.stringify(parseAyar(home.ayar)), true);
  }
}

function pub(prefix, sub, payload, retain) {
  client.publish(`${prefix}/${sub}`, payload, { qos: 1, retain: !!retain });
}

client.on('message', (topic, buf) => {
  const payload = buf.toString();
  if (routeMarketTopic(topic, payload)) return; // piyasadaki hazir cihazlar
  const i = topic.indexOf('/');
  if (i < 0) return;
  const prefix = topic.slice(0, i);
  const sub = topic.slice(i + 1);
  const s = st(prefix);
  const prevVal = s.topics[sub] ? s.topics[sub].v : undefined;
  s.topics[sub] = { v: payload, ts: Date.now() };
  if (prevVal !== payload && /(^|\/)(online|fwdurum|kurdurum|donanimdurum)$/.test(sub) && payload) console.log(`[olay] ${sub}: ${payload}`);
  if (sub.startsWith('cihaz/')) handleNativeTopic(prefix, sub, payload); // kendi cihazlarimiz

  const home = homesByPrefix.get(prefix);
  if (!home) return;

  if (sub === 'oda/hedef') {
    const v = num(payload, 5, 35);
    if (v !== null && v !== home.hedef) {
      q.homeSetHedef.run(v, home.id);
      home.hedef = v;
    }
  } else if (sub === 'oda/sicaklik') {
    const now = Math.floor(Date.now() / 1000);
    if (now - s.lastKv >= 30) { s.lastKv = now; q.kvSet.run(`oda:${prefix}`, payload, now); }
    if (now - s.lastLog >= LOG_EVERY_SEC) {
      try {
        const d = JSON.parse(payload);
        if (typeof d.t === 'number') {
          s.lastLog = now;
          const durum = s.topics['kombi/durum'];
          q.readingInsert.run(home.id, now, d.t, typeof d.raw === 'number' ? d.raw : null,
            typeof d.h === 'number' ? d.h : null, home.hedef, durum && durum.v === 'ON' ? 1 : 0);
        }
      } catch { /* bozuk mesaj */ }
    }
  }
});

// ---------------------------------------------------------------- komut yardimcilari
function setHedef(home, value) {
  const v = round(value, 1);
  q.homeSetHedef.run(v, home.id);
  home.hedef = v;
  pub(home.prefix, 'oda/hedef', String(v), true);
  return v;
}

function setAyar(home, patch) {
  const cur = parseAyar(home.ayar);
  const next = { ...cur };
  if (patch.sensor !== undefined) {
    if (!SENSORS.includes(patch.sensor)) throw httpErr(400, 'Geçersiz sensör');
    next.sensor = patch.sensor;
  }
  if (patch.mode !== undefined) {
    if (!['auto', 'off'].includes(patch.mode)) throw httpErr(400, 'Geçersiz mod');
    next.mode = patch.mode;
  }
  if (patch.iv !== undefined) {
    const n = num(patch.iv, 30, 900);
    if (n === null) throw httpErr(400, 'Ölçüm aralığı 30 ile 900 saniye arasında olmalı');
    next.iv = Math.round(n);
  }
  for (const [key, min, max, dec] of [['offset', -10, 10, 3], ['gain', 0.5, 1.5, 4], ['hist', 0.1, 3, 2]]) {
    if (patch[key] !== undefined) {
      const n = num(patch[key], min, max);
      if (n === null) throw httpErr(400, `${key} ${min} ile ${max} arasında olmalı`);
      next[key] = round(n, dec);
    }
  }
  const text = JSON.stringify(next);
  q.homeSetAyar.run(text, home.id);
  home.ayar = text;
  pub(home.prefix, 'oda/ayar', text, true);
  return next;
}

function httpErr(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// ---------------------------------------------------------------- cihazlar
// driver 'native': bizim firmware  -> <on_ek>/cihaz/<kod>/{komut,durum,olcum,online,bilgi}
// driver 'mqtt'  : piyasadaki hazir cihaz (Tasmota, Shelly, ozel) -> ayarlanan konularla eslestirilir
// Yeni bir hazir urun eklemek icin asagidaki PRESETS listesine yeni bir sablon eklemek yeterli.
const KINDS = ['switch', 'sensor', 'switch_sensor'];
const hasSwitch = (k) => k === 'switch' || k === 'switch_sensor';
const hasSensor = (k) => k === 'sensor' || k === 'switch_sensor';
const DEVICE_LOG_SEC = 300; // cihaz sensor gecmisine 5 dakikada bir kayit
const IDENT = /^[A-Za-z0-9_.-]{1,64}$/;

const devices = new Map();      // id -> { id, home_id, slug, name, kind, driver, preset, cfg }
const devLive = new Map();      // id -> { online, sw, t, h, seen, info, lastLog }
const devBySlug = new Map();    // "<on_ek>/<kod>" -> id
const marketIndex = new Map();  // konu -> [{ id, field }]

function validTopic(t) {
  return typeof t === 'string' && t.length > 0 && t.length <= 200 && !/[+#\u0000]/.test(t)
    && !t.startsWith('$') && !t.startsWith('/') && !t.endsWith('/')
    && !homesByPrefix.has(t.split('/')[0]); // ev konulariyla karismasin
}

const PRESETS = {
  tasmota: {
    name: 'Tasmota (Sonoff Basic/Mini/TH/POW/4CH, akıllı priz)',
    fields: [
      { key: 'topic', label: 'Cihaz konusu (Tasmota "Topic")', placeholder: 'priz1', type: 'ident', required: true },
      { key: 'relay', label: 'Hangi kanal?', def: 'POWER', type: 'select', options: [
        { v: 'POWER', l: 'Tek kanallı (POWER)' }, { v: 'POWER1', l: 'Kanal 1 (4CH / Dual)' }, { v: 'POWER2', l: 'Kanal 2' },
        { v: 'POWER3', l: 'Kanal 3' }, { v: 'POWER4', l: 'Kanal 4' }] },
      { key: 'sensor', label: 'Bağlı sensör (Sonoff TH vb.)', def: 'none', type: 'select', options: [
        { v: 'none', l: 'Yok' }, { v: 'DS18B20', l: 'DS18B20 (sıcaklık)' }, { v: 'AM2301', l: 'AM2301 / DHT22 (sıcaklık + nem)' },
        { v: 'DHT11', l: 'DHT11 (sıcaklık + nem)' }, { v: 'SI7021', l: 'SI7021 (sıcaklık + nem)' }] },
      { key: 'energy', label: 'Güç ölçümü (Sonoff POW, ölçümlü priz)', def: 'no', type: 'select', options: [
        { v: 'no', l: 'Yok' }, { v: 'yes', l: 'Var (W, V, A, kWh)' }] },
      { key: 'temp_path', label: 'Sıcaklık JSON yolu (gelişmiş, boş bırakabilirsin)', placeholder: 'DS18B20.Temperature', type: 'ident' },
      { key: 'hum_path', label: 'Nem JSON yolu (gelişmiş, boş bırakabilirsin)', placeholder: 'AM2301.Humidity', type: 'ident' },
    ],
    build: (p) => {
      const tp = p.temp_path || (p.sensor !== 'none' ? `${p.sensor}.Temperature` : '');
      const hp = p.hum_path || (['AM2301', 'DHT11', 'SI7021'].includes(p.sensor) ? `${p.sensor}.Humidity` : '');
      const sensorTopic = `tele/${p.topic}/SENSOR`;
      return {
        command_topic: `cmnd/${p.topic}/${p.relay}`, payload_on: 'ON', payload_off: 'OFF', payload_toggle: 'TOGGLE',
        state_topic: `stat/${p.topic}/${p.relay}`, state_on: 'ON', state_off: 'OFF',
        avail_topic: `tele/${p.topic}/LWT`, avail_online: 'Online', avail_offline: 'Offline',
        temp_topic: tp ? sensorTopic : '', temp_path: tp,
        hum_topic: hp ? sensorTopic : '', hum_path: hp,
        ...(p.energy === 'yes' ? {
          power_topic: sensorTopic, power_path: 'ENERGY.Power', volt_path: 'ENERGY.Voltage',
          curr_path: 'ENERGY.Current', energy_path: 'ENERGY.Total',
        } : {}),
      };
    },
  },
  shelly1: {
    name: 'Shelly (Gen1: Shelly 1, Plug, H&T)',
    fields: [
      { key: 'id', label: 'Shelly kimliği', placeholder: 'shelly1-AABBCC', type: 'ident', required: true },
      { key: 'relay', label: 'Röle no', placeholder: '0', def: '0', type: 'ident' },
    ],
    build: (p, kind) => ({
      ...(hasSwitch(kind) ? {
        command_topic: `shellies/${p.id}/relay/${p.relay}/command`, payload_on: 'on', payload_off: 'off', payload_toggle: 'toggle',
        state_topic: `shellies/${p.id}/relay/${p.relay}`, state_on: 'on', state_off: 'off',
      } : {}),
      avail_topic: `shellies/${p.id}/online`, avail_online: 'true', avail_offline: 'false',
      ...(hasSensor(kind) ? { temp_topic: `shellies/${p.id}/sensor/temperature`, hum_topic: `shellies/${p.id}/sensor/humidity` } : {}),
    }),
  },
  custom: {
    name: 'Özel MQTT cihazı (kendin eşle)',
    fields: [
      { key: 'command_topic', label: 'Komut konusu (röle için)', placeholder: 'ev/priz/komut', type: 'topic' },
      { key: 'payload_on', label: 'Açma mesajı', def: 'ON', type: 'text' },
      { key: 'payload_off', label: 'Kapama mesajı', def: 'OFF', type: 'text' },
      { key: 'state_topic', label: 'Durum konusu', placeholder: 'ev/priz/durum', type: 'topic' },
      { key: 'state_on', label: 'Durum "açık" mesajı', def: 'ON', type: 'text' },
      { key: 'state_off', label: 'Durum "kapalı" mesajı', def: 'OFF', type: 'text' },
      { key: 'temp_topic', label: 'Sıcaklık konusu', type: 'topic' },
      { key: 'temp_path', label: 'Sıcaklık JSON yolu (düz sayı ise boş bırak)', type: 'ident' },
      { key: 'hum_topic', label: 'Nem konusu', type: 'topic' },
      { key: 'hum_path', label: 'Nem JSON yolu (düz sayı ise boş bırak)', type: 'ident' },
      { key: 'avail_topic', label: 'Çevrimiçi bilgisi konusu', type: 'topic' },
      { key: 'avail_online', label: 'Çevrimiçi mesajı', def: 'online', type: 'text' },
      { key: 'avail_offline', label: 'Çevrimdışı mesajı', def: 'offline', type: 'text' },
    ],
    build: (p) => ({ ...p }),
  },
};

function cleanParams(P, params) {
  const out = {};
  for (const f of P.fields) {
    let v = params[f.key] === undefined || params[f.key] === null ? '' : String(params[f.key]).trim();
    if (!v && f.def !== undefined) v = f.def;
    if (!v) {
      if (f.required) throw httpErr(400, `${f.label} gerekli`);
      out[f.key] = '';
      continue;
    }
    if (f.type === 'select' && !f.options.some((o) => o.v === v)) throw httpErr(400, `${f.label}: geçersiz seçim`);
    if (f.type === 'ident' && !IDENT.test(v)) throw httpErr(400, `${f.label}: sadece harf, rakam, _ . - kullan`);
    if (f.type === 'text' && (v.length > 64 || /[\u0000-\u001f]/.test(v))) throw httpErr(400, `${f.label} geçersiz`);
    if (f.type === 'topic' && !validTopic(v)) throw httpErr(400, `${f.label}: geçersiz konu (joker karakter, $ ile başlama ve ev konuları yasak)`);
    out[f.key] = v;
  }
  return out;
}

const TOPIC_KEYS = ['command_topic', 'state_topic', 'avail_topic', 'temp_topic', 'hum_topic', 'power_topic'];
const TEXT_KEYS = ['payload_on', 'payload_off', 'payload_toggle', 'state_on', 'state_off', 'avail_online', 'avail_offline', 'temp_path', 'hum_path', 'power_path', 'volt_path', 'curr_path', 'energy_path'];

function sanitizeConfig(cfg, kind) {
  const out = {};
  for (const k of TOPIC_KEYS) {
    const v = cfg[k] ? String(cfg[k]) : '';
    if (v && !validTopic(v)) throw httpErr(400, `${k} geçersiz`);
    out[k] = v;
  }
  for (const k of TEXT_KEYS) out[k] = cfg[k] === undefined || cfg[k] === null ? '' : String(cfg[k]).slice(0, 64);
  out.payload_on = out.payload_on || 'ON';
  out.payload_off = out.payload_off || 'OFF';
  out.state_on = out.state_on || 'ON';
  out.state_off = out.state_off || 'OFF';
  out.avail_online = out.avail_online || 'online';
  out.avail_offline = out.avail_offline || 'offline';
  if (hasSwitch(kind) && !out.command_topic) throw httpErr(400, 'Röle için komut konusu gerekli');
  if (hasSensor(kind) && !out.temp_topic && !out.hum_topic) throw httpErr(400, 'Sensör için sıcaklık veya nem konusu gerekli');
  return out;
}

function slugify(name) {
  const map = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'Ç': 'c', 'Ğ': 'g', 'İ': 'i', 'I': 'i', 'Ö': 'o', 'Ş': 's', 'Ü': 'u' };
  const s = String(name).split('').map((c) => map[c] || c).join('').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/g, '');
  return s || 'cihaz';
}

function uniqueSlug(homeId, base) {
  let slug = base, n = 2;
  while (q.devSlugTaken.get(homeId, slug)) { slug = `${base.slice(0, 20)}-${n}`; n += 1; }
  return slug;
}

function numOrNull(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

function getPath(obj, p) {
  let cur = obj;
  for (const k of String(p).split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}

function addDeviceToCache(r) {
  let cfg = {};
  try { cfg = JSON.parse(r.config); } catch { /* bos */ }
  const dev = { id: r.id, home_id: r.home_id, slug: r.slug, name: r.name, kind: r.kind, driver: r.driver, preset: r.preset, cfg };
  devices.set(r.id, dev);
  const home = q.homeById.get(r.home_id);
  if (home && r.driver === 'native') devBySlug.set(`${home.prefix}/${r.slug}`, r.id);
  if (!devLive.has(r.id)) devLive.set(r.id, { online: null, sw: null, t: null, h: null, p: null, v: null, i: null, e: null, seen: 0, info: null, lastLog: 0 });
  return dev;
}

function rebuildMarketIndex() {
  const next = new Map();
  for (const d of devices.values()) {
    if (d.driver !== 'mqtt') continue;
    for (const [field, key] of [['state', 'state_topic'], ['avail', 'avail_topic'], ['temp', 'temp_topic'], ['hum', 'hum_topic'], ['energy', 'power_topic']]) {
      const tp = d.cfg[key];
      if (!tp) continue;
      if (!next.has(tp)) next.set(tp, []);
      next.get(tp).push({ id: d.id, field });
    }
  }
  const added = [...next.keys()].filter((t) => !marketIndex.has(t));
  const removed = [...marketIndex.keys()].filter((t) => !next.has(t));
  marketIndex.clear();
  for (const [k, v] of next) marketIndex.set(k, v);
  if (client.connected) {
    if (added.length) client.subscribe(added, { qos: 1 });
    if (removed.length) client.unsubscribe(removed);
  }
}

function loadDevices() {
  devices.clear();
  devBySlug.clear();
  for (const r of q.devAll.all()) addDeviceToCache(r);
  rebuildMarketIndex();
}

function setReading(dev, live, t, h) {
  if (t !== null) live.t = t;
  if (h !== null) live.h = h;
  live.seen = Date.now();
  const nowS = Math.floor(Date.now() / 1000);
  if ((live.t !== null || live.h !== null) && nowS - live.lastLog >= DEVICE_LOG_SEC) {
    live.lastLog = nowS;
    q.devReadInsert.run(dev.id, nowS, live.t, live.h);
  }
}

// kendi cihazlarimizdan gelen mesajlar: <on_ek>/cihaz/<kod>/<ne>
function handleNativeTopic(prefix, sub, payload) {
  const parts = sub.split('/');
  if (parts.length !== 3) return;
  const id = devBySlug.get(`${prefix}/${parts[1]}`);
  if (!id) return;
  const dev = devices.get(id);
  const live = devLive.get(id);
  switch (parts[2]) {
    case 'durum':
      live.sw = payload === 'ON' ? 'ON' : payload === 'OFF' ? 'OFF' : null;
      live.seen = Date.now();
      break;
    case 'online':
      live.online = payload === 'online';
      if (live.online) live.seen = Date.now();
      break;
    case 'olcum':
      try {
        const d = JSON.parse(payload);
        setReading(dev, live, numOrNull(d.t, -60, 150), numOrNull(d.h, 0, 100));
      } catch { /* bozuk mesaj */ }
      break;
    case 'bilgi':
      try { live.info = JSON.parse(payload); } catch { /* bozuk mesaj */ }
      break;
    default:
  }
}

// piyasadaki hazir cihazlardan gelen mesajlar
function routeMarketTopic(topic, payload) {
  const list = marketIndex.get(topic);
  if (!list) return false;
  for (const { id, field } of list) {
    const dev = devices.get(id);
    const live = devLive.get(id);
    if (dev && live) handleMarket(dev, live, field, payload);
  }
  return true;
}

function handleMarket(dev, live, field, payload) {
  const c = dev.cfg;
  const p = payload.trim();
  const low = p.toLowerCase();
  if (field === 'state') {
    if (low === String(c.state_on).toLowerCase()) live.sw = 'ON';
    else if (low === String(c.state_off).toLowerCase()) live.sw = 'OFF';
    live.seen = Date.now();
  } else if (field === 'avail') {
    if (low === String(c.avail_online).toLowerCase()) live.online = true;
    else if (low === String(c.avail_offline).toLowerCase()) live.online = false;
  } else if (field === 'energy') {
    let j;
    try { j = JSON.parse(p); } catch { return; }
    const g = (path, min, max) => (path ? numOrNull(Number(getPath(j, path)), min, max) : null);
    const pw = g(c.power_path, 0, 30000), vv = g(c.volt_path, 0, 500), ii = g(c.curr_path, 0, 100), ee = g(c.energy_path, 0, 10000000);
    if (pw !== null) live.p = pw;
    if (vv !== null) live.v = vv;
    if (ii !== null) live.i = ii;
    if (ee !== null) live.e = ee;
    live.seen = Date.now();
  } else {
    const path = field === 'temp' ? c.temp_path : c.hum_path;
    let v;
    if (path) {
      try { v = Number(getPath(JSON.parse(p), path)); } catch { return; }
    } else {
      v = Number(p);
    }
    if (!Number.isFinite(v)) return;
    if (field === 'temp') { if (v >= -60 && v <= 150) setReading(dev, live, v, null); }
    else if (v >= 0 && v <= 100) setReading(dev, live, null, v);
  }
}

function publicDevice(dev) {
  const L = devLive.get(dev.id) || {};
  const now = Date.now();
  const recent = L.seen && now - L.seen < 30 * 60 * 1000;
  return {
    id: dev.id, slug: dev.slug, name: dev.name, kind: dev.kind, driver: dev.driver, preset: dev.preset,
    online: L.online === true || L.online === false ? L.online : !!recent,
    sw: L.sw ?? null, t: L.t ?? null, h: L.h ?? null,
    p: L.p ?? null, v: L.v ?? null, i: L.i ?? null, e: L.e ?? null,
    age: L.seen ? Math.round((now - L.seen) / 1000) : null,
    info: L.info || null,
    timer: devTimers.has(dev.id) ? devTimers.get(dev.id) : null,
  };
}

function setupInfo(dev, home) {
  const base = { driver: dev.driver, slug: dev.slug, mqtt_host: process.env.DOMAIN || null, mqtt_port: 8883 };
  if (dev.driver === 'native') {
    const p = `${home.prefix}/cihaz/${dev.slug}`;
    return { ...base, mqtt_user: 'cihaz', topics: { komut: `${p}/komut`, durum: `${p}/durum`, olcum: `${p}/olcum`, online: `${p}/online`, bilgi: `${p}/bilgi` } };
  }
  const c = dev.cfg;
  return {
    ...base, mqtt_user: 'pazar',
    topics: { komut: c.command_topic, durum: c.state_topic, sicaklik: c.temp_topic, nem: c.hum_topic, online: c.avail_topic },
  };
}

function deviceCommand(dev, cmd) {
  const live = devLive.get(dev.id);
  const home = q.homeById.get(dev.home_id);
  if (!hasSwitch(dev.kind)) throw httpErr(400, 'Bu cihaz röle değil');
  if (!['ON', 'OFF', 'TOGGLE'].includes(cmd)) throw httpErr(400, 'Komut ON, OFF veya TOGGLE olmalı');
  if (dev.driver === 'native') {
    pub(home.prefix, `cihaz/${dev.slug}/komut`, cmd, false);
    return;
  }
  const c = dev.cfg;
  let payload;
  if (cmd === 'ON') payload = c.payload_on;
  else if (cmd === 'OFF') payload = c.payload_off;
  else if (c.payload_toggle) payload = c.payload_toggle;
  else if (live.sw === 'ON') payload = c.payload_off;
  else if (live.sw === 'OFF') payload = c.payload_on;
  else throw httpErr(409, 'Cihazın şu anki durumu bilinmiyor, Aç veya Kapat komutunu kullan');
  client.publish(c.command_topic, payload, { qos: 1 });
}

// Tasmota cihazlari rolenin durumunu yalnizca degisince yayinlar: bos mesaj gondererek sorgula
function queryTasmota(dev) {
  if (dev.driver !== 'mqtt' || dev.preset !== 'tasmota' || !dev.cfg.command_topic || !client.connected) return;
  client.publish(dev.cfg.command_topic, '', { qos: 0 });
}
function queryAllTasmota() { for (const d of devices.values()) queryTasmota(d); }
setInterval(queryAllTasmota, 10 * 60 * 1000).unref();

loadDevices();

// ---------------------------------------------------------------- tatil modu
const awayKey = (home) => `away:${home.id}`;
function getAway(home) {
  const r = q.kvGet.get(awayKey(home));
  if (!r) return null;
  try { return JSON.parse(r.val); } catch { return null; }
}
function startAway(home, hours, hedef) {
  const h = num(hours, 1, 720);
  const t = hedef === undefined || hedef === null || hedef === '' ? 12 : num(hedef, 5, 25);
  if (h === null) throw httpErr(400, 'Süre 1 ile 720 saat arasında olmalı');
  if (t === null) throw httpErr(400, 'Tatil hedefi 5 ile 25 arasında olmalı');
  const old = getAway(home);                       // zaten tatildeyse asil ayari koru
  const cur = parseAyar(home.ayar);
  const rec = {
    until: Date.now() + Math.round(h * 3600 * 1000), hedef: round(t, 1),
    prevHedef: old ? old.prevHedef : home.hedef, prevMode: old ? old.prevMode : cur.mode,
  };
  q.kvSet.run(awayKey(home), JSON.stringify(rec), Math.floor(Date.now() / 1000));
  setHedef(home, rec.hedef);
  setAyar(home, { mode: 'auto' });
  return rec;
}
function endAway(home, restore) {
  const a = getAway(home);
  if (!a) return false;
  q.kvDel.run(awayKey(home));
  if (restore) {
    if (typeof a.prevHedef === 'number') setHedef(home, a.prevHedef);
    if (a.prevMode) setAyar(home, { mode: a.prevMode });
  }
  return true;
}
function checkAway() {
  for (const live of homesByPrefix.values()) {
    const a = getAway(live);
    if (a && Date.now() >= a.until) { endAway(live, true); console.log(`[tatil] bitti, ayarlar geri yuklendi (ev=${live.prefix})`); }
  }
}
setInterval(checkAway, 30 * 1000).unref();

// ---------------------------------------------------------------- cihaz zamanlayicisi
const devTimers = new Map(); // device id -> { at, action }
function loadDevTimers() {
  for (const r of q.kvPrefix.all('dtimer:%')) {
    try { devTimers.set(Number(r.key.slice(7)), JSON.parse(r.val)); } catch { /* yoksay */ }
  }
}
function clearDevTimer(id) { devTimers.delete(id); q.kvDel.run(`dtimer:${id}`); }
function runDevTimers() {
  const now = Date.now();
  for (const [id, t] of [...devTimers]) {
    if (now < t.at) continue;
    const dev = devices.get(id);
    clearDevTimer(id);
    if (!dev) continue;
    try { deviceCommand(dev, t.action); console.log(`[zamanlayici] ${dev.slug} -> ${t.action}`); } catch (e) { console.error('[zamanlayici] hata', e.message); }
  }
}
setInterval(runDevTimers, 5 * 1000).unref();

// ---------------------------------------------------------------- istatistik
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const localDay = (ms) => dayFmt.format(new Date(ms));
loadDevTimers();

// ---------------------------------------------------------------- bildirimler (Web Push) ve uyarilar
const VAPID = (() => {
  const r = q.kvGet.get('vapid');
  if (r) { try { return JSON.parse(r.val); } catch { /* yeniden uret */ } }
  const k = webpush.generateVAPIDKeys();
  q.kvSet.run('vapid', JSON.stringify(k), Math.floor(Date.now() / 1000));
  return k;
})();
const vapidSubject = process.env.VAPID_SUBJECT
  || `mailto:admin@${process.env.DOMAIN && process.env.DOMAIN.includes('.') ? process.env.DOMAIN : 'example.com'}`;
webpush.setVapidDetails(vapidSubject, VAPID.publicKey, VAPID.privateKey);

// Sunucu, kullanicinin verdigi adrese istek atar: yalnizca bilinen push servislerine izin ver (SSRF korumasi)
const PUSH_HOST_SUFFIXES = ['.googleapis.com', '.mozilla.com', '.push.apple.com', '.notify.windows.com', '.windows.com',
  ...String(process.env.PUSH_ALLOW_HOSTS || '').split(',').map((x) => x.trim()).filter(Boolean)];
function pushEndpointOk(ep) {
  let u;
  try { u = new URL(ep); } catch { return false; }
  if (u.protocol !== 'https:' || ep.length > 700) return false;
  return PUSH_HOST_SUFFIXES.some((x) => (x.startsWith('.') ? u.hostname.endsWith(x) : u.hostname === x));
}

async function sendPush(subs, payload) {
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.allSettled(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { TTL: 3600, urgency: 'high', timeout: 10000 });
      sent++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) q.subDeleteAny.run(sub.endpoint);   // abonelik gecersiz
      else console.error('[push] gonderilemedi:', e && (e.statusCode || e.message));
    }
  }));
  return sent;
}

// lvl: kritik (hemen ilgilen), uyari (en kisa surede bak), bilgi. go: bildirime dokununca acilacak sayfa.
const ALERTS = [
  { key: 'freeze', label: 'Oda sıcaklığı 5 °C altına düştü (donma riski)', title: 'Donma riski', desc: 'Oda 5 °C altına inerse', grp: 'Güvenlik', lvl: 'kritik', go: 'home', delay: 300 },
  { key: 'sensor_err', label: 'Sıcaklık sensörü hatası', title: 'Sensör hatası', desc: 'Ölçüm alınamazsa; kombi güvenlik için kapanır', grp: 'Güvenlik', lvl: 'kritik', go: 'dev', delay: 600 },
  { key: 'oda_offline', label: 'Oda ünitesi çevrimdışı', title: 'Oda ünitesi çevrimdışı', desc: 'Ölçümler gelmezse', grp: 'Cihaz bağlantısı', lvl: 'uyari', go: 'dev', delay: 120 },
  { key: 'kombi_offline', label: 'Kombi ünitesi çevrimdışı', title: 'Kombi ünitesi çevrimdışı', desc: 'Kombi rölesine ulaşılamazsa', grp: 'Cihaz bağlantısı', lvl: 'uyari', go: 'dev', delay: 180 },
  { key: 'batt_low', label: 'Oda ünitesi pili azaldı (%15 altı)', title: 'Pil azaldı', desc: 'Pilli oda ünitesi %15 altına inerse', grp: 'Cihaz bağlantısı', lvl: 'uyari', go: 'dev', delay: 0 },
  { key: 'sistem', label: 'Sunucu sorunları: MQTT, ısınma, depolama, bellek (yalnız yönetici)', title: 'Sunucu sorunları', desc: 'MQTT, TX6 ısınması, depolama ve bellek (yalnız yönetici)', grp: 'Sunucu', lvl: 'uyari', go: 'set', delay: 0 },
];
const ALERT_BY_KEY = Object.fromEntries(ALERTS.map((a) => [a.key, a]));
// Bildirim gecmisi (son 80): panelde bildirim merkezinde gorunur. Yonetici-ozel kayitlar yalniz yoneticiye gosterilir.
const notifCache = new Map();
function notifList(home) {
  if (!notifCache.has(home.id)) {
    let a = [];
    try { const r = q.kvGet.get(`notif:${home.id}`); a = r ? JSON.parse(r.val) : []; } catch { a = []; }
    notifCache.set(home.id, Array.isArray(a) ? a : []);
  }
  return notifCache.get(home.id);
}
function notifLog(home, e) {
  const a = notifList(home);
  a.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ts: Date.now(), ...e });
  if (a.length > 80) a.length = 80;
  try { q.kvSet.run(`notif:${home.id}`, JSON.stringify(a), Math.floor(Date.now() / 1000)); } catch { /* yoksay */ }
}
const pushBody = (key, kind, title, body) => {
  const A = ALERT_BY_KEY[key] || {};
  return { title, body, tag: key, lvl: kind === 'off' ? 'bilgi' : (A.lvl || 'uyari'), url: '#' + (A.go || 'home'), ts: Date.now() };
};
const alertPrefs = (home) => {
  const r = q.kvGet.get(`alerts:${home.id}`);
  let p = {};
  try { p = r ? JSON.parse(r.val) : {}; } catch { /* varsayilan */ }
  const out = {};
  for (const a of ALERTS) out[a.key] = p[a.key] !== false;
  return out;
};
const startedAt = Date.now();
const ALERT_GRACE_MS = Number(process.env.ALERT_GRACE_SEC ?? 120) * 1000;   // test icin ayarlanabilir
const ALERT_DELAY_SCALE = Number(process.env.ALERT_DELAY_SCALE ?? 1);
const alertState = new Map(); // `${homeId}:${key}` -> { since, active, text }

function fmtAgeTr(sec) {
  if (sec < 90) return `${sec} sn`;
  if (sec < 5400) return `${Math.round(sec / 60)} dk`;
  return `${Math.round(sec / 3600)} sa`;
}

// Her uyari: 'on' (kosul var), 'off' (kosul kalkti) veya 'keep' (bilinmiyor, durumu degistirme)
function evalAlert(key, home) {
  const T = st(home.prefix).topics;
  const val = (k) => (T[k] ? T[k].v : null);
  const ageOf = (k) => (T[k] ? Math.round((Date.now() - T[k].ts) / 1000) : null);
  let d = null;
  try { if (val('oda/sicaklik')) d = JSON.parse(val('oda/sicaklik')); } catch { /* yoksay */ }
  const odaAge = ageOf('oda/sicaklik');
  const iv = d && typeof d.iv === 'number' ? d.iv : null;
  switch (key) {
    case 'oda_offline': {
      if (odaAge === null) return { r: 'keep' };
      const online = iv !== null ? odaAge <= iv * 2.5 + 30 : val('oda/online') === 'online';
      return online ? { r: 'off', clear: { title: 'Oda ünitesi tekrar çevrimiçi', body: 'Ölçümler yeniden geliyor.' } }
        : { r: 'on', title: 'Oda ünitesi çevrimdışı', body: `Son ölçüm ${fmtAgeTr(odaAge)} önce geldi. Pil veya Wi-Fi kontrol et.` };
    }
    case 'kombi_offline': {
      const v = val('kombi/online');
      if (v === null) return { r: 'keep' };
      return v === 'online' ? { r: 'off', clear: { title: 'Kombi ünitesi tekrar çevrimiçi', body: 'Bağlantı geri geldi.' } }
        : { r: 'on', title: 'Kombi ünitesi çevrimdışı', body: 'Bağlantı koptu. Kombi son komutla kalmış olabilir, evdeki üniteyi kontrol et.' };
    }
    case 'batt_low': {
      if (!d || typeof d.bp !== 'number') return { r: 'keep' };
      if (d.bp <= 15) return { r: 'on', title: 'Oda ünitesi pili azaldı', body: `Pil %${d.bp}. Yakında değiştir veya şarj et.` };
      return d.bp > 25 ? { r: 'off' } : { r: 'keep' };
    }
    case 'sensor_err':
      if (!d) return { r: 'keep' };
      return d.err ? { r: 'on', title: 'Sıcaklık sensörü hatası', body: 'Oda ünitesi ölçüm alamıyor. Kombi güvenlik için kapanır.' }
        : { r: 'off', clear: { title: 'Sensör düzeldi', body: 'Ölçüm yeniden alınıyor.' } };
    case 'freeze':
      if (!d || typeof d.t !== 'number') return { r: 'keep' };
      if (d.t < 5) return { r: 'on', title: 'Donma riski', body: `Oda sıcaklığı ${d.t.toFixed(1)} °C.` };
      return d.t >= 7 ? { r: 'off' } : { r: 'keep' };
    default: return { r: 'keep' };
  }
}

function checkAlerts() {
  const grace = Date.now() - startedAt < ALERT_GRACE_MS;   // acilista bekleyen eski retained mesajlar yanlis alarm vermesin
  for (const home of homesByPrefix.values()) {
    const prefs = alertPrefs(home);
    for (const A of ALERTS) {
      const k = `${home.id}:${A.key}`;
      const stt = alertState.get(k) || { since: null, active: false, text: null };
      const res = evalAlert(A.key, home);
      if (res.r === 'on') {
        if (stt.since === null) stt.since = Date.now();
        if (!stt.active && !grace && Date.now() - stt.since >= A.delay * 1000 * ALERT_DELAY_SCALE) {
          stt.active = true; stt.at = Date.now();
          stt.text = { title: res.title, body: res.body };
          if (prefs[A.key]) { notifLog(home, { key: A.key, kind: 'on', lvl: A.lvl, title: res.title, body: res.body }); sendPush(q.subsByHome.all(home.id), pushBody(A.key, 'on', res.title, res.body)).catch(() => {}); }
          console.log(`[uyari] ${home.prefix} ${A.key}: ${res.title}`);
        } else if (stt.active) stt.text = { title: res.title, body: res.body };
      } else if (res.r === 'off') {
        stt.since = null;
        if (stt.active) {
          stt.active = false; stt.text = null;
          if (res.clear && prefs[A.key]) { notifLog(home, { key: A.key, kind: 'off', lvl: 'bilgi', title: res.clear.title, body: res.clear.body }); sendPush(q.subsByHome.all(home.id), pushBody(A.key, 'off', res.clear.title, res.clear.body)).catch(() => {}); }
          console.log(`[uyari] ${home.prefix} ${A.key}: bitti`);
        }
      }
      alertState.set(k, stt);
    }
  }
}
// Sunucu (TX6) sorunlari: yalnizca yonetici abonelerine bildirim. Kosul 60 sn surerse haber verilir, kalkinca "duzeldi" denir.
const sysState = new Map();
function checkSysAlerts() {
  if (Date.now() - startedAt < ALERT_GRACE_MS) return;
  const cur = new Map(sistem.alerts().map((a) => [a.title, a]));
  for (const [title, a] of cur) {
    const stt = sysState.get(title) || { since: Date.now(), sent: false };
    if (!stt.sent && Date.now() - stt.since >= 60000 * ALERT_DELAY_SCALE) {
      stt.sent = true;
      for (const home of homesByPrefix.values()) if (alertPrefs(home).sistem) { notifLog(home, { key: 'sistem', kind: 'on', lvl: 'uyari', admin: true, title: a.title, body: a.body }); sendPush(q.subsAdmin.all(home.id), { ...pushBody('sistem', 'on', a.title, a.body), tag: 'sys-' + title }).catch(() => {}); }
    }
    sysState.set(title, stt);
  }
  for (const [title, stt] of sysState) {
    if (cur.has(title)) continue;
    sysState.delete(title);
    if (stt.sent) for (const home of homesByPrefix.values()) if (alertPrefs(home).sistem) { notifLog(home, { key: 'sistem', kind: 'off', lvl: 'bilgi', admin: true, title: 'Düzeldi: ' + title, body: 'Sunucu sorunu giderildi.' }); sendPush(q.subsAdmin.all(home.id), { ...pushBody('sistem', 'off', 'Düzeldi: ' + title, 'Sunucu sorunu giderildi.'), tag: 'sys-' + title }).catch(() => {}); }
  }
}
setInterval(() => { checkAlerts(); checkSysAlerts(); }, Number(process.env.ALERT_TICK_SEC ?? 15) * 1000).unref();
function activeAlerts(home) {
  const prefs = alertPrefs(home);
  return ALERTS.filter((A) => prefs[A.key] && (alertState.get(`${home.id}:${A.key}`) || {}).active)
    .map((A) => { const st0 = alertState.get(`${home.id}:${A.key}`); return { key: A.key, lvl: A.lvl, go: A.go, at: st0.at || null, ...st0.text }; });
}

// ---------------------------------------------------------------- express
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(cors({
  origin(origin, cb) {
    if (!origin || CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  maxAge: 86400,
}));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'no-store');
  next();
});

const wrap = (fn) => (req, res) => {
  const fail = (e) => {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Sunucu hatası' });
  };
  try {
    const r = fn(req, res);
    if (r && typeof r.then === 'function') r.catch(fail);   // async yoneticiler icin
  } catch (e) { fail(e); }
};

// giris denemesi siniri (IP basina 10 dk'da 10 deneme)
const attempts = new Map();
function checkRate(ip) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now > a.reset) { attempts.set(ip, { n: 1, reset: now + 10 * 60 * 1000 }); return; }
  a.n += 1;
  if (a.n > 10) throw httpErr(429, 'Çok fazla deneme, biraz bekle');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (now > v.reset) attempts.delete(k); }, 60 * 1000).unref();

function makeToken(user) {
  return jwt.sign({ uid: user.id }, JWT_SECRET, { expiresIn: '30d' });
}

function auth(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
  if (!m) return res.status(401).json({ error: 'Giriş gerekli' });
  try {
    const { uid } = jwt.verify(m[1], JWT_SECRET);
    const user = q.userById.get(uid);
    if (!user) return res.status(401).json({ error: 'Kullanıcı yok' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Oturum geçersiz' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Yönetici yetkisi gerekli' });
  next();
}

function homeOf(req) {
  const homes = q.homesOfUser.all(req.user.id);
  if (!homes.length) throw httpErr(404, 'Bu kullanıcıya bağlı ev yok');
  const wanted = parseInt(req.query.home || (req.body && req.body.home), 10);
  if (wanted) {
    const h = homes.find((x) => x.id === wanted);
    if (!h) throw httpErr(403, 'Bu eve erişimin yok');
    return homesByPrefix.get(h.prefix) || h;
  }
  return homesByPrefix.get(homes[0].prefix) || homes[0];
}

function validEmail(e) { return typeof e === 'string' && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

// ---- acik uclar
app.get('/api/health', (req, res) => res.json({ ok: true, mqtt: client.connected, version: updater.getVersion() }));

app.get('/api/auth/status', wrap((req, res) => {
  res.json({ needsSetup: q.userCount.get().n === 0 });
}));

app.post('/api/auth/register', wrap((req, res) => {
  checkRate(req.ip);
  if (q.userCount.get().n > 0) throw httpErr(403, 'Kayıt kapalı. Yönetici kullanıcı eklemeli.');
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!validEmail(email)) throw httpErr(400, 'Geçerli bir e-posta gir');
  if (password.length < 8) throw httpErr(400, 'Şifre en az 8 karakter olmalı');
  const tx = db.transaction(() => {
    const u = q.userInsert.run(email, bcrypt.hashSync(password, 10), 'admin', Date.now());
    const h = q.homeInsert.run('Evim', HOME_PREFIX, JSON.stringify(DEFAULT_AYAR), 21);
    q.linkUser.run(h.lastInsertRowid, u.lastInsertRowid);
    return u.lastInsertRowid;
  });
  const uid = tx();
  reloadHomes();
  setTimeout(seedRetained, 500);
  res.json({ token: makeToken({ id: uid }), user: { id: uid, email, role: 'admin' } });
}));

app.post('/api/auth/login', wrap((req, res) => {
  checkRate(req.ip);
  const email = String(req.body.email || '').trim().toLowerCase();
  const u = q.userByEmail.get(email);
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.pass)) throw httpErr(401, 'E-posta veya şifre hatalı');
  res.json({ token: makeToken(u), user: { id: u.id, email: u.email, role: u.role } });
}));

// ---- giris gerektirenler
app.get('/api/me', auth, wrap((req, res) => {
  res.json({ user: req.user, homes: q.homesOfUser.all(req.user.id).map((h) => ({ id: h.id, name: h.name, prefix: h.prefix })) });
}));

app.get('/api/state', auth, wrap((req, res) => {
  const home = homeOf(req);
  const s = st(home.prefix);
  const T = s.topics;
  const val = (k) => (T[k] ? T[k].v : null);
  const age = (k) => (T[k] ? Math.round((Date.now() - T[k].ts) / 1000) : null);

  const numOr = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  let oda = { t: null, raw: null, h: null, sensor: null, err: null, iv: null, b: null, bp: null, rssi: null };
  try {
    if (val('oda/sicaklik')) {
      const d = JSON.parse(val('oda/sicaklik'));
      oda = { t: numOr(d.t), raw: numOr(d.raw), h: numOr(d.h), sensor: d.s ?? null, err: d.err ?? null,
        iv: numOr(d.iv), b: numOr(d.b), bp: numOr(d.bp), rssi: numOr(d.rssi) };
    }
  } catch { /* yoksay */ }
  // Cevrimici mi? Olcum araligi (iv) biliniyorsa son olcumun yasina bak (uyuyan pilli unite icin),
  // bilinmiyorsa eski yontem: unitenin kendi "online" mesaji.
  const odaAge = age('oda/sicaklik');
  const odaOnline = oda.iv !== null ? (odaAge !== null && odaAge <= oda.iv * 2.5 + 30) : val('oda/online') === 'online';
  let info = {};
  try { if (val('kombi/bilgi')) info = JSON.parse(val('kombi/bilgi')); } catch { /* yoksay */ }

  const cihazlar = {};
  for (const [k, v] of Object.entries(T)) if (k.startsWith('cihaz/')) cihazlar[k.slice(6)] = v.v;

  res.json({
    home: { id: home.id, name: home.name, prefix: home.prefix },
    oda: { ...oda, online: odaOnline, age: odaAge },
    kombi: {
      online: val('kombi/online') === 'online',
      durum: val('kombi/durum'),
      rssi: info.rssi ?? null,
      uptime: info.uptime ?? null,
    },
    hedef: home.hedef,
    ayar: parseAyar(home.ayar),
    alerts: [...activeAlerts(home), ...(req.user && req.user.role === 'admin' ? sistem.alerts().map((x) => ({ key: 'sistem', lvl: 'uyari', go: 'set', at: null, ...x })) : [])],
    zaman: Date.now(),
    away: (() => { const a = getAway(home); return a ? { until: a.until, hedef: a.hedef } : null; })(),
    cihazlar,
    mqtt: client.connected,
    now: Date.now(),
  });
}));

app.post('/api/hedef', auth, wrap((req, res) => {
  const home = homeOf(req);
  const v = num(req.body.value, 5, 35);
  if (v === null) throw httpErr(400, 'Hedef sıcaklık 5 ile 35 arasında olmalı');
  endAway(home, false);                      // elle hedef degistirince tatil modu biter (evdesin)
  res.json({ hedef: setHedef(home, v), away: null });
}));

app.post('/api/away', auth, wrap((req, res) => {
  const home = homeOf(req);
  const a = startAway(home, req.body.hours, req.body.hedef);
  res.json({ away: { until: a.until, hedef: a.hedef }, hedef: home.hedef });
}));
app.delete('/api/away', auth, wrap((req, res) => {
  const home = homeOf(req);
  endAway(home, true);
  res.json({ away: null, hedef: home.hedef });
}));

app.get('/api/stats', auth, wrap((req, res) => {
  const home = homeOf(req);
  const days = Math.min(Math.max(parseInt(req.query.days || '7', 10) || 7, 1), 30);
  const todayMs = Date.now();
  const list = [];
  for (let i = days - 1; i >= 0; i--) list.push(localDay(todayMs - i * 86400000));
  const since = Math.floor((todayMs - (days + 1) * 86400000) / 1000);
  const by = new Map(list.map((d) => [d, { date: d, heatMin: 0, sum: 0, n: 0, min: null, max: null }]));
  const rows = q.statRows.all(home.id, since);
  const CAP = 1800;                            // iki olcum arasi en fazla 30 dk sayilir
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const b = by.get(localDay(r.ts * 1000));
    if (!b) continue;
    if (typeof r.t === 'number') { b.sum += r.t; b.n++; b.min = b.min === null ? r.t : Math.min(b.min, r.t); b.max = b.max === null ? r.t : Math.max(b.max, r.t); }
    if (r.kombi === 1) {
      const next = i + 1 < rows.length ? rows[i + 1].ts : Math.floor(todayMs / 1000);
      b.heatMin += Math.min(Math.max(next - r.ts, 0), CAP) / 60;
    }
  }
  const out = list.map((d) => { const b = by.get(d); return { date: d, heatMin: Math.round(b.heatMin), avgT: b.n ? round(b.sum / b.n, 1) : null, minT: b.min === null ? null : round(b.min, 1), maxT: b.max === null ? null : round(b.max, 1), samples: b.n }; });
  res.json({ days, tz: HOME_TZ, stats: out, totalHeatMin: out.reduce((a, b) => a + b.heatMin, 0) });
}));

app.post('/api/ayar', auth, wrap((req, res) => {
  const home = homeOf(req);
  res.json({ ayar: setAyar(home, req.body || {}) });
}));

app.get('/api/history', auth, wrap((req, res) => {
  const home = homeOf(req);
  const hours = Math.min(Math.max(parseInt(req.query.hours || '24', 10) || 24, 1), 24 * 30);
  const bucket = Math.max(LOG_EVERY_SEC, Math.ceil((hours * 3600) / 300));
  const since = Math.floor(Date.now() / 1000) - hours * 3600;
  const rows = q.history.all(bucket, bucket, home.id, since).map((r) => ({
    ts: r.ts,
    t: r.t === null ? null : round(r.t, 2),
    h: r.h === null ? null : round(r.h, 1),
    hedef: r.hedef === null ? null : round(r.hedef, 1),
    kombi: r.kombi,
  }));
  res.json({ hours, bucket, points: rows });
}));

// ---- program
function schedOut(r) {
  return { id: r.id, days: r.days.split(',').map(Number), time: r.time, hedef: r.hedef, mode: r.mode, enabled: !!r.enabled, device_id: r.device_id || null, action: r.action || null, minutes: r.minutes || null };
}

app.get('/api/schedules', auth, wrap((req, res) => {
  res.json({ schedules: q.schedList.all(homeOf(req).id).map(schedOut) });
}));

app.post('/api/schedules', auth, wrap((req, res) => {
  const home = homeOf(req);
  const days = Array.isArray(req.body.days) ? [...new Set(req.body.days.map(Number))].filter((d) => d >= 1 && d <= 7).sort() : [];
  if (!days.length) throw httpErr(400, 'En az bir gün seç');
  const time = String(req.body.time || '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw httpErr(400, 'Saat SS:DD biçiminde olmalı');
  if (req.body.device_id) {                       // bir cihaza (röle) program
    const row = q.devGet.get(parseInt(req.body.device_id, 10), home.id);
    const dev = row && devices.get(row.id);
    if (!dev) throw httpErr(404, 'Cihaz bulunamadı');
    if (!hasSwitch(dev.kind)) throw httpErr(400, 'Bu cihaz röle değil');
    const action = String(req.body.action || '').toUpperCase();
    if (!['ON', 'OFF'].includes(action)) throw httpErr(400, 'İşlem Aç veya Kapat olmalı');
    let minutes = null;
    if (action === 'ON' && req.body.minutes !== undefined && req.body.minutes !== null && req.body.minutes !== '') {
      minutes = num(req.body.minutes, 1, 1440);
      if (minutes === null) throw httpErr(400, 'Süre 1 ile 1440 dakika arasında olmalı');
    }
    const r = q.schedInsert.run(home.id, days.join(','), time, null, null, dev.id, action, minutes);
    return res.json({ schedule: schedOut(q.schedGet.get(r.lastInsertRowid, home.id)) });
  }
  let hedef = null;
  if (req.body.hedef !== undefined && req.body.hedef !== null && req.body.hedef !== '') {
    hedef = num(req.body.hedef, 5, 35);
    if (hedef === null) throw httpErr(400, 'Hedef 5 ile 35 arasında olmalı');
    hedef = round(hedef, 1);
  }
  const mode = req.body.mode || null;
  if (mode !== null && !['auto', 'off'].includes(mode)) throw httpErr(400, 'Geçersiz mod');
  if (hedef === null && mode === null) throw httpErr(400, 'Hedef sicaklik veya mod gerekli');
  const r = q.schedInsert.run(home.id, days.join(','), time, hedef, mode, null, null, null);
  res.json({ schedule: schedOut(q.schedGet.get(r.lastInsertRowid, home.id)) });
}));

app.patch('/api/schedules/:id', auth, wrap((req, res) => {
  const home = homeOf(req);
  const r = q.schedEnable.run(req.body.enabled ? 1 : 0, parseInt(req.params.id, 10), home.id);
  if (!r.changes) throw httpErr(404, 'Program bulunamadı');
  res.json({ ok: true });
}));

app.delete('/api/schedules/:id', auth, wrap((req, res) => {
  const home = homeOf(req);
  const r = q.schedDelete.run(parseInt(req.params.id, 10), home.id);
  if (!r.changes) throw httpErr(404, 'Program bulunamadı');
  res.json({ ok: true });
}));

// ---- kullanicilar (yonetici)
app.get('/api/users', auth, adminOnly, wrap((req, res) => res.json({ users: q.userList.all() })));

app.post('/api/users', auth, adminOnly, wrap((req, res) => {
  const home = homeOf(req);
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!validEmail(email)) throw httpErr(400, 'Geçerli bir e-posta gir');
  if (password.length < 8) throw httpErr(400, 'Şifre en az 8 karakter olmalı');
  if (q.userByEmail.get(email)) throw httpErr(409, 'Bu e-posta zaten kayıtlı');
  const r = q.userInsert.run(email, bcrypt.hashSync(password, 10), 'user', Date.now());
  q.linkUser.run(home.id, r.lastInsertRowid);
  res.json({ user: { id: Number(r.lastInsertRowid), email, role: 'user' } });
}));

app.delete('/api/users/:id', auth, adminOnly, wrap((req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id) throw httpErr(400, 'Kendini silemezsin');
  q.unlinkUser.run(id);
  const r = q.userDelete.run(id);
  if (!r.changes) throw httpErr(404, 'Kullanıcı bulunamadı');
  res.json({ ok: true });
}));

// ---- cihazlar
app.get('/api/device-presets', auth, wrap((req, res) => {
  res.json({
    kinds: [
      { id: 'switch', name: 'Röle / Priz' },
      { id: 'sensor', name: 'Sensör' },
      { id: 'switch_sensor', name: 'Röle + Sensör' },
    ],
    presets: Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, fields: p.fields })),
  });
}));

function deviceOf(req) {
  const home = homeOf(req);
  const row = q.devGet.get(parseInt(req.params.id, 10), home.id);
  if (!row) throw httpErr(404, 'Cihaz bulunamadı');
  return { home, dev: devices.get(row.id) };
}

app.get('/api/devices', auth, wrap((req, res) => {
  const home = homeOf(req);
  res.json({ devices: q.devList.all(home.id).map((r) => devices.get(r.id)).filter(Boolean).map(publicDevice) });
}));

app.post('/api/devices', auth, adminOnly, wrap((req, res) => {
  const home = homeOf(req);
  if (q.devList.all(home.id).length >= 100) throw httpErr(400, 'Cihaz sınırına ulaşıldı');
  const name = String(req.body.name || '').trim();
  if (!name || name.length > 40) throw httpErr(400, 'Cihaz adı 1-40 karakter olmalı');
  const kind = req.body.kind;
  if (!KINDS.includes(kind)) throw httpErr(400, 'Geçersiz cihaz türü');
  const driver = req.body.driver === 'mqtt' ? 'mqtt' : 'native';
  let cfg = {};
  let preset = null;
  if (driver === 'mqtt') {
    preset = String(req.body.preset || 'custom');
    const P = PRESETS[preset];
    if (!P) throw httpErr(400, 'Bilinmeyen şablon');
    cfg = sanitizeConfig(P.build(cleanParams(P, req.body.params || {}), kind), kind);
  }
  const slug = uniqueSlug(home.id, slugify(name));
  const r = q.devInsert.run(home.id, slug, name, kind, driver, preset, JSON.stringify(cfg), Date.now());
  const dev = addDeviceToCache(q.devById.get(r.lastInsertRowid));
  rebuildMarketIndex();
  setTimeout(() => queryTasmota(dev), 800);
  res.json({ device: publicDevice(dev), setup: setupInfo(dev, home) });
}));

app.get('/api/devices/:id/setup', auth, adminOnly, wrap((req, res) => {
  const { home, dev } = deviceOf(req);
  res.json({ setup: setupInfo(dev, home) });
}));

app.patch('/api/devices/:id', auth, adminOnly, wrap((req, res) => {
  const { home, dev } = deviceOf(req);
  const name = String(req.body.name || '').trim();
  if (!name || name.length > 40) throw httpErr(400, 'Cihaz adı 1-40 karakter olmalı');
  q.devRename.run(name, dev.id, home.id);
  dev.name = name;
  res.json({ device: publicDevice(dev) });
}));

app.delete('/api/devices/:id', auth, adminOnly, wrap((req, res) => {
  const { home, dev } = deviceOf(req);
  const tx = db.transaction(() => { q.devReadDelete.run(dev.id); q.devDelete.run(dev.id, home.id); });
  tx();
  devices.delete(dev.id);
  clearDevTimer(dev.id);
  devLive.delete(dev.id);
  devBySlug.delete(`${home.prefix}/${dev.slug}`);
  if (dev.driver === 'native') {
    // broker'daki eski retained mesajlari temizle
    for (const sub of ['durum', 'online']) client.publish(`${home.prefix}/cihaz/${dev.slug}/${sub}`, '', { qos: 1, retain: true });
  }
  rebuildMarketIndex();
  res.json({ ok: true });
}));

app.post('/api/devices/:id/komut', auth, wrap((req, res) => {
  const { dev } = deviceOf(req);
  deviceCommand(dev, String((req.body && req.body.payload) || '').toUpperCase());
  res.json({ ok: true });
}));

app.post('/api/devices/:id/zamanlayici', auth, wrap((req, res) => {
  const { dev } = deviceOf(req);
  if (!hasSwitch(dev.kind)) throw httpErr(400, 'Bu cihaz röle değil');
  const m = num(req.body.minutes, 0.1, 1440);
  const action = String(req.body.action || 'OFF').toUpperCase();
  if (m === null) throw httpErr(400, 'Süre 0,1 ile 1440 dakika arasında olmalı');
  if (!['ON', 'OFF'].includes(action)) throw httpErr(400, 'İşlem ON veya OFF olmalı');
  const rec = { at: Date.now() + Math.round(m * 60000), action };
  devTimers.set(dev.id, rec);
  q.kvSet.run(`dtimer:${dev.id}`, JSON.stringify(rec), Math.floor(Date.now() / 1000));
  res.json({ timer: rec });
}));
app.delete('/api/devices/:id/zamanlayici', auth, wrap((req, res) => {
  const { dev } = deviceOf(req);
  clearDevTimer(dev.id);
  res.json({ timer: null });
}));
app.get('/api/devices/:id/history', auth, wrap((req, res) => {
  const { dev } = deviceOf(req);
  const hours = Math.min(Math.max(parseInt(req.query.hours || '24', 10) || 24, 1), 24 * 30);
  const bucket = Math.max(DEVICE_LOG_SEC, Math.ceil((hours * 3600) / 300));
  const since = Math.floor(Date.now() / 1000) - hours * 3600;
  const rows = q.devHistory.all(bucket, bucket, dev.id, since).map((r) => ({
    ts: r.ts, t: r.t === null ? null : round(r.t, 2), h: r.h === null ? null : round(r.h, 1),
  }));
  res.json({ hours, bucket, points: rows });
}));

// ---- ileride eklenecek akilli ev cihazlari icin genel komut yolu
app.post('/api/cihaz/:ad/komut', auth, wrap((req, res) => {
  const home = homeOf(req);
  if (!/^[a-z0-9_-]{1,32}$/.test(req.params.ad)) throw httpErr(400, 'Geçersiz cihaz adı');
  const payload = String(req.body.payload ?? '');
  if (payload.length > 200) throw httpErr(400, 'Mesaj çok uzun');
  pub(home.prefix, `cihaz/${req.params.ad}/komut`, payload, false);
  res.json({ ok: true });
}));

// ---- bildirimler
app.get('/api/push/key', auth, wrap((req, res) => res.json({ key: VAPID.publicKey })));
app.post('/api/push/subscribe', auth, wrap((req, res) => {
  const home = homeOf(req);
  const sub = req.body && req.body.subscription;
  const ep = sub && sub.endpoint, k = sub && sub.keys;
  if (typeof ep !== 'string' || !k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) throw httpErr(400, 'Geçersiz abonelik');
  if (!pushEndpointOk(ep)) throw httpErr(400, 'Bu bildirim servisine izin verilmiyor');
  if (q.subsByUser.all(req.user.id, home.id).length >= 10) throw httpErr(400, 'En fazla 10 cihaz için bildirim açılabilir');
  q.subUpsert.run(req.user.id, home.id, ep, k.p256dh, k.auth, Date.now());
  res.json({ ok: true });
}));
app.delete('/api/push/subscribe', auth, wrap((req, res) => {
  const ep = req.body && req.body.endpoint;
  if (typeof ep === 'string') q.subDelete.run(ep, req.user.id);
  res.json({ ok: true });
}));
app.post('/api/push/test', auth, wrap(async (req, res) => {
  const home = homeOf(req);
  const subs = q.subsByUser.all(req.user.id, home.id);
  if (!subs.length) throw httpErr(400, 'Bu hesapta bildirim açık cihaz yok');
  const sent = await sendPush(subs, { title: 'Bildirimler çalışıyor', body: 'Bu cihaz uyarıları anında alacak.', tag: 'test', lvl: 'bilgi', url: '#home', ts: Date.now() });
  res.json({ sent, total: subs.length });
}));
app.get('/api/alerts', auth, wrap((req, res) => {
  const home = homeOf(req);
  res.json({
    defs: ALERTS.map((a) => ({ key: a.key, label: a.label, title: a.title, desc: a.desc, grp: a.grp, lvl: a.lvl })), prefs: alertPrefs(home),
    active: activeAlerts(home), devices: q.subsByUser.all(req.user.id, home.id).length,
  });
}));
app.get('/api/bildirimler', auth, wrap((req, res) => {
  const home = homeOf(req);
  const admin = req.user && req.user.role === 'admin';
  const items = notifList(home).filter((n) => !n.admin || admin).slice(0, 60);
  res.json({ items, now: Date.now() });
}));
app.delete('/api/bildirimler', auth, adminOnly, wrap((req, res) => {
  const home = homeOf(req);
  notifCache.set(home.id, []);
  q.kvSet.run(`notif:${home.id}`, '[]', Math.floor(Date.now() / 1000));
  res.json({ ok: true });
}));
app.post('/api/alerts', auth, wrap((req, res) => {
  const home = homeOf(req);
  const cur = alertPrefs(home);
  const p = (req.body && req.body.prefs) || {};
  for (const a of ALERTS) if (typeof p[a.key] === 'boolean') cur[a.key] = p[a.key];
  q.kvSet.run(`alerts:${home.id}`, JSON.stringify(cur), Math.floor(Date.now() / 1000));
  res.json({ prefs: cur });
}));

updater.register(app, { auth, adminOnly, wrap });
const nativeDevList = (home) => q.devList.all(home.id).map((r) => devices.get(r.id)).filter((d) => d && d.driver === 'native')
  .map((d) => { const l = devLive.get(d.id) || {}; return { slug: d.slug, name: d.name, online: !!l.online, info: l.info || null }; });
// panelden "yeni cihaz" kurulumunda kendi cihaz kaydi (native) olusturur; slug cihazin yeni kodu olur
function createNativeDevice(home, name, kind) {
  if (q.devList.all(home.id).length >= 100) throw httpErr(400, 'Cihaz sınırına ulaşıldı');
  name = String(name || '').trim();
  if (!name || name.length > 40) throw httpErr(400, 'Cihaz adı 1-40 karakter olmalı');
  if (!KINDS.includes(kind)) throw httpErr(400, 'Geçersiz cihaz türü');
  const slug = uniqueSlug(home.id, slugify(name));
  const r = q.devInsert.run(home.id, slug, name, kind, 'native', null, '{}', Date.now());
  const dev = addDeviceToCache(q.devById.get(r.lastInsertRowid));
  rebuildMarketIndex();
  return { slug, dev };
}
firmware.register(app, { auth, adminOnly, wrap, httpErr, st, homeOf, pub, nativeDevList, createNativeDevice, mqttClient: client });
eslestir.register(app, { auth, adminOnly, wrap, httpErr, root: process.env.APP_ROOT ? require('path').resolve(process.env.APP_ROOT) : require('path').resolve(__dirname, '..', '..'), port: PORT, mqttPort: parseInt(process.env.MQTT_DEVICE_PORT || '1883', 10) });

sistem.setMqtt(() => client.connected);
require('./terminal').register(app, {
  auth, adminOnly, wrap, httpErr,
  checkPassword: (user, pass) => { const u = q.userByEmail.get(user.email); return !!(u && bcrypt.compareSync(pass, u.pass)); },
  log: (m) => console.warn(m),
});
app.get('/api/sistem', auth, adminOnly, wrap((req, res) => res.json(sistem.snapshot())));
gunluk.register(app, { auth, adminOnly, wrap, panelDir: PANEL_DIR });

app.use('/api', (req, res) => res.status(404).json({ error: 'Bulunamadı' }));

// Panel dosyalarini bu sunucudan da sun (Docker'siz kurulumlar icin: TX6/Termux). PANEL_DIR bos ise kapali.
if (PANEL_DIR) {
  app.use(express.static(PANEL_DIR, {
    setHeaders: (res, file) => {
      if (/(^|[\\/])(sw\.js|index\.html|config\.js|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
}

// ---------------------------------------------------------------- program calistirici
function runSchedules() {
  const now = localNow();
  const key = `${now.date}T${now.time}`;
  for (const r of q.schedAll.all()) {
    if (r.time !== now.time || r.last_run === key) continue;
    if (!r.days.split(',').map(Number).includes(now.dow)) continue;
    const home = q.homeById.get(r.home_id);
    const live = home && homesByPrefix.get(home.prefix);
    if (!live) continue;
    if (getAway(live)) continue;              // tatil modunda program calismaz
    q.schedLastRun.run(key, r.id);
    if (r.device_id) {
      try {
        const dev = devices.get(r.device_id);
        if (!dev) continue;
        deviceCommand(dev, r.action);
        if (r.action === 'ON' && r.minutes) {
          const rec = { at: Date.now() + Math.round(r.minutes * 60000), action: 'OFF' };
          devTimers.set(dev.id, rec);
          q.kvSet.run(`dtimer:${dev.id}`, JSON.stringify(rec), Math.floor(Date.now() / 1000));
        } else clearDevTimer(dev.id);
        console.log(`[program] ${key} cihaz=${dev.slug} ${r.action}${r.minutes ? ' ' + r.minutes + ' dk' : ''}`);
      } catch (e) { console.error('[program] cihaz hatasi', e.message); }
      continue;
    }
    try {
      if (r.hedef !== null) setHedef(live, r.hedef);
      if (r.mode) setAyar(live, { mode: r.mode });
      console.log(`[program] ${key} ev=${live.prefix} hedef=${r.hedef} mod=${r.mode}`);
    } catch (e) { console.error('[program] hata', e.message); }
  }
}
setInterval(runSchedules, 20 * 1000).unref();
setInterval(() => {
  const cutoff = Math.floor(Date.now() / 1000) - RETENTION_DAYS * 86400;
  q.devReadPurge.run(cutoff);
  const r = q.readingsPurge.run(cutoff);
  if (r.changes) console.log('[temizlik] silinen eski kayit:', r.changes);
}, 6 * 3600 * 1000).unref();

// ---------------------------------------------------------------- baslat
// Oda unitesi ekranindaki grafik icin son 8 saatin 5 dakikalik ortalamalari (bos = o zaman cihaz kapaliydi).
// Cihaz yeniden acilinca bu saklanan mesaji okuyup grafigi eski verilerle doldurur.
function publishOdaGecmis() {
  if (!client.connected) return;
  for (const home of homesByPrefix.values()) {
    try {
      const now = Math.floor(Date.now() / 1000);
      const cur = Math.floor(now / 300);
      const rows = q.history.all(300, 300, home.id, (cur - 96) * 300);
      const byslot = new Map(rows.map((r) => [Math.floor(r.ts / 300), r.t]));
      const vals = [];
      for (let i = 95; i >= 0; i--) { const t = byslot.get(cur - i); vals.push(t === null || t === undefined ? '' : t.toFixed(1)); }
      pub(home.prefix, 'oda/gecmis', vals.join(','), true);
    } catch (e) { console.error('[gecmis]', e.message); }
  }
}
client.on('connect', () => setTimeout(publishOdaGecmis, 3000).unref());
setInterval(publishOdaGecmis, 5 * 60 * 1000).unref();

let lastSysAlert = '';
setInterval(() => { const a = sistem.alerts().map((x) => x.title).join('; '); if (a !== lastSysAlert) { lastSysAlert = a; if (a) console.warn('[sistem] ' + a); else console.log('[sistem] uyarilar kalkti'); } }, 60000).unref();

const server = app.listen(PORT, () => console.log(`[api] http://0.0.0.0:${PORT}  (ev: ${HOME_PREFIX}, saat dilimi: ${HOME_TZ})`));

function shutdown() {
  console.log('kapatiliyor...');
  client.end(true);
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
