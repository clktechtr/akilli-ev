/*
  ODA UNITESI - PILLI (DERIN UYKU)  |  ESP-12E / ESP-12F (adaptor karti VEYA cilplak modul)

  Nasil calisir:
    - Cogu zaman DERIN UYKUDA (~20 uA). Her IV saniyede (varsayilan 300 = 5 dk) uyanir,
      sicakligi olcer, Wi-Fi'ye hizli baglanir, olcumu gonderir ve tekrar uyur.
    - Termostat karari KOMBI unitesinde verilir (kombi_unit.ino v2). Bu unite sadece olcer ve gonderir.
    - Olcum araligi, sensor ve kalibrasyon panelden ayarlanir; unite bir sonraki uyanisinda uygular.
    - OLED ve +/- butonlari sadece "RESET dugmesine" basinca (veya pil takinca) 20 sn calisir:
      sicakligi, hedefi, kombi durumunu gosterir, hedefi degistirebilirsin. Sonra tekrar uyur.

  DONANIM (cok onemli):
    1) GPIO16 (ESP-12'de "XPD/GPIO16" ucu) -> RST ucuna kablo ile bagla. Uyanma bu kabloyla olur.
       Yazilim yuklerken bu kabloyu SOK (yoksa yukleme basarisiz olur), sonra tekrar tak.
    2) RST ucuna ayrica bir buton bagla (diger ucu GND). Bu "gosterge/ayar" dugmesidir.
    3) Pil secenekleri (README'ye bak):
         a) 2 x AA/AAA ALKALIN pil -> dogrudan 3V3 ve GND (regulator YOK). BATT_MODE = BATT_VCC,
            BATT_CHEM = CHEM_ALKALINE_2S. A0 ucu BOS kalmali.
         b) 1 x 18650 Li-ion -> dusuk Iq'lu LDO (HT7333, MCP1700-3302, XC6206P332 gibi; AMS1117 OLMAZ!)
            -> 3V3. Pil gerilimi A0'dan bolucu ile okunur: BATT_MODE = BATT_DIVIDER, BATT_CHEM = CHEM_LIION.
    4) 3V3 ve GND arasina 470-1000 uF kondansator (Wi-Fi gonderirken ani akim cekilir, pil gerilimi
       cokmesin).
    5) NodeMCU / Wemos D1 gibi USB'li gelistirme kartlari pilde KULLANILMAZ (uykuda 5-10 mA ceker).
       Duz ESP-12 modulu veya sade adaptor karti kullan.
    6) DHT11 uykuda bile ~60-150 uA ceker, pilde onerilmez. DS18B20 (~1 uA) veya AHT10 (~0,3 uA) sec.

  Kutuphaneler: PubSubClient, ArduinoJson (7.x), U8g2, OneWire, DallasTemperature,
                Adafruit AHTX0 (+BusIO, Unified Sensor), DHT sensor library.
  Kart: Generic ESP8266 Module, Flash Size: 4MB (FS:2MB ...), CPU Frequency: 160 MHz (TLS icin daha hizli).

  MQTT:
    ev1/oda/sicaklik -> {"t":21.53,"raw":21.40,"h":45.2,"s":"ds18b20","iv":300,"b":2.87,"bp":64,"rssi":-61}
                        (sensor hatasinda "t" yerine "err":"sensor" gelir; kombi bunu olcum saymaz)
    ev1/oda/ayar     <- {"sensor":"ds18b20","offset":0,"gain":1,"iv":300,...} (retained)
    ev1/oda/hedef    <-> "22.0" (retained)    ev1/kombi/durum, ev1/kombi/online <- (retained, sadece ekran icin)
*/

#define AO_FW_VERSION   "2.1.0"
#define AO_TYPE         "odapil"
#define AO_DEFAULT_ID   "oda1"
#define AO_DEFAULT_USER "oda"
#define AO_NO_ARDUINO_OTA
#define AO_PORTAL_MAX_S 300UL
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
extern "C" {
#include "user_interface.h"
}
#include "akilli_ortak.h"

#define BATT_NONE       0
#define BATT_VCC        1     // ESP.getVcc(): pil dogrudan modulu besliyor, A0 bos
#define BATT_DIVIDER    2     // A0'a bolucu ile bagli
#ifndef BATT_MODE
#define BATT_MODE BATT_VCC   // yukleyici/derleyici: 1 = 2xAA (VCC), 2 = 18650 + bolucu (A0)
#endif
#define SENSOR_DS18B20  0
#define SENSOR_AHT10    1
#define SENSOR_DHT11    2


#define CHEM_ALKALINE_2S 0    // 2 x AA/AAA alkalin
#define CHEM_LIION       1    // 1 x 18650 / Li-ion

// ================== AYARLAR ==================
// Wi-Fi, sunucu, pinler, ekran ve pil kimyasi KURULUM SAYFASINDAN secilir (kodda degil).
// Pil OLCUM yontemi (VCC / bolucu) derleme ayaridir: iki ayri yazilim dosyasi vardir (oda_pil, oda_pil_li).
#define USE_TLS          false                // sunucuda TLS kurunca true yap (yalniz bulut baglantisi icin)

