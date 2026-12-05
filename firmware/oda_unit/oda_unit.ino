/*
  ODA UNITESI (ESP-12E/F, adaptor karti veya cilplak modul)
  PRIZDAN BESLENEN (surekli acik) oda unitesi. Sicaklik olcer, OLED'de gosterir, hedef sicakligi
  butonlarla ayarlatir. Termostat karari KOMBI unitesinde verilir (kombi_unit.ino v2): bu unite
  sadece olcumu 10 sn'de bir gonderir. (Pille calisan ucuz surum icin oda_unit_pil.ino'ya bak.)

  Kutuphaneler (Arduino IDE > Kutuphane Yoneticisi):
    PubSubClient          (Nick O'Leary)
    ArduinoJson           (Benoit Blanchon, 7.x)
    U8g2                  (olikraus)
    OneWire               (Paul Stoffregen)
    DallasTemperature     (Miles Burton)
    Adafruit AHTX0        (bagimliliklari ile birlikte kurulsun: BusIO, Unified Sensor)
    DHT sensor library    (Adafruit)

  Kart: "Generic ESP8266 Module" (veya NodeMCU 1.0 / Wemos D1 mini, adaptore gore)
  Flash Size: 4MB (FS:2MB ...)   <- ayarlar kalici kaydedilsin diye dosya sistemi sart

  MQTT konulari:
    ev1/oda/sicaklik  -> {"t":21.53,"raw":21.40,"h":45.2,"s":"ds18b20","iv":10,"rssi":-60}   (10 sn'de bir)
                         sensor hatasinda "t" yerine "err":"sensor" gelir (kombi bunu olcum saymaz)
    ev1/oda/hedef     <-> "22.0"   (retained)  panel veya butonlar degistirir
    ev1/oda/ayar      <-  {"sensor":"ds18b20","offset":0,"gain":1,"hist":0.3,"mode":"auto"} (retained)
    ev1/oda/online    ->  "online"/"offline"  (LWT)
    ev1/kombi/durum   <-  kombinin gercek durumu
    ev1/kombi/online  <-  kombi unitesi cevrimici mi

  Termostat (histerezis) ve guvenlik kurallari kombi_unit.ino icindedir.
*/

#include <ESP8266WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <U8g2lib.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_AHTX0.h>
#include <DHT.h>

// ================== AYARLAR ==================
// Wi-Fi / sunucu / parola burada YOK: cihazin kurulum sayfasindan girilir.
//   Ilk acilista cihaz "AkilliEv-ODA-xxxx" Wi-Fi agini acar (sifre akilliev1): telefonla baglan, acilan sayfaya yaz.
//   Panelden yazilim guncelleme: Ayarlar > Cihaz yazilimi.
// (Kodla sabitlemek istersen DEFAULT_WIFI_SSID, DEFAULT_WIFI_PASS, DEFAULT_MQTT_HOST, DEFAULT_MQTT_PASS, DEFAULT_OTA_PASS tanimla;
//  ilk acilista hafizaya yazilir. Paylasilan .bin'de BOS birak.)
#define AO_FW_VERSION    "2.8.0"
#define AO_TYPE          "oda"
#define AO_DEFAULT_ID    "oda1"
#define AO_DEFAULT_USER  "oda"
#define AO_RAPID_BOOT

#define USE_TLS          false                // yalniz bulut (internet) uzerinden dogrudan baglanti icin; ev ici TX6 icin false
#define TLS_VERIFY       false                // true: sunucu sertifikasi dogrulanir (ca_isrg.h ayni klasorde, saat NTP'den alinir)
#define OTA_ENABLED      true                 // Arduino IDE ile kablosuz yukleme (kurulum sayfasindaki OTA parolasi doluysa)

