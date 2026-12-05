/*
  KOMBI UNITESI v2 (ESP-01 / ESP8266 + role)

  DEGISIKLIK (v1'e gore): Termostat karari artik BURADA verilir. Oda unitesi sadece sicaklik olcer
  ve gonderir. Boylece pilli oda unitesi (derin uyku) ve prizdan beslenen oda unitesi AYNI sekilde
  calisir ve oda unitesi uyurken bile kombi dogru karar verir.

  Kutuphaneler (Arduino Library Manager): "PubSubClient" (Nick O'Leary)
  Kart: Generic ESP8266 Module.  ESP-01 icin Flash Size: "1MB (FS:64KB OTA:~470KB)"  (ayar hafizasi icin FS gerekli!)

  YAPILANDIRMA (v2.0): Wi-Fi ve sunucu ayarlari artik kodun icinde DEGIL, cihazin hafizasinda.
    Ilk acilista cihaz "AkilliEv-KOMBI-xxxx" Wi-Fi agini acar (sifre akilliev1): telefonla baglan, acilan sayfaya
    Wi-Fi ve sunucu bilgilerini yaz. Kodu hic degistirmeden derlenmis .bin ayni sekilde kullanilabilir.
    Panelden yazilim guncelleme: Ayarlar > Cihaz yazilimi.
  Not: Arduino IDE'de dosyayi "kombi_unit" klasoru icine koy (klasor adi = dosya adi).

  MQTT konulari (ev1 = EV_ID):
    ev1/oda/sicaklik  <- {"t":21.53,"iv":300,...}   oda unitesinin olcumu (iv = olcum araligi, sn)
    ev1/oda/hedef     <- "22.0"                     hedef sicaklik (retained)
    ev1/oda/ayar      <- {"hist":0.3,"mode":"auto"...} (retained)
    ev1/kombi/durum   -> "ON" / "OFF"  (rolenin gercek durumu, retained)
    ev1/kombi/online  -> "online" / "offline" (LWT)
    ev1/kombi/bilgi   -> {"rssi":..,"uptime":..,"fresh":1,"fw":"2.0.0"} (60 sn'de bir)
    ev1/kombi/fw      <- {"url":"http://SUNUCU/fw/kombi_unit.bin"}   yazilim guncelleme komutu
    ev1/kombi/fwdurum -> "indiriyor" / "tamam..." / "hata: ..."

  Karar (histerezis): hedef 22.0, hist 0.3 ise
    sicaklik <= 21.7 -> role ACIK,   sicaklik >= 22.0 -> role KAPALI,  arada onceki durum korunur.

  GUVENLIK (role KAPANIR):
    - Oda unitesinden gecerli olcum gelmiyorsa: son olcumden bu yana "olcum araligi x 2,5 + 60 sn"
      (en az FAILSAFE_MIN_S) gecerse. Pil bitti, Wi-Fi/internet koptu, sensor bozuk: hepsini kapsar.
    - Hedef sicaklik henuz bilinmiyorsa veya mod "off" ise.
    - Role arka arkaya acip kapanmasin diye en az MIN_ON_MS acik / MIN_OFF_MS kapali kalir.
      (Veri bayatlama kapatmasi bu surelere takilmaz, hemen kapatir.)
*/

#include <ESP8266WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

// ================== AYARLAR ==================
// Wi-Fi / sunucu / parola burada YOK: cihazin kurulum sayfasindan girilir (yukaridaki aciklama).
// (Kendi cihazini kodla sabitlemek istersen: #define DEFAULT_WIFI_SSID "..", DEFAULT_WIFI_PASS, DEFAULT_MQTT_HOST,
//  DEFAULT_MQTT_PASS, DEFAULT_OTA_PASS satirlarini buraya ekle. Ilk acilista hafizaya yazilir. Paylasilan .bin'de BOS birak.)
#define AO_FW_VERSION    "2.6.0"
#define AO_TYPE          "kombi"
#define AO_DEFAULT_ID    "kombi1"
#define AO_DEFAULT_USER  "kombi"