static int PIN_SDA = 4, PIN_SCL = 5, PIN_DS18B20 = 14, PIN_DHT = 2, PIN_BTN_UP = 12, PIN_BTN_DOWN = 13;
static bool oledVar = true;
#define HAS_DISPLAY oledVar
static bool optLiion = false, optFast = true;
static float optDivRatio = 4.3f, optAdcFull = 1.0f, optBattCal = 1.0f, optTxPower = 20.5f;
#define BATT_CHEM        (optLiion ? CHEM_LIION : CHEM_ALKALINE_2S)
#define BATT_DIV_RATIO   optDivRatio
#define ADC_FULLSCALE_V  optAdcFull
#define BATT_CAL         optBattCal
#define TX_POWER_DBM     optTxPower
#define USE_FAST_CONNECT optFast

#define DEFAULT_SENSOR   SENSOR_DS18B20
#define DEFAULT_IV_S     300    // panelden degisir (30-900 sn)
#define RF_CAL_EVERY     100    // her N uyanista bir tam RF kalibrasyonu
#define WIFI_TIMEOUT_MS  10000UL
#define SETTINGS_WAIT_MS 1200UL // sunucudan ayar/hedef beklenen en uzun sure

// ---- Dugme modu (RESET'e basinca) ----
#define TARGET_MIN       5.0f
#define TARGET_MAX       35.0f
#define TARGET_STEP      0.5f
#define INTERACTIVE_IDLE_MS 20000UL   // son dokunustan sonra bu kadar acik kal
#define INTERACTIVE_MAX_MS  120000UL

#define SERIAL_DEBUG     true   // ilk testlerde true, sonra false
// ===============================================================

#if BATT_MODE == BATT_VCC
ADC_MODE(ADC_VCC);
#endif

#if SERIAL_DEBUG
  #define DBG(...) Serial.printf(__VA_ARGS__)
#else
  #define DBG(...) do {} while (0)
#endif

static char T_SIC[40], T_HEDEF[40], T_AYAR[40], T_KDURUM[40], T_KONLINE[40], T_FW[40], T_FWDURUM[40];
static char fwPending[240]; static bool fwPendingSet = false;
#if BATT_MODE == BATT_VCC
#define FWK "oda_pil"
#else
#define FWK "oda_pil_li"
#endif
static void buildTopics() {
  aoTopic(T_SIC, sizeof(T_SIC), "oda/sicaklik"); aoTopic(T_HEDEF, sizeof(T_HEDEF), "oda/hedef"); aoTopic(T_AYAR, sizeof(T_AYAR), "oda/ayar");
  aoTopic(T_KDURUM, sizeof(T_KDURUM), "kombi/durum"); aoTopic(T_KONLINE, sizeof(T_KONLINE), "kombi/online");
  aoTopic(T_FW, sizeof(T_FW), "oda/fw"); aoTopic(T_FWDURUM, sizeof(T_FWDURUM), "oda/fwdurum");
}

static const char* const SENSOR_NAME[3] = {"ds18b20", "aht10", "dht11"};

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

static U8G2* gOled = nullptr;
#define u8g2 (*gOled)
OneWire oneWire;
DallasTemperature ds(&oneWire);
Adafruit_AHTX0 aht;
static DHT* gDht = nullptr;
#define dht (*gDht)

static const AoOpt OPTS[] = {
  AO_ODA_OPT_ROWS,
  {"pil_kimya", "Pil turu", "alkalin2", "alkalin2|liion"},
  {"bolucu",    "Bolucu orani (R1+R2)/R2, yalniz 18650 surumu", "4.3", nullptr},
  {"adc_tam",   "A0 tam olcek gerilimi (V; cilplak ESP-12: 1.0)", "1.0", nullptr},
  {"pil_kalibre","Pil okuma carpani (multimetre/ekran)", "1.0", nullptr},
  {"hizli_wifi","Hizli Wi-Fi baglanma", "evet", "evet|hayir"},
  {"tx_guc",    "Wi-Fi verici gucu (dBm, 10-20.5)", "20.5", nullptr},
};
static const AoPreset PRESETS[] = { AO_ODA_PRESET_ROWS };

