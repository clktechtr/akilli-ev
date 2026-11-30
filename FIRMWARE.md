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
| Sunucu adresi | TX6'nın IP'si, örn. `192.168.9.230` |
| Sunucu portu | `1883` |
| MQTT kullanıcı | oda ünitesi için `oda`, kombi için `kombi` |
| MQTT parola | TX6'da `cat backend/device-credentials.txt` içindeki, **o cihazın** parolası |
| Cihaz kodu | `oda1` / `kombi1` (değiştirme) |
| Ev kodu | `ev1` (değiştirme) |
| Kablosuz güncelleme parolası | İstersen bir parola yaz (Arduino IDE ile kablosuz yükleme için). Boş bırakırsan o yol kapalı, **panelden güncelleme yine çalışır.** |

5. **Kaydet ve yeniden başlat** de. Cihaz yeniden başlar, ev ağına bağlanır, panelde çevrimiçi görünür.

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
- `oda_unit_pil` ve `cihaz_unit` henüz eski yöntemle (koda yazılır) çalışır, v2.0'a taşınmadı.
- Kurulum ağı parolası şimdilik herkes için aynı (`akilliev1`). Üründe cihaza özel parola gerekir.