#define USE_TLS          false                // yalniz bulut (internet) uzerinden dogrudan baglanti icin; ev ici TX6 icin false
#define TLS_VERIFY       false                // true: sunucu sertifikasi dogrulanir (ca_isrg.h ayni klasorde, saat NTP'den alinir)
#define OTA_ENABLED      true                 // Arduino IDE ile kablosuz yukleme (kurulum sayfasindaki OTA parolasi doluysa)

// ---- Pin ayari ----
#define RELAY_PIN        2                    // ESP-01: GPIO2. Baska kartta degistir
#define RELAY_ACTIVE_LOW true                // low-trigger role: true, high-trigger: false

// ---- Sureler ----
#define FAILSAFE_MIN_S   300UL                // veri bayatlik siniri en az 5 dk
#define MIN_ON_MS        (60UL * 1000UL)      // en az 60 sn acik kal
#define MIN_OFF_MS       (60UL * 1000UL)      // en az 60 sn kapali kal
#define STATUS_EVERY_MS  (60UL * 1000UL)

#define DEFAULT_HIST     0.3f                 // ayar gelene kadar kullanilan histerezis
#define DEFAULT_IV_S     60U                  // olcumde "iv" yoksa varsayilan aralik (sn)
#define SERIAL_DEBUG     false                // true: Seri Monitor (115200) mesajlari acilir ama ESP-01 uzerindeki mavi LED (GPIO1/TX) durum gostermez
// ===============================================================

// NOT: Bu yapi (struct) dosyanin ust kismindadir. Arduino IDE fonksiyon bildirimlerini otomatik uretir ve
// bunlari ilk fonksiyondan once koyar; yapi daha asagida olursa "'ThermoInput' does not name a type" hatasi verir.
// THERMO-TYPES-BEGIN
struct ThermoInput {
  bool haveTemp;            // gecerli bir olcum alindi mi
  float temp;               // son olcum (C)
  unsigned long tempAgeMs;  // son olcumun yasi (ms)
  unsigned int ivSec;       // oda unitesinin olcum araligi (sn)
  bool haveHedef;
  float hedef;
  float hist;
  bool modeAuto;
};
// THERMO-TYPES-END

#include "akilli_ortak.h"

// Donanim ayarlari (kurulum sayfasi ve panel > cihaz > donanim). Hepsi istege bagli; yoksa -1.
static const AoOpt OPTS[] = {
  {"durum_led", "Dahili durum LED pini (ESP-01: 1, ESP-01S: 2, yoksa -1)", "1", nullptr},
  AO_ROL_LED_ROWS,
  {"dugme_pin", "Buton pini (yoksa -1; diger ucu GND). Elle ac/kapa", "-1", nullptr},
  AO_DUGME_MOD_ROW,
  {"manuel_dk", "Buton ile elle acik/kapali kalma suresi (dk, vur turunde; sonra otomatik)", "60", nullptr},
};
static const AoPreset PRESETS[] = {
  {"ESP-01 role (GPIO2), butonsuz",                       "durum_led=1;led_ac=-1;led_kp=-1;dugme_pin=-1"},
  {"ESP-01 role + buton (GPIO0) + tek pinde 2 LED (GPIO3)", "durum_led=1;led_ac=3;led_kp=3;led_sev=yuksek;dugme_pin=0;dugme_mod=vur"},
  {"ESP-12 / NodeMCU: role GPIO2, buton GPIO4, LED GPIO12/13", "durum_led=16;led_ac=12;led_kp=13;led_sev=yuksek;dugme_pin=4;dugme_mod=vur"},
};

#if SERIAL_DEBUG
  #define DBG(...) Serial.printf(__VA_ARGS__)
#else
  #define DBG(...) do {} while (0)
#endif

#if OTA_ENABLED
  #include <ArduinoOTA.h>
