import { ESPLoader, Transport, WebUSBSerialPort } from 'esptool-js';

const YK = window.__YK || { fw: {}, build: '' };
const $ = (id) => document.getElementById(id);

// Cihaz turlerine ozel bilgiler (yazilim dosyalari YK.fw icinde gomulu)
const DEVS = {
  temel_12: {
    title: 'Temel yazılım: ESP-12 / NodeMCU (önerilen)', desc: '4 MB belleği olan kartlar. Sonrası panelden: oda ünitesi, pilli oda, kombi, priz / röle / sensör', minFlashKB: 4096,
    ap: 'AkilliEv-TEMEL-xxxx', user: 'cihaz', id: 'otomatik',
    hw: 'Telefonla kurulum ağına bağlanıp sadece Wi‑Fi adı ve şifresini yaz. Sunucu ve parola otomatik. Sonra panelde Cihazlar > Yeni cihaz bulundu kutusundan ne olarak kullanacağını seç.',
  },
  temel_01: {
    title: 'Temel yazılım: ESP-01 / Sonoff (önerilen)', desc: '1 MB belleği olan kartlar (ESP-01, ESP-01S, Sonoff). Sonrası panelden: kombi ya da priz / röle / sensör', minFlashKB: 1024,
    ap: 'AkilliEv-TEMEL-xxxx', user: 'cihaz', id: 'otomatik',
    hw: 'Telefonla kurulum ağına bağlanıp sadece Wi‑Fi adı ve şifresini yaz. Sonra panelde Cihazlar > Yeni cihaz bulundu kutusundan ne olarak kullanacağını seç.',
  },
  oda: {
    title: 'Oda ünitesi', desc: 'ESP-12 + OLED + sıcaklık sensörü, prizden beslenir', minFlashKB: 4096,
    ap: 'AkilliEv-ODA-xxxx', user: 'oda', id: 'oda1',
    hw: 'Ekran ve görünüm: "Hazır profil" seç (OLED 0.42–1.3 inç, Nokia 3310, nokta matris). Varsayılan 1.3 inç SH1106. Sensör türünü panelden seçersin.',
  },
  kombi: {
    title: 'Kombi ünitesi', desc: 'ESP-01 + röle (balkon)', minFlashKB: 1024,
    ap: 'AkilliEv-KOMBI-xxxx', user: 'kombi', id: 'kombi1',
    hw: 'Donanım ayarı yok (röle GPIO2 sabit).',
  },
  genel: {
    title: 'Genel cihaz', desc: 'Priz / röle / sensör / OLED. Sonoff Basic, TH, Mini, ESP-01, ESP-12', minFlashKB: 1024,
    ap: 'AkilliEv-CIHAZ-xxxx', user: 'cihaz', id: 'panelde Cihaz ekle ile verilen kod (örn. priz1)',
    hw: '"Donanım" bölümünde HAZIR PROFİL seç (Sonoff Basic, ESP-01 + röle...) veya röle/buton/sensör/ekran pinlerini kendin yaz.',
  },
  oda_pil: {
    title: 'Pilli oda ünitesi (2×AA)', desc: 'ESP-12 çıplak modül, derin uyku, 2 alkalin pil doğrudan', minFlashKB: 4096,
    ap: 'AkilliEv-ODAPIL-xxxx', user: 'oda', id: 'oda1',
    hw: 'Pil türü "alkalin2". Ekran ve pinler için hazır profil seç. Kurulum ağını açmak için RESET\'e 3 kez hızlıca bas.',
  },
  oda_pil_li: {
    title: 'Pilli oda ünitesi (18650)', desc: 'ESP-12, 18650 Li-ion + LDO, A0 bölücü ile pil ölçümü', minFlashKB: 4096,
    ap: 'AkilliEv-ODAPIL-xxxx', user: 'oda', id: 'oda1',
    hw: 'Pil türü "liion", bölücü oranını yaz (330k+100k = 4.3). Kurulum ağı için RESET\'e 3 kez hızlıca bas.',
  },
};

