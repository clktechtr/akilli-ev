'use strict';
// Cihaz eslestirme: yeni cihaz sunucuyu kendisi bulur ve MQTT bilgisini kendisi alir (parola elle yazilmaz).
//
//  1) Cihaz Wi-Fi'a baglaninca ag icinde "AKILLIEV?" diye UDP yayini yapar (port 41234); sunucu "AKILLIEV <api_port>" yanitlar.
//  2) Panelde "Eslestirmeyi ac" (yonetici) basilmissa, cihaz POST /api/eslestir ile rolunu ve kodunu soyler;
//     sunucu o rolun MQTT bilgisini (backend/device-credentials.txt'den) verir. Pencere kapaliyken kimseye bilgi vermez.
//  Guvenlik: pencere kisa surelidir (varsayilan 10 dk), yalnizca yerel ag adreslerinden cevap verir, dakikada en fazla 20 istek.
//  Yalniz TX6/Termux gibi parolalarin sunucuyla ayni dosya sisteminde durdugu kurulumlarda calisir.

const fs = require('fs');
const path = require('path');
const dgram = require('dgram');

const UDP_PORT = 41234;
const ROLES = new Set(['oda', 'kombi', 'cihaz']);
const MAX_MIN = 30;

function parseCreds(file) {
  let txt = '';
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const out = {};
  for (const line of txt.split(/\r?\n/)) {
    const m = /kullanici=(\w+)\s+parola=(\S+)/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return Object.keys(out).length ? out : null;
}

function cleanIp(ip) {
  return String(ip || '').replace(/^::ffff:/, '');
}

function isPrivate(ip) {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(cleanIp(ip));
  if (!m) return false;
  const a = +m[1], b = +m[2];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function register(app, { auth, adminOnly, wrap, httpErr, root, port, mqttPort }) {
  const credFile = path.join(root, 'backend', 'device-credentials.txt');
  const supported = () => !!parseCreds(credFile);
  let openUntil = 0;
  const recent = []; // { rol, id, ip, sw, t }
  const hits = []; // zaman damgalari (hiz siniri)

  const kalan = () => Math.max(0, Math.round((openUntil - Date.now()) / 1000));

  // ---- panel tarafi (yonetici)
  app.get('/api/eslestir/durum', auth, wrap((req, res) => {
    res.json({ destek: supported(), acik: kalan() > 0, kalanSn: kalan(), son: recent.slice(0, 10) });
  }));

  app.post('/api/eslestir/ac', auth, adminOnly, wrap((req, res) => {
    if (!supported()) throw httpErr(501, 'Bu kurulumda otomatik eşleştirme yok (cihaz parolaları sunucu dosyasında bulunamadı).');
    const dk = Math.min(MAX_MIN, Math.max(1, parseInt(req.body && req.body.dakika, 10) || 10));
    openUntil = Date.now() + dk * 60 * 1000;
    res.json({ acik: true, kalanSn: kalan() });
  }));

  app.post('/api/eslestir/kapat', auth, adminOnly, wrap((req, res) => {
    openUntil = 0;
    res.json({ acik: false });
  }));

  // ---- cihaz tarafi (oturumsuz, yalniz yerel ag ve yalniz pencere aciksa)
  app.post('/api/eslestir', (req, res) => {
    try {
      const ip = cleanIp(req.socket.remoteAddress);
      if (!isPrivate(ip)) return res.status(403).json({ error: 'yalniz yerel ag' });
      const now = Date.now();
      while (hits.length && now - hits[0] > 60000) hits.shift();
      if (hits.length >= 20) return res.status(429).json({ error: 'cok fazla istek' });
      hits.push(now);
      if (kalan() <= 0) return res.status(403).json({ error: 'eslestirme kapali' });
      const body = req.body || {};
      const rol = String(body.rol || '');
      const id = String(body.id || '').replace(/[^\w.-]/g, '').slice(0, 24);
      if (!ROLES.has(rol)) return res.status(400).json({ error: 'bilinmeyen rol' });
      const creds = parseCreds(credFile);
      if (!creds || !creds[rol]) return res.status(501).json({ error: 'parola bulunamadi' });
      const host = cleanIp(req.socket.localAddress);
      const kayit = { rol, id, ip, sw: String(body.sw || '').slice(0, 16), t: now };
      const i = recent.findIndex((r) => r.id === id && r.rol === rol);
      if (i >= 0) recent.splice(i, 1);
      recent.unshift(kayit);
      if (recent.length > 20) recent.length = 20;
      console.log(`[eslestir] ${rol} ${id} (${ip})`);
      res.json({ host, port: mqttPort, user: rol, pass: creds[rol] });
    } catch (e) {
      res.status(500).json({ error: 'hata' });
    }
  });

  // ---- sunucu bulma yaniti (UDP yayini)
  try {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (e) => { console.log('[eslestir] UDP kapali: ' + e.message); try { sock.close(); } catch { /* yok say */ } });
    sock.on('message', (msg, rinfo) => {
      if (String(msg).trim() !== 'AKILLIEV?' || !isPrivate(rinfo.address)) return;
      sock.send(Buffer.from('AKILLIEV ' + port), rinfo.port, rinfo.address);
    });
    sock.bind(UDP_PORT, '0.0.0.0', () => console.log('[eslestir] sunucu bulma dinleniyor: udp/' + UDP_PORT));
    sock.unref();
  } catch (e) {
    console.log('[eslestir] UDP baslatilamadi: ' + e.message);
  }
}

module.exports = { register, parseCreds, isPrivate };
