# Değişiklik notları

Her sürüm "## sürüm - tarih" başlığıyla başlar. Panelde "Güncelle" ekranında, kurulu sürümden yeni olan bölümler gösterilir.

## 1.3.0 - 2026-11-29
- Cihaz yükleyici uygulaması (`yukleyici.html`): Arduino IDE olmadan oda veya kombi ünitesine temel yazılımı tarayıcıdan (Chrome/Edge) yükler. Panelde Ayarlar > Cihaz yazılımı'ndan indirilir. Yazılım dosyaları içinde gömülüdür, internet gerekmez.
- Yükleme sonrası kurulum adımları (telefonla Wi-Fi/sunucu ayarı) yükleyicide gösterilir.

## 1.2.0 - 2026-11-29
- Cihaz yazılımı v2.0 (oda ve kombi): Wi-Fi ve sunucu ayarları artık kodun içinde değil, cihazın hafızasında. İlk açılışta cihaz "AkilliEv-ODA/KOMBI-xxxx" ağını açar, telefondan bağlanıp kurulum sayfasına bilgileri yazarsın. Şifresiz tek .bin dosyası her cihazda çalışır.
- Panelden cihaz yazılımı güncelleme: Ayarlar > Cihaz yazılımı (oda/kombi, ev ağında, internet gerekmez).
- Wi-Fi 10 dakika gelmezse cihaz kurtarma kurulum ağını kendiliğinden açar.
- Mosquitto yetkileri güncellemede otomatik yenilenir.

## 1.1.0 - 2026-11-29
- Panelden güncelleme: Ayarlar > Sistem güncelleme (yalnızca yönetici). Yeni sürüm varsa "Güncelle"ye basınca TX6 kendini günceller.
- Güncelleme öncesi otomatik yedek, açılmazsa eski sürüme otomatik dönüş.
- Parolalar ve veritabanı güncellemede korunur.
- `bash tx6/guncelle.sh` ile komut satırından da güncellenebilir.

## 1.0.0 - 2026-11-20
- İlk sürüm: oda ünitesi, kombi ünitesi, panel, MQTT, TX6 kurulumu.
