/*
  KOMBI UNITESI v2 (ESP-01 / ESP8266 + role)

  DEGISIKLIK (v1'e gore): Termostat karari artik BURADA verilir. Oda unitesi sadece sicaklik olcer
  ve gonderir. Boylece pilli oda unitesi (derin uyku) ve prizdan beslenen oda unitesi AYNI sekilde
  calisir ve oda unitesi uyurken bile kombi dogru karar verir.

  Kutuphaneler (Arduino Library Manager): "PubSubClient" (Nick O'Leary)
  Kart: Generic ESP8266 Module (ESP-01 icin Flash Size 1MB)
  Not: Arduino IDE'de dosyayi "kombi_unit" klasoru icine koy (klasor adi = dosya adi).

  MQTT konulari (ev1 = EV_ID):
    ev1/oda/sicaklik  <- {"t":21.53,"iv":300,...}   oda unitesinin olcumu (iv = olcum araligi, sn)
    ev1/oda/hedef     <- "22.0"                     hedef sicaklik (retained)
    ev1/oda/ayar      <- {"hist":0.3,"mode":"auto"...} (retained)
    ev1/kombi/durum   -> "ON" / "OFF"  (rolenin gercek durumu, retained)
    ev1/kombi/online  -> "online" / "offline" (LWT)
    ev1/kombi/bilgi   -> {"rssi":..,"uptime":..,"fresh":1} (60 sn'de bir)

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

// ================== AYARLAR (BURAYI DEGISTIR) ==================
#define WIFI_SSID        "WIFI_ADI"
#define WIFI_PASS        "WIFI_SIFRE"

#define MQTT_HOST        "evim.duckdns.org"   // sunucu adresi (simdilik test icin yerel broker IP'si de olur)
#define USE_TLS          false                // sunucuda TLS kurunca true yap
#define TLS_VERIFY       false                // true: sunucu sertifikasi dogrulanir (ca_isrg.h ayni klasorde, saat NTP'den alinir)
#define OTA_ENABLED      true                 // kablosuz guncelleme: Arduino IDE > Arac > Port > "ag cihazlari"
#define OTA_PASS         "degistir_ota_sifre" // kablosuz guncelleme parolasi, MUTLAKA degistir
#define MQTT_PORT        1883                 // TLS: 8883
#define MQTT_USER        "kombi"
#define MQTT_PASS        "kombi_sifre"
#define DEVICE_ID        "kombi1"

#define EV_ID            "ev1"                // konu on eki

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
#define SERIAL_DEBUG     true                 // Seri Monitor (115200) mesajlari: sorun ararken ac, sorun yoksa false yap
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
  if (WiFi.status() != WL_CONNECTED) return;
  if (!otaStarted) {
    ArduinoOTA.setHostname(DEVICE_ID);
    ArduinoOTA.setPassword(OTA_PASS);
    ArduinoOTA.onStart([]() { otaSafeState(); });
    ArduinoOTA.begin();
    otaStarted = true;
  }
  ArduinoOTA.handle();
}
#else
static void otaLoop() {}
#endif

#define T_SIC     EV_ID "/oda/sicaklik"
#define T_HEDEF   EV_ID "/oda/hedef"
#define T_AYAR    EV_ID "/oda/ayar"
#define T_DURUM   EV_ID "/kombi/durum"
#define T_ONLINE  EV_ID "/kombi/online"
#define T_BILGI   EV_ID "/kombi/bilgi"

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
  char buf[96];
  snprintf(buf, sizeof(buf), "{\"rssi\":%d,\"uptime\":%lu,\"fresh\":%d}",
           (int)WiFi.RSSI(), millis() / 1000UL, lastFresh ? 1 : 0);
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

static void onMessage(char* topic, byte* payload, unsigned int len) {
  char buf[200];
  if (len == 0 || len >= sizeof(buf)) return;
  memcpy(buf, payload, len);
  buf[len] = 0;
  DBG("MQTT mesaj: %s = %s\n", topic, buf);

  if (strcmp(topic, T_SIC) == 0) {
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
  DBG("Wi-Fi'ye baglaniliyor: %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

static void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
#if USE_TLS && TLS_VERIFY
  if (!tlsPrepare()) return;
#endif
  if (mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASS, T_ONLINE, 0, true, "offline")) {
    DBG("MQTT baglandi (%s:%d)\n", MQTT_HOST, MQTT_PORT);
    mqtt.publish(T_ONLINE, "online", true);
    mqtt.subscribe(T_SIC);
    mqtt.subscribe(T_HEDEF);
    mqtt.subscribe(T_AYAR);
    publishState();
  } else {
    // kod: -2 sunucuya ulasilamadi (adres/port/guvenlik duvari), -4 zaman asimi, 4 kullanici/parola yanlis, 5 yetkisiz
    DBG("MQTT baglanamadi, kod=%d\n", mqtt.state());
  }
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
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setKeepAlive(30);
  mqtt.setBufferSize(384);
  lastRelayChangeMs = millis();
}

void loop() {
  connectWifi();
  otaLoop();
  connectMqtt();
  if (mqtt.connected()) mqtt.loop();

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
