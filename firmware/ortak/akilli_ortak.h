// AKILLI EV - ortak cihaz kutuphanesi (oda ve kombi unitesi kullanir)
//   1) Wi-Fi / MQTT ayarlari cihazin hafizasinda (LittleFS /baglanti.txt) tutulur, kodun icinde DEGIL.
//      Ayar yoksa (ilk kurulum) ya da Wi-Fi uzun sure gelmezse cihaz kendi Wi-Fi'ini acar:
//      "AkilliEv-<TUR>-<xxxx>"  (sifre AO_AP_PASS)  ->  telefon baglanir, kurulum sayfasi acilir (192.168.4.1).
//   2) Sunucudan yazilim guncelleme: sunucu "<ev>/<tur>/fw" konusuna {"url":"http://SUNUCU/fw/x.bin"} yollar,
//      cihaz indirir (MD5 dogrulamali), yeniden baslar. Yalnizca MQTT sunucusunun kendi adresinden indirir.
//
//   BU DOSYANIN KAYNAGI: firmware/ortak/akilli_ortak.h. Her taslak klasorune kopyasi konur: bash firmware/ortak-esitle.sh
//
//   Kullanim (taslakta, #include'dan ONCE tanimla):
//     #define AO_FW_VERSION  "2.0.0"
//     #define AO_TYPE        "kombi"      // "oda" / "kombi": kurulum agi adinda ve konularda
//     #define AO_DEFAULT_ID  "kombi1"
//     #define AO_DEFAULT_USER "kombi"
//   Donanim secenekleri (istege bagli): aoOptsInit() ile tanimlanir, kurulum sayfasinda "Donanim" bolumu olur.
//   Istege bagli: #define AO_RAPID_BOOT  -> enerjiyi 3 kez hizlica ac-kapa yapinca kurulum agi acilir (sayfayi yeniden duzenlemek icin).
//   Geliştirici istersen DEFAULT_WIFI_SSID, DEFAULT_WIFI_PASS, DEFAULT_MQTT_HOST, DEFAULT_MQTT_PASS ... tanimlayabilir
//   (ilk acilista hafizaya yazilir). Paylasilan .bin dosyalarinda bunlar BOS olmali.
#pragma once
#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266httpUpdate.h>
#include <DNSServer.h>
#include <LittleFS.h>
#include <PubSubClient.h>
#include <ESP8266HTTPClient.h>
#include <WiFiUdp.h>

#ifndef AO_FW_VERSION
#error "AO_FW_VERSION tanimla"
#endif
#ifndef AO_TYPE
#error "AO_TYPE tanimla"
#endif
#ifndef AO_AP_PASS
#define AO_AP_PASS "akilliev1"        // kurulum agi parolasi (en az 8 karakter)
#endif
#ifndef AO_RESCUE_S
#define AO_RESCUE_S 600UL             // Wi-Fi bu kadar sn gelmezse kurtarma kurulum agi acilir
#endif
#ifndef AO_PORTAL_MAX_S
#define AO_PORTAL_MAX_S 900UL         // kurtarma kurulum agi en fazla bu kadar sn acik kalir
#endif
#ifndef DEFAULT_WIFI_SSID
#define DEFAULT_WIFI_SSID ""
#endif
#ifndef DEFAULT_WIFI_PASS
#define DEFAULT_WIFI_PASS ""
#endif
#ifndef DEFAULT_MQTT_HOST
#define DEFAULT_MQTT_HOST ""
#endif
#ifndef DEFAULT_MQTT_PORT
#define DEFAULT_MQTT_PORT 1883
#endif
#ifndef DEFAULT_MQTT_USER
#define DEFAULT_MQTT_USER AO_DEFAULT_USER
#endif
#ifndef DEFAULT_MQTT_PASS
#define DEFAULT_MQTT_PASS ""
#endif
#ifndef DEFAULT_EV
#define DEFAULT_EV "ev1"
#endif
#ifndef DEFAULT_OTA_PASS
#define DEFAULT_OTA_PASS ""
#endif

struct AoConfig {
  char ssid[33];
  char pass[64];
  char host[64];
  uint16_t port;
  char user[24];
  char mpass[48];
  char devId[24];
  char ev[16];
  char otaPass[24];
};
static AoConfig cfg;

static ESP8266WebServer* aoWeb = nullptr;
static DNSServer* aoDns = nullptr;
static bool aoPortal = false, aoManual = false;
static unsigned long aoPortalSince = 0, aoWifiDownSince = 0, aoRestartAt = 0;
static char aoApName[32];
static bool aoRbDone = false;

#define AO_FILE "/baglanti.txt"

// ------------------------------------------------------------ donanim ayarlari (kurulum sayfasindan secilir)
//   Taslak, #include'dan SONRA ve aoBegin()'den ONCE aoOptsInit(liste, adet [, hazir_profiller, adet]) cagirir.
//   Her ayar: {anahtar, etiket, varsayilan, secenekler("a|b|c" ya da NULL = serbest yazi)}.
//   Degerler /donanim.txt dosyasinda durur; taslak aoOpt("anahtar") / aoOptInt("anahtar") ile okur.
//   Hazir profil: {ad, "anahtar=deger;anahtar=deger"} - sayfada secilince alanlari doldurur (kaydetmeden degismez).
struct AoOpt { const char* key; const char* label; const char* def; const char* choices; };
struct AoPreset { const char* name; const char* kv; };
#define AO_OPT_MAX 28
#define AO_OPT_FILE "/donanim.txt"
static const AoOpt* aoOptList = nullptr;
static uint8_t aoOptN = 0, aoPresetN = 0;
static const AoPreset* aoPresetList = nullptr;
static char aoOptV[AO_OPT_MAX][20];

