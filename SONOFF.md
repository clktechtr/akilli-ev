# Sonoff ve benzeri Çin ürünlerini ekleme

> Genel kurulum ve temel donanım bilgisi için önce `BASLANGIC.md` ve `DONANIM.md`'yi oku. Takılırsan `SORUN-GIDERME.md` bölüm 10'a bak.

Hazır Sonoff'un kendi yazılımı eWeLink bulutuna bağlanır. Bu sistemde kullanmak için cihazın yazılımını değiştirirsin, yoksa panelden kontrol edilemez. Bu işlem eWeLink uygulamasını ve garantiyi bırakmak demektir. **Geri dönüş yedeği yoktur.**

> **Güvenlik:** Yazılım yüklerken cihazı **şebekeden (220 V) tamamen çıkar**. Sadece USB-TTL'in 3,3 V pinini kullan. Şebekeye bağlı cihaza asla USB-TTL takma, bilgisayarın ve sen zarar görürsün.
> **Dürüstlük notu:** Bu bölümdeki firmware derlendi, sunucu ve panel sahte cihazlarla test edildi. Gerçek Sonoff üzerinde **denenmedi**. İlk denemeyi tek bir ucuz cihazla yap, sonucu bana yaz.

## Önce çipine bak

| Cihaz | Çip | Bizim firmware | Tasmota |
|---|---|---|---|
| Sonoff Basic R2 / R3 | ESP8266 / ESP8285 | Evet (`BOARD_SONOFF_BASIC`) | Evet (köprü ile) |
| Sonoff Mini / Mini R2 | ESP8285 | Evet (`BOARD_SONOFF_MINI`) | Evet (köprü ile) |
| Sonoff TH10 / TH16 (sıcaklık-nem sensörlü) | ESP8266 | Evet (`BOARD_SONOFF_TH`) | Evet (köprü ile) |
| Sonoff POW / POW R2 (güç ölçer) | ESP8266 | **Hayır** (güç ölçüm çipi desteklenmiyor) | Evet (köprü ile) |
| Sonoff 4CH / Dual | ESP8266 | Hayır (şimdilik tek röle) | Evet (köprü ile) |
| Yeni nesil ESP32 tabanlılar (örn. Mini R4) | ESP32 | Hayır | `tasmota32` ile, ayrı iş |
| Tuya / Smart Life markalı ucuz priz ve röleler | Çoğu Tuya özel çip | Hayır | Çip bilgisine bağlı |

Çip kapağı açıp bakarak veya modeli arayarak öğrenilir. Emin değilsen modeli bana yaz.

## Yol A (önerilen, ev sunucusu gerekmez): Bizim firmware'i Sonoff'a yükle

Bizim `cihaz_unit.ino` TLS ile doğrudan bulut sunucuya bağlanır. Evde ek cihaz gerekmez.

1. Panel → Cihazlar → **+ Cihaz ekle** → "Kendi yaptığım". Ad ver, tür: Röle (TH için "Röle + Sensör"). **Cihaz kodunu** not et.
2. `firmware/cihaz_unit/cihaz_unit.ino` aç, ayarla:
   - Wi-Fi bilgileri, `MQTT_HOST` (alan adın), `USE_TLS true`, `MQTT_PORT 8883`, `MQTT_PASS` (`cihaz` parolası), `DEVICE_SLUG` (cihaz kodu)
   - `BOARD`: `BOARD_SONOFF_BASIC`, `BOARD_SONOFF_MINI` veya `BOARD_SONOFF_TH`
   - TH için `SENSOR_TYPE`: `SENSOR_DS18B20` veya `SENSOR_DHT22` (AM2301). Basic ve Mini'de `SENSOR_NONE` bırak.