// ---- Pinler (GPIO numarasi). Adaptor kartinda D-pin etiketleri farkli olabilir! ----
//   NodeMCU/Wemos etiketleri: D1=GPIO5, D2=GPIO4, D5=GPIO14, D6=GPIO12, D7=GPIO13, D4=GPIO2
// Pinler ve ekran turu kurulum sayfasindan secilir (Donanim bolumu); asagidakiler varsayilandir.
static int PIN_SDA = 4, PIN_SCL = 5, PIN_DS18B20 = 14, PIN_DHT = 2, PIN_BTN_UP = 12, PIN_BTN_DOWN = 13;

// ---- Baslangic sensoru: "ds18b20", "aht10" veya "dht11" ----
//   Sunucuya baglaninca panelden (Ayarlar > Aktif sensor) secilen sensor bunun yerine gecer.
//   Panelde de ayni sensoru sec, yoksa panelin varsayilani (DS18B20) geri yuklenir.
#define DEFAULT_SENSOR   "ds18b20"

// ---- OLED tipi: 1.3" (SH1106) icin true, 0.96" (SSD1306) icin false ----

// ---- Davranis ----
#define TARGET_MIN        5.0f
#define TARGET_MAX        35.0f
#define TARGET_STEP       0.5f     // buton adimi (panelden 0.1 hassasiyetle girilebilir)
#define SENSE_MS          5000UL   // olcum araligi
#define AVG_N             6        // hareketli ortalama (6 x 5 sn = 30 sn)
#define PUBLISH_MS        10000UL
#define SENSOR_TIMEOUT_MS 120000UL
#define DISPLAY_DIM_MS    30000UL
// ===============================================================

// (Arduino IDE otomatik fonksiyon bildirimleri icin yapi ilk fonksiyondan once tanimlanmali)
struct Btn {
  uint8_t pin;
  bool down;
  unsigned long since;
  unsigned long lastRepeat;
};

#include "akilli_ortak.h"
#include "ao_ekran.h"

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

static char T_GECMIS[40];
static char T_SIC[40], T_HEDEF[40], T_AYAR[40], T_ONLINE[40], T_KDURUM[40], T_KONLINE[40], T_FW[40], T_FWDURUM[40], T_DON[40], T_DKOM[40], T_DDUR[40];
static char donPending[260]; static bool donPendingSet = false;
static void buildTopics() {
  aoTopic(T_SIC, sizeof(T_SIC), "oda/sicaklik");
  aoTopic(T_HEDEF, sizeof(T_HEDEF), "oda/hedef");
  aoTopic(T_AYAR, sizeof(T_AYAR), "oda/ayar");
  aoTopic(T_ONLINE, sizeof(T_ONLINE), "oda/online");
  aoTopic(T_KDURUM, sizeof(T_KDURUM), "kombi/durum");
  aoTopic(T_KONLINE, sizeof(T_KONLINE), "kombi/online");
  aoTopic(T_FW, sizeof(T_FW), "oda/fw");
  aoTopic(T_FWDURUM, sizeof(T_FWDURUM), "oda/fwdurum");
  aoTopic(T_GECMIS, sizeof(T_GECMIS), "oda/gecmis"); aoTopic(T_DON, sizeof(T_DON), "oda/donanim"); aoTopic(T_DKOM, sizeof(T_DKOM), "oda/donanimkomut"); aoTopic(T_DDUR, sizeof(T_DDUR), "oda/donanimdurum");
}
static char fwPending[224];
static bool fwPendingSet = false;

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

static AoEkran ekran;   // ekran tipi ve gorunum kurulum sayfasindan secilir (ao_ekran.h)

OneWire oneWire;
DallasTemperature ds(&oneWire);
Adafruit_AHTX0 aht;
static DHT* gDht = nullptr;
#define dht (*gDht)

static const AoOpt OPTS[] = {
  AO_ODA_OPT_ROWS,
  AO_ROL_LED_ROWS,
  {"led_pin", "Durum LED pini (yoksa -1)", "16", nullptr},
  {"led2_pin", "Ikinci LED pini (yoksa -1; ESP-12 cipinde 2)", "2", nullptr},
  {"led_low", "LED dusuk seviyede yanar", "evet", "evet|hayir"}
};
static const AoPreset PRESETS[] = { AO_ODA_PRESET_ROWS };


