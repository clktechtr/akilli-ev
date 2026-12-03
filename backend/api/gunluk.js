'use strict';
/*
  Olay günlüğü: sunucunun console çıktısını (ve cihaz durum değişikliklerini) bellekte tutar,
  logs/olay.log dosyasına da yazar (yeniden başlatmada son satırlar geri yüklenir).
  GET    /api/gunluk?n=200&seviye=hata   (yönetici)
  DELETE /api/gunluk                     (yönetici)
  Yükleyici sayfası için kısa ömürlü bilet:
  POST /api/yukleyici/bilet (yönetici) -> { url }, GET /yukleyici?t=<bilet> sayfayı verir.
*/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(__dirname, '..', '..');
const DIR = path.join(ROOT, 'logs');
const FILE = path.join(DIR, 'olay.log');
const MAX = 1000;
const ring = [];
let fd = null;
let size = 0;

function open() {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    try {
      const st = fs.statSync(FILE);
      if (st.size > 256 * 1024) fs.renameSync(FILE, FILE + '.1');
    } catch { /* dosya yok */ }
    fd = fs.openSync(FILE, 'a');
    size = fs.fstatSync(fd).size;
  } catch { fd = null; }
}

function load() {
  for (const f of [FILE + '.1', FILE]) {
    try {
      const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
      for (const l of lines.slice(-MAX)) {
        try { ring.push(JSON.parse(l)); } catch { /* bozuk satir */ }
      }
    } catch { /* yok */ }
  }
  while (ring.length > MAX) ring.shift();
}

function add(level, text) {
  const e = { ts: Date.now(), l: level, m: String(text).slice(0, 400) };
  ring.push(e);
  if (ring.length > MAX) ring.shift();
  if (fd !== null) {
    try {
      const line = JSON.stringify(e) + '\n';
      fs.writeSync(fd, line);
      size += line.length;
      if (size > 256 * 1024) { fs.closeSync(fd); fd = null; try { fs.renameSync(FILE, FILE + '.1'); } catch { /* yoksay */ } open(); }
    } catch { /* disk dolu vb: sessiz */ }
  }
}

function hook() {
  load();
  open();
  for (const [name, level] of [['log', 'bilgi'], ['warn', 'uyari'], ['error', 'hata']]) {
    const orig = console[name].bind(console);
    console[name] = (...a) => {
      orig(...a);
      try { add(level, a.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); } catch { /* yoksay */ }
    };
  }
  process.on('uncaughtException', (e) => { add('hata', 'Beklenmeyen hata: ' + (e && e.stack || e)); });
  process.on('unhandledRejection', (e) => { add('hata', 'Yakalanmayan söz hatası: ' + (e && e.stack || e)); });
  add('bilgi', '[sunucu] başladı');
}

function register(app, { auth, adminOnly, wrap, panelDir }) {
  app.get('/api/gunluk', auth, adminOnly, wrap((req, res) => {
    const n = Math.min(Math.max(parseInt(req.query.n || '200', 10) || 200, 10), MAX);
    const dosya = { mosquitto: 'mosquitto.log', api: 'api.log' }[String(req.query.kaynak || '')];
    if (dosya) {            // TX6 betikleri logs/ altina yazar: cihaz baglanti hatalari (mosquitto) ve sunucu ciktisi
      let txt = '';
      try {
        const f = path.join(DIR, dosya), st = fs.statSync(f), len = Math.min(st.size, 96 * 1024), b = Buffer.alloc(len), h = fs.openSync(f, 'r');
        fs.readSync(h, b, 0, len, st.size - len); fs.closeSync(h); txt = b.toString('utf8');
      } catch { return res.json({ lines: [], total: 0, yok: true }); }
      const ls = txt.split('\n').filter(Boolean).slice(-n).reverse().map((m) => ({ ts: 0, l: /error|not authori|denied|refused|fail/i.test(m) ? 'hata' : 'bilgi', m: m.slice(0, 300) }));
      return res.json({ lines: ls, total: ls.length });
    }
    const only = String(req.query.seviye || '');
    let rows = only ? ring.filter((e) => (only === 'hata' ? e.l === 'hata' || e.l === 'uyari' : e.l === only)) : ring;
    res.json({ lines: rows.slice(-n).reverse(), total: ring.length });
  }));
  app.delete('/api/gunluk', auth, adminOnly, wrap((req, res) => { ring.length = 0; add('bilgi', '[sunucu] günlük temizlendi'); res.json({ ok: true }); }));

  // yukleyici: yonetici oturumuyla kisa omurlu bilet al, sayfayi bilet ile ac
  const tickets = new Map();
  app.post('/api/yukleyici/bilet', auth, adminOnly, wrap((req, res) => {
    for (const [k, v] of tickets) if (v < Date.now()) tickets.delete(k);
    const t = crypto.randomBytes(16).toString('hex');
    tickets.set(t, Date.now() + 5 * 60 * 1000);
    res.json({ url: '/yukleyici?t=' + t });
  }));
  app.get('/yukleyici', (req, res) => {
    const t = String(req.query.t || '');
    const exp = tickets.get(t);
    if (!exp || exp < Date.now()) return res.status(403).type('text/plain; charset=utf-8').send('Bu bağlantının süresi dolmuş. Panelde Ayarlar > Sistem > Cihaz yükleyici düğmesini yeniden kullan.');
    const f = panelDir && path.join(panelDir, 'yukleyici.html');
    if (!f || !fs.existsSync(f)) return res.status(404).type('text/plain; charset=utf-8').send('Yükleyici dosyası yok. Sistem güncellemesi yap.');
    res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(f).pipe(res);
  });
}

module.exports = { hook, add, register };