static void applyHardware() {
  int v;
  if (aoGoodPin(v = aoOptInt("sda", 4))) PIN_SDA = v;
  if (aoGoodPin(v = aoOptInt("scl", 5))) PIN_SCL = v;
  if (aoGoodPin(v = aoOptInt("ds_pin", 14))) PIN_DS18B20 = v;
  if (aoGoodPin(v = aoOptInt("dht_pin", 2))) PIN_DHT = v;
  if (aoGoodPin(v = aoOptInt("btn_ust", 12)) && v != 16) PIN_BTN_UP = v;
  if (aoGoodPin(v = aoOptInt("btn_alt", 13)) && v != 16) PIN_BTN_DOWN = v;
  oledVar = !aoOptIs("ekran", "yok");
  gOled = aoOptIs("ekran", "ssd1306") ? (U8G2*)new U8G2_SSD1306_128X64_NONAME_F_HW_I2C(U8G2_R0, U8X8_PIN_NONE)
                                      : (U8G2*)new U8G2_SH1106_128X64_NONAME_F_HW_I2C(U8G2_R0, U8X8_PIN_NONE);
  oneWire.begin(PIN_DS18B20);
  gDht = new DHT(PIN_DHT, DHT11);
  optLiion = aoOptIs("pil_kimya", "liion");
  optDivRatio = constrain(aoOptFloat("bolucu", 4.3f), 1.0f, 20.0f);
  optAdcFull = constrain(aoOptFloat("adc_tam", 1.0f), 0.5f, 4.0f);
  optBattCal = constrain(aoOptFloat("pil_kalibre", 1.0f), 0.5f, 1.5f);
  optFast = !aoOptIs("hizli_wifi", "hayir");
  optTxPower = constrain(aoOptFloat("tx_guc", 20.5f), 10.0f, 20.5f);
}

// ---------------------------------------------------------------- RTC bellegi (uykuda korunur)
#define RTC_MAGIC   0x4F44410BUL
#define RTC_OFFSET  0           // 4 baytlik blok no (0-63 guvenli)

struct RtcData {
  uint32_t magic;
  uint32_t crc;
  uint32_t ip, gw, mask, dns;   // Wi-Fi hizli baglanma bilgileri
  uint32_t mqttIp;              // MQTT sunucusunun IP'si (DNS sorgusunu atlar)
  uint8_t  bssid[6];
  uint8_t  channel;
  uint8_t  wifiValid;
  uint16_t ivSec;               // ayarlar (sunucudan gelir, flash'ta da yedegi var)
  uint8_t  sensor;
  uint8_t  pad0;
  float    offset;
  float    gain;
  float    hedef;               // sadece ekran icin
  uint16_t failCount;           // arka arkaya basarisiz baglanti
  uint16_t pad1;
  uint32_t wakeCount;
  uint8_t  rstCount;            // art arda RESET sayaci (3 = kurulum agi)
  uint8_t  portalDone;          // baglanti sorununda kurulum agi bir kez acildi
  uint16_t pad2;
  uint32_t fwFail;              // basarisiz olan yazilim surumunun ozeti (tekrar denenmez)
};
static_assert(sizeof(RtcData) % 4 == 0, "RtcData boyutu 4'un kati olmali");
static_assert(sizeof(RtcData) <= 256, "RtcData cok buyuk");

RtcData rtc;

// ---------------------------------------------------------------- durum
static float rawT = NAN, rawH = NAN;
static bool measOk = false;
static uint8_t measSensor = 255;
static bool dsPending = false;
static unsigned long dsStartMs = 0;

static float battV = 0;
static int battPct = -1;

static bool interactive = false;
static bool gotAyar = false, gotHedef = false;
static bool cfgChanged = false;
static bool hedefDirty = false;
static bool kombiOn = false, kombiOnline = false;
static float shownT = NAN;

// ---------------------------------------------------------------- fonksiyon bildirimleri
static uint32_t rtcCrc(const uint8_t* data, size_t len);
static bool rtcLoad();
static void rtcSave();
static void rtcDefaults();
static float round1(float v);
static int sensorFromName(const char* name);
static void loadFlashConfig();
static void saveFlashConfig();
static bool applyAyarJson(const char* json);
static float readBatteryV();
static int battPercent(float v);
static void sensorStart(uint8_t sensor);
static void sensorFinish();
static bool wifiConnect();
static bool resolveHost(IPAddress& ip);
static bool mqttConnect();
static void onMessage(char* topic, byte* payload, unsigned int len);
static bool publishReading(float calT);
static void publishHedef();
static void drawScreen();
static int pollButtons();
static void interactiveSession();
static void goSleep();

// ---------------------------------------------------------------- yardimcilar
static float round1(float v) { return roundf(v * 10.0f) / 10.0f; }

static int sensorFromName(const char* name) {
  if (!name) return -1;
  for (int i = 0; i < 3; i++) if (strcmp(name, SENSOR_NAME[i]) == 0) return i;
  return -1;
}

static uint32_t rtcCrc(const uint8_t* data, size_t len) {
  uint32_t crc = 0xFFFFFFFFUL;
  while (len--) {
    crc ^= *data++;
    for (uint8_t i = 0; i < 8; i++) crc = (crc & 1) ? (crc >> 1) ^ 0xEDB88320UL : (crc >> 1);
  }
  return ~crc;
}

static bool rtcLoad() {
  if (!ESP.rtcUserMemoryRead(RTC_OFFSET, (uint32_t*)&rtc, sizeof(rtc))) return false;
  if (rtc.magic != RTC_MAGIC) return false;
  return rtc.crc == rtcCrc((const uint8_t*)&rtc + 8, sizeof(rtc) - 8);
}