static void aoOptsInit(const AoOpt* l, uint8_t n, const AoPreset* p = nullptr, uint8_t pn = 0) {
  aoOptList = l; aoOptN = n > AO_OPT_MAX ? AO_OPT_MAX : n; aoPresetList = p; aoPresetN = pn;
  for (uint8_t i = 0; i < aoOptN; i++) { strncpy(aoOptV[i], l[i].def, sizeof(aoOptV[i]) - 1); aoOptV[i][sizeof(aoOptV[i]) - 1] = 0; }
}
static const char* aoOpt(const char* key) {
  for (uint8_t i = 0; i < aoOptN; i++) if (strcmp(aoOptList[i].key, key) == 0) return aoOptV[i];
  return "";
}
static int aoOptInt(const char* key, int fallback = -1) {
  const char* v = aoOpt(key);
  if (!*v) return fallback;
  return atoi(v);
}
static float aoOptFloat(const char* key, float fallback = 0) {
  const char* v = aoOpt(key);
  return *v ? (float)atof(v) : fallback;
}
static bool aoOptIs(const char* key, const char* val) { return strcmp(aoOpt(key), val) == 0; }
static void aoOptsLoad() {
  File f = LittleFS.open(AO_OPT_FILE, "r");
  if (!f) return;
  while (f.available()) {
    String line = f.readStringUntil('\n'); line.trim();
    int eq = line.indexOf('='); if (eq <= 0) continue;
    String k = line.substring(0, eq), v = line.substring(eq + 1);
    for (uint8_t i = 0; i < aoOptN; i++) if (k == aoOptList[i].key) { strncpy(aoOptV[i], v.c_str(), sizeof(aoOptV[i]) - 1); aoOptV[i][sizeof(aoOptV[i]) - 1] = 0; }
  }
  f.close();
}
static bool aoOptsSave() {
  File f = LittleFS.open(AO_OPT_FILE, "w");
  if (!f) return false;
  for (uint8_t i = 0; i < aoOptN; i++) { f.print(aoOptList[i].key); f.print('='); f.println(aoOptV[i]); }
  f.close();
  return true;
}

static bool aoConfigured() { return cfg.ssid[0]; }                    // Wi-Fi bilgisi var
static bool aoReady() { return cfg.ssid[0] && cfg.host[0] && cfg.mpass[0]; }   // sunucu bilgisi de var (eslesti)
static bool aoPairWait = false;                                         // Wi-Fi tamam, sunucuyla eslesme bekleniyor
static bool aoPortalOn() { return aoPortal; }
static const char* aoApNameStr() { return aoApName; }

static void aoCopy(char* dst, size_t n, const char* src) {
  size_t i = 0;
  for (; src && src[i] && i < n - 1; i++) dst[i] = (src[i] == '\r' || src[i] == '\n') ? ' ' : src[i];
  dst[i] = 0;
}

static void aoDefaults() {
  memset(&cfg, 0, sizeof(cfg));
  aoCopy(cfg.ssid, sizeof(cfg.ssid), DEFAULT_WIFI_SSID);
  aoCopy(cfg.pass, sizeof(cfg.pass), DEFAULT_WIFI_PASS);
  aoCopy(cfg.host, sizeof(cfg.host), DEFAULT_MQTT_HOST);
  cfg.port = DEFAULT_MQTT_PORT;
  aoCopy(cfg.user, sizeof(cfg.user), DEFAULT_MQTT_USER);
  aoCopy(cfg.mpass, sizeof(cfg.mpass), DEFAULT_MQTT_PASS);
  aoCopy(cfg.devId, sizeof(cfg.devId), AO_DEFAULT_ID);
  aoCopy(cfg.ev, sizeof(cfg.ev), DEFAULT_EV);
  aoCopy(cfg.otaPass, sizeof(cfg.otaPass), DEFAULT_OTA_PASS);
}

static bool aoSave() {
  File f = LittleFS.open(AO_FILE, "w");
  if (!f) return false;
  f.printf("ssid=%s\npass=%s\nhost=%s\nport=%u\nuser=%s\nmpass=%s\nid=%s\nev=%s\nota=%s\n",
           cfg.ssid, cfg.pass, cfg.host, (unsigned)cfg.port, cfg.user, cfg.mpass, cfg.devId, cfg.ev, cfg.otaPass);
  f.close();
  return true;
}

static bool aoLoad() {
  File f = LittleFS.open(AO_FILE, "r");
  if (!f) return false;
  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    int eq = line.indexOf('=');
    if (eq <= 0) continue;
    String k = line.substring(0, eq), v = line.substring(eq + 1);
    if (k == "ssid") aoCopy(cfg.ssid, sizeof(cfg.ssid), v.c_str());
    else if (k == "pass") aoCopy(cfg.pass, sizeof(cfg.pass), v.c_str());
    else if (k == "host") aoCopy(cfg.host, sizeof(cfg.host), v.c_str());
    else if (k == "port") { long p = v.toInt(); if (p > 0 && p < 65536) cfg.port = (uint16_t)p; }
    else if (k == "user") aoCopy(cfg.user, sizeof(cfg.user), v.c_str());
    else if (k == "mpass") aoCopy(cfg.mpass, sizeof(cfg.mpass), v.c_str());
    else if (k == "id") aoCopy(cfg.devId, sizeof(cfg.devId), v.c_str());
    else if (k == "ev") aoCopy(cfg.ev, sizeof(cfg.ev), v.c_str());
    else if (k == "ota") aoCopy(cfg.otaPass, sizeof(cfg.otaPass), v.c_str());
  }
  f.close();
  return true;
}

// "<ev>/<son>" konu adi uretir
static void aoTopic(char* out, size_t n, const char* tail) { snprintf(out, n, "%s/%s", cfg.ev, tail); }

