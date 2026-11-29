/*
  GENEL CIHAZ UNITESI: role / priz, sensor veya ikisi birden.
  ESP-01, ESP-01S, ESP-12 ve diger ESP8266 kartlarinda calisir. Ayarlar dosyanin basindadir.

  Panelde "Cihazlar > Cihaz ekle > Kendi yaptigim" ile cihaz eklediginde verilen
  "Cihaz kodu"nu asagidaki DEVICE_SLUG alanina yaz. Baska bir sey gerekmez.

  Kutuphaneler (sadece sectigin sensor icin gerekenleri kur):
    PubSubClient                     (her zaman)
    OneWire + DallasTemperature      (DS18B20 icin)
    DHT sensor library (Adafruit)    (DHT11 / DHT22 icin, Adafruit Unified Sensor ile)
    Adafruit AHTX0                   (AHT10 icin, BusIO ile)

  Kart: Generic ESP8266 Module.  ESP-01 icin Flash Size 1MB.

  SONOFF (ESP8266/ESP8285) urunleri: BOARD ayarini sec, pinler otomatik ayarlanir:
    BOARD_SONOFF_BASIC : Sonoff Basic R2/R3 (role GPIO12, buton GPIO0, LED GPIO13)
    BOARD_SONOFF_TH    : Sonoff TH10/TH16 (ayni + sensor GPIO14: DS18B20 veya DHT22/AM2301)
    BOARD_SONOFF_MINI  : Sonoff Mini / Mini R2 (role GPIO12, buton GPIO0, harici anahtar GPIO4, LED GPIO13)
  Sonoff kart ayari: "Generic ESP8285 Module", Flash 1MB (FS:none), Flash Mode DOUT.

  ESP-01 PIN NOTLARI (sadece GPIO0 ve GPIO2 serbest):
    - GPIO0 ve GPIO2 acilista YUKSEK olmali. Role kartin "low-trigger" (dusuk seviyede cekenli) olmali.
    - Ornek: Role GPIO2, DS18B20/DHT veri pini GPIO0 (veri hatti 3,3V'a 4,7k direncle cekili).
    - AHT10 (I2C) iki pin ister: role ile birlikte ESP-01'e sigmaz, ESP-12 veya ESP-01S + TX/RX kullan.
    - TX/RX pinlerini (GPIO1/GPIO3) kullanirsan SERIAL_DEBUG'i false yap.
    - GPIO0 yazilim yuklerken GND'ye cekilir. Buton bagliysa yukleme sirasinda basili tut.

  MQTT konulari (ev1 = EV_ID, kod = DEVICE_SLUG):
    ev1/cihaz/kod/komut   <- "ON" / "OFF" / "TOGGLE"
    ev1/cihaz/kod/durum   -> "ON" / "OFF"  (retained)
    ev1/cihaz/kod/olcum   -> {"t":23.4,"h":45.1}  (SENSOR_PERIOD_SEC'de bir)
    ev1/cihaz/kod/online  -> "online" / "offline" (LWT)
    ev1/cihaz/kod/bilgi   -> {"rssi":..,"uptime":..} (60 sn'de bir)

  ONEMLI: MQTT istemci kimligi (client id) cihaz koduyla ayni olmak zorunda (sunucu bunu yetki icin
  kullanir). Kod bunu zaten yapar.
*/

#include <ESP8266WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>

#define SENSOR_NONE    0
#define SENSOR_DS18B20 1
#define SENSOR_DHT11   2
#define SENSOR_DHT22   3
#define SENSOR_AHT10   4

#define BOARD_CUSTOM       0
#define BOARD_SONOFF_BASIC 1
#define BOARD_SONOFF_TH    2
#define BOARD_SONOFF_MINI  3

// ================== AYARLAR (BURAYI DEGISTIR) ==================
#define WIFI_SSID        "WIFI_ADI"
#define WIFI_PASS        "WIFI_SIFRE"

#define MQTT_HOST        "evim.duckdns.org"   // yerel testte bilgisayarinin IP'si
#define USE_TLS          false                // sunucuda TLS kurunca true yap
#define TLS_VERIFY       false                // true: sunucu sertifikasi dogrulanir (ca_isrg.h ayni klasorde, saat NTP'den alinir)
#define OTA_ENABLED      true                 // kablosuz guncelleme: Arduino IDE > Arac > Port > "ag cihazlari"
#define OTA_PASS         "degistir_ota_sifre" // kablosuz guncelleme parolasi, MUTLAKA degistir
#define MQTT_PORT        1883                 // TLS: 8883
#define MQTT_USER        "cihaz"              // tum kendi cihazlarin ortak kullanicisi
#define MQTT_PASS        "cihaz_sifre"        // device-credentials.txt icindeki "cihaz" parolasi
#define EV_ID            "ev1"
#define DEVICE_SLUG      "priz1"              // panelde cihaza verilen "Cihaz kodu"