#endif
#if USE_TLS && TLS_VERIFY
  #include <time.h>
  #include "ca_isrg.h"
  static BearSSL::X509List caList;
  static bool ntpStarted = false, tlsTimeOk = false;
  // Sertifika tarihlerini kontrol edebilmek icin saat gerekir (NTP). Engellemez, hazir olana kadar baglanti beklenir.
  static bool tlsPrepare() {
    if (tlsTimeOk) return true;
    if (!ntpStarted) { configTime(0, 0, "pool.ntp.org", "time.google.com"); ntpStarted = true; }
    tlsTimeOk = time(nullptr) >= 1700000000UL;
    return tlsTimeOk;
  }
#endif
static void otaSafeState();
#if OTA_ENABLED
static bool otaStarted = false;
static void otaLoop() {
  if (WiFi.status() != WL_CONNECTED || !cfg.otaPass[0]) return;
  if (!otaStarted) {
    ArduinoOTA.setHostname(cfg.devId);
    ArduinoOTA.setPassword(cfg.otaPass);
    ArduinoOTA.onStart([]() { otaSafeState(); });
    ArduinoOTA.begin();
    otaStarted = true;
  }
  ArduinoOTA.handle();
}
#else
static void otaLoop() {}
#endif

static char T_SIC[40], T_HEDEF[40], T_AYAR[40], T_DURUM[40], T_ONLINE[40], T_BILGI[40], T_FW[40], T_FWDURUM[40], T_DON[40], T_DKOM[40], T_DDUR[40];
static char donPending[260]; static bool donPendingSet = false;
static void buildTopics() {
  aoTopic(T_SIC, sizeof(T_SIC), "oda/sicaklik");
  aoTopic(T_HEDEF, sizeof(T_HEDEF), "oda/hedef");
  aoTopic(T_AYAR, sizeof(T_AYAR), "oda/ayar");
  aoTopic(T_DURUM, sizeof(T_DURUM), "kombi/durum");
  aoTopic(T_ONLINE, sizeof(T_ONLINE), "kombi/online");
  aoTopic(T_BILGI, sizeof(T_BILGI), "kombi/bilgi");
  aoTopic(T_FW, sizeof(T_FW), "kombi/fw");
  aoTopic(T_FWDURUM, sizeof(T_FWDURUM), "kombi/fwdurum");
  aoTopic(T_DON, sizeof(T_DON), "kombi/donanim"); aoTopic(T_DKOM, sizeof(T_DKOM), "kombi/donanimkomut"); aoTopic(T_DDUR, sizeof(T_DDUR), "kombi/donanimdurum");
}

// ---------------------------------------------------------------- fonksiyon bildirimleri
static void writeRelay(bool on);
static void publishState();
static void publishInfo();
static bool jsonNum(const char* s, const char* key, float& out);
static void onMessage(char* topic, byte* payload, unsigned int len);
static void connectWifi();
static void connectMqtt();

// THERMO-BEGIN  (saf mantik: ana bilgisayarda otomatik test edilir, Arduino'ya bagimli degil)

static unsigned long thermoStaleLimitMs(unsigned int ivSec) {
  unsigned long s = (unsigned long)ivSec * 5UL / 2UL + 60UL;   // 2,5 aralik + 60 sn
  if (s < FAILSAFE_MIN_S) s = FAILSAFE_MIN_S;
  return s * 1000UL;
}

static bool thermoFresh(const ThermoInput& in) {
  return in.haveTemp && in.tempAgeMs < thermoStaleLimitMs(in.ivSec);
}

// Istenen durum (histerezis). Veri bayat / hedef yok / mod kapali ise her zaman false.
static bool thermoDecide(const ThermoInput& in, bool prevWant) {
  if (!in.modeAuto || !in.haveHedef || !thermoFresh(in)) return false;
  if (in.temp <= in.hedef - in.hist) return true;
  if (in.temp >= in.hedef) return false;
  return prevWant;
}

// Rolenin yeni durumu: minimum acik/kapali sureleri uygular. Veri bayatsa hemen kapatir.
static bool thermoApply(bool want, bool relayOn, bool fresh, unsigned long sinceChangeMs, bool everChanged) {
  if (!fresh) return false;
  if (want == relayOn) return relayOn;
  if (want) return (!everChanged || sinceChangeMs >= MIN_OFF_MS) ? true : relayOn;
  return (sinceChangeMs >= MIN_ON_MS) ? false : relayOn;
}
// THERMO-END

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

