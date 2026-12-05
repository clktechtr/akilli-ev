/*
  GENEL CIHAZ UNITESI v2  |  role / priz + sensor + OLED ekran, hepsi kurulum sayfasindan ayarlanir
  ESP-01, ESP-01S, ESP-12, NodeMCU, Sonoff Basic / TH / Mini (ESP8266 / ESP8285)

  KOD DEGISTIRMEN GEREKMEZ. Yukleyici ile (veya Arduino IDE ile) yaz, sonra telefonla kur:
    1) Telefon Wi-Fi: "AkilliEv-CIHAZ-xxxx" agina baglan (sifre akilliev1), tarayici 192.168.4.1 acar.
    2) Wi-Fi + sunucu bilgilerini gir. "Cihaz kodu" = panelde Cihazlar > Cihaz ekle > Kendi yaptigim ile verilen kod.
    3) "Donanim" bolumunde HAZIR PROFIL sec (Sonoff Basic, ESP-01 + role...) ya da pinleri/sensoru/ekrani kendin sec.
    4) Kaydet. Cihaz yeniden baslar ve baglanir.
  Donanimi sonra degistirmek icin: enerjiyi 3 kez art arda hizlica ac-kapa (veya buton varsa 6 sn basili tut) -> kurulum agi acilir.

  Kart: Generic ESP8266 Module, Flash Size 1MB (FS:64KB OTA:~470KB) veya daha buyugu. Sonoff: Flash Mode DOUT.
  Kutuphaneler: PubSubClient, OneWire, DallasTemperature, DHT sensor library, Adafruit AHTX0 (+BusIO, Unified Sensor), U8g2.

  MQTT konulari (ev1 = ev kodu, kod = cihaz kodu): ev1/cihaz/kod/{komut,durum,olcum,online,bilgi,fw,fwdurum}
    komut <- "ON"/"OFF"/"TOGGLE"     durum -> "ON"/"OFF" (retained)     olcum -> {"t":23.4,"h":45.1}
*/
#define AO_FW_VERSION   "2.6.0"
#define AO_TYPE         "cihaz"
#define AO_DEFAULT_ID   "priz1"
#define AO_DEFAULT_USER "cihaz"
#define AO_NO_ARDUINO_OTA
#define AO_RAPID_BOOT
#ifndef USE_TLS
#define USE_TLS         false
#endif

#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <Adafruit_AHTX0.h>
#include <U8g2lib.h>
#include "akilli_ortak.h"