let secili = null;
let calisiyor = false;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const logEl = $('kayit');
function log(s) { logEl.textContent += s + '\n'; logEl.scrollTop = logEl.scrollHeight; }
function durum(msg, cls) { const d = $('durum'); d.textContent = msg; d.className = 'st' + (cls ? ' ' + cls : ''); }
function ilerleme(p) { $('bar').style.width = Math.max(0, Math.min(100, p)) + '%'; }

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function kbOf(sizeStr) {
  const m = /(\d+)\s*(KB|MB)/i.exec(String(sizeStr || ''));
  if (!m) return null;
  return parseInt(m[1], 10) * (m[2].toUpperCase() === 'MB' ? 1024 : 1);
}

// ---------------------------------------------------------------- arayuz
function hazirla() {
  const hasSerial = 'serial' in navigator;
  const hasUsb = 'usb' in navigator;
  if (!hasSerial && !hasUsb) $('uyumsuz').hidden = false;
  if (!window.isSecureContext) $('guvensiz').hidden = false;

  const box = $('cihazlar');
  Object.entries(DEVS).forEach(([key, d]) => {
    const fw = YK.fw[key];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dev';
    b.dataset.key = key;
    b.innerHTML = `<b>${esc(d.title)}</b><span class="muted small">${esc(d.desc)}</span><br><span class="small">Yazılım ${fw ? 'v' + esc(fw.version) : 'yok'}</span>`;
    if (!fw) b.disabled = true;
    b.onclick = () => sec(key);
    box.appendChild(b);
  });
  $('altbilgi').textContent = 'Yükleyici derleme tarihi: ' + (YK.build || '-') + '. Güncel yazılım için TX6 panelinden bu dosyayı yeniden indir.';
  try { const v = localStorage.getItem('tx6'); if (v) $('tx6').value = v; } catch { /* yoksay */ }
  $('tx6').addEventListener('input', () => { try { localStorage.setItem('tx6', $('tx6').value); } catch { /* yoksay */ } degerleriYaz(); });
  $('yukle').addEventListener('click', yukle);
}

function sec(key) {
  if (calisiyor) return;
  secili = key;
  document.querySelectorAll('.dev').forEach((b) => b.classList.toggle('sel', b.dataset.key === key));
  $('yukle').disabled = !(('serial' in navigator) || ('usb' in navigator));
  durum(DEVS[key].title + ' seçildi. Cihazı yükleme moduna alıp "Bağlan ve yükle"ye bas.');
  ilerleme(0);
  $('sonrasi').hidden = true;
}

function degerleriYaz() {
  if (!secili) return;
  const d = DEVS[secili];
  const oto = d.id === 'otomatik';
  const rows = [
    ['Wi-Fi adı / şifresi', 'Evin 2.4 GHz ağı (gizliyse adını elle yaz). Sadece bunu yazarsın.'],
    ['Sunucu adresi ve MQTT parolası', '<b>Yazma.</b> Önce panelde <b>Ayarlar &gt; Cihaz eşleştirme &gt; Eşleştirmeyi aç</b> düğmesine bas, cihaz kendisi bulur ve alır.'],
  ];
  if (!oto) rows.push(['Cihaz kodu', esc(d.id) + (d.user === 'cihaz' ? '' : '  (değiştirme)')]);
  rows.push(['Donanım bölümü', esc(d.hw)]);
  $('degerler').innerHTML = rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
  $('apAd').textContent = d.ap;
}

function hataMetni(e) {
  const m = String((e && e.message) || e);
  if (e && e.name === 'NotFoundError') return 'Port seçilmedi. Tekrar dene ve listeden USB-TTL adaptörünü seç.';
  if (/Failed to open|already open|in use|Access denied/i.test(m)) return 'Port açılamadı: başka bir program (Arduino IDE Seri Monitör, başka sekme) kullanıyor olabilir. Onu kapat, adaptörü çıkarıp tak.';
  if (/sync|connect|timeout|Failed to connect|No serial data|Invalid head/i.test(m)) return 'Cihazla konuşulamadı. ESP yükleme modunda mı? (FLASH butonuna basılı tutarak RESET, sonra tekrar dene.) Kabloları (TX-RX çapraz, GND ortak, 3.3 V) ve adaptörün 3.3 V olduğunu kontrol et. Ayrıntı: ' + m;
  return 'Hata: ' + m;
}