// ---------------------------------------------------------------- durum
struct Ayar {
  String sensor;   // "ds18b20" | "aht10" | "dht11"
  float offset;    // kalibrasyon: cal = raw * gain + offset
  float gain;
  float hist;      // histerezis (derece)
  String mode;     // "auto" | "off"
  float hedef;
};
Ayar ayar = {DEFAULT_SENSOR, 0.0f, 1.0f, 0.3f, "auto", 21.0f};

Btn btnUp   = {12, false, 0, 0};
Btn btnDown = {13, false, 0, 0};

static void applyHardware() {
  int v;
  if (aoGoodPin(v = aoOptInt("sda", 4))) PIN_SDA = v;
  if (aoGoodPin(v = aoOptInt("scl", 5))) PIN_SCL = v;
  if (aoGoodPin(v = aoOptInt("ds_pin", 14))) PIN_DS18B20 = v;
  if (aoGoodPin(v = aoOptInt("dht_pin", 2))) PIN_DHT = v;
  if (aoGoodPin(v = aoOptInt("btn_ust", 12)) && v != 16) PIN_BTN_UP = v;
  if (aoGoodPin(v = aoOptInt("btn_alt", 13)) && v != 16) PIN_BTN_DOWN = v;
  if (aoOptIs("ekran", "pcd8544")) aoLedSet(-1, true, -1);          // Nokia ekran DC=16 / RST=2 pinlerini kullanir: LED kapali
  else aoLedSet(aoOptInt("led_pin", 16), aoOptIs("led_low", "evet"), aoOptInt("led2_pin", 2));
  {                                                                   // kombi durumu LED'leri (kombi acik / kapali)
    int a = aoOptInt("led_ac", -1), k = aoOptInt("led_kp", -1);
    bool spi = aoOptIs("ekran", "pcd8544") || aoOptIs("ekran", "max7219_32x8") || aoOptIs("ekran", "max7219_8x8");
    int used[] = {PIN_SDA, PIN_SCL, PIN_DS18B20, PIN_BTN_UP, PIN_BTN_DOWN, aoOptInt("led_pin", 16), aoOptInt("led2_pin", 2),
                  spi ? aoOptInt("ekran_clk", 5) : -1, spi ? aoOptInt("ekran_din", 4) : -1, spi ? aoOptInt("ekran_cs", 15) : -1,
                  aoOptIs("ekran", "pcd8544") ? aoOptInt("ekran_dc", 16) : -1, aoOptIs("ekran", "pcd8544") ? aoOptInt("ekran_rst", 2) : -1};
    for (int u : used) { if (u >= 0 && (u == a)) a = -1; if (u >= 0 && (u == k)) k = -1; }
    aoRlBegin(a, k, aoOptIs("led_sev", "dusuk"));
  }
  oneWire.begin(PIN_DS18B20);
  gDht = new DHT(PIN_DHT, DHT11);
  btnUp.pin = PIN_BTN_UP;
  btnDown.pin = PIN_BTN_DOWN;
}

float ringT[AVG_N];
uint8_t ringCount = 0, ringIdx = 0;
float rawAvg = NAN, calT = NAN, humidity = NAN;
unsigned long lastValidMs = 0;
bool everValid = false;

bool dsOk = false, ahtOk = false, dsPending = false;
unsigned long lastSense = 0, dsStart = 0, lastInit = 0;

unsigned long lastPubMs = 0, lastDraw = 0, lastWake = 0;

bool btnPending = false, hedefToPublish = false;
unsigned long lastBtnMs = 0;
bool dimmed = false;

String kombiDurum = "";
bool kombiOnline = false;
unsigned long lastMqttTry = 0, lastWifiTry = 0;