static const AoOpt OPTS[] = {
  {"rol_pin",    "Role pini (GPIO no, yoksa -1)", "2", nullptr},
  {"rol_low",    "Role dusuk seviyede mi ceker (low-trigger)", "evet", "evet|hayir"},
  {"rol_acilis", "Acilista role", "kapali", "kapali|acik"},
  {"oto_kapat",  "Role otomatik kapanma (sn, 0 = kapali)", "0", nullptr},
  {"dugme_pin",  "Buton pini (yoksa -1; diger ucu GND)", "-1", nullptr},
  AO_DUGME_MOD_ROW,
  {"anahtar_pin","Harici duvar anahtari pini (yoksa -1)", "-1", nullptr},
  {"led_pin",    "Durum LED pini (yoksa -1)", "-1", nullptr},
  {"led_low",    "LED dusuk seviyede yanar", "evet", "evet|hayir"},
  {"led2_pin",   "Ikinci LED pini (yoksa -1)", "-1", nullptr},
  AO_ROL_LED_ROWS,
  {"sensor",     "Sensor", "yok", "yok|ds18b20|dht11|dht22|aht10|sht3x"},
  {"sensor_pin", "DS18B20 / DHT veri pini", "0", nullptr},
  {"sda",        "I2C SDA pini (AHT10, SHT3x, ekran)", "4", nullptr},
  {"scl",        "I2C SCL pini", "5", nullptr},
  {"periyot",    "Olcum araligi (sn)", "30", nullptr},
  {"ofset",      "Sicaklik duzeltmesi (derece, orn -0.5)", "0", nullptr},
  {"ekran",      "OLED ekran (I2C)", "yok", "yok|ssd1306|sh1106"},
};
static const AoPreset PRESETS[] = {
  {"Sonoff Basic / R2 / R3",          "rol_pin=12;rol_low=hayir;dugme_pin=0;anahtar_pin=-1;led_pin=13;led_low=evet;sensor=yok;ekran=yok"},
  {"Sonoff TH10 / TH16 (DS18B20)",    "rol_pin=12;rol_low=hayir;dugme_pin=0;anahtar_pin=-1;led_pin=13;led_low=evet;sensor=ds18b20;sensor_pin=14;ekran=yok"},
  {"Sonoff TH10 / TH16 (AM2301)",     "rol_pin=12;rol_low=hayir;dugme_pin=0;anahtar_pin=-1;led_pin=13;led_low=evet;sensor=dht22;sensor_pin=14;ekran=yok"},
  {"Sonoff Mini / Mini R2",           "rol_pin=12;rol_low=hayir;dugme_pin=0;anahtar_pin=4;led_pin=13;led_low=evet;sensor=yok;ekran=yok"},
  {"ESP-01 + role (GPIO2)",           "rol_pin=2;rol_low=evet;dugme_pin=-1;anahtar_pin=-1;led_pin=-1;sensor=yok;ekran=yok"},
  {"ESP-01 + role (GPIO2) + DS18B20 (GPIO0)", "rol_pin=2;rol_low=evet;dugme_pin=-1;anahtar_pin=-1;led_pin=-1;sensor=ds18b20;sensor_pin=0;ekran=yok"},
  {"ESP-12 + role (GPIO12) + AHT10",  "rol_pin=12;rol_low=evet;dugme_pin=13;anahtar_pin=-1;led_pin=16;led2_pin=2;sensor=aht10;sda=4;scl=5;ekran=yok"},
  {"ESP-12 sadece sensor: AHT10",     "rol_pin=-1;dugme_pin=-1;anahtar_pin=-1;led_pin=16;led2_pin=2;sensor=aht10;sda=4;scl=5;ekran=yok"},
  {"ESP-12 sadece sensor: DS18B20",   "rol_pin=-1;dugme_pin=-1;anahtar_pin=-1;led_pin=16;led2_pin=2;sensor=ds18b20;sensor_pin=14;ekran=yok"},
  {"ESP-12 + OLED(1.3\") + AHT10",    "rol_pin=-1;dugme_pin=-1;anahtar_pin=-1;led_pin=16;led2_pin=2;sensor=aht10;sda=4;scl=5;ekran=sh1106"},
};

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

static char tKomut[72], tDurum[72], tOlcum[72], tOnline[72], tBilgi[72], tFw[72], tFwDurum[72];
static char fwPending[200]; static bool fwPendingSet = false;
static char tDon[72], tDkom[72], tDdur[72];
static char donPending[260]; static bool donPendingSet = false;

// donanim (kurulum sayfasindan okunur)
static int pRelay = -1, pBtn = -1, pSw = -1, pLed = -1, pLed2 = -1, pData = -1, pSda = 4, pScl = 5;
static bool relayLow = true, ledLow = true, relayBootOn = false;
static unsigned long autoOffMs = 0, periodMs = 30000UL;
static float tempOffset = 0;
enum { S_NONE, S_DS, S_DHT11, S_DHT22, S_AHT, S_SHT };
static uint8_t sensorKind = S_NONE;
static uint8_t dispKind = 0;   // 0 yok, 1 ssd1306, 2 sh1106

static OneWire* ow = nullptr; static DallasTemperature* ds = nullptr; static DHT* dht = nullptr;
static Adafruit_AHTX0* aht = nullptr; static U8G2* oled = nullptr;
static bool sensorReady = false;

static bool relayOn = false, publishDurumPending = true;
static unsigned long relayOnSince = 0, lastWifiTry = 0, lastMqttTry = 0, lastSensor = 0, lastInfo = 0, lastLed = 0, lastDraw = 0;
static float lastT = NAN, lastH = NAN;
static AoBtn gBtn; static bool btnHold = false; static int pLedA = -1, pLedK = -1;
static int lastSwitch = -1, swStable = -1; static unsigned long swChangedAt = 0;