// ---- Kart: BOARD_CUSTOM ise asagidaki pinleri sen ayarlarsin; Sonoff seciliyse pinler otomatiktir ----
#define BOARD            BOARD_CUSTOM         // BOARD_SONOFF_BASIC / BOARD_SONOFF_TH / BOARD_SONOFF_MINI

// ---- Role / priz (yoksa -1 yaz) ----
#define RELAY_PIN        2
#define RELAY_ACTIVE_LOW true                 // low-trigger role: true, high-trigger: false
#define RELAY_BOOT_STATE false                // acilista role durumu (false = kapali, guvenli)
#define AUTO_OFF_SEC     0                    // >0 ise role bu kadar saniye sonra kendiliginden kapanir (pompa vb. icin guvenlik)

// ---- Yerel buton (yoksa -1): basinca role degisir, diger ucu GND'ye ----
#define BUTTON_PIN       -1
#define SWITCH_PIN       -1                   // harici duvar anahtari (konum degisince role degisir), diger ucu GND'ye
#define STATUS_LED_PIN   -1                   // durum LED'i (yoksa -1)
#define STATUS_LED_ACTIVE_LOW true

// ---- Sensor ----
#define SENSOR_TYPE      SENSOR_NONE          // SENSOR_DS18B20 / SENSOR_DHT11 / SENSOR_DHT22 / SENSOR_AHT10
#define SENSOR_PIN       0                    // DS18B20 / DHT veri pini
#define I2C_SDA          0                    // sadece AHT10
#define I2C_SCL          2                    // sadece AHT10
#define SENSOR_PERIOD_SEC 30
#define TEMP_OFFSET      0.0f                 // basit kalibrasyon (derece)

#define SERIAL_DEBUG     true
// ===============================================================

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
    ArduinoOTA.setHostname(DEVICE_SLUG);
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

// ---- Sonoff kart profilleri (BOARD secilince yukaridaki pinleri ezer) ----
#if BOARD != BOARD_CUSTOM
  #undef RELAY_PIN
  #undef RELAY_ACTIVE_LOW
  #undef RELAY_BOOT_STATE
  #undef BUTTON_PIN
  #undef STATUS_LED_PIN
  #undef STATUS_LED_ACTIVE_LOW
  #define RELAY_PIN        12
  #define RELAY_ACTIVE_LOW false
  #define RELAY_BOOT_STATE false
  #define BUTTON_PIN       0
  #define STATUS_LED_PIN   13
  #define STATUS_LED_ACTIVE_LOW true
  #if BOARD == BOARD_SONOFF_MINI
    #undef SWITCH_PIN
    #define SWITCH_PIN     4
  #endif
  #if BOARD == BOARD_SONOFF_TH
    #undef SENSOR_PIN
    #define SENSOR_PIN     14
  #endif
  #if (BOARD == BOARD_SONOFF_BASIC || BOARD == BOARD_SONOFF_MINI) && SENSOR_TYPE != SENSOR_NONE
    #error "Bu Sonoff modelinde sensor yok: SENSOR_TYPE SENSOR_NONE olmali (TH icin BOARD_SONOFF_TH sec)"
  #endif
#endif

#if SENSOR_TYPE == SENSOR_DS18B20
  #include <OneWire.h>
  #include <DallasTemperature.h>
  OneWire oneWire(SENSOR_PIN);
  DallasTemperature ds(&oneWire);
#elif SENSOR_TYPE == SENSOR_DHT11 || SENSOR_TYPE == SENSOR_DHT22
  #include <DHT.h>
  #if SENSOR_TYPE == SENSOR_DHT11
    DHT dht(SENSOR_PIN, DHT11);
  #else
    DHT dht(SENSOR_PIN, DHT22);
  #endif
#elif SENSOR_TYPE == SENSOR_AHT10
  #include <Wire.h>
  #include <Adafruit_AHTX0.h>
  Adafruit_AHTX0 aht;
#endif

#if SERIAL_DEBUG
  #define LOG(x) Serial.println(x)
