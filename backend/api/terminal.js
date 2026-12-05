'use strict';
/*
  Panelden TX6 (Termux) komutu: yalnız yönetici.
   1) Hazır komutlar: GET /api/komutlar, POST /api/komut { id }       (yönetici oturumu yeterli)
   2) Serbest komut:   POST /api/terminal/ac { sifre } -> { token }   (yönetici şifresi tekrar sorulur, 10 dk geçerli)
                       POST /api/terminal/calistir { token, cmd }
  Her serbest komut ve her hazır komut olay günlüğüne yazılır. Komutlar etkileşimsizdir (girdi beklemez), 30 sn'de zaman aşımı, çıktı en çok 64 KB.
*/
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(__dirname, '..', '..');
const MAXOUT = 64 * 1024;
const SURE = 30 * 1000;

const KOMUTLAR = [
  { id: 'durum', ad: 'Sunucu durumu', aciklama: 'Mosquitto, API ve sağlık kontrolü', cmd: 'bash tx6/durum.sh' },
  { id: 'api-yeniden', ad: 'API\'yi yeniden başlat', aciklama: 'Panel birkaç saniye kapanıp kendiliğinden açılır', onay: true, ozel: 'api' },
  { id: 'mosquitto-yeniden', ad: 'Mosquitto\'yu yeniden başlat', aciklama: 'Cihazlar 5-10 sn içinde yeniden bağlanır', onay: true,
    cmd: 'pkill -f "mosquitto -c" && echo "Durduruldu; gözetmen 5 sn içinde yeniden başlatır." || echo "Mosquitto çalışmıyordu (gözetmen başlatır)."' },
  { id: 'log-api', ad: 'API kayıtları', aciklama: 'Son 60 satır', cmd: 'tail -n 60 logs/api.log' },
  { id: 'log-mosquitto', ad: 'Mosquitto kayıtları', aciklama: 'Son 60 satır', cmd: 'tail -n 60 logs/mosquitto.log' },
  { id: 'depolama', ad: 'Depolama ve bellek', aciklama: 'Boş alan, veri tabanı boyutu, bellek', cmd: 'df -h "$PWD" 2>&1 | tail -n 2; echo; du -sh logs backend/api-data 2>/dev/null; echo; (free -m 2>/dev/null || head -n 3 /proc/meminfo); echo; cat /proc/loadavg' },
  { id: 'ag', ad: 'Ağ ve internet', aciklama: 'IP adresi ve internet erişimi', cmd: '(ip -4 addr show 2>/dev/null | grep inet || ifconfig 2>/dev/null | grep inet); echo; ping -c 2 -W 3 1.1.1.1 2>&1 | tail -n 3' },
  { id: 'yedek', ad: 'Veri tabanı yedeği al', aciklama: 'yedek/ klasörüne tarihli kopya', cmd: 'mkdir -p yedek && DB="${DB_PATH:-backend/api-data/akilli-ev.db}" && cp "$DB" "yedek/akilli-ev-$(date +%F-%H%M).db" && ls -lh yedek | tail -n 5' },
  { id: 'log-temizle', ad: 'Kayıtları temizle', aciklama: 'logs/ içindeki api ve mosquitto kayıtları sıfırlanır', onay: true, cmd: ': > logs/api.log; : > logs/mosquitto.log; : > logs/baslat.log; echo "Kayıtlar temizlendi."' },
  { id: 'surum', ad: 'Sürümler', aciklama: 'Node, Mosquitto ve panel sürümü', cmd: 'echo "Panel: $(cat VERSION 2>/dev/null)"; echo "Node: $(node -v)"; mosquitto -h 2>&1 | head -n 1' },
];

