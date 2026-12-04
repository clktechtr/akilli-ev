# Ekranlar ve görünümler

Oda ünitesinde (prizli ve pilli) kullanacağın ekranı ve ekranda **ne görüneceğini** yazılımı değiştirmeden, cihazın kurulum sayfasından seçersin.

## 1. Nasıl seçilir

1. Cihaz kurulum modundayken (ilk kurulum, ya da cihazı 3 kez hızlıca açıp kapatınca) telefonla cihazın Wi‑Fi'ına bağlan, `192.168.4.1` adresini aç.
2. **Donanım** bölümünün başındaki **Hazır profil** listesinden ekranını seç. Pinler otomatik dolar.
3. Aynı bölümde **Ekran gorunumu** listesinden istediğin görünümü seç.
4. Ekran ters duruyorsa **Ekrani 180 derece cevir** değerini `180` yap.
5. **Kaydet**. Cihaz yeniden başlar.

## 2. Desteklenen ekranlar

| Hazır profil | Ekran | Çözünürlük | Bağlantı |
|---|---|---|---|
| OLED 1.3 inç (SH1106) | Büyük OLED | 128×64 | I2C (2 kablo) |
| OLED 0.96 inç (SSD1306) | En yaygın OLED | 128×64 | I2C |
| OLED 0.91 inç (SSD1306) | Uzun ince OLED | 128×32 | I2C |
| OLED 0.66 inç (SSD1306) | Mini OLED | 64×48 | I2C |
| OLED 0.42 inç (SSD1306) | Çok küçük OLED | 72×40 | I2C |
| OLED 0.69 inç (SSD1306) | İnce şerit OLED | 96×16 | I2C |
| Nokia 3310/5110 (PCD8544) | Gri LCD | 84×48 | SPI (5 kablo) |
| Nokta matris 32×8 | 4 × MAX7219 modül yan yana | 32×8 | SPI (3 kablo) |
| Nokta matris 8×8 | Tek MAX7219 modül | 8×8 | SPI (3 kablo) |
| Ekransız | Ekran yok | | |

Listede olmayan bir ekranın varsa en yakın çözünürlüğü seçip dene. Yanlışsa ekran bozuk görünür, zarar vermez.

## 3. Görünümler

| Görünüm | Ne gösterir | Hangi ekranlarda |
|---|---|---|
| **klasik** | Büyük sıcaklık, nem, bağlantı durumu, hedef, kombi durumu | Hepsi (ekran küçüldükçe daha az bilgi) |
| **buyuk** | Sadece büyük sıcaklık. Kombi çalışırken köşede bir nokta yanar | Hepsi |
| **detay** | Sıcaklık ve altında satır satır Nem, Hedef, Kombi, Ağ | 48 piksel ve üstü yükseklik (128×64, 84×48, 64×48) |
| **grafik** | Sıcaklık çizgisi (son 8 saat) ve kesikli hedef çizgisi | 32 piksel ve üstü yükseklik. Pilli ünitede kullanılamaz, klasiğe döner |
| **donen** | Klasik, detay ve grafik görünümleri 4 saniyede bir sırayla değişir | Ekran yüksekliğine göre uygun olanlar |
| **kayan** | Tek satır kayan yazı: sıcaklık, nem, hedef, kombi | Hepsi. 8×8 matriste zaten hep bu kullanılır |

**128×64 ekranlarda (yeni tasarım, yazılım 2.6.0):** simgeli düzen kullanılır. Üstte nem damlası ve yüzdesi, sağda Wi‑Fi/sunucu çubukları (sorun varsa yanıp sönen ters renkli "SUNUCU YOK" / "WIFI YOK" kutusu), ortada büyük sıcaklık ve derece işareti, yanında hedef (nişan simgesi) ve kombi (alev simgesi; yanarken titrer). En altta **konfor cetveli**: ortadaki çizgi hedef, elmas işaret sıcaklığın hedefe göre yerini gösterir (±3 °C). Detay görünümünde ek olarak son yarım saatlik eğilim oku ve Nem / Hedef / Kombi kutuları; grafikte eksen değerleri, 2 saatlik işaretler ve son ölçümü vurgulayan nokta bulunur. Daha küçük ekranlar eski kısa yazılı düzeni kullanır.

Ekran küçüldüğünde bilgiler kısalır: örneğin `KOMBI:ACIK` yerine `K:ACIK`, `H22.0` gibi.