bool relayOn = false;                 // rolenin gercek durumu
bool wantOn = false;                  // istenen durum (histerezis kilidi)
bool relayEverChanged = false;
unsigned long lastRelayChangeMs = 0;

bool haveTemp = false;
float tempC = 0;
unsigned long tempMs = 0;
unsigned int ivSec = DEFAULT_IV_S;
bool haveHedef = false;
float hedefC = 0;
float histC = DEFAULT_HIST;
bool modeAuto = true;

unsigned long lastStatusMs = 0, lastMqttTry = 0, lastWifiTry = 0;

// ---- fiziksel buton: elle ac/kapa (otomatigi gecici olarak devre disi birakir)
static AoBtn gBtn; static bool btnHold = false;
static bool manualActive = false, manualOn = false; static unsigned long manualUntil = 0, manualMs = 3600000UL;
bool lastFresh = false;

// ---------------------------------------------------------------- role
static void writeRelay(bool on) {
  digitalWrite(RELAY_PIN, (on ^ RELAY_ACTIVE_LOW) ? HIGH : LOW);
  // on=true, activeLow=true  -> LOW ; on=false, activeLow=true -> HIGH
  relayOn = on;
  DBG("ROLE %s\n", on ? "ACIK (kombi isitiyor)" : "KAPALI");
  lastRelayChangeMs = millis();
  relayEverChanged = true;
  publishState();
}

static void publishState() {
  if (mqtt.connected()) mqtt.publish(T_DURUM, relayOn ? "ON" : "OFF", true);
}

static void publishInfo() {
  if (!mqtt.connected()) return;
  char buf[180];
  snprintf(buf, sizeof(buf), "{\"rssi\":%d,\"uptime\":%lu,\"fresh\":%d,\"man\":%d,\"fw\":\"%s\",\"fwk\":\"%s\"}",
           (int)WiFi.RSSI(), millis() / 1000UL, lastFresh ? 1 : 0, manualActive ? 1 : 0, AO_FW_VERSION, ESP.getFlashChipRealSize() > 1048576UL ? "kombi_12" : "kombi");
  mqtt.publish(T_BILGI, buf);
}

// ---------------------------------------------------------------- mesaj ayristirma
// {"t":21.5,"iv":300} icinde "t": gibi anahtarlari bulur (kendi urettigimiz basit JSON icin yeterli)
static bool jsonNum(const char* s, const char* key, float& out) {
  char pat[20];
  snprintf(pat, sizeof(pat), "\"%s\":", key);
  const char* p = strstr(s, pat);
  if (!p) return false;
  p += strlen(pat);
  while (*p == ' ') p++;
  char* end = NULL;
  float v = (float)strtod(p, &end);
  if (end == p || isnan(v) || isinf(v)) return false;
  out = v;
  return true;
}

static char fwPending[224];
static bool fwPendingSet = false;
static void onMessage(char* topic, byte* payload, unsigned int len) {
  char buf[300];
  if (len == 0 || len >= sizeof(buf)) return;
  memcpy(buf, payload, len);
  buf[len] = 0;
  DBG("MQTT mesaj: %s = %s\n", topic, buf);

  if (strcmp(topic, T_DKOM) == 0) {
    strncpy(donPending, buf, sizeof(donPending) - 1); donPending[sizeof(donPending) - 1] = 0; donPendingSet = true;
  } else if (strcmp(topic, T_FW) == 0) {              // guncelleme komutu: callback icinde degil, dongude calistirilir
    strncpy(fwPending, buf, sizeof(fwPending) - 1);
    fwPending[sizeof(fwPending) - 1] = 0;
    fwPendingSet = true;
  } else if (strcmp(topic, T_SIC) == 0) {
    float iv;
    if (jsonNum(buf, "iv", iv) && iv >= 5 && iv <= 3600) ivSec = (unsigned int)iv;
    float t;
    if (jsonNum(buf, "t", t) && t > -50.0f && t < 80.0f) {   // "t" yoksa (sensor hatasi) olcum sayilmaz
      tempC = t;
      tempMs = millis();
      haveTemp = true;
    }
  } else if (strcmp(topic, T_HEDEF) == 0) {
    char* end = NULL;
    float v = (float)strtod(buf, &end);
    if (end != buf && v >= 5.0f && v <= 35.0f) { hedefC = v; haveHedef = true; }
  } else if (strcmp(topic, T_AYAR) == 0) {
    float h;
    if (jsonNum(buf, "hist", h) && h >= 0.1f && h <= 3.0f) histC = h;
    modeAuto = (strstr(buf, "\"mode\":\"off\"") == NULL);
  }
}