// Oda unitesi (prizli ve pilli) icin ortak donanim satirlari: static const AoOpt OPTS[] = { AO_ODA_OPT_ROWS, ... };
#define AO_ODA_OPT_ROWS \
  {"ekran",   "Ekran tipi", "sh1106", AO_EKRAN_SECENEKLERI}, \
  {"gorunum", "Ekran gorunumu (klasik: sicaklik+durum, buyuk: sadece sicaklik, detay, grafik, donen: sirayla, kayan: kayan yazi)", "klasik", AO_GORUNUM_SECENEKLERI}, \
  {"ekran_donus", "Ekrani 180 derece cevir", "0", "0|180"}, \
  {"sda",     "I2C SDA pini (OLED + AHT10)", "4", nullptr}, \
  {"scl",     "I2C SCL pini", "5", nullptr}, \
  {"ds_pin",  "DS18B20 veri pini", "14", nullptr}, \
  {"dht_pin", "DHT11 veri pini", "2", nullptr}, \
  {"btn_ust", "Buton + pini (diger ucu GND)", "12", nullptr}, \
  {"btn_alt", "Buton - pini (diger ucu GND)", "13", nullptr}, \
  {"ekran_clk", "SPI ekran (Nokia / MAX7219): CLK pini", "5", nullptr}, \
  {"ekran_din", "SPI ekran: DIN (MOSI) pini", "4", nullptr}, \
  {"ekran_cs",  "SPI ekran: CS (CE/LOAD) pini", "15", nullptr}, \
  {"ekran_dc",  "Nokia: DC pini", "16", nullptr}, \
  {"ekran_rst", "Nokia: RST pini", "2", nullptr}, \
  {"ekran_bl",  "Nokia: arka isik pini (-1: yok)", "-1", nullptr}
#define AO_ODA_PRESET_ROWS \
  {"ESP-12, OLED 1.3 inc 128x64 (SH1106) - varsayilan", "ekran=sh1106;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, OLED 0.96 inc 128x64 (SSD1306)",            "ekran=ssd1306;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, OLED 0.91 inc 128x32 (SSD1306)",            "ekran=ssd1306_128x32;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, OLED 0.66 inc 64x48 (SSD1306)",             "ekran=ssd1306_64x48;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, OLED 0.42 inc 72x40 (SSD1306)",             "ekran=ssd1306_72x40;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, OLED 0.69 inc 96x16 (SSD1306)",             "ekran=ssd1306_96x16;gorunum=klasik;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, Nokia 3310/5110 84x48 (PCD8544)",           "ekran=pcd8544;gorunum=klasik;ekran_clk=5;ekran_din=4;ekran_cs=15;ekran_dc=16;ekran_rst=2;ekran_bl=-1;ds_pin=14;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, nokta matris 32x8 (4 x MAX7219)",           "ekran=max7219_32x8;gorunum=klasik;ekran_clk=5;ekran_din=4;ekran_cs=15;ds_pin=14;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, nokta matris 8x8 (1 x MAX7219)",            "ekran=max7219_8x8;gorunum=kayan;ekran_clk=5;ekran_din=4;ekran_cs=15;ds_pin=14;btn_ust=12;btn_alt=13"}, \
  {"ESP-12, ekransiz",                                  "ekran=yok;sda=4;scl=5;ds_pin=14;dht_pin=2;btn_ust=12;btn_alt=13"}
static bool aoGoodPin(int p) { return p >= 0 && p <= 16 && !(p >= 6 && p <= 11); }

// ------------------------------------------------------------ kurulum sayfasi
static String aoEsc(const char* s) {
  String o;
  for (; *s; s++) {
    if (*s == '&') o += "&amp;"; else if (*s == '<') o += "&lt;"; else if (*s == '>') o += "&gt;"; else if (*s == '"') o += "&quot;"; else o += *s;
  }
  return o;
}

static String aoField(const char* label, const char* name, const char* val, const char* type = "text", const char* hint = "") {
  String s = "<label>"; s += label; s += "<input name='"; s += name; s += "' type='"; s += type; s += "' value=\""; s += aoEsc(val);
  s += "\" autocapitalize='off' autocomplete='off'>"; if (*hint) { s += "<small>"; s += hint; s += "</small>"; } s += "</label>";
  return s;
}

static void aoSendPage(const String& body) {
  String h = F("<!doctype html><html lang='tr'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
               "<title>Akilli Ev kurulum</title><style>body{font-family:system-ui,sans-serif;margin:16px;max-width:460px;background:#101418;color:#e8eaed}"
               "h1{font-size:20px}label{display:block;margin:12px 0 4px}input{width:100%;box-sizing:border-box;padding:10px;font-size:16px;border-radius:8px;border:1px solid #445;background:#1b2128;color:#fff}"
               "small{color:#9aa}button{margin-top:18px;width:100%;padding:12px;font-size:17px;border:0;border-radius:10px;background:#e8590c;color:#fff}"
               "a{color:#7cc}.b{background:#1b2128;padding:10px;border-radius:8px;margin:10px 0}</style></head><body>");
  h += body; h += "</body></html>";
  aoWeb->send(200, "text/html; charset=utf-8", h);
}