// ---------------------------------------------------------------- ayar kaydi
void saveAyar() {
  JsonDocument d;
  d["sensor"] = ayar.sensor;
  d["offset"] = ayar.offset;
  d["gain"] = ayar.gain;
  d["hist"] = ayar.hist;
  d["mode"] = ayar.mode;
  d["hedef"] = ayar.hedef;
  File f = LittleFS.open("/ayar.json", "w");
  if (!f) return;
  serializeJson(d, f);
  f.close();
}

void ringReset() {
  ringCount = 0; ringIdx = 0;
  rawAvg = NAN; calT = NAN; humidity = NAN;
  everValid = false;
}

void initSensor() {
  ringReset();
  dsPending = false;
  lastInit = millis();
  lastSense = millis() - SENSE_MS;
  if (ayar.sensor == "ds18b20") {
    ds.begin();
    dsOk = ds.getDeviceCount() > 0;
    if (dsOk) { ds.setResolution(12); ds.setWaitForConversion(false); }
    Serial.println(dsOk ? F("DS18B20 bulundu") : F("DS18B20 YOK"));
  } else if (ayar.sensor == "aht10") {
    ahtOk = aht.begin();
    Serial.println(ahtOk ? F("AHT10 bulundu") : F("AHT10 YOK"));
  } else {
    dht.begin();
    Serial.println(F("DHT11 secildi"));
  }
}

void recalc() {
  if (!isnan(rawAvg)) calT = rawAvg * ayar.gain + ayar.offset;
}

// JSON'dan ayarlari uygula. Degisiklik olduysa true doner.
bool applyAyar(JsonDocument& d, bool save) {
  bool changed = false, sensorChanged = false;

  if (d["sensor"].is<const char*>()) {
    String s = d["sensor"].as<String>();
    if ((s == "ds18b20" || s == "aht10" || s == "dht11") && s != ayar.sensor) {
      ayar.sensor = s; changed = true; sensorChanged = true;
    }
  }
  if (d["mode"].is<const char*>()) {
    String m = d["mode"].as<String>();
    if ((m == "auto" || m == "off") && m != ayar.mode) { ayar.mode = m; changed = true; }
  }
  if (d["offset"].is<float>()) {
    float v = d["offset"].as<float>();
    if (v >= -10 && v <= 10 && fabsf(v - ayar.offset) > 0.0001f) { ayar.offset = v; changed = true; }
  }
  if (d["gain"].is<float>()) {
    float v = d["gain"].as<float>();
    if (v >= 0.5f && v <= 1.5f && fabsf(v - ayar.gain) > 0.0001f) { ayar.gain = v; changed = true; }
  }
  if (d["hist"].is<float>()) {
    float v = d["hist"].as<float>();
    if (v >= 0.1f && v <= 3.0f && fabsf(v - ayar.hist) > 0.0001f) { ayar.hist = v; changed = true; }
  }
  if (d["hedef"].is<float>()) {
    float v = d["hedef"].as<float>();
    if (v >= TARGET_MIN && v <= TARGET_MAX && fabsf(v - ayar.hedef) > 0.001f) { ayar.hedef = v; changed = true; }
  }

  if (sensorChanged) initSensor();
  recalc();
  if (changed && save) saveAyar();
  return changed;
}

void loadAyar() {
  if (!LittleFS.begin()) { Serial.println(F("LittleFS baslatilamadi (Flash Size ayarini kontrol et)")); return; }
  File f = LittleFS.open("/ayar.json", "r");
  if (!f) return;
  JsonDocument d;
  if (deserializeJson(d, f) == DeserializationError::Ok) applyAyar(d, false);
  f.close();
}

// ---------------------------------------------------------------- sensor okuma
void ringPush(float t) {
  ringT[ringIdx] = t;
  ringIdx = (ringIdx + 1) % AVG_N;
  if (ringCount < AVG_N) ringCount++;
  float s = 0;
  for (uint8_t i = 0; i < ringCount; i++) s += ringT[i];
  rawAvg = s / ringCount;
  recalc();
  lastValidMs = millis();
  everValid = true;
}