static void rtcSave() {
  rtc.magic = RTC_MAGIC;
  rtc.crc = rtcCrc((const uint8_t*)&rtc + 8, sizeof(rtc) - 8);
  ESP.rtcUserMemoryWrite(RTC_OFFSET, (uint32_t*)&rtc, sizeof(rtc));
}

static void rtcDefaults() {
  memset(&rtc, 0, sizeof(rtc));
  rtc.ivSec = DEFAULT_IV_S;
  rtc.sensor = DEFAULT_SENSOR;
  rtc.offset = 0.0f;
  rtc.gain = 1.0f;
  rtc.hedef = 21.0f;
}

// ---------------------------------------------------------------- ayarlar (flash yedegi)
static void saveFlashConfig() {
  if (!LittleFS.begin()) return;
  JsonDocument d;
  d["iv"] = rtc.ivSec;
  d["sensor"] = rtc.sensor;
  d["offset"] = rtc.offset;
  d["gain"] = rtc.gain;
  File f = LittleFS.open("/pil.json", "w");
  if (!f) return;
  serializeJson(d, f);
  f.close();
}

static void loadFlashConfig() {
  if (!LittleFS.begin()) { DBG("LittleFS yok (Flash Size'a FS ayir)\n"); return; }
  File f = LittleFS.open("/pil.json", "r");
  if (!f) return;
  JsonDocument d;
  if (deserializeJson(d, f) == DeserializationError::Ok) {
    int iv = d["iv"] | (int)DEFAULT_IV_S;
    if (iv >= 30 && iv <= 900) rtc.ivSec = (uint16_t)iv;
    int s = d["sensor"] | (int)DEFAULT_SENSOR;
    if (s >= 0 && s <= 2) rtc.sensor = (uint8_t)s;
    float o = d["offset"] | 0.0f;
    if (o >= -10.0f && o <= 10.0f) rtc.offset = o;
    float g = d["gain"] | 1.0f;
    if (g >= 0.5f && g <= 1.5f) rtc.gain = g;
  }
  f.close();
}

// Sunucudan gelen ayar JSON'unu uygular. Degisiklik varsa cfgChanged = true.
static bool applyAyarJson(const char* json) {
  JsonDocument d;
  if (deserializeJson(d, json) != DeserializationError::Ok) return false;
  bool changed = false;

  if (d["sensor"].is<const char*>()) {
    int s = sensorFromName(d["sensor"].as<const char*>());
    if (s >= 0 && s != rtc.sensor) { rtc.sensor = (uint8_t)s; changed = true; }
  }
  if (d["offset"].is<float>()) {
    float v = d["offset"].as<float>();
    if (v >= -10.0f && v <= 10.0f && fabsf(v - rtc.offset) > 0.0001f) { rtc.offset = v; changed = true; }
  }
  if (d["gain"].is<float>()) {
    float v = d["gain"].as<float>();
    if (v >= 0.5f && v <= 1.5f && fabsf(v - rtc.gain) > 0.0001f) { rtc.gain = v; changed = true; }
  }
  if (d["iv"].is<float>()) {
    int v = (int)(d["iv"].as<float>() + 0.5f);
    if (v >= 30 && v <= 900 && v != rtc.ivSec) { rtc.ivSec = (uint16_t)v; changed = true; }
  }
  if (changed) cfgChanged = true;
  return true;
}

// ---------------------------------------------------------------- pil
static float readBatteryV() {
#if BATT_MODE == BATT_VCC
  return (ESP.getVcc() / 1024.0f) * BATT_CAL;
#elif BATT_MODE == BATT_DIVIDER
  uint32_t s = 0;
  for (int i = 0; i < 8; i++) { s += analogRead(A0); delay(2); }
  return ((s / 8.0f) / 1023.0f) * ADC_FULLSCALE_V * BATT_DIV_RATIO * BATT_CAL;
#else
  return 0.0f;
#endif
}

struct VoltPct { float v; float p; };
// Yaklasik bosalma egrileri (yuksuz gerilim). Gercek omur pile, sicakliga ve yuke gore degisir.
static const VoltPct CURVE_ALK2[7]  = {{3.20f,100},{3.00f,85},{2.90f,65},{2.80f,45},{2.65f,20},{2.55f,6},{2.45f,0}};
static const VoltPct CURVE_LIION[7] = {{4.15f,100},{4.00f,85},{3.85f,65},{3.72f,45},{3.58f,25},{3.40f,8},{3.20f,0}};

static int battPercent(float v) {
#if BATT_MODE == BATT_NONE
  (void)v;
  return -1;
#else
  const VoltPct* c = (BATT_CHEM == CHEM_LIION) ? CURVE_LIION : CURVE_ALK2;
  if (v >= c[0].v) return 100;
  if (v <= c[6].v) return 0;
  for (int i = 0; i < 6; i++) {
    if (v <= c[i].v && v > c[i + 1].v) {
      float f = (v - c[i + 1].v) / (c[i].v - c[i + 1].v);
      return (int)(c[i + 1].p + f * (c[i].p - c[i + 1].p) + 0.5f);
    }
  }
  return 0;
#endif
}