function calistir(cmd, { zaman = SURE } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let out = '';
    let bitti = false;
    const sh = process.env.SHELL && fs.existsSync(process.env.SHELL) ? process.env.SHELL : '/bin/sh';
    const p = spawn(sh, ['-c', cmd], { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    const ekle = (b) => { if (out.length < MAXOUT) out += b.toString('utf8'); };
    p.stdout.on('data', ekle); p.stderr.on('data', ekle);
    const bitir = (kod, not) => {
      if (bitti) return; bitti = true; clearTimeout(zt);
      if (out.length >= MAXOUT) out = out.slice(0, MAXOUT) + '\n… (çıktı kesildi)';
      resolve({ kod, cikti: (out + (not || '')).replace(/\u001b\[[0-9;]*m/g, ''), sure: Date.now() - t0 });
    };
    const zt = setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* yoksay */ } bitir(124, `\n… ${zaman / 1000} sn içinde bitmedi, durduruldu.`); }, zaman);
    p.on('error', (e) => bitir(127, 'Komut başlatılamadı: ' + e.message));
    p.on('close', (kod) => bitir(kod == null ? 1 : kod));
  });
}

function register(app, { auth, adminOnly, wrap, httpErr, checkPassword, log }) {
  app.get('/api/komutlar', auth, adminOnly, wrap((req, res) => {
    res.json({ komutlar: KOMUTLAR.map(({ id, ad, aciklama, onay }) => ({ id, ad, aciklama, onay: !!onay })) });
  }));

  app.post('/api/komut', auth, adminOnly, wrap(async (req, res) => {
    const k = KOMUTLAR.find((x) => x.id === String(req.body.id || ''));
    if (!k) throw httpErr(404, 'Bilinmeyen komut');
    log(`[terminal] ${req.user.email}: hazır komut "${k.id}"`);
    if (k.ozel === 'api') {
      res.json({ kod: 0, cikti: 'API 2 saniye içinde yeniden başlıyor. Panel kısa süre bağlantıyı kaybeder, sonra kendiliğinden döner.', sure: 0 });
      setTimeout(() => process.exit(0), 1500);   // tx6/baslat.sh gözetmeni 5 sn sonra yeniden başlatır
      return;
    }
    res.json(await calistir(k.cmd));
  }));

  const biletler = new Map();   // token -> { uid, exp }
  const deneme = new Map();     // uid -> { n, ilk }
  app.post('/api/terminal/ac', auth, adminOnly, wrap((req, res) => {
    const d = deneme.get(req.user.id) || { n: 0, ilk: Date.now() };
    if (Date.now() - d.ilk > 5 * 60 * 1000) { d.n = 0; d.ilk = Date.now(); }
    if (d.n >= 5) throw httpErr(429, 'Çok fazla hatalı şifre. 5 dakika bekle.');
    if (!checkPassword(req.user, String(req.body.sifre || ''))) {
      d.n += 1; deneme.set(req.user.id, d);
      log(`[terminal] ${req.user.email}: serbest terminal şifresi hatalı`);
      throw httpErr(401, 'Şifre hatalı');
    }
    deneme.delete(req.user.id);
    for (const [k, v] of biletler) if (v.exp < Date.now()) biletler.delete(k);
    const token = crypto.randomBytes(24).toString('hex');
    biletler.set(token, { uid: req.user.id, exp: Date.now() + 10 * 60 * 1000 });
    log(`[terminal] ${req.user.email}: serbest terminal açıldı (10 dk)`);
    res.json({ token, sure: 600 });
  }));

  app.post('/api/terminal/calistir', auth, adminOnly, wrap(async (req, res) => {
    const b = biletler.get(String(req.body.token || ''));
    if (!b || b.uid !== req.user.id || b.exp < Date.now()) throw httpErr(401, 'Terminal oturumu bitti. Şifreyi yeniden gir.');
    const cmd = String(req.body.cmd || '').trim();
    if (!cmd) throw httpErr(400, 'Komut boş');
    if (cmd.length > 2000) throw httpErr(400, 'Komut çok uzun');
    b.exp = Date.now() + 10 * 60 * 1000;      // kullandıkça süre uzar
    log(`[terminal] ${req.user.email}: ${cmd.replace(/\s+/g, ' ').slice(0, 300)}`);
    res.json(await calistir(cmd));
  }));
  app.post('/api/terminal/kapat', auth, adminOnly, wrap((req, res) => { biletler.delete(String(req.body.token || '')); res.json({ ok: true }); }));
}

module.exports = { register, KOMUTLAR };
