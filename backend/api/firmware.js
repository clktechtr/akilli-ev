'use strict';
/*
  Cihaz yazilimi (oda / kombi unitesi) dagitimi ve guncelleme komutu.
  - <kok>/firmware/bin/manifest.json + .bin dosyalari (GitHub'dan panel guncellemesiyle gelir)
  - GET  /fw/<ad>.bin                  cihazlar indirir (kimliksiz; icinde parola/Wi-Fi yok), X-MD5 basligi ile
  - GET  /api/firmware                 (yonetici) cihazlarin kurulu surumu ve mevcut surum
  - POST /api/firmware/update {device} (yonetici) cihaza MQTT ile "su adresten indir" komutu yollar
  manifest.json ornegi:
    { "oda":   { "version": "2.0.0", "file": "oda_unit.bin",   "label": "Oda unitesi",   "notes": "..." },
      "kombi": { "version": "2.0.0", "file": "kombi_unit.bin", "label": "Kombi unitesi", "notes": "..." } }
  Sunucu adresi: FW_HOST (ornek 192.168.9.230:3000), yoksa panelin acildigi adres. Cihaz yalnizca kendi MQTT sunucusunun
  adresinden indirir; adres farkliysa "adres reddedildi" der.
*/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(__dirname, '..', '..');
const DIR = path.join(ROOT, 'firmware', 'bin');
const DEVICES = ['oda', 'kombi'];
const NAME_RE = /^[A-Za-z0-9_.-]+\.bin$/;