**Kurulum modunda** her ekran, bağlanılacak Wi‑Fi adını ve parolayı gösterir (küçük ekranlarda kayan yazıyla).

## 4. Bağlantılar

### OLED (I2C)

| Ekran | ESP-12 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO4 (D2) |
| SCL | GPIO5 (D1) |

Pinler Donanım bölümündeki `sda` ve `scl` alanlarından değişir. AHT10 sensörü aynı iki kabloyu paylaşır.

### Nokia 3310/5110 (PCD8544)

Ekran **3,3 V** ile çalışır. 5 V verme, bozulur.

| Ekran | ESP-12 (varsayılan) | Alan |
|---|---|---|
| VCC | 3V3 | |
| GND | GND | |
| CLK | GPIO5 (D1) | `ekran_clk` |
| DIN | GPIO4 (D2) | `ekran_din` |
| DC | GPIO16 (D0) | `ekran_dc` |
| CE (CS) | GPIO15 (D8) | `ekran_cs` |
| RST | GPIO2 (D4) | `ekran_rst` |
| BL (arka ışık) | istersen bir GPIO, yoksa 3V3 ya da boş | `ekran_bl` (-1: yok) |

- Bu pinler I2C ile aynı olduğu için Nokia kullanırken **AHT10 takma**. DS18B20 sensörü (GPIO14) sorunsuz çalışır.
- DHT11 de GPIO2 kullanır, Nokia'nın RST pini ile çakışır. DHT11 ile birlikte kullanacaksan Nokia'nın RST pinini başka bir boş pine al ve `ekran_rst` alanına yaz.
- Arka ışık yanmazsa BL pinini doğrudan 3V3'e bağla (direnç genelde modülün üzerinde vardır). Bazı modüllerde ışık ters çalışır, o zaman `ekran_bl` yerine kabloyu 3V3'e bağla.

### Nokta matris (MAX7219 / FC-16)

| Modül | ESP-12 (varsayılan) | Alan |
|---|---|---|
| VCC | **5 V** | |
| GND | GND | |
| DIN | GPIO4 (D2) | `ekran_din` |
| CLK | GPIO5 (D1) | `ekran_clk` |
| CS (LOAD) | GPIO15 (D8) | `ekran_cs` |

- 4 modül birbirine bağlıdır. Besleme ve veri hattı ilk modüle (DIN tarafı) girer.
- 3,3 V mantık seviyesi çoğu MAX7219 modülünü sürer. Çalışmazsa araya bir seviye çevirici koy.
- Görüntü ters ya da aynalı çıkarsa **Ekrani 180 derece cevir** değerini `180` yap. Bazı FC-16 modüller ters dizilidir.
- Cihaz açılmıyorsa CS pinini GPIO15 yerine GPIO0 (D3) yapmayı dene.
- Parlaklık düşüktür ve ekran uykuya geçerken daha da kısılır, böylece besleme ve ısınma sorun olmaz.

## 5. Sorun giderme

- **Ekran boş:** Doğru hazır profili seçtin mi? OLED için I2C adresi 0x3C olmalı. Kablolar ve 3V3 kontrol et.
- **Ekran görüntüsü kaymış / bozuk:** 1.3" ekran SH1106, 0.96" ekran SSD1306'dır. Biri yerine diğerini seçersen görüntü kayar.
- **Nokia'da yazılar soluk ya da çok koyu:** Cihaz başka kontrast gerektiriyorsa haber ver, ayar eklenir. Şimdilik sabit.
- **Grafik "veri toplaniyor" yazıyor:** İlk iki ölçüm toplanana kadar bu görünür (en fazla 5–10 dakika). Cihaz yeniden başlayınca grafik sıfırlanır.
- **Pilli ünitede ekran hiç yanmıyor:** Pilli ünite pil tasarrufu için ekranı sadece RESET'e bastığında açar.

## 6. Yeni ekran eklemek isteyenlere

Ekran katmanı `firmware/ortak/ao_ekran.h` dosyasındadır. U8g2 kütüphanesinin desteklediği her ekran birkaç satırla eklenebilir: `AO_EKRAN_SECENEKLERI` listesine ad, `basla()` fonksiyonuna sınıf, `AO_ODA_PRESET_ROWS` listesine hazır profil. Sonra `bash firmware/ortak-esitle.sh` çalıştır.