static bool goodPin(int p) { return p >= 0 && p <= 16 && !(p >= 6 && p <= 11); }
static bool goodInPin(int p) { return goodPin(p) && p != 16; }

// ---------------------------------------------------------------- role
static void setRelay(bool on) {
  if (pRelay < 0) return;
  digitalWrite(pRelay, (on ^ relayLow) ? HIGH : LOW);
  if (on && !relayOn) relayOnSince = millis();
  relayOn = on;
  publishDurumPending = true;
}
static void relaySafe() { setRelay(false); }

static void onMessage(char* topic, byte* payload, unsigned int len) {
  char buf[280];
  if (len == 0 || len >= sizeof(buf)) return;
  memcpy(buf, payload, len); buf[len] = 0;
  if (strcmp(topic, tDkom) == 0) { strncpy(donPending, buf, sizeof(donPending) - 1); donPending[sizeof(donPending) - 1] = 0; donPendingSet = true; return; }
  if (strcmp(topic, tFw) == 0) { strcpy(fwPending, buf); fwPendingSet = true; return; }
  if (pRelay < 0) return;
  String msg = buf; msg.trim(); msg.toUpperCase();
  if (msg == "ON" || msg == "1") setRelay(true);
  else if (msg == "OFF" || msg == "0") setRelay(false);
  else if (msg == "TOGGLE") setRelay(!relayOn);
}

static void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected() || !aoReady()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
  if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass, tOnline, 0, true, "offline")) {   // client id = cihaz kodu (yetki icin sart)
    mqtt.publish(tOnline, "online", true);
    if (pRelay >= 0) mqtt.subscribe(tKomut);
    mqtt.subscribe(tFw);
    mqtt.subscribe(tDkom);
    aoCfgPublish(mqtt, tDon);
    publishDurumPending = true;
    lastSensor = 0;
  }
}

// ---------------------------------------------------------------- sensor
static void sensorBegin() {
  switch (sensorKind) {
    case S_DS: if (goodPin(pData)) { ow = new OneWire(pData); ds = new DallasTemperature(ow); ds->begin(); ds->setResolution(12); sensorReady = true; } break;
    case S_DHT11: case S_DHT22: if (goodPin(pData)) { dht = new DHT(pData, sensorKind == S_DHT11 ? DHT11 : DHT22); dht->begin(); sensorReady = true; } break;
    case S_AHT: Wire.begin(pSda, pScl); aht = new Adafruit_AHTX0(); sensorReady = aht->begin(); break;
    case S_SHT: Wire.begin(pSda, pScl); sensorReady = true; break;
    default: break;
  }
}

static bool readSht(float& t, float& h) {
  Wire.beginTransmission(0x44); Wire.write(0x24); Wire.write(0x00);
  if (Wire.endTransmission() != 0) return false;
  delay(16);
  if (Wire.requestFrom(0x44, 6) != 6) return false;
  uint8_t b[6]; for (int i = 0; i < 6; i++) b[i] = Wire.read();
  uint16_t rt = (b[0] << 8) | b[1], rh = (b[3] << 8) | b[4];
  t = -45.0f + 175.0f * rt / 65535.0f; h = 100.0f * rh / 65535.0f;
  return true;
}

static bool readSensor(float& t, float& h) {
  h = NAN;
  if (!sensorReady) return false;
  switch (sensorKind) {
    case S_DS: { ds->requestTemperatures(); float v = ds->getTempCByIndex(0); if (v <= -55.0f || v >= 125.0f || v == 85.0f) return false; t = v + tempOffset; return true; }
    case S_DHT11: case S_DHT22: { float tv = dht->readTemperature(), hv = dht->readHumidity(); if (isnan(tv)) return false; t = tv + tempOffset; if (!isnan(hv)) h = hv; return true; }
    case S_AHT: { sensors_event_t hum, temp; if (!aht->getEvent(&hum, &temp) || isnan(temp.temperature)) return false; t = temp.temperature + tempOffset; h = hum.relative_humidity; return true; }
    case S_SHT: { float tv, hv; if (!readSht(tv, hv)) return false; t = tv + tempOffset; h = hv; return true; }
    default: return false;
  }
}