void pushHumidity(float h) {
  if (isnan(h) || h < 0 || h > 100) return;
  humidity = isnan(humidity) ? h : humidity * 0.7f + h * 0.3f;
}

bool tempFresh() {
  return everValid && (millis() - lastValidMs < SENSOR_TIMEOUT_MS);
}

void sensorLoop() {
  unsigned long now = millis();

  if (ayar.sensor == "ds18b20") {
    if (!dsOk) { if (now - lastInit > 10000UL) initSensor(); return; }
    if (!dsPending && now - lastSense >= SENSE_MS) {
      ds.requestTemperatures();
      dsPending = true; dsStart = now;
    } else if (dsPending && now - dsStart >= 800) {
      dsPending = false; lastSense = now;
      float t = ds.getTempCByIndex(0);
      if (t > -55.0f && t < 125.0f && t != 85.0f) ringPush(t);   // 85.0 = sensorun acilis degeri
    }
  } else if (ayar.sensor == "aht10") {
    if (!ahtOk) { if (now - lastInit > 10000UL) initSensor(); return; }
    if (now - lastSense >= SENSE_MS) {
      lastSense = now;
      sensors_event_t hum, temp;
      if (aht.getEvent(&hum, &temp)) {
        if (!isnan(temp.temperature)) ringPush(temp.temperature);
        pushHumidity(hum.relative_humidity);
      }
    }
  } else {  // dht11
    if (now - lastSense >= SENSE_MS) {
      lastSense = now;
      float t = dht.readTemperature();
      float h = dht.readHumidity();
      if (!isnan(t)) ringPush(t);
      pushHumidity(h);
      if (isnan(t) || isnan(h)) Serial.println(F("DHT11 okunamadi (NaN): DATA kablosu, 10k direnc, 3.3V, GND ve GPIO2 pinini kontrol et"));
      else Serial.printf("DHT11: %.1f C  nem %.0f %%\n", t, h);
    }
  }
}

// ---------------------------------------------------------------- butonlar
void wakeDisplay() {
  lastWake = millis();
}

void stepTarget(int dir) {
  float v = ayar.hedef + dir * TARGET_STEP;
  v = roundf(v * 10.0f) / 10.0f;
  if (v < TARGET_MIN) v = TARGET_MIN;
  if (v > TARGET_MAX) v = TARGET_MAX;
  ayar.hedef = v;
  btnPending = true;
  lastBtnMs = millis();
  wakeDisplay();
}

void handleBtn(Btn& b, int dir) {
  bool pressed = (digitalRead(b.pin) == LOW);
  unsigned long now = millis();
  if (pressed && !b.down) {
    if (now - b.since > 40) { b.down = true; b.since = now; b.lastRepeat = now; stepTarget(dir); }
  } else if (pressed && b.down) {
    if (now - b.since > 600 && now - b.lastRepeat > 150) { b.lastRepeat = now; stepTarget(dir); }
  } else if (!pressed && b.down) {
    b.down = false; b.since = now;
  }
}

