'use strict';
/*
  Sunucu sagligi: calisma suresi, islemci, bellek, sicaklik, disk, saat, MQTT ve veritabani.
  GET /api/sistem (yonetici). alerts() yonetici hesabinin uyari listesine eklenir.
  Termux/Android'de bazi dosyalar okunamaz; okunamayan deger null doner, panel "okunamadi" yazar.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(__dirname, '..', '..');
const DB = process.env.DB_PATH || path.join(ROOT, 'data', 'akilli-ev.db');
let mqttUp = () => false;
let prevCpu = null, cpuPct = null, hot = 0;

function cpuTimes() {
  try {
    const l = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
    return { idle: l[3] + (l[4] || 0), total: l.reduce((a, b) => a + b, 0) };
  } catch { /* okunamadi */ }
  try {
    const c = os.cpus();
    if (!c.length) return null;
    let idle = 0, total = 0;
    for (const x of c) { idle += x.times.idle; total += x.times.user + x.times.nice + x.times.sys + x.times.idle + x.times.irq; }
    return { idle, total };
  } catch { return null; }
}
function sample() {
  const c = cpuTimes();
  if (c && prevCpu && c.total > prevCpu.total) cpuPct = Math.round(100 * (1 - (c.idle - prevCpu.idle) / (c.total - prevCpu.total)));
  else if (!c) cpuPct = null;
  if (c) prevCpu = c;
  const l = os.loadavg()[0], n = Math.max(os.cpus().length || 4, 1);
  if (cpuPct === null && l >= 0) cpuPct = Math.min(100, Math.round(100 * l / n));   // yedek: yuk ortalamasindan
  hot = cpuPct !== null && cpuPct >= 90 ? hot + 1 : 0;
}
setInterval(sample, 10000).unref(); sample();

function readTemp() {
  let best = null;
  try {
    for (const d of fs.readdirSync('/sys/class/thermal')) {
      if (!d.startsWith('thermal_zone')) continue;
      try {
        let v = Number(fs.readFileSync(`/sys/class/thermal/${d}/temp`, 'utf8'));
        if (!isFinite(v) || v === 0) continue;
        if (v > 200) v /= 1000;
        if (v > 0 && v < 150 && (best === null || v > best)) best = v;
      } catch { /* bu bolge okunamadi */ }
    }
  } catch { /* yok */ }
  return best;
}
function readMem() {
  try {
    const m = fs.readFileSync('/proc/meminfo', 'utf8');
    const g = (k) => { const r = m.match(new RegExp('^' + k + ':\\s+(\\d+)', 'm')); return r ? Number(r[1]) * 1024 : null; };
    const total = g('MemTotal'), avail = g('MemAvailable');
    if (total && avail !== null) return { total, avail };
  } catch { /* okunamadi */ }
  return { total: os.totalmem(), avail: os.freemem() };
}
function readDisk() {
  try { const s = fs.statfsSync(ROOT); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { return null; }
}
function dbSize() { try { return fs.statSync(DB).size; } catch { return null; } }

function snapshot() {
  const mem = readMem(), disk = readDisk(), temp = readTemp();
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
  return {
    zaman: Date.now(), tz, tzOffset: -new Date().getTimezoneOffset(),
    uptimeSistem: Math.round(os.uptime()), uptimeSunucu: Math.round(process.uptime()),
    cpu: cpuPct, cekirdek: os.cpus().length || null, yuk: os.loadavg().map((x) => Math.round(x * 100) / 100),
    sicaklik: temp, bellek: mem, disk, db: dbSize(),
    mqtt: !!mqttUp(), node: process.version, rss: process.memoryUsage().rss, platform: `${os.type()} ${os.release()}`,
  };
}

function alerts() {
  const s = snapshot(), out = [];
  if (!s.mqtt) out.push({ title: 'MQTT aracısı kapalı', body: 'Cihazlarla bağlantı kurulamıyor. TX6\'da Mosquitto çalışmıyor olabilir.' });
  if (s.sicaklik !== null && s.sicaklik >= 80) out.push({ title: 'TX6 çok ısındı', body: `İşlemci sıcaklığı ${s.sicaklik.toFixed(0)} °C. Havalandırmayı ve yerleşimi kontrol et.` });
  if (s.disk && s.disk.free / s.disk.total < 0.08) out.push({ title: 'TX6 depolama alanı azaldı', body: `Boş alan ${(s.disk.free / 1073741824).toFixed(1)} GB. Eski yedek veya günlükleri temizle.` });
  if (s.bellek.total && s.bellek.avail / s.bellek.total < 0.08) out.push({ title: 'TX6 belleği azaldı', body: `Boş bellek ${Math.round(s.bellek.avail / 1048576)} MB. Gereksiz uygulamaları kapat veya TX6'yı yeniden başlat.` });
  if (hot >= 6) out.push({ title: 'TX6 işlemcisi uzun süredir yoğun', body: `İşlemci %${cpuPct}. Takılma olursa TX6'yı yeniden başlat.` });
  return out;
}

module.exports = { snapshot, alerts, setMqtt: (f) => { mqttUp = f; } };
