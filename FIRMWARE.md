# Cihaz yazılımı v2.0 (oda ve kombi ünitesi)

v2.0 ile iki şey değişti:

1. **Wi-Fi ve sunucu bilgileri kodun içinde değil, cihazın hafızasında.** Yazılım dosyasında senin şifren yoktur, aynı `.bin` her cihazda çalışır. Bilgiler cihazın kendi kurulum sayfasından girilir.
2. **Panelden güncelleme:** Ayarlar → Cihaz yazılımı. Yazılım dosyaları TX6'dan indirilir, ev ağında, internet gerekmez.

---

## 1. Önce bilmen gerekenler
- Bu yazılım gerçek cihazlarda **henüz denenmedi** (derlendi ve sunucu tarafı sanal cihazla test edildi). İlk denemeyi **oda ünitesinde** yap, kombi balkondayken denemeyi sonraya bırak.
- Kombi ünitesi (ESP-01, 1 MB) için kart ayarı değişir: **Flash Size: "1MB (FS:64KB OTA:~470KB)"**. FS (dosya sistemi) şart, ayarlar orada saklanır. Oda ünitesi eskisi gibi **4MB (FS:2MB OTA:~1019KB)**.
- Cihaz yazılımının sürümü (oda/kombi `2.0.0`) sistem sürümünden (`1.2.0`) bağımsızdır.

## 2. İlk kez kurulum (cihazın hafızası boşken)
1. Yazılımı cihaza yükle (bölüm 3). Kodda **hiçbir şey değiştirme**.
2. Cihaz açılınca Wi-Fi bilgisi olmadığı için kendi ağını açar:
   - Ağ adı: `AkilliEv-ODA-xxxx` (oda) veya `AkilliEv-KOMBI-xxxx` (kombi)
   - Parola: `akilliev1`
   - Oda ünitesinde bunlar OLED ekranda yazar ("KURULUM MODU").
3. Telefonunla bu ağa bağlan (telefon "internet yok" diyebilir, **bağlı kal**; mobil veriyi kapatmak yardımcı olur).
4. Tarayıcıda `192.168.4.1` aç (çoğu telefonda sayfa kendiliğinden açılır). Formu doldur:

| Alan | Ne yaz |
|---|---|
| Wi-Fi adı | Evin 2.4 GHz Wi-Fi adı. Gizliyse elle yaz. ("Wi-Fi aglarini tara" bağlantısı listeyi getirir.) |
| Wi-Fi şifresi | Şifre |
| Sunucu adresi, port, MQTT kullanıcı ve parola | **Yazma.** Cihaz kendisi bulur ve alır (aşağıdaki "Otomatik eşleştirme"). Elle yazmak istersen "Gelişmiş" bölümü var. |
| Cihaz kodu | `oda1` / `kombi1` (değiştirme) |
| Ev kodu | `ev1` (değiştirme) |
| Kablosuz güncelleme parolası | İstersen bir parola yaz (Arduino IDE ile kablosuz yükleme için). Boş bırakırsan o yol kapalı, **panelden güncelleme yine çalışır.** |

5. **Kaydet ve yeniden başlat** de.

**Otomatik eşleştirme (v2.3 ve sonrası):** Cihaz Wi-Fi'a bağlanınca TX6'yı ağda kendisi bulur. Panelde **Ayarlar > Cihaz eşleştirme > Eşleştirmeyi aç (10 dk)** düğmesine basılıysa MQTT parolasını sunucudan alır ve kaydeder, sonra yeniden başlar. Parola hiçbir yere yazılmaz. Pencere kapalıysa cihaz her 15 saniyede bir tekrar dener (oda ünitesi ekranında "ESLESME" yazar). Eşleştirme penceresi 10 dakika sonra kendiliğinden kapanır. Pilli cihaz uyandığında dener.
 Cihaz yeniden başlar, ev ağına bağlanır, panelde çevrimiçi görünür.

## 3. Yazılımı cihaza ilk kez yükleme (USB)
**Yol 0 (en kolayı): Yükleyici uygulaması, Arduino IDE gerekmez.** Bkz. YUKLEYICI.md. Panelde Ayarlar → Cihaz yazılımı → "Cihaz yükleyici uygulamasını indir".