#else
  #define LOG(x)
#endif

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

char tKomut[72], tDurum[72], tOlcum[72], tOnline[72], tBilgi[72];

bool relayOn = false;
unsigned long relayOnSince = 0;
bool publishDurumPending = true;

unsigned long lastWifiTry = 0, lastMqttTry = 0, lastSensor = 0, lastInfo = 0;
bool btnDown = false;
unsigned long btnSince = 0;
int lastSwitch = -1;
unsigned long lastLed = 0;

// ---------------------------------------------------------------- role
void setRelay(bool on) {
  if (RELAY_PIN < 0) return;
  digitalWrite(RELAY_PIN, (on ^ RELAY_ACTIVE_LOW) ? HIGH : LOW);
  if (on && !relayOn) relayOnSince = millis();
  relayOn = on;
  publishDurumPending = true;
}

void publishDurum() {
  if (RELAY_PIN < 0 || !mqtt.connected() || !publishDurumPending) return;
  mqtt.publish(tDurum, relayOn ? "ON" : "OFF", true);
  publishDurumPending = false;
}

// ---------------------------------------------------------------- MQTT
void onMessage(char* topic, byte* payload, unsigned int len) {
  if (RELAY_PIN < 0) return;
  String msg;
  for (unsigned int i = 0; i < len && i < 16; i++) msg += (char)payload[i];
  msg.trim();
  msg.toUpperCase();
  if (msg == "ON" || msg == "1") setRelay(true);
  else if (msg == "OFF" || msg == "0") setRelay(false);
  else if (msg == "TOGGLE") setRelay(!relayOn);
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  unsigned long now = millis();
  if (lastWifiTry != 0 && now - lastWifiTry < 10000UL) return;
  lastWifiTry = now;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
#if USE_TLS && TLS_VERIFY
  if (!tlsPrepare()) return;
#endif
  // client id = cihaz kodu (sunucu yetkisi icin sart)
  if (mqtt.connect(DEVICE_SLUG, MQTT_USER, MQTT_PASS, tOnline, 0, true, "offline")) {
    mqtt.publish(tOnline, "online", true);
    if (RELAY_PIN >= 0) mqtt.subscribe(tKomut);
    publishDurumPending = true;
    lastSensor = 0;   // baglanir baglanmaz bir olcum gonder
    LOG(F("MQTT baglandi"));
  }
}

// ---------------------------------------------------------------- sensor
bool readSensor(float& t, float& h) {
  h = NAN;
#if SENSOR_TYPE == SENSOR_DS18B20
  ds.requestTemperatures();            // ~750 ms bekler
  float v = ds.getTempCByIndex(0);
  if (v <= -55.0f || v >= 125.0f || v == 85.0f) return false;
  t = v + TEMP_OFFSET;
  return true;
#elif SENSOR_TYPE == SENSOR_DHT11 || SENSOR_TYPE == SENSOR_DHT22
  float tv = dht.readTemperature();
  float hv = dht.readHumidity();
  if (isnan(tv)) return false;
  t = tv + TEMP_OFFSET;
  if (!isnan(hv)) h = hv;
  return true;
#elif SENSOR_TYPE == SENSOR_AHT10
  sensors_event_t hum, temp;
  if (!aht.getEvent(&hum, &temp)) return false;
  if (isnan(temp.temperature)) return false;
  t = temp.temperature + TEMP_OFFSET;
  h = hum.relative_humidity;
  return true;
#else
  return false;
#endif
}

void sensorLoop() {
  if (SENSOR_TYPE == SENSOR_NONE || !mqtt.connected()) return;
  unsigned long now = millis();
  if (lastSensor != 0 && now - lastSensor < SENSOR_PERIOD_SEC * 1000UL) return;
  lastSensor = now == 0 ? 1 : now;
  float t, h;
  if (!readSensor(t, h)) { LOG(F("Sensor okunamadi")); return; }
  char buf[64];
  if (!isnan(h)) snprintf(buf, sizeof(buf), "{\"t\":%.2f,\"h\":%.1f}", t, h);
  else snprintf(buf, sizeof(buf), "{\"t\":%.2f}", t);
  mqtt.publish(tOlcum, buf);
}

// ---------------------------------------------------------------- buton
void buttonLoop() {
  if (BUTTON_PIN < 0) return;
  bool pressed = (digitalRead(BUTTON_PIN) == LOW);
  unsigned long now = millis();
  if (pressed && !btnDown && now - btnSince > 50) {
    btnDown = true; btnSince = now;
    setRelay(!relayOn);
  } else if (!pressed && btnDown) {
    btnDown = false; btnSince = now;
  }
}

