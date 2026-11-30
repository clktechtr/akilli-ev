# Ürün gamı: PDF'teki "Sonoff benzeri" portföy ile bizim sistem

Kaynak: "Sonoff Benzeri Akıllı Cihaz Portföyü" araştırma dosyası (Sonoff, Shelly, Aqara, Meross incelemesi ve 15 ürünlük faz planı). Bu belge o planın bizim mevcut yazılım/panel yapımıza ne kadarının oturduğunu ve sıradaki işleri gösterir.

## 1. PDF'in ana fikri ve bizim yapıyla örtüşmesi
- Tüm ürünler **ortak çekirdek (MCU + Wi-Fi + röle/sensör katı)** paylaşır, farkı **donanım profili** yapar. Biz de bunu yaptık: tek yazılım, donanım kurulum sayfasından seçilir (FIRMWARE.md bölüm 9).
- Shelly/Sonoff'u güçlü kılan şeyler: **yerel ağ, MQTT, buluta bağımlı olmama, OTA**. Sistemimiz zaten bunun üzerine kurulu (TX6 + Mosquitto + panelden güncelleme).
- Uzun vadede PDF **ESP32-C6** (Wi-Fi 6 + BLE + Zigbee/Thread/Matter) öneriyor. Şu anki yazılımlarımız **ESP8266/ESP8285** içindir (prototip için ucuz ve yeterli). ESP32 sürümleri ayrı derleme ister; bu çalışma ortamında ESP32 çekirdeği indirilemediği için derlenip denenmedi.

## 2. Ürün tablosu: ne var, ne yok
| PDF kodu | Ürün | Durum | Nasıl |
|---|---|---|---|
| M-01 | Mini sıva altı röle | **Var (prototip)** | Genel cihaz + "Sonoff Mini" profili (röle, harici anahtar, buton, LED) |
| M-03 | Kuru kontak röle (kombi tetiği) | **Var** | Kombi ünitesi (termostat + güvenlik kuralları) veya Genel cihaz |
| M-05 | Akıllı priz | **Kısmen** | Genel cihaz röle + buton; enerji ölçümü yok |
| A-01 | Termostatlı problu röle | **Kısmen** | Genel cihaz (DS18B20 + röle) sensör ve röleyi verir; yerel termostat kararı yalnızca Kombi ünitesinde |
| S-01 | Sıcaklık/nem sensörü | **Var** | Genel cihaz: SHT3x, AHT10, DHT11/22, DS18B20; pilli oda ünitesi (DS18B20, AHT10, DHT11) |
| M-02 | Enerji ölçümlü röle (BL0942) | Yok | Sıradaki iş: UART enerji ölçer (BL0942, CSE7766) ve pals tabanlı (HLW8012/BL0937) seçenek |
| M-04 | Çift kanal panjur/aydınlatma | Yok | İki röle + kilitleme (interlock) + süre kalibrasyonu; panelde panjur kartı gerekir |
| M-06 | Dimmer | Yok | Faz kesim donanımı ve güvenlik testi gerekir; şebekeli, en riskli grup |
| M-07 | Dokunmatik duvar anahtarı | Yok | Çok kanal + dokunma girişi |
| S-02 / S-03 | Kapı, su kaçak sensörü | Yok | Kuru kontak girişi + olayda uyanıp bildirme (derin uyku). Su kaçağında vana kapatma otomasyonu kolay eklenir |
| S-04 | mmWave varlık (LD2410) + ışık (BH1750) | Yok | UART/I2C sürücüleri eklenir |
| P-01 / P-02 / H-01 | DIN ray, CT ölçer, hub | Kapsam dışı | Ayrı donanım ve ethernet/Modbus işi |
| Zigbee / Matter | Protokol | Kapsam dışı | Zigbee için ayrı koordinatör (Zigbee2MQTT) TX6'ya eklenebilir; Matter ESP32-C6 ister |

## 3. Çip, ekran, sensör değişirse ne yapılır?
- **Sensör / ekran / pin / röle tipi:** yazılım değiştirmeden kurulum sayfasında seçilir (var). Yeni bir sensör türü (örn. BH1750, SHT4x) eklemek için yazılıma sürücüsü eklenir, seçim listesine bir satır konur, yeni sürüm panelden herkese gider.
- **Çip ailesi (ESP8266 → ESP32/C3/C6):** donanım kodu çipe özgüdür, bu yüzden her çip için ayrı .bin üretilir. Mimari buna hazır: ortak kod ESP8266'ya özgü kısımları az, manifest ve yükleyici cihaz başına ayrı dosya tutar. ESP32 için: ortak kodda WebServer/LittleFS/HTTPUpdate çağrıları ESP32 karşılıklarıyla sarılır, yükleyici ESP32 flaş adreslerini (birleşik .bin 0x0) yazar. Bunun için ESP32 çekirdeğinin kurulu olduğu bir derleme ortamı gerekir.

## 4. Güvenlik ve mevzuat (PDF bölüm 3) ile bizim durumumuz
Bu proje **kendi evin için prototiptir**. PDF'in ticari ürün için saydığı gereklilikler bizde henüz yok:
- **CE (LVD, EMC, RED), BTK tip onayı, RoHS/AEEE:** şebeke gerilimli ve telsizli ürünü satmak için akredite laboratuvar raporu gerekir (PDF'e göre ürün ailesi başına yaklaşık 18.500–40.200 €, BTK süreci 4–8 hafta). Bu belge hukuki danışmanlık değildir; satmadan önce uzmana danış.
- **Siber güvenlik (EN 18031 / CRA):** bizde eksikler: kurulum ağı parolası herkes için aynı (`akilliev1`), MQTT parolası cihaz sınıfı başına ortak, yazılım **imzalı değil** (OTA yalnızca MD5 + aynı sunucu kontrolü), ESP8266'da secure boot/flaş şifreleme yok, hatalı yazılımdan otomatik geri dönüş yok. Ticari ürün için cihaza özel parola, imzalı OTA, ESP32 secure boot gerekir.
- **Elektrik güvenliği:** 220 V rölelerle çalışırken yalıtım, sigorta, PC V0 kasa şarttır. Bunları denemeden evde sürekli çalıştırma.

## 5. Önerilen sıra
1. Gerçek cihazlarda mevcut sistemi dene (oda, kombi, genel cihaz, yükleyici). Çıkan sorunları düzelt.
2. Enerji ölçümlü priz/röle (BL0942/CSE7766): ev için en değerli ek özellik.
3. Kapı ve su kaçak sensörü (olay + bildirim), sonra panjur.
4. ESP32-C3/C6 sürümü ve imzalı OTA (ürünleşme yolunda).