3. Arduino IDE kart ayarı: **Generic ESP8285 Module**, Flash Size **1MB (FS:none)**, Flash Mode **DOUT**.
4. Yükleme yöntemi (hangisi mümkünse):
   - **Seri (en garantisi):** Cihazı şebekeden çıkar, kapağı aç. Basic ve TH'de 4 pinli sıra var: 3V3, RX, TX, GND (GND'den 3V3'e doğru kontrol et, kart üzerinde yazar). USB-TTL: 3V3→3V3, GND→GND, TX→RX, RX→TX. Cihazın düğmesini **basılı tutarak** USB-TTL'i bilgisayara tak, 2 sn sonra bırak, yükle. Mini'de pinler lehim noktasıdır, GPIO0 ve 3V3/GND/TX/RX pedlerine kablo lehimle.
   - **Wi-Fi ile (DIY modu, yalnızca Basic R3, Mini, Mini R2 gibi modellerde):** Sonoff'un DIY modu ve OTA kilidi açma adımları [Tasmota belgesinde](https://tasmota.github.io/docs/Sonoff-DIY) anlatılıyor. Orada Tasmota yerine bizim `.bin` dosyamızı (Arduino IDE → Taslak → Derlenmiş ikili dosyayı dışa aktar) kullanırsın. Dosya 508 KB sınırının altında olmalı: bizimki TLS ile bile yaklaşık 350 KB. Yeni eWeLink sürümlerinde yöntem değişmiş olabilir, çalışmazsa seri yükleme yap.
5. Cihazı şebekeye tak. Panelde kart **çevrimiçi** olmalı. Düğmeye basınca röle değişir, panelde de güncellenir. LED: bağlantı yokken hızlı yanıp söner, bağlanınca röle açıkken yanar.
6. Mini'de harici duvar anahtarı (S1/S2 klemensi) takılıysa konumu her değiştirdiğinde röle değişir.

## Yol B: Tasmota yükle + evde köprü (POW, 4CH, TH için zengin özellikler)

Hazır Tasmota ESP8266 sürümleri **TLS desteklemez** ([Tasmota TLS belgesi](https://tasmota.github.io/docs/TLS): hazır TLS yalnızca `tasmota32` ve `tasmota-zbbridge`). Düz MQTT'yi internetten geçirmeyiz. Bu yüzden evde 7/24 açık bir kutuya (Raspberry Pi, mini PC, Docker çalışan herhangi bir cihaz) küçük bir Mosquitto köprüsü kurulur. Tasmota ona ev ağında bağlanır, köprü bulutla TLS ile konuşur.

1. Tasmota'yı cihaza yükle: [Tasmota Web Installer](https://tasmota.github.io/install/) (seri) veya yukarıdaki DIY adımları (Basic R3/Mini: `tasmota-lite` gerekir, normal sürüm 508 KB sınırına sığmaz).
2. Tasmota'da Wi-Fi'ı gir, sonra **Yapılandırma → MQTT**'de sunucu/kullanıcı/parola köprü kurulumundan gelir (bir sonraki madde). **Topic** alanına cihaza kısa bir ad ver (örn. `th1`), panelde aynı adı yazacaksın.
3. Evdeki kutuda:
   ```bash
   cd home-bridge
   ./setup.sh evim.duckdns.org PAZAR_PAROLASI
   ```
   (`PAZAR_PAROLASI`: sunucudaki `device-credentials.txt` içindeki `pazar` parolası.) Betik sonunda Tasmota'ya yazacağın sunucu IP'sini, kullanıcıyı ve parolayı gösterir. Kutunun IP'sini router'da sabitle.
4. Panel → **+ Cihaz ekle** → "Hazır cihaz" → **Tasmota**:
   - Cihaz konusu: Tasmota'daki Topic
   - Kanal: tek kanallıda `POWER`, 4CH'de her kanalı ayrı kart olarak ekle (Kanal 1..4)
   - TH için sensör: DS18B20 veya AM2301; tür "Röle + Sensör"
   - POW için "Güç ölçümü: Var": panelde W, V, A ve toplam kWh görünür
5. Tasmota konsolunda `TelePeriod 60` yaz: sensör ve güç değerleri dakikada bir gelir (varsayılan 5 dakika).
6. Panel, sunucu bağlanınca ve her 10 dakikada cihazın röle durumunu kendisi sorar. Kart "durum bilinmiyor" göstermez.

Kontrol: evdeki kutuda `docker compose logs -f mosquitto`. Köprünün `bulut` bağlantısı kurulmalı. Köprü dosyaları hazır ama **denenmedi**; bağlantı kurulmazsa logu bana yaz.

## Kameralar ve Tuya
- **Tuya / Smart Life:** Kapalı bulut kullanıyorlar. İki olası yol var: çipi uygunsa özgür yazılım yüklemek, veya Tuya bulut API'si. Bu ayrı bir aşama, sırada.
- **Kameralar:** Ayrı aşama (RTSP/ONVIF ve canlı yayın için başka altyapı gerekir).