// ---------------------------------------------------------------- sensor
// DS18B20: donusumu baslatir ve BEKLEMEZ (donusum Wi-Fi baglanirken arka planda biter).
// AHT10 / DHT11: kisa oldugu icin hemen okur.
static void sensorStart(uint8_t sensor) {
  measOk = false;
  rawT = NAN;
  rawH = NAN;
  measSensor = sensor;
  dsPending = false;

  if (sensor == SENSOR_DS18B20) {
    ds.begin();
    if (ds.getDeviceCount() == 0) { DBG("DS18B20 bulunamadi\n"); return; }
    ds.setWaitForConversion(false);
    ds.requestTemperatures();
    dsPending = true;
    dsStartMs = millis();
  } else if (sensor == SENSOR_AHT10) {
    Wire.begin(PIN_SDA, PIN_SCL);
    if (aht.begin()) {
      sensors_event_t hum, temp;
      if (aht.getEvent(&hum, &temp) && !isnan(temp.temperature)) {
        rawT = temp.temperature;
        rawH = hum.relative_humidity;
        measOk = true;
      }
    } else {
      DBG("AHT10 bulunamadi\n");
    }
  } else {
    dht.begin();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (!isnan(t)) {
      rawT = t;
      rawH = isnan(h) ? NAN : h;
      measOk = true;
    }
  }
}

static void sensorFinish() {
  if (measSensor == SENSOR_DS18B20 && dsPending) {
    while (!ds.isConversionComplete() && millis() - dsStartMs < 1200UL) delay(5);
    float t = ds.getTempCByIndex(0);
    dsPending = false;
    if (t > -55.0f && t < 125.0f && t != 85.0f) {   // 85.0 = sensorun acilis degeri (okuma hatasi)
      rawT = t;
      measOk = true;
    }
  }
}

// ---------------------------------------------------------------- Wi-Fi
static bool wifiConnect() {
  WiFi.persistent(false);       // her uyanista flash'a yazma
  WiFi.forceSleepWake();        // RF_DISABLED ile uyandiktan sonra radyoyu ac
  delay(1);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);
  WiFi.setOutputPower(TX_POWER_DBM);

  bool fast = USE_FAST_CONNECT && rtc.wifiValid;
  if (fast) {
    WiFi.config(IPAddress(rtc.ip), IPAddress(rtc.gw), IPAddress(rtc.mask), IPAddress(rtc.dns));
    WiFi.begin(cfg.ssid, cfg.pass, rtc.channel, rtc.bssid, true);
  } else {
    WiFi.begin(cfg.ssid, cfg.pass);
  }

  unsigned long start = millis();
  unsigned long limit = fast ? 4000UL : WIFI_TIMEOUT_MS;
  while (WiFi.status() != WL_CONNECTED && millis() - start < limit) delay(10);

  if (WiFi.status() == WL_CONNECTED) {
    if (USE_FAST_CONNECT && !fast) {
      rtc.ip = (uint32_t)WiFi.localIP();
      rtc.gw = (uint32_t)WiFi.gatewayIP();
      rtc.mask = (uint32_t)WiFi.subnetMask();
      rtc.dns = (uint32_t)WiFi.dnsIP(0);
      memcpy(rtc.bssid, WiFi.BSSID(), 6);
      rtc.channel = (uint8_t)WiFi.channel();
      rtc.wifiValid = 1;
    }
    DBG("Wi-Fi %s %lu ms\n", fast ? "hizli" : "DHCP", millis() - start);
    return true;
  }

  if (fast) {
    // Router/kanal/IP degismis olabilir: kayitli bilgiyi sil ve temiz baslat (DHCP ile ogren)
    DBG("Hizli baglanma basarisiz, yeniden ogreniliyor\n");
    rtc.wifiValid = 0;
    rtc.mqttIp = 0;
    rtcSave();
    ESP.restart();
  }
  return false;
}

// ---------------------------------------------------------------- MQTT
static bool resolveHost(IPAddress& ip) {
  return WiFi.hostByName(cfg.host, ip) == 1;
}

static bool mqttConnect() {
#if USE_TLS
  net.setInsecure();   // TEST icin. Ticari surumde sertifika dogrulamasi eklenecek.
  net.setBufferSizes(512, 512);
#endif
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(384);
  mqtt.setSocketTimeout(5);
  mqtt.setKeepAlive(60);

  IPAddress ip;
  bool cached = (rtc.mqttIp != 0);
  if (cached) ip = IPAddress(rtc.mqttIp);
  else if (!resolveHost(ip)) return false;

  mqtt.setServer(ip, cfg.port);
  if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass)) { rtc.mqttIp = (uint32_t)ip; return true; }

  if (cached) {                      // sunucunun IP'si degismis olabilir
    rtc.mqttIp = 0;
    if (!resolveHost(ip)) return false;
    mqtt.setServer(ip, cfg.port);
    if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass)) { rtc.mqttIp = (uint32_t)ip; return true; }
  }
  return false;
}