static void aoHandleRoot() {
  String b = "<h1>Akilli Ev - ";
  b += AO_TYPE; b += " unitesi kurulum</h1><div class='b'>Yazilim: v"; b += AO_FW_VERSION; b += "<br>Kurulum agi: "; b += aoApName; b += "</div>";
  String ssids;
  if (aoWeb->hasArg("tara")) {
    int n = WiFi.scanNetworks(false, true);
    ssids = "<datalist id='ag'>";
    for (int i = 0; i < n && i < 20; i++) { ssids += "<option value=\""; ssids += aoEsc(WiFi.SSID(i).c_str()); ssids += "\">"; }
    ssids += "</datalist>";
    b += "<p>" + String(n < 0 ? 0 : n) + " ag bulundu. Wi-Fi adi alanina dokununca listeden secebilirsin (gizli agi elle yaz).</p>";
  } else {
    b += "<p><a href='/?tara=1'>Wi-Fi aglarini tara</a> (gizli agi elle yazabilirsin)</p>";
  }
  b += "<form method='POST' action='/kaydet'>";
  String f = aoField("Wi-Fi adi (2.4 GHz)", "ssid", cfg.ssid);
  if (ssids.length()) f.replace("<input name='ssid'", "<input list='ag' name='ssid'");
  b += f + ssids;
  b += aoField("Wi-Fi sifresi", "pass", "", "password", cfg.ssid[0] ? "Bos birakirsan eskisi korunur (ag adini degistirdiysen bos = sifresiz ag)" : "");
  b += "<label style='display:flex;gap:8px;align-items:center;margin-top:8px'><input type='checkbox' style='width:auto' onclick=\"document.getElementsByName('pass')[0].type=this.checked?'text':'password'\"> Sifreyi goster</label>";
  b += "<div class='b'>Sunucu adresi ve MQTT parolasi <b>yazilmaz</b>: cihaz Wi-Fi'a baglaninca sunucuyu kendisi bulur. Panelde <b>Ayarlar &gt; Cihaz eslestirme</b> bolumunden <b>Eslestirmeyi ac</b> dugmesine basman yeterli.</div>";
  b += "<details style='margin-top:14px'><summary>Gelismis (elle sunucu bilgisi)</summary>";
  b += aoField("Sunucu adresi (TX6 / MQTT)", "host", cfg.host, "text", "Bos birakirsan cihaz kendisi bulur. ornek 192.168.9.230");
  b += aoField("Sunucu portu", "port", String(cfg.port).c_str(), "number");
  b += aoField("MQTT kullanici", "user", cfg.user);
  b += aoField("MQTT parola", "mpass", "", "password", cfg.mpass[0] ? "Bos birakirsan eskisi korunur" : "Bos birakirsan cihaz kendisi alir");
  b += "<label><input type='checkbox' name='yeniden' value='1' style='width:auto'> Sunucu bilgisini sil, yeniden eslestir</label>";
  b += "</details>";
  b += aoField("Cihaz kodu", "id", cfg.devId);
  b += aoField("Ev kodu", "ev", cfg.ev);
#ifndef AO_NO_ARDUINO_OTA
  b += aoField("Kablosuz guncelleme (Arduino IDE) parolasi", "ota", cfg.otaPass, "text", "Bos ise Arduino IDE ile kablosuz yukleme kapali (panelden guncelleme yine calisir)");
#endif
  if (aoOptN) {
    b += "<h1 style='margin-top:26px'>Donanim</h1>";
    if (aoPresetN) {
      b += "<label>Hazir profil (secince asagidaki alanlar dolar)<select id='pr' onchange='P(this.value)'><option value=''>- sec -</option>";
      for (uint8_t i = 0; i < aoPresetN; i++) { b += "<option value=\""; b += aoEsc(aoPresetList[i].kv); b += "\">"; b += aoPresetList[i].name; b += "</option>"; }
      b += "</select></label><script>function P(v){if(!v)return;v.split(';').forEach(function(p){var a=p.split('=');var e=document.getElementsByName('o_'+a[0])[0];if(e)e.value=a[1];});}</script>";
    }
    for (uint8_t i = 0; i < aoOptN; i++) {
      const AoOpt& o = aoOptList[i];
      if (o.choices) {
        b += "<label>"; b += o.label; b += "<select name='o_"; b += o.key; b += "'>";
        String ch = o.choices; int st = 0;
        while (st <= (int)ch.length()) {
          int e = ch.indexOf('|', st); if (e < 0) e = ch.length();
          String c = ch.substring(st, e);
          b += "<option value=\""; b += aoEsc(c.c_str()); b += "\""; if (c == aoOptV[i]) b += " selected"; b += ">"; b += aoEsc(c.c_str()); b += "</option>";
          st = e + 1;
        }
        b += "</select></label>";
      } else {
        b += aoField(o.label, (String("o_") + o.key).c_str(), aoOptV[i]);
      }
    }
  }
  b += "<button type='submit'>Kaydet ve yeniden baslat</button></form>";
  aoSendPage(b);
}

static void aoHandleSave() {
  String ssid = aoWeb->arg("ssid"), host = aoWeb->arg("host");
  ssid.trim(); host.trim();
  if (!ssid.length() || ssid.length() > 32 || host.length() > 63) {
    aoSendPage("<h1>Eksik bilgi</h1><p>Wi-Fi adi gerekli (en fazla 32 karakter).</p><p><a href='/'>Geri</a></p>");
    return;
  }
  bool ssidChanged = strcmp(cfg.ssid, ssid.c_str()) != 0;
  String pass = aoWeb->arg("pass"), mpass = aoWeb->arg("mpass");
  aoCopy(cfg.ssid, sizeof(cfg.ssid), ssid.c_str());
  if (pass.length()) aoCopy(cfg.pass, sizeof(cfg.pass), pass.c_str()); else if (ssidChanged) cfg.pass[0] = 0;
  if (aoWeb->hasArg("yeniden")) { cfg.host[0] = 0; cfg.mpass[0] = 0; }
  if (host.length()) aoCopy(cfg.host, sizeof(cfg.host), host.c_str());
  long p = aoWeb->arg("port").toInt(); if (p > 0 && p < 65536) cfg.port = (uint16_t)p;
  String u = aoWeb->arg("user"); u.trim(); if (u.length()) aoCopy(cfg.user, sizeof(cfg.user), u.c_str());
  if (mpass.length()) aoCopy(cfg.mpass, sizeof(cfg.mpass), mpass.c_str());
  String id = aoWeb->arg("id"); id.trim(); if (id.length()) aoCopy(cfg.devId, sizeof(cfg.devId), id.c_str());
  String ev = aoWeb->arg("ev"); ev.trim(); if (ev.length()) aoCopy(cfg.ev, sizeof(cfg.ev), ev.c_str());
  String ota = aoWeb->arg("ota"); ota.trim(); aoCopy(cfg.otaPass, sizeof(cfg.otaPass), ota.c_str());
  for (uint8_t i = 0; i < aoOptN; i++) {
    String an = String("o_") + aoOptList[i].key;
    if (aoWeb->hasArg(an)) { String v = aoWeb->arg(an); v.trim(); v.replace("\n", " "); strncpy(aoOptV[i], v.c_str(), sizeof(aoOptV[i]) - 1); aoOptV[i][sizeof(aoOptV[i]) - 1] = 0; }
  }
  if (aoOptN && !aoOptsSave()) { aoSendPage("<h1>Kaydedilemedi</h1><p>Donanim ayarlari hafizaya yazilamadi.</p>"); return; }
  if (!aoSave()) { aoSendPage("<h1>Kaydedilemedi</h1><p>Cihaz hafizasina yazilamadi (Flash Size ayarini kontrol et).</p>"); return; }
  aoSendPage("<h1>Kaydedildi</h1><p>Cihaz yeniden basliyor ve yeni ayarla ev agina baglaniyor. Bu sayfayi kapatabilirsin.</p>");
  aoRestartAt = millis() + 2500UL;
}