// ---------------------------------------------------------------- baglanti
static void connectWifi() {
  static bool wasUp = false;
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wasUp) DBG("Wi-Fi baglandi. IP=%s sinyal=%d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
  if (!up && wasUp) DBG("Wi-Fi koptu\n");
  wasUp = up;
  if (up) return;
  unsigned long now = millis();
  if (lastWifiTry != 0 && now - lastWifiTry < 10000UL) return;
  lastWifiTry = now;
  if (!cfg.ssid[0]) return;                     // kurulum yapilmadi: kurulum agi acik
  DBG("Wi-Fi'ye baglaniliyor: %s\n", cfg.ssid);
  aoWifiBegin();
}

static void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected() || !aoReady()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
#if USE_TLS && TLS_VERIFY
  if (!tlsPrepare()) return;
#endif
  if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass, T_ONLINE, 0, true, "offline")) {
    DBG("MQTT baglandi (%s:%d)\n", cfg.host, cfg.port);
    mqtt.publish(T_ONLINE, "online", true);
    mqtt.subscribe(T_SIC);
    mqtt.subscribe(T_HEDEF);
    mqtt.subscribe(T_AYAR);
    mqtt.subscribe(T_FW);
    mqtt.subscribe(T_DKOM);
    aoCfgPublish(mqtt, T_DON);
    publishState();
    publishInfo();
  } else {
    // kod: -2 sunucuya ulasilamadi (adres/port/guvenlik duvari), -4 zaman asimi, 4 kullanici/parola yanlis, 5 yetkisiz
    DBG("MQTT baglanamadi, kod=%d\n", mqtt.state());
  }
}

// Donanim secenekleri: durum LED'i, iki role LED'i, buton. Roleyle veya birbiriyle cakisan pin kullanilmaz.
static bool hwPinOk(int x) {
  if (!aoGoodPin(x) || x == RELAY_PIN) return false;
#if SERIAL_DEBUG
  if (x == 1 || x == 3) return false;
#endif
  return true;
}
static void applyHardware() {
  int pl = aoOptInt("durum_led", 1), a = aoOptInt("led_ac", -1), k = aoOptInt("led_kp", -1), b = aoOptInt("dugme_pin", -1);
  if (!hwPinOk(pl)) pl = -1;
  if (!hwPinOk(a)) a = -1;
  if (!hwPinOk(k)) k = -1;
  if (!hwPinOk(b) || b == 16) b = -1;
  if (pl >= 0 && (pl == a || pl == k || pl == b)) pl = -1;
  if (b >= 0 && (b == a || b == k)) b = -1;
  aoLedSet(pl, true);                           // ESP-01 mavi LED'i GPIO1 (ESP-01S: GPIO2): baglanti durumu, role aciksa surekli yanar
  aoRlBegin(a, k, aoOptIs("led_sev", "dusuk"));
  btnHold = aoOptIs("dugme_mod", "tut");
  aoBtnInit(gBtn, b, btnHold);
  long dk = aoOptInt("manuel_dk", 60); if (dk < 1) dk = 1; if (dk > 600) dk = 600;
  manualMs = (unsigned long)dk * 60000UL;
}

