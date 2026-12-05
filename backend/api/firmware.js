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
const { parseCreds } = require('./eslestir');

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
  if (acl.includes('/kombi/donanimkomut')) return;
  const prefix = String(process.env.HOME_PREFIX || '').trim();
  if (!/^[\w-]+$/.test(prefix)) return;
  execFile('bash', [mk, prefix], { cwd: path.join(ROOT, 'backend') }, (err) => {
    if (err) return console.error('[yazilim] ACL yenilenemedi:', err.message);
    execFile('pkill', ['-HUP', '-f', 'mosquitto -c ' + conf], () => console.log('[yazilim] Mosquitto yetkileri yenilendi (kombi/fw)'));
  });
}

function register(app, { auth, adminOnly, wrap, httpErr, st, homeOf, pub, nativeDevList, createNativeDevice, mqttClient }) {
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
    if (dev.startsWith('cihaz:')) manKey = fwk && man && man[fwk] ? fwk : 'genel';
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
  // ================= Temel yazilim: yeni cihaz kurulumu ve uzaktan donanim ayari =================
  // Temel yazilimli cihaz kendini <on_ek>/cihaz/<gecici_kod>/donanim (saklanan) ile tanitir. Panel "ne olarak kullanilacak" secimini
  // <on_ek>/cihaz/<gecici_kod>/kur ile yollar; cihaz ayarlari yazar, secilen rolun yazilimini sunucudan indirir ve o rolde yeniden baslar.
  const credFile = path.join(ROOT, 'backend', 'device-credentials.txt');
  const readKatalog = () => { try { return JSON.parse(fs.readFileSync(path.join(DIR, 'donanim.json'), 'utf8')); } catch { return {}; } };
  const grupOf = (flash) => (Number(flash) > 1048576 ? 'esp12' : 'esp01');
  const baseKey = (k) => String(k || '').replace(/_12$/, '');
  const parseKv = (s) => { const o = {}; for (const p of String(s || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i)] = p.slice(i + 1); } return o; };

  // kv ("anahtar=deger;...") katalogdaki ayarlara gore dogrulanir; temiz kv dondurur
  function cleanKv(kv, entry) {
    const opts = (entry && entry.opts) || [];
    const given = typeof kv === 'string' ? parseKv(kv) : (kv && typeof kv === 'object' ? kv : {});
    const out = [];
    for (const [k, vRaw] of Object.entries(given)) {
      const o = opts.find((x) => x.key === k);
      if (!o) throw httpErr(400, `Bilinmeyen ayar: ${k}`);
      const v = String(vRaw);
      if (!/^[A-Za-z0-9._-]{0,19}$/.test(v)) throw httpErr(400, `Geçersiz değer (${k})`);
      if (o.choices && !o.choices.includes(v)) throw httpErr(400, `Geçersiz seçim (${k})`);
      out.push(`${k}=${v}`);
    }
    return out.join(';');
  }

  function newDevices(home) {
    const T = st(home.prefix).topics;
    const out = [];
    for (const [k, v] of Object.entries(T)) {
      const m = /^cihaz\/([\w-]+)\/donanim$/.exec(k);
      if (!m || !v.v) continue;
      let j; try { j = JSON.parse(v.v); } catch { continue; }
      if (!j || j.tur !== 'temel') continue;
      const id = m[1];
      const kd = T[`cihaz/${id}/kurdurum`];
      const on = !!T[`cihaz/${id}/online`] && T[`cihaz/${id}/online`].v === 'online';
      // kurulum komutu verilmis ve cihaz artik cevrimdisi: rol yazilimiyla yeni kodla yeniden baslamistir.
      // Eski gecici kayitlari temizle ve "yeni cihaz" listesinden cikar.
      if (!on && kd && kd.v) { for (const x of ['donanim', 'online', 'kurdurum', 'kur', 'fw', 'fwdurum']) { pub(home.prefix, `cihaz/${id}/${x}`, '', true); delete T[`cihaz/${id}/${x}`]; } continue; }
      out.push({ id, fw: j.fw || null, flash: j.flash || 0, grup: grupOf(j.flash), rssi: j.rssi ?? null,
        online: !!T[`cihaz/${id}/online`] && T[`cihaz/${id}/online`].v === 'online',
        kurdurum: kd && kd.v ? { text: kd.v, ageSec: Math.round((Date.now() - kd.ts) / 1000) } : null });
    }
    return out;
  }

  function rolesFor(grup, man) {
    return Object.entries(man).filter(([, m]) => m && m.rol && m.grup === grup && fileInfo(m.file))
      .map(([key, m]) => ({ key, rol: m.rol, ad: m.rolAd || m.label, version: verOf(m.version), sleepy: /^oda_pil/.test(key) }));
  }

  app.get('/api/donanim/yeni', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const man = readManifest();
    const kat = readKatalog();
    const list = newDevices(home).map((d) => ({ ...d, roller: rolesFor(d.grup, man) }));
    const katalog = {};
    for (const d of list) for (const r of d.roller) if (kat[baseKey(r.key)]) katalog[r.key] = kat[baseKey(r.key)];
    res.json({ yeni: list, katalog, destek: !!parseCreds(credFile) });
  }));

  app.post('/api/donanim/kur', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const b = req.body || {};
    const man = readManifest();
    const d = newDevices(home).find((x) => x.id === String(b.id || ''));
    if (!d) throw httpErr(404, 'Yeni cihaz bulunamadı');
    if (!d.online) throw httpErr(409, 'Cihaz çevrimdışı');
    const key = String(b.key || '');
    const m = man[key];
    if (!m || !m.rol || m.grup !== d.grup) throw httpErr(400, 'Bu cihaz için geçersiz kullanım seçimi');
    const fi = fileInfo(m.file);
    if (!fi) throw httpErr(404, 'Yazılım dosyası yok');
    const creds = parseCreds(credFile);
    if (!creds || !creds[m.mqtt]) throw httpErr(501, 'Bu kurulumda otomatik kurulum yok (cihaz parolaları bulunamadı)');
    const entry = readKatalog()[baseKey(key)] || { opts: [] };
    const kv = cleanKv(b.kv || '', entry);
    const host = String(process.env.FW_HOST || req.get('host') || '').trim();
    if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) throw httpErr(400, 'Sunucu adresi belirlenemedi (FW_HOST ayarla)');
    let newId;
    if (m.mqtt === 'cihaz') {
      const k = parseKv(kv);
      const hasRelay = k.rol_pin !== undefined && Number(k.rol_pin) >= 0;
      const hasSensor = !!k.sensor && k.sensor !== 'yok';
      const kind = hasRelay && hasSensor ? 'switch_sensor' : hasSensor ? 'sensor' : 'switch';
      newId = createNativeDevice(home, b.ad, kind).slug;
    } else {
      newId = m.mqtt === 'oda' ? 'oda1' : 'kombi1';
    }
    const msg = JSON.stringify({ id: newId, user: m.mqtt, pass: creds[m.mqtt], kv, url: `http://${host}/fw/${m.file}`, ver: verOf(m.version) || '0' });
    if (msg.length > 660) throw httpErr(400, 'Ayarlar çok uzun');
    pub(home.prefix, `cihaz/${d.id}/kur`, msg, false);
    console.log(`[kur] ${d.id} -> ${key} (${newId})`);
    // gecici kodun saklanan mesajlarini biraz sonra temizle (cihaz yeni kodla baglanir; basarisizsa temel yazilim kendini yeniden tanitir)
    setTimeout(() => { for (const s of ['donanim', 'online', 'kurdurum', 'kur', 'fw', 'fwdurum']) pub(home.prefix, `cihaz/${d.id}/${s}`, '', true); }, 4 * 60 * 1000).unref();
    res.json({ sent: true, id: newId });
  }));

  app.delete('/api/donanim/yeni/:id', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const id = String(req.params.id || '');
    if (!/^[\w-]+$/.test(id)) throw httpErr(400, 'Geçersiz kod');
    for (const s of ['donanim', 'online', 'kurdurum', 'kur', 'fw', 'fwdurum']) pub(home.prefix, `cihaz/${id}/${s}`, '', true);
    const T = st(home.prefix).topics;
    for (const s of ['donanim', 'online', 'kurdurum']) delete T[`cihaz/${id}/${s}`];
    res.json({ ok: true });
  }));

  // calisan cihazin donanim ayarlari (oda / kombi / cihaz:<kod>)
  function cfgTopics(dev) {
    return dev.startsWith('cihaz:') ? { base: `cihaz/${dev.slice(6)}` } : { base: dev };
  }

  app.get('/api/donanim/:device', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const dev = req.params.device;
    if (!allDevices(home).includes(dev)) throw httpErr(404, 'Cihaz bulunamadı');
    const man = readManifest();
    const row = deviceRow(home, dev, man);
    const { base } = cfgTopics(dev);
    const T = st(home.prefix).topics;
    const entry = readKatalog()[baseKey(row._manKey)] || { opts: [], presets: [] };
    let values = {}, fw = null;
    try { const j = JSON.parse((T[`${base}/donanim`] || {}).v || '{}'); values = parseKv(j.v); fw = j.fw || null; } catch { /* yok */ }
    const dd = T[`${base}/donanimdurum`];
    res.json({ device: dev, label: row.label, online: row.online, sleepy: row.sleepy, rolKey: row._manKey,
      opts: entry.opts, presets: entry.presets, values, known: Object.keys(values).length > 0,
      durum: dd && dd.v ? { text: dd.v, ageSec: Math.round((Date.now() - dd.ts) / 1000) } : null });
  }));

  app.post('/api/donanim/:device', auth, adminOnly, wrap((req, res) => {
    const home = homeOf(req);
    const dev = req.params.device;
    if (!allDevices(home).includes(dev)) throw httpErr(404, 'Cihaz bulunamadı');
    const man = readManifest();
    const row = deviceRow(home, dev, man);
    if (!row.online && !row.sleepy) throw httpErr(409, 'Cihaz çevrimdışı, ayar gönderilemedi');
    const entry = readKatalog()[baseKey(row._manKey)];
    if (!entry || !entry.opts.length) throw httpErr(400, 'Bu cihazın değiştirilebilir donanım ayarı yok');
    const kv = cleanKv(req.body && req.body.kv, entry);
    if (!kv) throw httpErr(400, 'Ayar boş');
    const { base } = cfgTopics(dev);
    pub(home.prefix, `${base}/donanimkomut`, kv, row.sleepy);     // pilli cihaz: uyaninca uygular
    console.log(`[donanim] ${dev}: ${kv}${row.sleepy ? ' [uyanista]' : ''}`);
    res.json({ sent: true, sleepy: row.sleepy });
  }));

}

module.exports = { register, readManifest, fileInfo };
