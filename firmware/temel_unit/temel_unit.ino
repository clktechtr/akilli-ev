/*
  TEMEL YAZILIM  |  her ESP8266 icin tek seferlik yazilir, gerisi panelden yapilir
  ESP-01 / ESP-01S / ESP-12 / NodeMCU / Sonoff (ESP8266 / ESP8285)

  1) Yukleyici ile (USB) bir kez yaz.
  2) Telefonla "AkilliEv-TEMEL-xxxx" agina baglan, sadece Wi-Fi adini ve sifresini yaz.
  3) Cihaz kendini panele tanitir. Panelde Cihazlar > Yeni cihazlar bolumunden NE OLARAK kullanilacagini sec
     (oda unitesi, kombi, priz / role, sensor...), sensor ve ekran varyasyonunu sec, onayla.
  4) Sunucu o isin yazilimini ve ayarlarini cihaza kablosuz yukler. Cihazi bir daha USB'ye takmazsin.

  Bu yazilim sadece: Wi-Fi, sunucuyu bulma (eslestirme), panele bilgi verme ve kablosuz yukleme yapar.
  Rolu ne olursa olsun kablosuz guncelleme ve ayar degistirme ayni sekilde calisir.

  MQTT konulari (ev1 = ev kodu, kod = cihaz kodu): ev1/cihaz/kod/{donanim,kur,fw,fwdurum,kurdurum,online}
*/
#define AO_FW_VERSION   "1.2.0"
#define AO_TYPE         "temel"
#define AO_DEFAULT_ID   "yeni"
#define AO_DEFAULT_USER "cihaz"
#define AO_NO_ARDUINO_OTA
#define AO_RAPID_BOOT
#ifndef USE_TLS
#define USE_TLS         false
#endif

#include "akilli_ortak.h"

#if USE_TLS
  WiFiClientSecure net;
#else
  WiFiClient net;
#endif
PubSubClient mqtt(net);

static char tDonanim[72], tKur[72], tKurDurum[72], tOnline[72], tFw[72], tFwDurum[72];
static char kurMsg[700]; static bool kurPending = false;
static char fwPending[200]; static bool fwPendingSet = false;
static unsigned long lastWifiTry = 0, lastMqttTry = 0, lastPub = 0;
static bool announced = false;

static void onMessage(char* topic, byte* payload, unsigned int len) {
  if (len == 0 || len >= sizeof(kurMsg)) return;
  if (strcmp(topic, tKur) == 0) { memcpy(kurMsg, payload, len); kurMsg[len] = 0; kurPending = true; }
  else if (strcmp(topic, tFw) == 0 && len < sizeof(fwPending)) { memcpy(fwPending, payload, len); fwPending[len] = 0; fwPendingSet = true; }
}

static void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected() || !aoReady()) return;
  unsigned long now = millis();
  if (lastMqttTry != 0 && now - lastMqttTry < 5000UL) return;
  lastMqttTry = now;
  if (mqtt.connect(cfg.devId, cfg.user, cfg.mpass, tOnline, 0, true, "offline")) {
    mqtt.publish(tOnline, "online", true);
    mqtt.subscribe(tKur);
    mqtt.subscribe(tFw);
    announced = false;
  }
}