// harici anahtar: konum her degistiginde role de degisir (klasik duvar anahtari davranisi)
void switchLoop() {
  if (SWITCH_PIN < 0) return;
  int v = digitalRead(SWITCH_PIN);
  static unsigned long changedAt = 0;
  static int stable = -1;
  unsigned long now = millis();
  if (v != stable) {
    if (changedAt == 0) changedAt = now;
    if (now - changedAt > 60) {            // 60 ms titresim engeli
      if (lastSwitch != -1) setRelay(!relayOn);
      lastSwitch = v; stable = v; changedAt = 0;
    }
  } else changedAt = 0;
}

// LED: Wi-Fi/MQTT yokken hizli yanip soner, baglaninca role acikken yanar
void ledLoop() {
  if (STATUS_LED_PIN < 0) return;
  unsigned long now = millis();
  bool on;
  if (!mqtt.connected()) on = ((now / 250) % 2) == 0;
  else on = relayOn;
  if (now - lastLed < 100) return;
  lastLed = now;
  digitalWrite(STATUS_LED_PIN, (on ^ STATUS_LED_ACTIVE_LOW) ? HIGH : LOW);
}

// ---------------------------------------------------------------- setup / loop
void setup() {
#if SERIAL_DEBUG
  Serial.begin(115200);
  Serial.println();
#endif
  snprintf(tKomut,  sizeof(tKomut),  "%s/cihaz/%s/komut",  EV_ID, DEVICE_SLUG);
  snprintf(tDurum,  sizeof(tDurum),  "%s/cihaz/%s/durum",  EV_ID, DEVICE_SLUG);
  snprintf(tOlcum,  sizeof(tOlcum),  "%s/cihaz/%s/olcum",  EV_ID, DEVICE_SLUG);
  snprintf(tOnline, sizeof(tOnline), "%s/cihaz/%s/online", EV_ID, DEVICE_SLUG);
  snprintf(tBilgi,  sizeof(tBilgi),  "%s/cihaz/%s/bilgi",  EV_ID, DEVICE_SLUG);

  if (RELAY_PIN >= 0) {
    // once pini guvenli seviyeye al, sonra cikis yap (acilista tikirdamasin)
    digitalWrite(RELAY_PIN, (RELAY_BOOT_STATE ^ RELAY_ACTIVE_LOW) ? HIGH : LOW);
    pinMode(RELAY_PIN, OUTPUT);
    setRelay(RELAY_BOOT_STATE);
  }
  if (BUTTON_PIN >= 0) pinMode(BUTTON_PIN, INPUT_PULLUP);
  if (SWITCH_PIN >= 0) pinMode(SWITCH_PIN, INPUT_PULLUP);
  if (STATUS_LED_PIN >= 0) pinMode(STATUS_LED_PIN, OUTPUT);

#if SENSOR_TYPE == SENSOR_DS18B20
  ds.begin();
  ds.setResolution(12);
#elif SENSOR_TYPE == SENSOR_DHT11 || SENSOR_TYPE == SENSOR_DHT22
  dht.begin();
#elif SENSOR_TYPE == SENSOR_AHT10
  Wire.begin(I2C_SDA, I2C_SCL);
  if (!aht.begin()) LOG(F("AHT10 bulunamadi"));
#endif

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
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setKeepAlive(30);
}

void loop() {
  connectWifi();
  otaLoop();
  connectMqtt();
  if (mqtt.connected()) mqtt.loop();

  buttonLoop();
  switchLoop();
  ledLoop();

  if (AUTO_OFF_SEC > 0 && relayOn && millis() - relayOnSince >= AUTO_OFF_SEC * 1000UL) {
    setRelay(false);
  }

  publishDurum();
  sensorLoop();

  unsigned long now = millis();
  if (mqtt.connected() && now - lastInfo >= 60000UL) {
    lastInfo = now;
    char buf[64];
    snprintf(buf, sizeof(buf), "{\"rssi\":%d,\"uptime\":%lu}", WiFi.RSSI(), now / 1000UL);
    mqtt.publish(tBilgi, buf);
  }
}

// OTA basladiginda guvenli duruma gec
static void otaSafeState() {
  if (RELAY_PIN >= 0) setRelay(false);
}