function readManifest() {
  try { return JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8')); } catch { return {}; }
}

const md5Cache = new Map(); // dosya -> { mtime, size, md5 }
function fileInfo(file) {
  if (!NAME_RE.test(file)) return null;
  const p = path.join(DIR, file);
  let stt;
  try { stt = fs.statSync(p); } catch { return null; }
  if (!stt.isFile()) return null;
  const c = md5Cache.get(file);
  if (c && c.mtime === stt.mtimeMs && c.size === stt.size) return { p, size: c.size, md5: c.md5 };
  const md5 = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
  md5Cache.set(file, { mtime: stt.mtimeMs, size: stt.size, md5 });
  return { p, size: stt.size, md5 };
}

function verOf(val) {
  const m = /^\d+(\.\d+){0,3}$/.exec(String(val || ''));
  return m ? m[0] : null;
}

// Eski surumden guncellenen TX6'da Mosquitto yetki dosyasinda yeni konular (kombi/fw) olmayabilir: sunucu acilirken tamamla.
function ensureAcl() {
  const mosqDir = path.join(ROOT, 'backend', 'mosquitto');
  const aclPath = path.join(mosqDir, 'acl');
  const mk = path.join(ROOT, 'backend', 'make-acl.sh');
  const conf = path.join(mosqDir, 'mosquitto.termux.conf');
  if (!fs.existsSync(aclPath) || !fs.existsSync(mk) || !fs.existsSync(conf) || !fs.existsSync(path.join(ROOT, 'tx6', 'baslat.sh'))) return; // yalniz TX6/Termux kurulumu
  let acl = '';
  try { acl = fs.readFileSync(aclPath, 'utf8'); } catch { return; }
  if (acl.includes('/kombi/fw')) return;
  const prefix = String(process.env.HOME_PREFIX || '').trim();
  if (!/^[\w-]+$/.test(prefix)) return;
  execFile('bash', [mk, prefix], { cwd: path.join(ROOT, 'backend') }, (err) => {
    if (err) return console.error('[yazilim] ACL yenilenemedi:', err.message);
    execFile('pkill', ['-HUP', '-f', 'mosquitto -c ' + conf], () => console.log('[yazilim] Mosquitto yetkileri yenilendi (kombi/fw)'));
  });
}

function register(app, { auth, adminOnly, wrap, httpErr, st, homeOf, pub, nativeDevList }) {
  setTimeout(ensureAcl, 4000);

  // Cihazlar icin indirme (kimliksiz). Yalnizca manifest'te adi gecen dosyalar.
  app.get('/fw/:file', (req, res) => {
    const file = req.params.file;
    const listed = Object.values(readManifest()).some((m) => m && m.file === file);
    const fi = listed ? fileInfo(file) : null;
    if (!fi) return res.status(404).type('text/plain').send('yok');
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Length': String(fi.size), 'x-MD5': fi.md5, 'Cache-Control': 'no-store' });
    fs.createReadStream(fi.p).pipe(res);
  });

  // Satir: oda / kombi (sabit) ve her "kendi yaptigim" cihaz (cihaz:<kod>)
  function deviceRow(home, dev, man) {
    const T = st(home.prefix).topics;
    const val = (k) => (T[k] ? T[k].v : null);
    let installed = null, fwk = null;
    let label = dev === 'oda' ? 'Oda ünitesi' : dev === 'kombi' ? 'Kombi ünitesi' : dev;
    let online = false, statusKey = `${dev}/fwdurum`, manKey = dev;
    try {
      if (dev === 'oda' || dev === 'kombi') {
        const src = dev === 'oda' ? val('oda/sicaklik') : val('kombi/bilgi');
        if (src) { const j = JSON.parse(src); installed = verOf(j.fw); fwk = j.fwk || null; }
        online = val(`${dev}/online`) === 'online';
      } else {
        const slug = dev.slice(6);
        const nd = nativeDevList(home).find((d) => d.slug === slug);
        if (nd) { label = nd.name; online = nd.online; if (nd.info) { installed = verOf(nd.info.fw); fwk = nd.info.fwk || null; } }
        statusKey = `cihaz/${slug}/fwdurum`;
      }
    } catch { /* yoksay */ }
    if (dev.startsWith('cihaz:')) manKey = 'genel';
    else if (fwk && man && man[fwk]) manKey = fwk;
    const sleepy = /^oda_pil/.test(manKey);          // pilli cihaz: komut bir sonraki uyanista uygulanir
    const m = (man && man[manKey]) || null;
    const fi = m ? fileInfo(m.file) : null;
    const available = m && fi ? verOf(m.version) : null;
    const fwd = T[statusKey];
    // pilli cihaz uykuda "cevrimdisi" gorunmez: son olcum geldiyse canli say
    if (sleepy && !online && T['oda/sicaklik'] && Date.now() - T['oda/sicaklik'].ts < 30 * 60 * 1000) online = true;
    return {
      device: dev,
      label: dev.startsWith('cihaz:') ? `${label} (genel cihaz)` : (sleepy ? ((m && m.label) || label) : label),
      online, installed, available, sleepy,
      updateAvailable: !!(available && installed && available !== installed),
      unknownInstalled: !installed,
      notes: (m && m.notes) || '',
      status: fwd ? { text: fwd.v, ageSec: Math.round((Date.now() - fwd.ts) / 1000) } : null,
      relay: dev === 'kombi' ? val('kombi/durum') : null,
      _manKey: manKey,
    };
  }
  const allDevices = (home) => [...DEVICES, ...nativeDevList(home).map((d) => `cihaz:${d.slug}`)];

  app.get('/api/firmware', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const man = readManifest();
    const rows = allDevices(home).map((d) => { const r = deviceRow(home, d, man); delete r._manKey; return r; });
    // kendi yaptigin cihazlar yalnizca yeni yazilimi (surum bildiren) ise listelenir
    res.json({ devices: rows.filter((r) => r.installed || r.device === 'oda' || r.device === 'kombi'),
      hasFiles: Object.values(man).some((m) => m && fileInfo(m.file)) });
  }));

  app.post('/api/firmware/update', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const dev = req.body && req.body.device;
    if (!allDevices(home).includes(dev)) throw httpErr(400, 'Geçersiz cihaz');
    const man = readManifest();
    const row = deviceRow(home, dev, man);
    const m = man[row._manKey];
    const fi = m ? fileInfo(m.file) : null;
    if (!m || !fi) throw httpErr(404, 'Bu cihaz için yazılım dosyası yok');
    if (!row.online && !row.sleepy) throw httpErr(409, 'Cihaz çevrimdışı, güncelleme gönderilemedi');
    const host = String(process.env.FW_HOST || req.get('host') || '').trim();
    if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) throw httpErr(400, 'Sunucu adresi belirlenemedi (FW_HOST ayarla)');
    const url = `http://${host}/fw/${m.file}`;
    const ver = verOf(m.version) || '';
    const force = !!(req.body && req.body.force) && !row.sleepy;
    const topic = dev.startsWith('cihaz:') ? `cihaz/${dev.slice(6)}/fw` : `${dev}/fw`;
    // pilli cihaz uykuda: komut saklanir (retained), cihaz uyaninca alir
    pub(home.prefix, topic, JSON.stringify({ url, ver, ...(force ? { force: 1 } : {}) }), row.sleepy);
    console.log(`[yazilim] ${dev} icin guncelleme komutu: ${url} (v${ver})${row.sleepy ? ' [uyanista]' : ''}`);
    res.json({ sent: true, url, version: ver, sleepy: row.sleepy });
  }));
}

module.exports = { register, readManifest, fileInfo };