static void sensorLoop() {
  if (sensorKind == S_NONE) return;
  unsigned long now = millis();
  if (lastSensor != 0 && now - lastSensor < periodMs) return;
  lastSensor = now ? now : 1;
  float t, h;
  if (!readSensor(t, h)) { lastT = NAN; lastH = NAN; return; }
  lastT = t; lastH = h;
  if (!mqtt.connected()) return;
  char buf[64];
  if (!isnan(h)) snprintf(buf, sizeof(buf), "{\"t\":%.2f,\"h\":%.1f}", t, h); else snprintf(buf, sizeof(buf), "{\"t\":%.2f}", t);
  mqtt.publish(tOlcum, buf);
}

// ---------------------------------------------------------------- girisler / cikislar
static void buttonLoop() {
  int ev = aoBtnPoll(gBtn);
  if (!ev) return;
  if (ev == 4) { if (btnHold) setRelay(false); aoPortalStart(true); return; }   // uzun basis: kurulum agi
  if (ev == 1) setRelay(!relayOn);                                                // vur: her basista degistir
  else if (ev == 2) setRelay(true);                                               // tut: basili tutarken acik
  else if (ev == 3) setRelay(false);
}

static void switchLoop() {
  if (pSw < 0) return;
  int v = digitalRead(pSw);
  unsigned long now = millis();
  if (v != swStable) {
    if (swChangedAt == 0) swChangedAt = now;
    if (now - swChangedAt > 60) { if (lastSwitch != -1) setRelay(!relayOn); lastSwitch = v; swStable = v; swChangedAt = 0; }
  } else swChangedAt = 0;
}

static void ledLoop() {
  if (pLed < 0 && pLed2 < 0) return;
  unsigned long now = millis();
  if (now - lastLed < 100) return;
  lastLed = now;
  aoLedLoop(WiFi.status() == WL_CONNECTED, mqtt.connected(), relayOn);   // bagliyken LED role durumunu gosterir
}

// ---------------------------------------------------------------- ekran
static void displayLoop() {
  if (!oled) return;
  unsigned long now = millis();
  if (now - lastDraw < 500) return;
  lastDraw = now;
  char b[32];
  oled->clearBuffer();
  oled->setFont(u8g2_font_6x10_tf);
  if (aoPortalOn()) {
    oled->drawStr(0, 10, "KURULUM MODU");
    oled->drawStr(0, 24, "Telefon Wi-Fi:"); oled->drawStr(0, 36, aoApNameStr());
    oled->drawStr(0, 48, "sifre: " AO_AP_PASS); oled->drawStr(0, 60, "tarayici: 192.168.4.1");
    oled->sendBuffer(); return;
  }
  snprintf(b, sizeof(b), "%s", cfg.devId); oled->drawStr(0, 9, b);
  const char* net = !aoConfigured() ? "KURULUM" : !aoReady() ? "ESLESME" : (mqtt.connected() ? "ONLINE" : (WiFi.status() == WL_CONNECTED ? "SUNUCU YOK" : "WIFI YOK"));
  oled->drawStr(128 - oled->getStrWidth(net), 9, net);
  if (!isnan(lastT)) {
    snprintf(b, sizeof(b), "%.1f", lastT);
    oled->setFont(u8g2_font_logisoso28_tn); oled->drawStr(4, 46, b);
    int w = oled->getStrWidth(b);
    oled->setFont(u8g2_font_6x10_tf); oled->drawGlyph(4 + w + 4, 22, 0xb0); oled->drawStr(4 + w + 11, 22, "C");
  } else if (sensorKind != S_NONE) { oled->setFont(u8g2_font_helvB12_tr); oled->drawStr(4, 38, "SENSOR YOK"); }
  else if (pRelay >= 0) { oled->setFont(u8g2_font_logisoso28_tr); oled->drawStr(4, 46, relayOn ? "ACIK" : "KAPALI"); }
  oled->drawHLine(0, 51, 128);
  oled->setFont(u8g2_font_6x10_tf);
  if (!isnan(lastH)) { snprintf(b, sizeof(b), "Nem %%%.0f", lastH); oled->drawStr(0, 63, b); }
  if (pRelay >= 0) { const char* r = relayOn ? "ROLE:ACIK" : "ROLE:KAPALI"; oled->drawStr(128 - oled->getStrWidth(r), 63, r); }
  oled->sendBuffer();
}