static void aoPortalStart(bool manual = false) {
  if (aoPortal) return;
  aoManual = manual;
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(aoApName, AO_AP_PASS);
  if (!aoDns) aoDns = new DNSServer();
  aoDns->start(53, "*", WiFi.softAPIP());
  if (!aoWeb) {
    aoWeb = new ESP8266WebServer(80);
    aoWeb->on("/", HTTP_GET, aoHandleRoot);
    aoWeb->on("/kaydet", HTTP_POST, aoHandleSave);
    aoWeb->onNotFound([]() { aoWeb->sendHeader("Location", "http://192.168.4.1/", true); aoWeb->send(302, "text/plain", ""); });
  }
  aoWeb->begin();
  aoPortal = true;
  aoPortalSince = millis();
}

static void aoPortalStop() {
  if (!aoPortal) return;
  if (aoWeb) aoWeb->stop();
  if (aoDns) aoDns->stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  aoPortal = false; aoManual = false;
}

// Wi-Fi'ye baglanmayi baslatir (yapilandirilmamissa baslatmaz). Taslak 10 sn'de bir cagirir.
// Baglanti denemesi en az 25 sn arayla yenilenir: router ilk baglantida 10 sn'den uzun surebilir, daha sik
// WiFi.begin() cagirmak surmekte olan baglanmayi her seferinde sifirlar ("tekrar tekrar reset" sorunu).
static void aoWifiBegin() {
  if (!cfg.ssid[0]) return;
  static unsigned long lastBegin = 0;
  unsigned long n = millis();
  if (lastBegin && n - lastBegin < 25000UL) return;
  lastBegin = n ? n : 1;
  WiFi.mode(aoPortal ? WIFI_AP_STA : WIFI_STA);
  WiFi.begin(cfg.ssid, cfg.pass);
}

// ---- durum LED'i: yavas yanip sonme = kurulum agi, cok hizli = Wi-Fi'a baglaniyor,
//      cift kisa yanip sonme = Wi-Fi var ama sunucuya baglanamadi / eslesme bekliyor, bagliyken 3 sn'de bir kisa nabiz
// Iki LED destekler: ESP-12 kartlarinda LED ya GPIO16 (NodeMCU) ya GPIO2 (cıplak modul, Wemos) uzerindedir; ikisi de ayni deseni gosterir.
static int aoLedPin = -1, aoLedPin2 = -1; static bool aoLedLow = true, aoLed2Ok = true;
static int aoLedGood(int pin) { return (pin >= 0 && pin <= 16 && !(pin >= 6 && pin <= 11)) ? pin : -1; }
static void aoLedSet(int pin, bool low, int pin2 = -1) {
  aoLedPin = aoLedGood(pin); aoLedPin2 = aoLedGood(pin2); aoLedLow = low;
  if (aoLedPin2 == aoLedPin) aoLedPin2 = -1;
  if (aoLedPin >= 0) { pinMode(aoLedPin, OUTPUT); digitalWrite(aoLedPin, aoLedLow ? HIGH : LOW); }
  if (aoLedPin2 >= 0) { pinMode(aoLedPin2, OUTPUT); digitalWrite(aoLedPin2, aoLedLow ? HIGH : LOW); }
}
// ikinci LED pini baska is icin kullaniliyorsa (ornek: DHT veri pini) kapatilir
static void aoLed2Enable(bool ok) { aoLed2Ok = ok; }
static void aoLedLoop(bool wifiUp, bool mqttUp, bool idleOn = false) {
  if (aoLedPin < 0 && aoLedPin2 < 0) return;
  unsigned long n = millis(); bool on;
  if (aoPortal) on = ((n / 500) % 2) == 0;
  else if (!wifiUp) on = ((n / 100) % 2) == 0;
  else if (!mqttUp) { unsigned long t = n % 1600; on = (t < 120) || (t > 300 && t < 420); }
  else on = idleOn ? true : ((n % 3000) < 60);
  int lv = (on ^ aoLedLow) ? HIGH : LOW;
  if (aoLedPin >= 0) digitalWrite(aoLedPin, lv);
  if (aoLedPin2 >= 0 && aoLed2Ok) digitalWrite(aoLedPin2, lv);
}

// ---- Role gostergesi: iki LED (acik / kapali) ve fiziksel buton (tum role cihazlarinda ortak)
// led_ac: role ACIKken yanar, led_kp: role KAPALIyken yanar (ikisi de istege bagli).
// Ikisine AYNI pin yazilirsa tek pinle iki LED surulur: pin-direnc-LED-GND baglanan LED "acik", 3V3-direnc-LED-pin baglanan LED "kapali" icindir.
#define AO_ROL_LED_ROWS \
  {"led_ac",  "Role ACIK LED pini (yoksa -1)", "-1", nullptr}, \
  {"led_kp",  "Role KAPALI LED pini (yoksa -1; led_ac ile ayni pin: tek pinde iki LED)", "-1", nullptr}, \
  {"led_sev", "Bu LED'ler: yuksek = pin-direnc-LED-GND, dusuk = 3V3-direnc-LED-pin", "yuksek", "yuksek|dusuk"}