void setup() {
#if SERIAL_DEBUG
  Serial.begin(115200);
  Serial.println();
  Serial.println(F("Kombi unitesi basliyor"));
#endif
  // Once role pinini KAPALI seviyeye al, sonra cikis yap (acilista tikirdamasin)
  digitalWrite(RELAY_PIN, RELAY_ACTIVE_LOW ? HIGH : LOW);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_ACTIVE_LOW ? HIGH : LOW);

#if USE_TLS
#if TLS_VERIFY
  caList.append(ISRG_X1);
  caList.append(ISRG_X2);
  net.setTrustAnchors(&caList);
#else
  net.setInsecure();   // yalnizca test icin: sertifika dogrulanmaz (TLS_VERIFY true yap)
#endif
#endif
  aoOptsInit(OPTS, sizeof(OPTS) / sizeof(OPTS[0]), PRESETS, sizeof(PRESETS) / sizeof(PRESETS[0]));
  aoBegin();                                    // ayarlari hafizadan oku (yoksa kurulum agini ac)
  applyHardware();
  buildTopics();
  DBG("Kombi v%s  kod=%s  sunucu=%s:%d  kurulum=%s\n", AO_FW_VERSION, cfg.devId, cfg.host, cfg.port, aoConfigured() ? "tamam" : "YOK (kurulum agi acik)");
  mqtt.setServer(cfg.host, cfg.port);
  mqtt.setCallback(onMessage);
  mqtt.setKeepAlive(30);
  mqtt.setBufferSize(384);
  lastRelayChangeMs = millis();
}

void loop() {
  connectWifi();
  aoLoop(WiFi.status() == WL_CONNECTED);
  otaLoop();
  connectMqtt();
  aoLedLoop(WiFi.status() == WL_CONNECTED, mqtt.connected(), relayOn);
  aoRlShow(relayOn ? 1 : 0);
  if (donPendingSet) {                         // panelden donanim ayari
    donPendingSet = false;
    if (mqtt.connected() && aoCfgCommand(mqtt, T_DDUR, T_DKOM, donPending) == 1) { writeRelay(false); aoRestartAt = millis() + 600UL; }
  }
  if (mqtt.connected()) mqtt.loop();
  if (fwPendingSet) {                          // sunucudan yazilim guncelleme komutu (once role kapanir)
    fwPendingSet = false;
    if (mqtt.connected()) aoFwCommand(mqtt, T_FWDURUM, fwPending, otaSafeState);
  }

  unsigned long now = millis();

  ThermoInput in;
  in.haveTemp = haveTemp;
  in.temp = tempC;
  in.tempAgeMs = now - tempMs;
  in.ivSec = ivSec;
  in.haveHedef = haveHedef;
  in.hedef = hedefC;
  in.hist = histC;
  in.modeAuto = modeAuto;

  bool fresh = thermoFresh(in);
  lastFresh = fresh;
  wantOn = thermoDecide(in, wantOn);
  bool target = thermoApply(wantOn, relayOn, fresh, now - lastRelayChangeMs, relayEverChanged);
  {                                            // buton: elle ac/kapa
    int ev = aoBtnPoll(gBtn);
    if (ev == 4) { manualActive = false; aoPortalStart(true); }
    else if (btnHold) { if (ev == 2) { manualActive = true; manualOn = true; } else if (ev == 3) manualActive = false; }
    else if (ev == 1) {                        // vur: elle tersine cevir; tekrar basinca otomatige don
      if (manualActive) manualActive = false;
      else { manualActive = true; manualOn = !relayOn; manualUntil = now + manualMs; }
    }
    if (manualActive && !btnHold && (long)(now - manualUntil) >= 0) manualActive = false;
    if (manualActive) target = manualOn;
  }
  if (target != relayOn) writeRelay(target);

  if (now - lastStatusMs >= STATUS_EVERY_MS) {
    lastStatusMs = now;
    publishState();
    publishInfo();
  }
}

// OTA basladiginda guvenli duruma gec
static void otaSafeState() {
  writeRelay(false);
}