// Panelden "su rol olarak kullan" komutu:
//   {"id":"oda1","user":"oda","pass":"...","kv":"ekran=sh1106;...","url":"http://sunucu/fw/oda_unit.bin","ver":"2.3.0"}
// Once ayarlar yazilir (eskisinin yedegi alinir), sonra yazilim indirilir. Indirme basarisizsa eski ayar geri gelir.
static void handleKur() {
  kurPending = false;
  static char id[24], us[24], pw[48], kv[420], url[160], ver[20];
  bool ok = aoJsonStr(kurMsg, "id", id, sizeof(id)) && aoJsonStr(kurMsg, "user", us, sizeof(us)) && aoJsonStr(kurMsg, "pass", pw, sizeof(pw))
         && aoJsonStr(kurMsg, "url", url, sizeof(url)) && aoJsonStr(kurMsg, "ver", ver, sizeof(ver));
  aoJsonStr(kurMsg, "kv", kv, sizeof(kv));
  mqtt.publish(tKur, "", true);                                         // saklanan komutu sil
  if (!ok || !id[0] || !us[0] || !pw[0]) { mqtt.publish(tKurDurum, "hata: eksik komut"); return; }
  for (const char* c = id; *c; c++) if (!(isalnum((unsigned char)*c) || *c == '-' || *c == '_')) { mqtt.publish(tKurDurum, "hata: gecersiz kod"); return; }
  mqtt.publish(tKurDurum, "ayarlar yaziliyor");
  AoConfig old = cfg;
  LittleFS.remove("/baglanti.bak");
  LittleFS.rename("/baglanti.txt", "/baglanti.bak");
  aoCopy(cfg.devId, sizeof(cfg.devId), id);
  aoCopy(cfg.user, sizeof(cfg.user), us);
  aoCopy(cfg.mpass, sizeof(cfg.mpass), pw);
  bool saved = aoSave();
  if (saved) {
    File f = LittleFS.open(AO_OPT_FILE, "w");
    if (f) { for (const char* p = kv; *p; p++) f.print(*p == ';' ? '\n' : *p); f.print('\n'); f.close(); } else saved = false;
  }
  if (!saved) { cfg = old; aoSave(); LittleFS.remove("/baglanti.bak"); mqtt.publish(tKurDurum, "hata: kaydedilemedi"); return; }
  char fw[260];
  snprintf(fw, sizeof(fw), "{\"url\":\"%s\",\"ver\":\"%s\",\"force\":1}", url, ver);
  mqtt.publish(tKurDurum, "yazilim indiriliyor");
  mqtt.loop(); delay(100);
  int r = aoFwCommand(mqtt, tKurDurum, fw, nullptr);                    // basarida yeniden baslar
  // buraya gelindiyse indirme basarisiz: eski ayara don
  cfg = old; aoSave();
  LittleFS.remove(AO_OPT_FILE);
  LittleFS.remove("/baglanti.bak");
  (void)r;
  mqtt.publish(tKurDurum, "hata: yazilim indirilemedi, ayar geri alindi");
}

void setup() {
  Serial.begin(115200);
  aoBegin();
  if (ESP.getFlashChipRealSize() > 1048576UL) aoLedSet(16, true, 2);   // ESP-12 kart LED'i (GPIO16 NodeMCU, GPIO2 cıplak modul / Wemos)
  if (LittleFS.exists("/baglanti.bak")) {                               // yarim kalmis kurulum: eski ayari geri getir
    LittleFS.remove("/baglanti.txt"); LittleFS.rename("/baglanti.bak", "/baglanti.txt");
    LittleFS.remove(AO_OPT_FILE);
    delay(100); ESP.restart();
  }
  if (!strcmp(cfg.devId, "yeni")) {                                     // her cihaza ayri gecici kod
    snprintf(cfg.devId, sizeof(cfg.devId), "yeni-%04x", (unsigned)(ESP.getChipId() & 0xFFFF));
    aoSave();
  }
  snprintf(tDonanim, sizeof(tDonanim), "%s/cihaz/%s/donanim", cfg.ev, cfg.devId);
  snprintf(tKur, sizeof(tKur), "%s/cihaz/%s/kur", cfg.ev, cfg.devId);
  snprintf(tKurDurum, sizeof(tKurDurum), "%s/cihaz/%s/kurdurum", cfg.ev, cfg.devId);
  snprintf(tOnline, sizeof(tOnline), "%s/cihaz/%s/online", cfg.ev, cfg.devId);
  snprintf(tFw, sizeof(tFw), "%s/cihaz/%s/fw", cfg.ev, cfg.devId);
  snprintf(tFwDurum, sizeof(tFwDurum), "%s/cihaz/%s/fwdurum", cfg.ev, cfg.devId);
  mqtt.setServer(cfg.host, cfg.port);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(768);
  mqtt.setKeepAlive(30);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED && aoConfigured() && (lastWifiTry == 0 || millis() - lastWifiTry >= 10000UL)) { lastWifiTry = millis(); aoWifiBegin(); }
  aoLoop(WiFi.status() == WL_CONNECTED);
  connectMqtt();
  aoLedLoop(WiFi.status() == WL_CONNECTED, mqtt.connected());
  if (mqtt.connected()) mqtt.loop();
  if (mqtt.connected() && (!announced || millis() - lastPub > 60000UL)) {
    lastPub = millis(); announced = true;
    char b[220];
    snprintf(b, sizeof(b), "{\"tur\":\"temel\",\"fw\":\"%s\",\"yonga\":\"ESP8266\",\"flash\":%lu,\"rssi\":%d,\"id\":\"%s\"}",
             AO_FW_VERSION, (unsigned long)ESP.getFlashChipRealSize(), WiFi.RSSI(), cfg.devId);
    mqtt.publish(tDonanim, b, true);
  }
  if (kurPending && mqtt.connected()) handleKur();
  if (fwPendingSet) { fwPendingSet = false; if (mqtt.connected()) aoFwCommand(mqtt, tFwDurum, fwPending, nullptr); }
}