// ---------------------------------------------------------------- kurulum
static void applyHardware() {
  pRelay = aoOptInt("rol_pin", -1); relayLow = aoOptIs("rol_low", "evet"); relayBootOn = aoOptIs("rol_acilis", "acik");
  autoOffMs = (unsigned long)max(0, aoOptInt("oto_kapat", 0)) * 1000UL;
  pBtn = aoOptInt("dugme_pin", -1); pSw = aoOptInt("anahtar_pin", -1); btnHold = aoOptIs("dugme_mod", "tut");
  pLedA = aoOptInt("led_ac", -1); pLedK = aoOptInt("led_kp", -1);
  pLed = aoOptInt("led_pin", -1); pLed2 = aoOptInt("led2_pin", -1); ledLow = aoOptIs("led_low", "evet");
  pData = aoOptInt("sensor_pin", 0); pSda = aoOptInt("sda", 4); pScl = aoOptInt("scl", 5);
  periodMs = (unsigned long)constrain(aoOptInt("periyot", 30), 5, 3600) * 1000UL;
  tempOffset = aoOptFloat("ofset", 0);
  if (!goodPin(pRelay)) pRelay = -1;
  if (!goodInPin(pBtn)) pBtn = -1;
  if (!goodInPin(pSw)) pSw = -1;
  if (!goodPin(pLed)) pLed = -1;
  if (!goodPin(pLed2) || pLed2 == pRelay || pLed2 == pBtn || pLed2 == pSw || pLed2 == pData || pLed2 == pSda || pLed2 == pScl) pLed2 = -1;   // baska is icin kullanilan pin LED olmaz
  { auto bad = [&](int x) { return !goodPin(x) || x == pRelay || x == pBtn || x == pSw || x == pData || x == pSda || x == pScl || x == pLed || x == pLed2; };
    if (bad(pLedA)) pLedA = -1;
    if (bad(pLedK)) pLedK = -1; }
  if (!goodPin(pSda)) pSda = 4;
  if (!goodPin(pScl)) pScl = 5;
  const char* s = aoOpt("sensor");
  sensorKind = !strcmp(s, "ds18b20") ? S_DS : !strcmp(s, "dht11") ? S_DHT11 : !strcmp(s, "dht22") ? S_DHT22 : !strcmp(s, "aht10") ? S_AHT : !strcmp(s, "sht3x") ? S_SHT : S_NONE;
  dispKind = aoOptIs("ekran", "ssd1306") ? 1 : aoOptIs("ekran", "sh1106") ? 2 : 0;
}

