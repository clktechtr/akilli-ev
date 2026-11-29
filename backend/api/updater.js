'use strict';
/*
  Panelden guncelleme (TX6/Termux kurulumu icin).
  - Surum: <kok>/VERSION dosyasi
  - Kontrol: GitHub deposundaki VERSION (ve CHANGELOG.md) okunur
  - Uygulama: tx6/guncelle.sh arka planda calistirilir (yedek alir, dosyalari yeniler, sunucuyu yeniden baslatir, bozuksa geri alir)
  Ayarlar (backend/.env veya ortam degiskeni):
    UPDATE_REPO   "kullanici/depo"          (bos ise ozellik kapali)
    UPDATE_REF    "main"                    (dal veya etiket)
    UPDATE_TOKEN  ozel depo icin salt-okunur anahtar (istege bagli)
    UPDATE_API_BASE  test icin (varsayilan https://api.github.com)
  Yalnizca yonetici kullanabilir. Depo adi istekten ALINMAZ, sadece sunucudaki ayardan okunur.
*/
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(__dirname, '..', '..');

function readEnvFile() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(ROOT, 'backend', '.env'), 'utf8').split(/\r?\n/)) {
      const m = /^\s*(UPDATE_[A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* .env yok (Docker): sorun degil */ }
  return out;
}

function config() {
  const f = readEnvFile();
  const g = (k, d = '') => String(process.env[k] || f[k] || d).trim();
  return {
    repo: g('UPDATE_REPO'),
    ref: g('UPDATE_REF', 'main'),
    token: g('UPDATE_TOKEN'),
    base: g('UPDATE_API_BASE', 'https://api.github.com').replace(/\/+$/, ''),
  };
}

function getVersion() {
  try { return fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim() || 'dev'; } catch { return 'dev'; }
}

const VER_RE = /^\d+(\.\d+){0,3}$/;
function cmpVer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// Bu kurulumda panelden uygulama yapilabilir mi? (Docker'da tx6/ klasoru yok: kapali)
function canApply() {
  return fs.existsSync(path.join(ROOT, 'tx6', 'guncelle.sh')) && fs.existsSync(path.join(ROOT, 'backend', '.env'));
}

class UpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function ghText(c, apiPath) {
  const headers = { 'User-Agent': 'akilli-ev-updater', Accept: 'application/vnd.github.raw' };
  if (c.token) headers.Authorization = 'Bearer ' + c.token;
  let res;
  try {
    res = await fetch(`${c.base}/repos/${c.repo}/${apiPath}?ref=${encodeURIComponent(c.ref)}`, { headers, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new UpErr(502, 'GitHub\'a ulaşılamadı (internet var mı?)');
  }
  if (res.status === 404) throw new UpErr(502, 'Depo, dal veya dosya bulunamadı (depo adı / anahtar doğru mu?)');
  if (res.status === 401 || res.status === 403) throw new UpErr(502, 'GitHub erişimi reddetti (anahtar geçersiz veya süresi dolmuş olabilir)');
  if (!res.ok) throw new UpErr(502, 'GitHub hatası: ' + res.status);
  return res.text();
}

// CHANGELOG.md icinden, mevcut surumden yeni olan bolumleri al ("## 1.2.0 - ..." basliklari)
function notesSince(changelog, current) {
  const parts = String(changelog || '').split(/^## /m).slice(1);
  const out = [];
  for (const p of parts) {
    const v = (/^\[?(\d+(?:\.\d+){0,3})/.exec(p) || [])[1];
    if (v && cmpVer(v, current) > 0) out.push('## ' + p.trim());
  }
  return out.join('\n\n').slice(0, 3000);
}

let cache = { at: 0, data: null };

async function check(force) {
  const c = config();
  const current = getVersion();
  const base = { current, configured: !!c.repo, canApply: canApply(), repo: c.repo || null };
  if (!c.repo) return { ...base, available: false, error: 'Güncelleme ayarlı değil (TX6.md bölüm Güncelleme).' };
  if (!/^[\w.-]+\/[\w.-]+$/.test(c.repo) || !/^[\w./-]+$/.test(c.ref)) return { ...base, available: false, error: 'UPDATE_REPO / UPDATE_REF biçimi geçersiz' };
  if (!force && cache.data && Date.now() - cache.at < 5 * 60 * 1000 && cache.data.current === current) return cache.data;
  const latest = (await ghText(c, 'contents/VERSION')).trim();
  if (!VER_RE.test(latest)) throw new UpErr(502, 'Depodaki VERSION dosyası geçersiz');
  let notes = '';
  try { notes = notesSince(await ghText(c, 'contents/CHANGELOG.md'), current); } catch { /* notlar olmasa da olur */ }
  const data = { ...base, latest, available: cmpVer(latest, current) > 0, notes, checkedAt: Date.now() };
  cache = { at: Date.now(), data };
  return data;
}

function readStatus() {
  try {
    const [state, message, ts] = fs.readFileSync(path.join(ROOT, 'logs', 'guncelle.status'), 'utf8').trim().split('\t');
    let log = '';
    try { log = fs.readFileSync(path.join(ROOT, 'logs', 'guncelle.log'), 'utf8').trim().split('\n').slice(-12).join('\n'); } catch { /* yok */ }
    return { state, message, at: parseInt(ts, 10) * 1000 || null, log };
  } catch {
    return { state: 'yok', message: '', at: null, log: '' };
  }
}

function register(app, { auth, adminOnly, wrap }) {
  const guard = (fn) => wrap(async (req, res) => {
    try { await fn(req, res); } catch (e) { if (e instanceof UpErr) return res.status(e.status).json({ error: e.message }); throw e; }
  });

  app.get('/api/system/version', auth, wrap((req, res) => {
    res.json({ version: getVersion(), configured: !!config().repo, canApply: canApply() });
  }));

  app.get('/api/system/update/check', auth, adminOnly, guard(async (req, res) => {
    res.json(await check(req.query.force === '1'));
  }));

  app.get('/api/system/update/status', auth, adminOnly, wrap((req, res) => {
    res.json({ version: getVersion(), ...readStatus() });
  }));

  app.post('/api/system/update/apply', auth, adminOnly, guard(async (req, res) => {
    if (!canApply()) throw new UpErr(400, 'Bu kurulumda panelden güncelleme kapalı (yalnızca TX6/Termux kurulumunda çalışır)');
    const st = readStatus();
    if (['indiriyor', 'uyguluyor', 'yeniden-basliyor'].includes(st.state) && st.at && Date.now() - st.at < 15 * 60 * 1000) {
      throw new UpErr(409, 'Zaten bir güncelleme sürüyor');
    }
    const info = await check(true);
    if (!info.available) throw new UpErr(400, 'Zaten güncel');
    const child = spawn('bash', [path.join(ROOT, 'tx6', 'guncelle.sh'), '--api'], {
      cwd: ROOT, detached: true, stdio: 'ignore', env: { ...process.env, AKILLI_EV_FROM_API: '1' },
    });
    child.on('error', (e) => console.error('[guncelle] baslatilamadi', e.message));
    child.unref();
    console.log(`[guncelle] baslatildi: ${info.current} -> ${info.latest}`);
    res.json({ started: true, from: info.current, to: info.latest });
  }));
}

module.exports = { register, getVersion, cmpVer, notesSince };
