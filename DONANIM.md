# Donanım rehberi (yeni başlayanlar için)

Bu belge hangi parçanın neye yaradığını, nasıl bağlanacağını ve nelere dikkat edeceğini anlatır. Elektronik bilgin az olsa da adım adım izleyebilirsin. Önce **bölüm 1 (güvenlik)** oku.

---

## 1. Güvenlik: bunu atlama

| Kural | Neden |
|---|---|
| **220 V şebekeye çıplak elle dokunma.** Röle, kombi ve Sonoff'un içi şebeke gerilimi taşıyabilir. | Elektrik çarpması öldürebilir. |
| ESP modüllerini **yalnızca 3,3 V** ile besle. 5 V verirsen modül yanar. | ESP8266 pinleri 3,3 V'a dayanıklıdır, 5 V'a değil. |
| USB-TTL dönüştürücünü **3,3 V** konumuna al (bazılarında jumper veya anahtar var). | 5 V TX sinyali ESP'yi bozabilir. |
| Sonoff gibi şebekeye bağlı bir cihaza yazılım yüklerken **fişi/şebekeyi tamamen çek**. Sadece USB-TTL'in 3,3 V'u bağlı olsun. | Şebekeye bağlıyken USB-TTL takarsan bilgisayarın ve sen zarar görürsün. |
| Röleyi kombiye **kuru kontak** (COM + NO) olarak, kombinin *oda termostatı* terminallerine bağla. Başka bir şeye bağlama. | Kombiyi sadece "ısıt" komutuyla açıp kapatırsın. |
| Bazı eski kombilerin termostat terminallerinde 220 V olabilir. Kombinin kılavuzuna bak. Emin değilsen bu bağlantıyı bir **yetkili servis/teknisyen** yapsın. | Yanlış bağlantı kombiye zarar verir veya tehlikelidir. |
| Bu sistem kombinin kendi güvenlik devrelerinin yerine geçmez. | Donma koruması vb. kombi tarafında ayrı çalışır. |
| Kablo ek yerlerini yalıt, kutuya koy. Isı yayan parçaların (regülatör, kombi borusu) yanına sensör koyma. | Yangın riski ve yanlış ölçüm. |

---

## 2. Parça listesi

**Elindekiler (senin saydıkların):** ESP-12 çıplak ve adaptör kartlı, ESP-01 + röle, 1,3" SH1106 OLED, DS18B20, AHT10, DHT11.