#define AO_DUGME_MOD_ROW \
  {"dugme_mod", "Buton turu (vur: her basista degistir, tut: basili tutulurken acik)", "vur", "vur|tut"}
static int aoRlOn = -1, aoRlOff = -1; static bool aoRlLow = false; static int aoRlLast = -2;
static void aoRlBegin(int pinOn, int pinOff, bool low) {
  aoRlOn = aoLedGood(pinOn); aoRlOff = aoLedGood(pinOff); aoRlLow = low; aoRlLast = -2;
  if (aoRlOn < 0 && aoRlOff >= 0) { aoRlOn = aoRlOff; aoRlOff = -1; }   // yalniz kapali LED verildiyse de calissin
}
// durum: 1 acik, 0 kapali, -1 bilinmiyor (iki LED de sonuk)
static void aoRlShow(int state) {
  if (state == aoRlLast) return;
  aoRlLast = state;
  if (aoRlOn >= 0 && aoRlOn == aoRlOff) {
    if (state < 0) pinMode(aoRlOn, INPUT);
    else { pinMode(aoRlOn, OUTPUT); digitalWrite(aoRlOn, state ? HIGH : LOW); }
    return;
  }
  if (aoRlOn >= 0) { pinMode(aoRlOn, OUTPUT); digitalWrite(aoRlOn, ((state == 1) ^ aoRlLow) ? HIGH : LOW); }
  if (aoRlOff >= 0) { pinMode(aoRlOff, OUTPUT); digitalWrite(aoRlOff, ((state == 0) ^ aoRlLow) ? HIGH : LOW); }
}

// Buton: diger ucu GND, dahili pull-up. vur: kisa basis birakinca; tut: basma ve birakma ayri olay.
struct AoBtn { int pin; bool hold; bool raw; bool down; unsigned long chg; unsigned long since; };
static void aoBtnInit(AoBtn& b, int pin, bool hold) {
  b.pin = (pin >= 0 && pin <= 15 && !(pin >= 6 && pin <= 11)) ? pin : -1;
  b.hold = hold; b.raw = false; b.down = false; b.chg = 0; b.since = 0;
  if (b.pin >= 0) pinMode(b.pin, INPUT_PULLUP);
}
// donus: 0 yok, 1 vur (kisa basis), 2 tut: basildi, 3 tut: birakildi, 4 uzun basis (vur: 6 sn, tut: 10 sn) = kurulum agi
static int aoBtnPoll(AoBtn& b) {
  if (b.pin < 0) return 0;
  unsigned long n = millis();
  bool p = (digitalRead(b.pin) == LOW);
  if (p != b.raw) { b.raw = p; b.chg = n; return 0; }
  if (n - b.chg < 40UL) return 0;
  if (p && !b.down) { b.down = true; b.since = n; return b.hold ? 2 : 0; }
  if (!p && b.down) {
    b.down = false;
    unsigned long d = n - b.since;
    if (b.hold) return d >= 10000UL ? 4 : 3;
    if (d >= 6000UL) return 4;
    return d < 2000UL ? 1 : 0;
  }
  return 0;
}


static void aoBegin() {
  uint32_t id = ESP.getChipId();
  String up = AO_TYPE; up.toUpperCase();
  snprintf(aoApName, sizeof(aoApName), "AkilliEv-%s-%04X", up.c_str(), (unsigned)(id & 0xFFFF));
  WiFi.persistent(false);                 // her acilista flash'a Wi-Fi yazma (aşınma ve bozulma riski)
  WiFi.setAutoReconnect(true);
#ifndef AO_PIL
  WiFi.setSleepMode(WIFI_NONE_SLEEP);     // prizli cihaz: modem uykusu kapali, baglanti daha kararli
#endif
  aoDefaults();
  bool fs = LittleFS.begin();
  bool had = fs && aoLoad();
  if (!had && fs && cfg.ssid[0] && cfg.host[0] && cfg.mpass[0]) aoSave();   // derleme-ani varsayilanlari (gelistirici) ilk acilista hafizaya yaz
  if (fs && aoOptN) aoOptsLoad();
  if (fs && strcmp(AO_TYPE, "temel") != 0) LittleFS.remove("/baglanti.bak");   // rol yazilimi acildi: kurulum tamamlandi, yedek gerekmez
#ifdef AO_RAPID_BOOT
  // Enerjiyi 3 kez art arda hizli ac-kapa (her biri 8 sn'den kisa) = kurulum sayfasini ac
  if (fs) {
    int n = 0; File f = LittleFS.open("/rb.txt", "r"); if (f) { n = f.readString().toInt(); f.close(); }
    n++;
    if (n >= 3) { LittleFS.remove("/rb.txt"); aoRbDone = true; aoPortalStart(true); }
    else { f = LittleFS.open("/rb.txt", "w"); if (f) { f.print(n); f.close(); } }
  }
#endif
  if (!aoConfigured()) aoPortalStart();
}

static bool aoJsonStr(const char* s, const char* key, char* out, size_t n) {
  char pat[16]; snprintf(pat, sizeof(pat), "\"%s\":\"", key);
  const char* p = strstr(s, pat); if (!p) return false;
  p += strlen(pat);
  size_t i = 0; while (p[i] && p[i] != '"' && i < n - 1) { out[i] = p[i]; i++; }
  out[i] = 0; return p[i] == '"';
}