**Yol A: Arduino IDE (bildiğin yöntem).**
1. `firmware/kombi_unit/kombi_unit.ino` veya `oda_unit/oda_unit.ino` aç. Aynı klasörde `akilli_ortak.h` olmalı (zip'te var).
2. Kart ayarları: kombi için Flash Size **1MB (FS:64KB OTA:~470KB)**, oda için **4MB (FS:2MB OTA:~1019KB)**.
3. Yükle.

**Yol B: hazır `.bin` dosyası (derleme gerekmez).** `firmware/bin/` klasöründe hazır dosyalar var: `oda_unit.bin`, `kombi_unit.bin`. Bilgisayarda Python varsa:
```
pip install esptool
esptool.py --port COM6 --baud 115200 write_flash 0x0 oda_unit.bin
```
(`COM6` yerine kendi portun. Yükleme moduna alma adımları değişmez.) Bu yöntemde dosya sistemi bölgesi dokunulmadan kalır.

**Eski v1 yazılımı olan cihazlar:** Arduino IDE'de kablosuz yükleme (Port → ağ cihazları) çalışıyorsa v2 yazılımını onunla da yükleyebilirsin. **Dikkat:** kombide eski yazılım "1MB (FS:none)" ile yüklendiyse v2 için kart ayarını FS:64KB yapıp **USB ile** yüklemen daha güvenlidir (dosya sistemi bölgesi değişiyor).
Yükleme sonrası cihaz ayarsız olacağı için bölüm 2 gerekir.

## 4. Panelden güncelleme
1. Sistem güncellemesiyle yeni yazılım dosyaları TX6'ya gelir (Ayarlar → Sistem güncelleme).
2. **Ayarlar → Cihaz yazılımı**: "Oda ünitesi: v2.0.0 (dosya: v2.1.0)" ve **Güncelle** düğmesi.
3. Önce oda ünitesini güncelle. Başarılıysa kombiyi güncelle (röle kısa süre kapanır).
4. Cihaz dosyayı TX6'dan indirir, doğrular (MD5), yeniden başlar. Panel yeni sürümü gösterir.

Güvenlik: Cihaz yalnızca **kendi sunucusunun adresinden** ve `/fw/*.bin` yolundan indirir. Komutu yalnızca yönetici verebilir (kombi, oda ünitesine komut yazamaz). İleride dosyalar imzalı olacak.

## 5. Kurtarma ağı
Cihaz yapılandırılmış ama Wi-Fi'a **10 dakika** boyunca bağlanamazsa (şifre değişti, modem değişti) kendi kurulum ağını yeniden açar (en fazla 15 dk). Ayarı düzeltip kaydet. Wi-Fi'a bağlanınca ağ kapanır. Bu sırada kombi ünitesi güvenlik kuralıyla zaten röleyi kapalı tutar.

## 6. Ayarı sıfırlamak
Kurulum ağı açık değilken ayarı değiştirmek istersen:
- En kolayı: Wi-Fi'ı 10 dakika kes (modemi kapat), kurtarma ağı açılır.
- Ya da USB ile Arduino IDE'den **Araçlar → Erase Flash → "All Flash Contents"** seçip yazılımı yeniden yükle (her şey silinir).

## 7. Sık sorunlar
Bkz. SORUN-GIDERME.md → "Cihaz yazılımı v2.0".

## 8. Geliştirici notları
- Ortak kod: `firmware/ortak/akilli_ortak.h` (kopyaları taslak klasörlerinde). Değiştirince `bash firmware/ortak-esitle.sh`.
- Paylaşılabilir `.bin` üretmek: `bash firmware/build-bin.sh` (arduino-cli gerekir) → `firmware/bin/` ve `manifest.json`.
- Kodla sabitlemek istersen `DEFAULT_WIFI_SSID`, `DEFAULT_WIFI_PASS`, `DEFAULT_MQTT_HOST`, `DEFAULT_MQTT_PASS`, `DEFAULT_OTA_PASS` tanımla; ilk açılışta hafızaya yazılır. **Paylaşılan `.bin`'e asla koyma.**
- Tüm yazılımlar (oda, kombi, genel cihaz, pilli oda) aynı ortak kodu kullanır; sürüm 2.1.0.
- Kurulum ağı parolası şimdilik herkes için aynı (`akilliev1`). Üründe cihaza özel parola gerekir.

## 9. Cihaz türleri ve donanım ayarı (v2.1)

Donanım (pin, sensör, ekran, pil türü) **koda yazılmaz**, cihazın kurulum sayfasındaki **"Donanım"** bölümünden seçilir. Wi-Fi ve sunucu bilgisiyle birlikte cihazın hafızasında durur.

| Yazılım | Ne için | Yükleyicide | Donanım bölümünde seçilenler |
|---|---|---|---|
| Oda ünitesi | Prizden beslenen oda ölçer + ekran | Oda ünitesi | ekran (SH1106/SSD1306/yok), SDA/SCL, DS18B20/DHT pini, buton pinleri. Sensör türünü panelden seçersin |
| Kombi ünitesi | Röle + termostat (balkon) | Kombi ünitesi | yok (güvenlik için sabit) |
| Genel cihaz | Priz, röle, Sonoff, sensör, OLED | Genel cihaz | röle pini ve tipi, açılış durumu, otomatik kapanma, buton, duvar anahtarı, LED, sensör (DS18B20, DHT11/22, AHT10, SHT3x), ekran, ölçüm aralığı, sıcaklık düzeltmesi |
| Pilli oda (2×AA) | Derin uykulu oda ölçer | Pilli oda ünitesi (2×AA) | oda ünitesiyle aynı + pil türü, Wi-Fi gücü, hızlı bağlanma |
| Pilli oda (18650) | Aynısı, Li-ion + bölücü | Pilli oda ünitesi (18650) | yukarıdakiler + bölücü oranı, A0 tam ölçek, pil okuma çarpanı |

**Hazır profiller:** Donanım bölümünün başındaki "Hazır profil" listesinden seçince alanlar otomatik dolar (Sonoff Basic / TH10-16 / Mini, ESP-01 + röle, ESP-12 + AHT10, OLED'li ünite...). Sonra istediğin alanı elle değiştirip **Kaydet**.

**Pil ölçüm yöntemi** (2×AA doğrudan mı, 18650 + bölücü mü) çipin ADC ayarı olduğundan iki ayrı yazılım dosyasıdır; geri kalan her şey kurulum sayfasındadır.

### Kurulum sayfasını sonradan açmak
- **Oda, kombi, genel cihaz:** enerjiyi **3 kez art arda hızlıca aç-kapa** (her biri 8 sn'den kısa). Kurulum ağı 15 dk açılır. Genel cihazda butonu **6 sn basılı tutmak** da açar.
- **Pilli oda:** **RESET'e 3 kez hızlıca bas** (her biri 1,5 sn içinde). Ağ 5 dk açık kalır, sonra uyur. Pil ayarlanmamışsa saatte bir kez 5 dk açılır. Wi-Fi 12 uyanış boyunca gelmezse bir kez kendiliğinden açılır.

### Pilli cihazın panelden güncellenmesi
Pilli cihaz uykuda olduğundan komut **saklı bırakılır**, cihaz bir sonraki uyanışında (en çok ölçüm aralığı kadar sonra) indirir. Pil %20'nin altındaysa atlar. Güncelleme başarısız olursa aynı sürümü tekrar denemez (pili korur), bir sonraki sürümde yeniden dener.

### Genel cihaz MQTT
`ev1/cihaz/<kod>/{komut,durum,olcum,online,bilgi,fw,fwdurum}`. Panelde "Kendi yaptığım" cihaz eklerken verilen kod, kurulum sayfasındaki "Cihaz kodu" ile aynı olmalı. Cihaz kendi sürümünü `bilgi` konusunda bildirir; panelde Ayarlar > Cihaz yazılımı listesinde görünür ve güncellenir.

### Henüz yok (ürün gamı için sıradaki işler)
Enerji ölçer (BL0942, CSE7766, HLW8012), çift röle/panjur, dimmer, kapı/su kaçak kontağı, mmWave/ışık sensörü, ESP32 / ESP32-C3 / C6 yazılımları. Ayrıntı: URUN-GAMI.md.

## Durum LED'i (tüm cihazlar)

Kartın üstündeki dahili LED, cihazın bağlantı durumunu gösterir. Ekran veya panel açmana gerek yok.

| LED davranışı | Anlamı |
|---|---|
| Yavaş yanıp sönme (saniyede 1) | Kurulum ağı açık: telefondan `AkilliEv-…` ağına bağlanıp ayarı yap |
| Çok hızlı yanıp sönme (saniyede 5) | Wi-Fi'a bağlanmaya çalışıyor |
| Çift kısa yanıp sönme (1,6 sn'de bir) | Wi-Fi var ama sunucuya ulaşamıyor veya eşleşme bekliyor |
| 3 saniyede bir kısa nabız | Her şey yolunda, sunucuya bağlı |
| Sürekli yanık (kombi ve genel cihaz) | Sunucuya bağlı ve röle açık |

Hangi kartta hangi pin: ESP-12 kartlarında (NodeMCU/Wemos/çıplak modül) LED ya GPIO16 ya GPIO2 üzerindedir; yazılım ikisini birlikte sürer. ESP-01'de mavi LED GPIO1 (TX) üzerindedir: **kombi ünitesi** bunu kullanır, bu yüzden `SERIAL_DEBUG` varsayılan olarak `false` olur (Seri Monitör'e ihtiyaç olursa `true` yapılır, o zaman LED durum göstermez). Nokia (PCD8544) ekran GPIO16 ve GPIO2'yi ekran için kullandığından LED kapatılır; DHT11/22 sensör GPIO2'deyse ikinci LED susar.


## Röle LED'leri ve buton (2.6.0 / oda 2.8.0)

Donanım ayarlarında (kurulum sayfası veya panel > cihaz > Donanım):

| Ayar | Anlamı |
|---|---|
| `led_ac` | Röle AÇIKken yanan LED pini (yoksa -1) |
| `led_kp` | Röle KAPALIyken yanan LED pini (yoksa -1). `led_ac` ile aynı pin: tek pinde iki LED |
| `led_sev` | `yuksek`: pin-direnç-LED-GND. `dusuk`: 3V3-direnç-LED-pin |
| `dugme_pin` | Buton pini (öbür ucu GND) |
| `dugme_mod` | `vur`: her basışta değiştir. `tut`: basılıyken açık |
| `manuel_dk` | Yalnız kombi: vur türünde elle durumun süresi |

Tek pinde iki LED: pinden direnç üzerinden GND'ye giden LED "açık", 3V3'ten direnç üzerinden pine giden LED "kapalı" içindir. ESP-01'de GPIO3 (RX) bunun için uygundur.
Oda ünitesinde LED'ler kombi durumunu gösterir. Kurulum ağı: vur türünde butona 6 sn, tut türünde 10 sn basılı tut.