**Kurulum için ek lazım olabilecekler (ucuz):**
- **USB-TTL dönüştürücü** (CH340, CP2102 veya FT232, 3,3 V seçilebilir). ESP-01 için ayrıca **ESP-01 USB programlayıcı adaptörü** (üstünde yazılım yükleme modu anahtarı olan) çok işini kolaylaştırır.
- Breadboard ve jumper kablolar (erkek-erkek, erkek-dişi).
- **4,7 kΩ direnç** (DS18B20 için), **10 kΩ direnç** (birkaç tane).
- İki adet buton (hedef sıcaklık yukarı/aşağı).
- 5 V telefon şarj adaptörü ve USB kablosu (oda ünitesini beslemek için).
- Pilli ünite için: 2×AA pil yuvası veya 18650 pil + düşük akımlı 3,3 V regülatör (HT7333, MCP1700 veya XC6206), 470–1000 µF kondansatör.
- Multimetre (çok işine yarar, 100-200 TL'ye bulunur).

---

## 3. ESP8266 hakkında bilmen gerekenler

- **GPIO** = genel amaçlı pin numarası. Kodda `RELAY_PIN 2` yazıyorsa "GPIO2" demektir.
- Adaptör kartlarında (NodeMCU, Wemos D1 mini) pinlerin üstünde **D1, D2...** yazar, bunlar GPIO numarası **değildir**:

| Kart etiketi | GPIO |
|---|---|
| D0 | 16 |
| D1 | 5 |
| D2 | 4 |
| D3 | 0 |
| D4 | 2 |
| D5 | 14 |
| D6 | 12 |
| D7 | 13 |
| D8 | 15 |

- **Açılışta (boot) dikkat edilecek pinler:** GPIO0, GPIO2, GPIO15. ESP açılırken GPIO0 ve GPIO2 **yüksek (3,3 V)**, GPIO15 **düşük (GND)** olmalı, yoksa açılmaz veya yazılım yükleme moduna girer. Bu yüzden bu pinlere bağladığın şeyler açılışta bunu bozmamalı.
- **Yazılım yükleme modu:** GPIO0 GND'ye bağlıyken ESP'yi açarsan (veya resetlersen) yazılım yüklemeye hazır olur. Yükleme bitince GPIO0'ı GND'den ayır, ESP'yi yeniden başlat.
- **Besleme:** 3,3 V, en az 300 mA. USB-TTL'in 3,3 V pini bazen zayıftır. ESP sürekli resetleniyorsa besleme yetersizdir (bkz. SORUN-GIDERME).
- **ESP-01:** sadece 2 serbest pini var (GPIO0, GPIO2). ESP-01'in eski "siyah" modellerinde 512 KB flash, "mavi ESP-01S" modellerinde 1 MB flash vardır. Bu proje 1 MB için hazırlandı (bkz. BASLANGIC.md Aşama 3).

### ESP-12 (E/F) çıplak modülü pinleri (üstten bakış, anten yukarıda)

```
          [ ANTEN ]
   RST  ┤1                16├ TXD (GPIO1)
   ADC  ┤2                15├ RXD (GPIO3)
   EN   ┤3                14├ GPIO5
 GPIO16 ┤4                13├ GPIO4
 GPIO14 ┤5                12├ GPIO0
 GPIO12 ┤6                11├ GPIO2
 GPIO13 ┤7                10├ GPIO15
   VCC  ┤8                 9├ GND
        └─────────────────┘
   (alt kenar: CS0, MISO, GPIO9, GPIO10, MOSI, SCLK, kullanma)
```
Çıplak ESP-12'nin açılması için: **EN → 10 kΩ ile 3,3 V**, **GPIO15 → 10 kΩ ile GND**, **GPIO0 → 10 kΩ ile 3,3 V** (yükleme sırasında GPIO0'ı GND'ye çek). Pin sırasını kendi modülünün resmine veya yazısına göre doğrula, modelden modele küçük farklar olabilir.

---

## 4. Yazılım yüklemek için bağlantı (USB-TTL ile)

### 4.1 ESP-01 (programlayıcı adaptörü varsa)
ESP-01'i adaptöre tak (anten tarafı dışarı bakacak şekilde, adaptör üzerinde yön işareti vardır), adaptörü USB'ye tak. Adaptörde **PROG/UART** anahtarı varsa yükleme sırasında PROG konumuna al. Yükleme bitince normal konuma getirip adaptörü çıkar.

### 4.2 ESP-01 (sadece USB-TTL ile, kablolu)
```
USB-TTL (3,3 V)        ESP-01
  3V3  ───────────────  VCC
  3V3  ───────────────  CH_PD (EN)
  GND  ───────────────  GND
  GND  ───────────────  GPIO0     ← yalnızca yükleme sırasında
  TX   ───────────────  RX
  RX   ───────────────  TX
```
Sıra: bağlantıları yap, USB-TTL'i bilgisayara tak. GPIO0 GND'de iken ESP açıldığı için yükleme moduna girer. Yükle. Bitince GPIO0 kablosunu çıkar, USB-TTL'i sök ve tak (yeniden başlat).

### 4.3 ESP-12 çıplak modül
Aynı bağlantı: 3V3→VCC, GND→GND, TX→RXD, RX→TXD, EN→3V3 (10 kΩ), GPIO15→GND (10 kΩ), GPIO0→GND (yükleme sırasında).
**Yükleme bitince:** GPIO0'ı GND'den ayır. Pilli üniteyse GPIO16→RST telini yükleme sırasında **çıkar**, sonra tekrar tak.

### 4.4 Adaptör kartı (NodeMCU/Wemos)
USB kablosunu tak, hepsi bu. Yükleme moduna kendisi geçer. Kart seçimi: "Generic ESP8266 Module" veya "NodeMCU 1.0" (ikisi de çalışır).

---

## 5. Kombi ünitesi (ESP-01 + röle)

Senin kurduğun ve çalışan devre aynen kalır. Kodun varsayılanı: röle kontrol pini **GPIO2**, **low-trigger** (pin LOW olunca röle çeker). Kendi rölen high-trigger ise `RELAY_ACTIVE_LOW false` yap.

```
 5 V adaptör ─┬─────────────► Röle modülü VCC
              │
              └─► 3,3 V regülatör ─► ESP-01 VCC, CH_PD
 GND ortak ──────────────────────► ESP-01 GND, Röle GND
 ESP-01 GPIO2 ───────────────────► Röle IN
```
Röle çıkışı:
```
 Röle COM ──┐
            ├── kombinin "oda termostatı" terminalleri (2 kablo, kutupsuz)
 Röle NO  ──┘      (NO = normalde açık: röle çekince kapanır = kombi ısıtır)
```
**Kontrol:** Röle çekince kombi ısıtmaya başlar (kombinin kılavuzundaki "oda termostatı" davranışı). Önce kombiye bağlamadan, kulakla tık sesini ve rölenin LED'ini kontrol et.

Güç notu: ESP-01 Wi-Fi sırasında 200–300 mA'lik darbeler çeker. Zayıf beslemede röle çekince ESP resetlenir. Çözüm: ayrı 3,3 V regülatör (kapasiteli, AMS1117 iyi), ESP-01 VCC'ye 100–470 µF kondansatör.

---

## 6. Oda ünitesi (ESP-12, prizli)

```
                 ESP-12 / adaptör kartı
 OLED 1,3" ─ VCC ──► 3V3
             GND ──► GND
             SCL ──► GPIO5 (D1)
             SDA ──► GPIO4 (D2)
 AHT10     ─ VCC ──► 3V3
             GND ──► GND
             SCL ──► GPIO5 (D1)   (OLED ile aynı iki kablo, I2C ortak hat)
             SDA ──► GPIO4 (D2)
 DS18B20   ─ kırmızı (VCC)  ──► 3V3
             siyah (GND)    ──► GND
             sarı (DATA)    ──► GPIO14 (D5)
                 4,7 kΩ direnç: DATA ile 3V3 arasına
 Buton +   ─ bir ucu GPIO12 (D6), diğer ucu GND
 Buton −   ─ bir ucu GPIO13 (D7), diğer ucu GND
 DHT11 (isteğe bağlı) ─ DATA ► GPIO2 (D4), 10 kΩ ile 3V3'e çekili
```
- DS18B20 kablo renkleri üreticiye göre değişir (genelde kırmızı VCC, siyah GND, sarı/beyaz DATA). Metal gövdeli su geçirmez tip ve TO-92 (transistör gibi) tip vardır, TO-92'de düz yüze bakınca soldan sağa GND, DATA, VCC olur.
- OLED ve AHT10 aynı iki kablo hattını paylaşır, çünkü I2C'de her cihazın ayrı adresi var (OLED 0x3C, AHT10 0x38).
- Sensörü ESP'den ve regülatörden uzak tut (kablo ile 10-20 cm uzağa koy). ESP modülü ısınır ve sensörü yanıltır.
- 1,3" ekran SH1106, 0,96" ekran SSD1306'dır. Ekranı ve görünümü kurulum sayfasındaki **Donanım** bölümünden seçersin (yazılım değiştirmeden). Nokia 3310, nokta matris ve diğer boyutlar için bkz. [EKRANLAR.md](EKRANLAR.md).
- 5 V adaptörle beslemek için adaptör kartının USB girişini veya VIN pinini kullan. Çıplak ESP-12'de 3,3 V regülatör gerekir.

**Hangi sensör?** DS18B20 (0,1 °C çözünürlük, önerilen), AHT10 (sıcaklık ve nem), DHT11 (çözünürlük 1 °C, kaba, önerilmez). Hangisini kullanacağını panelde Ayarlar → Sıcaklık sensörü'nden seçersin. Hepsi bağlı olabilir.

---

## 7. Pilli oda ünitesi

Prizli üniteden farkı: derin uykuya gider. Gerekenler ve ayrıntılar README.md bölüm 11'de. Kısaca:
- **GPIO16 → RST** teli şart (uyanma için). Yükleme sırasında çıkar.
- Besleme: **2×AA alkalin pili doğrudan 3V3 pinine** (en kolay) veya 18650 + HT7333/MCP1700/XC6206 regülatör. **AMS1117 kullanma** (pili boşaltır).
- 3V3-GND arasına **470–1000 µF** kondansatör.
- NodeMCU/Wemos USB kartları uykuda bile 5–15 mA çeker, pille uygun değil. Çıplak ESP-12 kullan.
- DHT11 pilde kullanma. DS18B20 veya AHT10 kullan.

---

## 8. Kendi priz/röle/sensör cihazın (Genel cihaz)

Yazılım hem rölelisini hem sensörlüsünü destekler. Pinler kurulum sayfasının **Donanım** bölümünden seçilir. Pin örnekleri (ESP-01):

| Cihaz | Bağlantı |
|---|---|
| Akıllı priz | Röle IN → GPIO2 (`RELAY_PIN 2`), `SENSOR_NONE` |
| Sıcaklık sensörü | DS18B20 DATA → GPIO0 (+4,7 kΩ → 3V3), `RELAY_PIN -1`, `SENSOR_DS18B20`, `SENSOR_PIN 0` |
| Röle + sensör | İkisi birden (yukarıdaki ikisini birleştir) |
| Yerel buton | Bir ucu `BUTTON_PIN`, diğer ucu GND (basınca röle değişir) |

Priz yapıyorsan ve 220 V ile uğraşacaksan hazır, güvenli kutulu modül kullan. Çıplak röle modülünü şebekeye bağlama.

---

## 9. Sonoff

Ayrıntılar `SONOFF.md` içinde. Hatırlatma: yazılım yüklerken şebekeyi çek, yalnızca 3,3 V kullan.

---

## 10. Faydalı küçük ölçümler (multimetre ile)

- **3,3 V pini:** ESP'nin VCC–GND arası 3,2–3,4 V olmalı. 3,0 V altı kararsızlık yapar.
- **Röle çekince voltaj düşüyor mu?** Röle çekerken 3,3 V ölçüsü 3 V altına iniyorsa besleme zayıf, ESP resetleniyor demektir.
- **Süreklilik testi:** Röle çekilince COM–NO arası kısa devre (bip) vermeli.
- **Pil gerilimi:** 2×AA taze ≈ 3,0–3,2 V. 2,4 V altına inince ESP çalışmaz.