static void onMessage(char* topic, byte* payload, unsigned int len) {
  char buf[256];
  if (len == 0 || len >= sizeof(buf)) return;
  memcpy(buf, payload, len);
  buf[len] = 0;

  if (strcmp(topic, T_FW) == 0) { strcpy(fwPending, buf); fwPendingSet = true; return; }
  if (strcmp(topic, T_AYAR) == 0) {
    applyAyarJson(buf);
    gotAyar = true;
  } else if (strcmp(topic, T_HEDEF) == 0) {
    float v = (float)atof(buf);
    if (v >= TARGET_MIN && v <= TARGET_MAX) {
      if (!hedefDirty) rtc.hedef = round1(v);
      gotHedef = true;
    }
  } else if (strcmp(topic, T_KDURUM) == 0) {
    kombiOn = (strcmp(buf, "ON") == 0);
  } else if (strcmp(topic, T_KONLINE) == 0) {
    kombiOnline = (strcmp(buf, "online") == 0);
  }
}

static bool publishReading(float calT) {
  char buf[260];
  int n;
  if (measOk) {
    n = snprintf(buf, sizeof(buf), "{\"t\":%.2f,\"raw\":%.2f", calT, rawT);
    if (!isnan(rawH)) n += snprintf(buf + n, sizeof(buf) - n, ",\"h\":%.1f", rawH);
  } else {
    n = snprintf(buf, sizeof(buf), "{\"err\":\"sensor\"");
  }
  n += snprintf(buf + n, sizeof(buf) - n, ",\"s\":\"%s\",\"iv\":%u", SENSOR_NAME[rtc.sensor], (unsigned)rtc.ivSec);
  if (battPct >= 0) n += snprintf(buf + n, sizeof(buf) - n, ",\"b\":%.2f,\"bp\":%d", battV, battPct);
  snprintf(buf + n, sizeof(buf) - n, ",\"rssi\":%d,\"fw\":\"%s\",\"fwk\":\"" FWK "\"}", (int)WiFi.RSSI(), AO_FW_VERSION);
  return mqtt.publish(T_SIC, buf);
}

static void publishHedef() {
  char b[12];
  snprintf(b, sizeof(b), "%.1f", rtc.hedef);
  mqtt.publish(T_HEDEF, b, true);
  mqtt.loop();
  hedefDirty = false;
}

// ---------------------------------------------------------------- ekran ve dugmeler (sadece RESET sonrasi)
static void drawScreen() {
  char line[28];
  u8g2.clearBuffer();
  u8g2.setFont(u8g2_font_6x10_tf);
  if (battPct >= 0) snprintf(line, sizeof(line), "PIL %%%d %.1fV", battPct, battV);
  else snprintf(line, sizeof(line), "%s", SENSOR_NAME[rtc.sensor]);
  u8g2.drawStr(0, 9, line);
  const char* netTxt = mqtt.connected() ? "ONLINE" : "SUNUCU YOK";
  u8g2.drawStr(128 - u8g2.getStrWidth(netTxt), 9, netTxt);

  if (!isnan(shownT)) {
    char tb[12];
    snprintf(tb, sizeof(tb), "%.1f", shownT);
    u8g2.setFont(u8g2_font_logisoso28_tn);
    u8g2.drawStr(4, 46, tb);
    int w = u8g2.getStrWidth(tb);
    u8g2.setFont(u8g2_font_6x10_tf);
    u8g2.drawGlyph(4 + w + 4, 22, 0xb0);
    u8g2.drawStr(4 + w + 11, 22, "C");
  } else {
    u8g2.setFont(u8g2_font_helvB12_tr);
    u8g2.drawStr(4, 38, "SENSOR YOK");
  }

  u8g2.drawHLine(0, 51, 128);
  u8g2.setFont(u8g2_font_6x10_tf);
  snprintf(line, sizeof(line), "H:%.1f", rtc.hedef);
  u8g2.drawStr(0, 63, line);
  const char* k = !kombiOnline ? "KOMBI:YOK" : (kombiOn ? "KOMBI:ACIK" : "KOMBI:KAPALI");
  u8g2.drawStr(128 - u8g2.getStrWidth(k), 63, k);
  u8g2.sendBuffer();
}

// +1 / -1: basildi (veya basili tutulurken tekrar), 0: yok
static int pollButtons() {
  static bool upDown = false, dnDown = false;
  static unsigned long upSince = 0, dnSince = 0, upRep = 0, dnRep = 0;
  unsigned long now = millis();
  int r = 0;

  bool up = (digitalRead(PIN_BTN_UP) == LOW);
  if (up && !upDown) { upDown = true; upSince = now; upRep = now; r = +1; }
  else if (up && upDown && now - upSince > 600 && now - upRep > 150) { upRep = now; r = +1; }
  else if (!up && upDown) { upDown = false; }

  bool dn = (digitalRead(PIN_BTN_DOWN) == LOW);
  if (dn && !dnDown) { dnDown = true; dnSince = now; dnRep = now; r = -1; }
  else if (dn && dnDown && now - dnSince > 600 && now - dnRep > 150) { dnRep = now; r = -1; }
  else if (!dn && dnDown) { dnDown = false; }
  return r;
}

