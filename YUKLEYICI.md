# Cihaz yükleyici uygulaması (Arduino IDE gerekmez)

`yukleyici.html` tek bir dosyadır. İçinde oda, kombi, pilli oda (2 çeşit) ve genel cihaz (priz / röle / sensör / Sonoff) yazılımı hazırdır. Cihaz türünü seçip **Bağlan ve yükle** dersin, yazılım USB üzerinden yüklenir. Sonra cihazın Wi-Fi ve sunucu ayarını **telefonla** yaparsın (FIRMWARE.md bölüm 2).

## Neye ihtiyacın var
- Bilgisayar (Windows/Mac/Linux) ve **Google Chrome veya Microsoft Edge**. Safari ve Firefox USB erişimini desteklemez.
- USB-TTL adaptörü (veya adaptör kartı) ve ESP.
- Yükleyici dosyası: TX6 panelinde **Ayarlar → Cihaz yazılımı → "Cihaz yükleyici uygulamasını indir"**. (Sistem güncellemesi yaptıkça yükleyici de yenilenir; yeni yazılım için dosyayı yeniden indir.)

> **Önemli:** Dosyayı indirip bilgisayarda **çift tıklayarak** aç (adres `file://` ile başlar). Panelden doğrudan açarsan (`http://192.168.9.230:3000/...`) tarayıcı güvenlik gereği USB'ye izin vermez.

## Adım adım
1. İndirdiğin `akilli-ev-yukleyici.html` dosyasını Chrome/Edge ile aç.
2. **1. Hangi cihaz?** Cihazını seç (Oda, Kombi, Genel cihaz, Pilli oda). Sonoff Basic/TH/Mini ve ESP-01 priz için **Genel cihaz**.
3. Adaptörü bilgisayara tak, ESP'yi **yükleme moduna** al (alt butona/FLASH basılı tut, RESET'e bas-bırak, FLASH'ı bırak. Daha önce Arduino IDE'de yaptığın gibi).
4. Arduino IDE Seri Monitörü açıksa kapat.
5. **Bağlan ve yükle**'ye bas. Tarayıcı port listesi gösterir; USB-TTL adaptörünü (örn. "USB-SERIAL CH340" veya "CP210x") seç, **Bağlan**.
6. İlerleme çubuğu dolar, "Yükleme tamamlandı" yazar (yaklaşık 1 dakika).
7. Ekrandaki **3. adım** kartını izle: cihazı yeniden başlat, telefonla `AkilliEv-...` ağına bağlan, `192.168.4.1` sayfasına bilgileri yaz.

Kart ayarları ya da Flash Size ayarı yapman gerekmez; yükleyici dosyayı hazır haliyle yazar.

## Donanım nasıl seçilir
Yükleme sonrası telefondaki kurulum sayfasında **Donanım** bölümü vardır: hazır profil seç (Sonoff Basic, ESP-01 + röle...) veya pinleri/sensörü/ekranı kendin yaz. Ayrıntı: FIRMWARE.md bölüm 9.

## Seçenekler
- **Tüm hafızayı sil:** cihazın Wi-Fi/sunucu ayarları dahil her şey silinir. Normalde gerekmez; cihazı sıfırdan başlatmak istersen işaretle.
- **Hızlı yükleme (460800):** daha hızlıdır, bazı adaptörlerde hata verir. Sorun çıkarsa kapalı bırak.

## Hata olursa
| Mesaj | Çözüm |
|---|---|
| "Cihazla konuşulamadı" | ESP yükleme modunda değil: butonla modu tekrar ayarla ve tekrar dene. Kablolar (TX↔RX çapraz, GND ortak), adaptör 3.3 V mu? |
| "Port açılamadı" | Seri Monitör veya başka sekme portu kullanıyor: kapat, adaptörü çıkarıp tak. |
| "Port seçilmedi" | Port penceresini iptal ettin; tekrar dene ve listeden seç. |
| "Bu modülün belleği ... yazılım en az ... gerektirir" | Yanlış cihaz türünü seçtin (oda ve pilli oda için 4MB, kombi ve genel cihaz için 1MB bellek gerekir). |
| Port listesi boş | Adaptörün sürücüsü (CH340/CP210x) yüklü olmayabilir; Arduino IDE'de görünüyorsa burada da görünür. |
| Sayfa "bu tarayıcı USB cihaza erişemiyor" diyor | Chrome/Edge kullan, dosyayı bilgisayardan aç. |
| Yükleme tamam ama cihaz açılmıyor | Cihazı yükleme modundan çıkar (FLASH butonunu bırak) ve RESET'e bas. |

Ayrıntılı kayıt: sayfadaki "Ayrıntılı kayıt" bölümünü aç. Daha ayrıntılı hata ayıklama için adresin sonuna `#debug` ekleyip sayfayı yenile.

## Telefondan (deneysel)
Android Chrome'da yalnızca **CH340** adaptörlerle ve OTG kablosuyla denenebilir (sayfa kendiliğinden WebUSB'yi kullanır). Bu yol test edilmedi; çalışmazsa bilgisayarı kullan.

## Güvenlik
Yükleyici Wi-Fi şifreni veya MQTT parolalarını **bilmez**, içinde de yoktur; onlar yalnızca telefondaki kurulum sayfasına yazılır. Yükleyiciyi başkasıyla paylaşabilirsin.

## Geliştirici notu
`bash firmware/build-bin.sh` ile .bin dosyalarını, sonra `bash yukleyici/build.sh` ile `frontend/yukleyici.html` dosyasını yeniden üret (Node gerekir). Kütüphane: esptool-js (Espressif, Apache-2.0).