void setup() {
  Serial.begin(115200);
  aoOptsInit(OPTS, sizeof(OPTS) / sizeof(OPTS[0]), PRESETS, sizeof(PRESETS) / sizeof(PRESETS[0]));
  aoBegin();
  applyHardware();
  Serial.printf("\nCihaz v%s kod=%s sunucu=%s:%d kurulum=%s\n", AO_FW_VERSION, cfg.devId, cfg.host, cfg.port, aoConfigured() ? "tamam" : "YOK");   // TX/RX pin kullaniliyorsa seri cikti zararsiz

  snprintf(tKomut, sizeof(tKomut), "%s/cihaz/%s/komut", cfg.ev, cfg.devId);
  snprintf(tDurum, sizeof(tDurum), "%s/cihaz/%s/durum", cfg.ev, cfg.devId);
  snprintf(tOlcum, sizeof(tOlcum), "%s/cihaz/%s/olcum", cfg.ev, cfg.devId);
  snprintf(tOnline, sizeof(tOnline), "%s/cihaz/%s/online", cfg.ev, cfg.devId);
  snprintf(tBilgi, sizeof(tBilgi), "%s/cihaz/%s/bilgi", cfg.ev, cfg.devId);
  snprintf(tFw, sizeof(tFw), "%s/cihaz/%s/fw", cfg.ev, cfg.devId);
  snprintf(tFwDurum, sizeof(tFwDurum), "%s/cihaz/%s/fwdurum", cfg.ev, cfg.devId);
  snprintf(tDon, sizeof(tDon), "%s/cihaz/%s/donanim", cfg.ev, cfg.devId);
  snprintf(tDkom, sizeof(tDkom), "%s/cihaz/%s/donanimkomut", cfg.ev, cfg.devId);
  snprintf(tDdur, sizeof(tDdur), "%s/cihaz/%s/donanimdurum", cfg.ev, cfg.devId);

  if (pRelay >= 0) { digitalWrite(pRelay, (relayBootOn ^ relayLow) ? HIGH : LOW); pinMode(pRelay, OUTPUT); setRelay(relayBootOn); }
  aoBtnInit(gBtn, pBtn, btnHold);
  aoRlBegin(pLedA, pLedK, aoOptIs("led_sev", "dusuk"));
  if (pSw >= 0) pinMode(pSw, INPUT_PULLUP);
  aoLedSet(pLed, ledLow, pLed2);
  sensorBegin();
  if (dispKind) {
    Wire.begin(pSda, pScl);
    oled = dispKind == 2 ? (U8G2*)new U8G2_SH1106_128X64_NONAME_F_HW_I2C(U8G2_R0, U8X8_PIN_NONE)
                       : (U8G2*)new U8G2_SSD1306_128X64_NONAME_F_HW_I2C(U8G2_R0, U8X8_PIN_NONE);
    oled->begin();
  }
#if USE_TLS
  net.setInsecure();   // yalnizca test icin
  net.setBufferSizes(512, 512);
#endif
  mqtt.setServer(cfg.host, cfg.port);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(768);
  mqtt.setKeepAlive(30);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED && aoConfigured() && (lastWifiTry == 0 || millis() - lastWifiTry >= 10000UL)) { lastWifiTry = millis(); aoWifiBegin(); }
  aoLoop(WiFi.status() == WL_CONNECTED);
  connectMqtt();
  if (mqtt.connected()) mqtt.loop();
  if (donPendingSet) {
    donPendingSet = false;
    if (mqtt.connected() && aoCfgCommand(mqtt, tDdur, tDkom, donPending) == 1) { relaySafe(); aoRestartAt = millis() + 600UL; }
  }
  if (fwPendingSet) {
    fwPendingSet = false;
    if (mqtt.connected()) aoFwCommand(mqtt, tFwDurum, fwPending, relaySafe);
  }
  buttonLoop(); switchLoop(); ledLoop();
  aoRlShow(pRelay >= 0 ? (relayOn ? 1 : 0) : -1);
  if (autoOffMs && relayOn && millis() - relayOnSince >= autoOffMs) setRelay(false);
  if (publishDurumPending && pRelay >= 0 && mqtt.connected()) { mqtt.publish(tDurum, relayOn ? "ON" : "OFF", true); publishDurumPending = false; }
  sensorLoop();
  displayLoop();
  unsigned long now = millis();
  if (mqtt.connected() && now - lastInfo >= 60000UL) {
    lastInfo = now;
    char buf[100];
    snprintf(buf, sizeof(buf), "{\"rssi\":%d,\"uptime\":%lu,\"fw\":\"%s\",\"fwk\":\"%s\"}", WiFi.RSSI(), now / 1000UL, AO_FW_VERSION, ESP.getFlashChipRealSize() > 1048576UL ? "genel_12" : "genel");
    mqtt.publish(tBilgi, buf);
  }
}