static void interactiveSession() {
  unsigned long start = millis(), lastAct = start, lastDraw = 0, dirtyAt = 0;
  while (millis() - lastAct < INTERACTIVE_IDLE_MS && millis() - start < INTERACTIVE_MAX_MS) {
    if (mqtt.connected()) mqtt.loop();

    int dir = pollButtons();
    if (dir != 0) {
      float v = round1(rtc.hedef + dir * TARGET_STEP);
      if (v < TARGET_MIN) v = TARGET_MIN;
      if (v > TARGET_MAX) v = TARGET_MAX;
      rtc.hedef = v;
      hedefDirty = true;
      dirtyAt = millis();
      lastAct = dirtyAt;
    }
    if (hedefDirty && millis() - dirtyAt > 1500UL) publishHedef();
    if (millis() - lastDraw >= 250UL) { lastDraw = millis(); drawScreen(); }
    delay(5);
  }
  if (hedefDirty) publishHedef();
  u8g2.setPowerSave(1);   // OLED'i kapat (uykuda ~10 uA)
}

// ---------------------------------------------------------------- uyku
static uint32_t sleepOverrideS = 0;
static void goSleep() {
  if (mqtt.connected()) mqtt.disconnect();   // temiz kapanis: kalan veriyi gonderir

  // kayitsiz hata: ardisik basarisiz baglantilarda araligi uzat (pili korur)
  uint32_t mult = 1 + (rtc.failCount > 3 ? 3 : rtc.failCount);
  uint64_t us = (uint64_t)rtc.ivSec * mult * 1000000ULL;
  uint64_t spent = (uint64_t)millis() * 1000ULL;          // bu uyanista gecen sure
  us = (us > spent + 1000000ULL) ? (us - spent) : 1000000ULL;
  if (sleepOverrideS) us = (uint64_t)sleepOverrideS * 1000000ULL;
  if (us > ESP.deepSleepMax()) us = ESP.deepSleepMax();

  rtc.wakeCount++;
  rtcSave();
  DBG("uyku %lu sn (uyanik kalinan: %lu ms)\n", (unsigned long)(us / 1000000ULL), millis());
  bool fullCal = (rtc.wakeCount % RF_CAL_EVERY) == 0;
  ESP.deepSleep(us, fullCal ? WAKE_RF_DEFAULT : WAKE_RF_DISABLED);
  while (true) delay(10);
}

// ---------------------------------------------------------------- kurulum agi (pilli: kisa sureli, sonra uyku)
static void pilPortal() {
  aoPortalStop();                   // aoBegin radyo kapaliyken baslatmis olabilir: temiz ac
  WiFi.forceSleepWake(); delay(1);
  aoPortalStart(true);
  if (oledVar) {
    Wire.begin(PIN_SDA, PIN_SCL); u8g2.begin(); Wire.begin(PIN_SDA, PIN_SCL);
    u8g2.clearBuffer(); u8g2.setFont(u8g2_font_6x10_tf);
    u8g2.drawStr(0, 10, "KURULUM MODU"); u8g2.drawStr(0, 24, "Telefon Wi-Fi:"); u8g2.drawStr(0, 36, aoApNameStr());
    u8g2.drawStr(0, 48, "sifre: " AO_AP_PASS); u8g2.drawStr(0, 60, "tarayici: 192.168.4.1");
    u8g2.sendBuffer();
  }
  unsigned long t0 = millis();
  while (aoPortalOn() && millis() - t0 < AO_PORTAL_MAX_S * 1000UL + 2000UL) { aoLoop(false); delay(2); }
  aoPortalStop();
  if (oledVar) u8g2.setPowerSave(1);
}

// Sunucudan gelen yazilim komutu (retained): uyaniklik sirasinda bir kez dener, basarisiz surumu tekrar denemez
static void handleFwCommand() {
  fwPendingSet = false;
  char ver[24] = "";
  if (!aoJsonStr(fwPending, "ver", ver, sizeof(ver)) || !ver[0] || strcmp(ver, AO_FW_VERSION) == 0) return;
  uint32_t h = rtcCrc((const uint8_t*)ver, strlen(ver));
  if (rtc.fwFail == h) return;
  if (battPct >= 0 && battPct < 20) { mqtt.publish(T_FWDURUM, "atlandi: pil dusuk"); return; }
  if (aoFwCommand(mqtt, T_FWDURUM, fwPending, nullptr) < 0) rtc.fwFail = h;
}