// ---------------------------------------------------------------- MQTT
void onMessage(char* topic, byte* payload, unsigned int len) {
  String t(topic);
  String msg;
  msg.reserve(len + 1);
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];

  if (t == T_GECMIS) {
    ekran.gecmisYukle(msg.c_str());
  } else if (t == T_DKOM) {
    strncpy(donPending, msg.c_str(), sizeof(donPending) - 1); donPending[sizeof(donPending) - 1] = 0; donPendingSet = true;
  } else if (t == T_FW) {                      // guncelleme komutu: callback icinde degil, dongude calistirilir
    strncpy(fwPending, msg.c_str(), sizeof(fwPending) - 1);
    fwPending[sizeof(fwPending) - 1] = 0;
    fwPendingSet = true;
  } else if (t == T_HEDEF) {
    float v = msg.toFloat();
    if (!btnPending && v >= TARGET_MIN && v <= TARGET_MAX && fabsf(v - ayar.hedef) > 0.001f) {
      ayar.hedef = roundf(v * 10.0f) / 10.0f;
      saveAyar();
      wakeDisplay();
    }
  } else if (t == T_AYAR) {
    JsonDocument d;
    if (deserializeJson(d, msg) == DeserializationError::Ok) {
      if (applyAyar(d, true)) wakeDisplay();
    }
  } else if (t == T_KDURUM) {
    kombiDurum = msg;
  } else if (t == T_KONLINE) {
    kombiOnline = (msg == "online");
  }
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  unsigned long now = millis();
  if (lastWifiTry != 0 && now - lastWifiTry < 10000UL) return;
  lastWifiTry = now;
  aoWifiBegin();
}

void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected() || !aoReady()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
#if USE_TLS && TLS_VERIFY
  if (!tlsPrepare()) return;
#endif
  if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass, T_ONLINE, 0, true, "offline")) {
    mqtt.publish(T_ONLINE, "online", true);
    mqtt.subscribe(T_HEDEF);
    mqtt.subscribe(T_AYAR);
    mqtt.subscribe(T_KDURUM);
    mqtt.subscribe(T_KONLINE);
    mqtt.subscribe(T_FW);
    mqtt.subscribe(T_DKOM);
    mqtt.subscribe(T_GECMIS);
    aoCfgPublish(mqtt, T_DON);
    Serial.println(F("MQTT baglandi"));
  }
}

void publishLoop() {
  if (!mqtt.connected()) return;
  unsigned long now = millis();

  // hedef (butondan degistiyse)
  if (hedefToPublish) {
    char hb[12];
    snprintf(hb, sizeof(hb), "%.1f", ayar.hedef);
    mqtt.publish(T_HEDEF, hb, true);
    hedefToPublish = false;
  }

  // sicaklik: eski/gecersiz degeri ASLA gonderme (kombi guvenligi bunun uzerine kurulu).
  // Sensor sorunluysa "err" gonderilir, kombi bunu olcum saymaz ve bayatlama suresi sonunda kapanir.
  if (now - lastPubMs >= PUBLISH_MS) {
    lastPubMs = now;
    char buf[200];
    int n;
    if (tempFresh()) {
      n = snprintf(buf, sizeof(buf), "{\"t\":%.2f,\"raw\":%.2f", calT, rawAvg);
      if (!isnan(humidity)) n += snprintf(buf + n, sizeof(buf) - n, ",\"h\":%.1f", humidity);
    } else {
      n = snprintf(buf, sizeof(buf), "{\"err\":\"sensor\"");
    }
    snprintf(buf + n, sizeof(buf) - n, ",\"s\":\"%s\",\"iv\":%lu,\"rssi\":%d,\"fw\":\"%s\"}",
             ayar.sensor.c_str(), PUBLISH_MS / 1000UL, (int)WiFi.RSSI(), AO_FW_VERSION);
    mqtt.publish(T_SIC, buf);
  }
}

// ---------------------------------------------------------------- ekran
void drawDisplay() {
  if (aoPortalOn()) {                    // kurulum agi acik: ekranda talimat goster
    ekran.kurulum(aoConfigured(), aoApNameStr(), AO_AP_PASS);
    return;
  }
  if (aoConfigured() && !aoReady() && WiFi.status() == WL_CONNECTED) { ekran.eslesme(); return; }   // panelde eslestirme bekleniyor
  AoEkranVeri v;
  v.taze = tempFresh();
  v.t = calT;
  v.nem = humidity;
  v.hedef = ayar.hedef;
  v.modKapali = (ayar.mode == "off");
  v.kombiBilinmez = !kombiOnline;
  v.kombiAcik = (kombiDurum == "ON");
  v.wifi = (WiFi.status() == WL_CONNECTED);
  v.sunucu = mqtt.connected();
  v.sensor = ayar.sensor.c_str();
  ekran.ciz(v);
}