// ------------------------------------------------------------ otomatik eslesme
// Sunucuyu UDP yayiniyla bulur (AKILLIEV? -> AKILLIEV <port>), sonra POST /api/eslestir ile MQTT bilgisini alir.
// Sunucu yalniz panelde "Eslestirmeyi ac" basilmissa cevap verir. Basarida bilgiyi hafizaya yazar. Dondurur: true = eslesti.
static bool aoEnrollOnce() {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiUDP u;
  if (!u.begin(0)) return false;
  IPAddress ip = WiFi.localIP(), mask = WiFi.subnetMask();
  IPAddress bc((uint32_t)ip | ~(uint32_t)mask);
  IPAddress target; uint16_t apiPort = 0;
  for (int tries = 0; tries < 2 && !apiPort; tries++) {
    u.beginPacket(tries == 0 ? bc : IPAddress(255, 255, 255, 255), 41234);
    u.write((const uint8_t*)"AKILLIEV?", 9);
    u.endPacket();
    unsigned long t0 = millis();
    while (millis() - t0 < 1200UL) {
      int n = u.parsePacket();
      if (n > 0) {
        char buf[32]; int l = u.read(buf, sizeof(buf) - 1); if (l < 0) l = 0; buf[l] = 0;
        if (strncmp(buf, "AKILLIEV ", 9) == 0) { int pp = atoi(buf + 9); if (pp > 0 && pp < 65536) { apiPort = (uint16_t)pp; target = u.remoteIP(); break; } }
      }
      delay(20); yield();
    }
  }
  u.stop();
  if (!apiPort) return false;
  WiFiClient c;
  HTTPClient http;
  String url = "http://" + target.toString() + ":" + String(apiPort) + "/api/eslestir";
  if (!http.begin(c, url)) return false;
  http.setTimeout(4000);
  http.addHeader("Content-Type", "application/json");
  String body = "{\"rol\":\""; body += cfg.user; body += "\",\"id\":\""; body += cfg.devId; body += "\",\"sw\":\""; body += AO_FW_VERSION; body += "\",\"tur\":\""; body += AO_TYPE; body += "\"}";
  int code = http.POST(body);
  String resp = code == 200 ? http.getString() : String();
  http.end();
  if (code != 200) return false;                          // 403: eslestirme kapali, bekle
  char h[64], us[24], pw[48], po[8];
  if (!aoJsonStr(resp.c_str(), "host", h, sizeof(h)) || !aoJsonStr(resp.c_str(), "user", us, sizeof(us)) || !aoJsonStr(resp.c_str(), "pass", pw, sizeof(pw))) return false;
  int pi = resp.indexOf("\"port\":"); long port = pi >= 0 ? resp.substring(pi + 7).toInt() : 1883;
  (void)po;
  if (!h[0] || !pw[0]) return false;
  aoCopy(cfg.host, sizeof(cfg.host), h);
  aoCopy(cfg.user, sizeof(cfg.user), us);
  aoCopy(cfg.mpass, sizeof(cfg.mpass), pw);
  if (port > 0 && port < 65536) cfg.port = (uint16_t)port;
  return aoSave();
}

// Her dongude cagir. wifiUp = Wi-Fi baglanti durumu.
static void aoLoop(bool wifiUp) {
  unsigned long now = millis();
  if (aoPortal) {
    if (aoDns) aoDns->processNextRequest();
    if (aoWeb) aoWeb->handleClient();
  }
  if (aoRestartAt && (long)(now - aoRestartAt) >= 0) { delay(200); ESP.restart(); }
#ifdef AO_RAPID_BOOT
  if (!aoRbDone && now > 8000UL) { LittleFS.remove("/rb.txt"); aoRbDone = true; }
#endif
  if (aoPortal && aoManual) {                           // elle acilan kurulum agi: kaydedene ya da zaman asimina kadar acik
    if (now - aoPortalSince > AO_PORTAL_MAX_S * 1000UL) aoPortalStop();
    return;
  }
#ifndef AO_NO_ENROLL_LOOP
  if (wifiUp && aoConfigured() && !aoReady()) {         // Wi-Fi tamam ama sunucu bilgisi yok: 15 sn'de bir eslesmeyi dene
    aoPairWait = true;
    static unsigned long lastEnroll = 0;
    if (!lastEnroll || now - lastEnroll > 15000UL) {
      lastEnroll = now ? now : 1;
      if (aoEnrollOnce()) { aoPairWait = false; aoRestartAt = millis() + 800UL; }
    }
  }
#endif
  if (wifiUp) {
    aoWifiDownSince = 0;
    if (aoPortal && aoConfigured()) aoPortalStop();     // baglandi: kurtarma agini kapat
  } else if (aoConfigured()) {
    if (!aoWifiDownSince) aoWifiDownSince = now ? now : 1;
    if (!aoPortal && now - aoWifiDownSince > AO_RESCUE_S * 1000UL) aoPortalStart();
    else if (aoPortal && now - aoPortalSince > AO_PORTAL_MAX_S * 1000UL) { aoPortalStop(); aoWifiDownSince = now ? now : 1; }
  }
}

// ------------------------------------------------------------ uzaktan donanim ayari (panelden)
// Cihaz mevcut donanim ayarini (saklanan konuya) bildirir: {"tur":"oda","fw":"2.4.0","yonga":"ESP8266","flash":4194304,"v":"ekran=sh1106;..."}
// Panel "anahtar=deger;anahtar=deger" komutu yollar; cihaz dogrular, kaydeder ve yeniden baslar.
static void aoCfgPublish(PubSubClient& m, const char* topic) {
  String b = "{\"tur\":\""; b += AO_TYPE; b += "\",\"fw\":\""; b += AO_FW_VERSION;
  b += "\",\"yonga\":\"ESP8266\",\"flash\":"; b += String((unsigned long)ESP.getFlashChipRealSize());
  b += ",\"v\":\"";
  for (uint8_t i = 0; i < aoOptN; i++) { if (i) b += ';'; b += aoOptList[i].key; b += '='; b += aoOptV[i]; }
  b += "\"}";
  m.publish(topic, b.c_str(), true);
}

static bool aoOptChoiceOk(const AoOpt& o, const char* v) {
  if (!o.choices) return true;
  size_t n = strlen(v); const char* c = o.choices;
  while (*c) {
    const char* e = strchr(c, '|'); size_t l = e ? (size_t)(e - c) : strlen(c);
    if (l == n && strncmp(c, v, n) == 0) return true;
    if (!e) break; c = e + 1;
  }
  return false;
}