// ---------------------------------------------------------------- ana akis (her uyanista bir kez)
void setup() {
#if SERIAL_DEBUG
  Serial.begin(115200);
  Serial.println();
#endif
  struct rst_info* ri = ESP.getResetInfoPtr();
  uint32_t reason = ri->reason;
  bool timerWake = (reason == REASON_DEEP_SLEEP_AWAKE);

  if (!rtcLoad()) {                 // pil yeni takildi veya RTC bozuk: ayarlari flash'tan al
    rtcDefaults();
    loadFlashConfig();
  }
  // RESET'e 3 kez art arda (her biri 1,5 sn icinde) basmak = kurulum agi
  bool forcePortal = false;
  if (reason == REASON_EXT_SYS_RST) {
    rtc.rstCount++; rtcSave();
    if (rtc.rstCount >= 3) { rtc.rstCount = 0; rtcSave(); forcePortal = true; }
    else { delay(1500); rtc.rstCount = 0; rtcSave(); }
  }
  aoOptsInit(OPTS, sizeof(OPTS) / sizeof(OPTS[0]), PRESETS, sizeof(PRESETS) / sizeof(PRESETS[0]));
  aoBegin();                        // Wi-Fi/sunucu ve donanim secimi hafizadan (yoksa kurulum agi acilir)
  applyHardware();
  buildTopics();
  if (forcePortal || !aoConfigured() || (rtc.failCount >= 12 && !rtc.portalDone)) {
    if (rtc.failCount >= 12) rtc.portalDone = 1;
    pilPortal();
    if (!aoConfigured()) sleepOverrideS = 3600;   // hic kurulmadiysa pili bosaltma: saatte bir tekrar dene
    goSleep();
  }
  interactive = HAS_DISPLAY && (reason == REASON_EXT_SYS_RST || reason == REASON_DEFAULT_RST);
  if (HAS_DISPLAY) {
    pinMode(PIN_BTN_UP, INPUT_PULLUP);
    pinMode(PIN_BTN_DOWN, INPUT_PULLUP);
    delay(2);
    if (digitalRead(PIN_BTN_UP) == LOW) interactive = true;   // yedek: "+" basili tutarken RESET
  }
  DBG("uyanis: sebep=%u timer=%d interaktif=%d sensor=%s iv=%u\n", (unsigned)reason, timerWake, interactive,
      SENSOR_NAME[rtc.sensor], (unsigned)rtc.ivSec);

  // 1) pil (radyo acilmadan once, yuk yokken en dogru deger)
  battV = readBatteryV();
  battPct = battPercent(battV);

  // 2) olcumu baslat (DS18B20 arka planda donusturur)
  sensorStart(rtc.sensor);

  // 3) dugme modunda hemen bir ekran goster
  if (interactive) {
    u8g2.begin();
    Wire.begin(PIN_SDA, PIN_SCL);
    u8g2.clearBuffer();
    u8g2.setFont(u8g2_font_helvB12_tr);
    u8g2.drawStr(10, 28, "AKILLI EV");
    u8g2.setFont(u8g2_font_6x10_tf);
    u8g2.drawStr(10, 48, "baglaniyor...");
    u8g2.sendBuffer();
  }

  // 4) Wi-Fi ve MQTT
  if (!wifiConnect() || !mqttConnect()) {
    rtc.failCount++;
    DBG("baglanti basarisiz (%u)\n", (unsigned)rtc.failCount);
    if (interactive) u8g2.setPowerSave(1);
    goSleep();
  }
  rtc.failCount = 0;
  rtc.portalDone = 0;

  // 5) sunucudaki ayari (ve dugme modunda hedefi) al
  mqtt.subscribe(T_AYAR);
  mqtt.subscribe(T_FW);
  if (interactive) {
    mqtt.subscribe(T_HEDEF);
    mqtt.subscribe(T_KDURUM);
    mqtt.subscribe(T_KONLINE);
  }
  unsigned long w0 = millis();
  while ((!gotAyar || (interactive && !gotHedef)) && millis() - w0 < SETTINGS_WAIT_MS) {
    mqtt.loop();
    delay(2);
  }

  // 6) olcumu tamamla (sensor ayari degistiyse yeni sensorle bir kez daha olc)
  if (rtc.sensor != measSensor) sensorStart(rtc.sensor);
  sensorFinish();
  float calT = measOk ? (rawT * rtc.gain + rtc.offset) : NAN;
  shownT = calT;
  DBG("olcum: ham=%.2f kal=%.2f nem=%.1f pil=%.2fV %%%d ok=%d\n", rawT, calT, rawH, battV, battPct, measOk);

  // 7) gonder
  publishReading(calT);
  mqtt.loop();
  if (cfgChanged) {
    saveFlashConfig();
    DBG("ayar degisti: kaydedildi\n");
  }

  // 7b) sunucudan yazilim guncelleme komutu varsa uygula (basarili olursa cihaz yeniden baslar)
  if (fwPendingSet) handleFwCommand();

  // 8) dugme modu: ekran + hedef ayari
  if (interactive) interactiveSession();

  goSleep();
}

void loop() {
  // buraya gelinmez: her uyanista setup() sonunda derin uykuya gecilir
  goSleep();
}