void displayLoop() {
  unsigned long now = millis();
  bool shouldDim = (now - lastWake > DISPLAY_DIM_MS);
  if (shouldDim != dimmed) {
    dimmed = shouldDim;
    ekran.dim(dimmed);
  }
  ekran.ornekle(tempFresh(), calT);
  if (now - lastDraw >= ekran.aralik()) {
    lastDraw = now;
    drawDisplay();
  }
}

// ---------------------------------------------------------------- setup / loop
void setup() {
  Serial.begin(115200);
  Serial.println();
  Serial.println(F("Oda unitesi basliyor"));

  aoOptsInit(OPTS, sizeof(OPTS) / sizeof(OPTS[0]), PRESETS, sizeof(PRESETS) / sizeof(PRESETS[0]));
  aoBegin();                              // ayarlari ve donanim secimini hafizadan oku (yoksa kurulum agini ac)
  applyHardware();

  pinMode(PIN_BTN_UP, INPUT_PULLUP);
  pinMode(PIN_BTN_DOWN, INPUT_PULLUP);

  Wire.begin(PIN_SDA, PIN_SCL);
  ekran.basla();
  Wire.begin(PIN_SDA, PIN_SCL);   // u8g2 varsayilan pinleri ayarlamis olabilir, tekrar zorla
  ekran.acilis();

  loadAyar();
  initSensor();

#if USE_TLS
#if TLS_VERIFY
  caList.append(ISRG_X1);
  caList.append(ISRG_X2);
  net.setTrustAnchors(&caList);
#else
  net.setInsecure();   // yalnizca test icin: sertifika dogrulanmaz (TLS_VERIFY true yap)
#endif
  net.setBufferSizes(512, 512);
#endif
  buildTopics();
  Serial.printf("Oda v%s  kod=%s  sunucu=%s:%d  kurulum=%s\n", AO_FW_VERSION, cfg.devId, cfg.host, cfg.port, aoConfigured() ? "tamam" : "YOK (kurulum agi acik)");
  mqtt.setServer(cfg.host, cfg.port);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(768);
  mqtt.setKeepAlive(30);

  wakeDisplay();
}

void loop() {
  connectWifi();
  aoLoop(WiFi.status() == WL_CONNECTED);
  otaLoop();
  connectMqtt();
  aoRlShow(!kombiOnline ? -1 : (kombiDurum == "ON" ? 1 : 0));   // kombi acikken 'acik' LED'i, kapaliyken 'kapali' LED'i yanar
  aoLed2Enable(!(ayar.sensor == "dht11" || ayar.sensor == "dht22") && PIN_BTN_UP != 2 && PIN_BTN_DOWN != 2 && PIN_SDA != 2 && PIN_SCL != 2 && PIN_DS18B20 != 2);
  aoLedLoop(WiFi.status() == WL_CONNECTED, mqtt.connected());
  if (mqtt.connected()) mqtt.loop();
  if (donPendingSet) {                    // panelden donanim ayari (ekran, sensor, pin...)
    donPendingSet = false;
    if (mqtt.connected() && aoCfgCommand(mqtt, T_DDUR, T_DKOM, donPending) == 1) aoRestartAt = millis() + 600UL;
  }
  if (fwPendingSet) {                     // sunucudan yazilim guncelleme komutu
    fwPendingSet = false;
    if (mqtt.connected()) aoFwCommand(mqtt, T_FWDURUM, fwPending, otaSafeState);
  }

  handleBtn(btnUp, +1);
  handleBtn(btnDown, -1);
  if (btnPending && millis() - lastBtnMs > 1500UL) {
    btnPending = false;
    saveAyar();
    hedefToPublish = true;
  }

  sensorLoop();
  publishLoop();
  displayLoop();
}

// OTA basladiginda guvenli duruma gec
static void otaSafeState() {
  
}