// ---------------------------------------------------------------- yukleme
async function yukle() {
  if (calisiyor || !secili) return;
  const dev = DEVS[secili];
  const fw = YK.fw[secili];
  if (!fw) return;
  calisiyor = true;
  $('yukle').disabled = true;
  document.querySelectorAll('.dev').forEach((b) => { b.disabled = true; });
  $('sonrasi').hidden = true;
  logEl.textContent = '';
  ilerleme(0);

  let transport = null;
  try {
    const data = b64ToBytes(fw.b64);
    log(`${dev.title} yazılımı v${fw.version}, ${data.length} bayt`);
    durum('Port seçiliyor...');
    let port;
    if ('serial' in navigator) port = await navigator.serial.requestPort({});
    else port = await WebUSBSerialPort.requestPort();   // Android (yalnizca CH340 adaptorler)

    const baud = $('hizli').checked ? 460800 : 115200;
    transport = new Transport(port, false);
    const terminal = { clean() {}, writeLine: (s) => log(s), write: (s) => log(s) };
    const loader = new ESPLoader({ transport, baudrate: baud, romBaudrate: baud, terminal, debugLogging: location.hash === '#debug' });

    durum('Cihaza bağlanılıyor... (yükleme modunda olmalı)');
    const chip = await loader.main();
    log('Çip: ' + chip);
    if (!/ESP8266/i.test(chip)) throw new Error('Bu bir ESP8266 değil (' + chip + '). Bu yazılımlar ESP8266 / ESP8285 içindir (ESP32 için ayrı yazılım gerekir).');

    let sizeTxt = null;
    try { sizeTxt = await loader.detectFlashSize(); } catch { /* yoksay */ }
    log('Flash belleği: ' + (sizeTxt || 'bilinmiyor'));
    const kb = kbOf(sizeTxt);
    if (kb !== null && kb < dev.minFlashKB) {
      throw new Error(`Bu modülün belleği ${sizeTxt}; ${dev.title} yazılımı en az ${dev.minFlashKB >= 1024 ? dev.minFlashKB / 1024 + 'MB' : dev.minFlashKB + 'KB'} gerektirir. Yanlış cihaz türünü seçmiş olabilirsin.`);
    }

    durum('Yazılım yükleniyor... Bağlantıyı çıkarma.');
    await loader.writeFlash({
      fileArray: [{ data, address: 0x0 }],
      flashSize: 'keep', flashMode: 'keep', flashFreq: 'keep',
      eraseAll: $('silTum').checked, compress: true,
      reportProgress: (i, written, total) => { ilerleme((written / total) * 100); durum('Yükleniyor... %' + Math.round((written / total) * 100)); },
    });
    ilerleme(100);
    log('Yükleme bitti.');
    try { await loader.after('hard_reset'); } catch (e) { log('Otomatik reset yapılamadı (normal olabilir): ' + e.message); }

    durum('Yükleme tamamlandı. Cihazı yeniden başlat (RESET) ve aşağıdaki kurulum adımlarına geç.', 'ok');
    degerleriYaz();
    $('sonrasi').hidden = false;
    $('sonrasi').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    log('HATA: ' + ((e && e.stack) || e));
    durum(hataMetni(e), 'err');
    ilerleme(0);
  } finally {
    try { if (transport) await transport.disconnect(); } catch { /* yoksay */ }
    calisiyor = false;
    document.querySelectorAll('.dev').forEach((b) => { b.disabled = !YK.fw[b.dataset.key]; });
    $('yukle').disabled = !secili;
  }
}

hazirla();