// donus: 1 = kaydedildi (yeniden baslatilmali), 0 = degisiklik yok, -1 = hata (durum konusuna yazilir)
static int aoCfgCommand(PubSubClient& m, const char* topicDurum, const char* topicKomut, const char* kv) {
  // bos mesaj = saklanan komutun silinmesinin yankisi: hicbir sey yapma (yoksa sil-yanki dongusu baglantiyi bogar)
  if (!kv || !*kv) return 0;
  if (m.connected()) m.publish(topicKomut, "", true);            // saklanan komutu sil: dongu olmasin
  if (!aoOptN) { m.publish(topicDurum, "hata: bos komut"); return -1; }
  static char nv[AO_OPT_MAX][20];
  bool seen[AO_OPT_MAX]; memset(seen, 0, sizeof(seen));
  const char* p = kv;
  while (*p) {
    const char* e = strchr(p, ';'); size_t l = e ? (size_t)(e - p) : strlen(p);
    const char* eq = (const char*)memchr(p, '=', l);
    if (!eq || eq == p || l >= 48) { m.publish(topicDurum, "hata: bicim"); return -1; }
    char k[24], v[24]; size_t kl = (size_t)(eq - p), vl = l - kl - 1;
    if (kl >= sizeof(k) || vl >= 20) { m.publish(topicDurum, "hata: uzun deger"); return -1; }
    memcpy(k, p, kl); k[kl] = 0; memcpy(v, eq + 1, vl); v[vl] = 0;
    for (size_t i = 0; i < vl; i++) { char c = v[i]; if (!(isalnum((unsigned char)c) || c == '-' || c == '.' || c == '_')) { m.publish(topicDurum, "hata: gecersiz karakter"); return -1; } }
    int idx = -1;
    for (uint8_t i = 0; i < aoOptN; i++) if (strcmp(aoOptList[i].key, k) == 0) { idx = i; break; }
    if (idx < 0) { String er = String("hata: bilinmeyen ayar ") + k; m.publish(topicDurum, er.c_str()); return -1; }
    if (!aoOptChoiceOk(aoOptList[idx], v)) { String er = String("hata: gecersiz deger ") + k; m.publish(topicDurum, er.c_str()); return -1; }
    strcpy(nv[idx], v); seen[idx] = true;
    if (!e) break; p = e + 1;
  }
  bool changed = false;
  for (uint8_t i = 0; i < aoOptN; i++) if (seen[i] && strcmp(aoOptV[i], nv[i]) != 0) changed = true;
  if (!changed) { m.publish(topicDurum, "ayar zaten ayni"); return 0; }
  for (uint8_t i = 0; i < aoOptN; i++) if (seen[i]) { strncpy(aoOptV[i], nv[i], sizeof(aoOptV[i]) - 1); aoOptV[i][sizeof(aoOptV[i]) - 1] = 0; }
  if (!aoOptsSave()) { m.publish(topicDurum, "hata: kaydedilemedi"); return -1; }
  m.publish(topicDurum, "tamam: kaydedildi, yeniden basliyor");
  m.loop(); delay(150);
  return 1;
}

// ------------------------------------------------------------ sunucudan yazilim guncelleme
// payload: {"url":"http://SUNUCU[:PORT]/fw/ad.bin","ver":"2.1.0"}   (ayni surum ve "force" yoksa atlanir)

// donus: 0 = atlandi/guncel, -1 = hata (cihaz calismaya devam eder), basariliysa yeniden baslar
static char aoFwVerReq[24] = "";
static int aoFwCommand(PubSubClient& m, const char* topicStatus, const char* payload, void (*safeState)()) {
  if (!payload || !*payload) return 0;      // bos mesaj = saklanan komutun silinme yankisi
  char url[160], ver[24] = "";
  if (!aoJsonStr(payload, "url", url, sizeof(url))) { m.publish(topicStatus, "hata: url yok"); return -1; }
  aoJsonStr(payload, "ver", ver, sizeof(ver));
  strncpy(aoFwVerReq, ver, sizeof(aoFwVerReq) - 1);
  // yalnizca MQTT sunucusunun kendisinden ve /fw/*.bin yolundan indir
  size_t hl = strlen(cfg.host);
  bool ok = strncmp(url, "http://", 7) == 0 && strncasecmp(url + 7, cfg.host, hl) == 0 &&
            (url[7 + hl] == ':' || url[7 + hl] == '/');
  const char* path = ok ? strchr(url + 7, '/') : nullptr;
  size_t ul = strlen(url);
  if (!ok || !path || strncmp(path, "/fw/", 4) != 0 || ul < 5 || strcmp(url + ul - 4, ".bin") != 0 || strchr(url, ' ') || strstr(url, "..")) {
    m.publish(topicStatus, "hata: adres reddedildi"); return -1;
  }
  if (ver[0] && strcmp(ver, AO_FW_VERSION) == 0 && !strstr(payload, "\"force\"")) { m.publish(topicStatus, "guncel"); return 0; }
  m.publish(topicStatus, "indiriyor");
  if (safeState) safeState();        // kombi: once role KAPAT
  m.loop();
  WiFiClient c;
  ESPhttpUpdate.rebootOnUpdate(false);
  ESPhttpUpdate.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  t_httpUpdate_return r = ESPhttpUpdate.update(c, String(url), String(AO_FW_VERSION));
  if (r == HTTP_UPDATE_OK) {
    m.publish(topicStatus, "tamam: yeniden basliyor");
    m.loop(); delay(400); ESP.restart();
  } else {
    char msg[80]; snprintf(msg, sizeof(msg), "hata: %d %s", ESPhttpUpdate.getLastError(), ESPhttpUpdate.getLastErrorString().c_str());
    for (char* q = msg; *q; q++) if (*q == '"' || *q == '\\') *q = ' ';
    m.publish(topicStatus, msg);
    return -1;
  }
  return 0;
}
