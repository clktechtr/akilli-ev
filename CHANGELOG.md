# Değişiklik notları

Her sürüm "## sürüm - tarih" başlığıyla başlar. Panelde "Güncelle" ekranında, kurulu sürümden yeni olan bölümler gösterilir.

## 1.17.0 - 2026-12-05
- **Röle LED'leri (2 adet):** Kombi ünitesi, genel cihaz ve oda ünitesinde isteğe bağlı iki LED çıkışı. "Açık" LED'i röle açıkken, "Kapalı" LED'i röle kapalıyken yanar. Oda ünitesinde bu LED'ler kombinin durumunu gösterir (kombiden haber yoksa ikisi de sönük). İki LED'e aynı pin yazılırsa tek pinle ikisi de sürülür (ESP-01'de pin sıkıntısına çözüm).
- **Fiziksel buton:** Kombi ve genel cihazda buton ile elle aç/kapa. Buton türü cihazdan seçilir: *vur* (her basışta değiştir) veya *tut* (basılı tutulurken açık). Kombide vur türü elle durumu 60 dk (ayarlanabilir) tutar, tekrar basınca otomatiğe döner; elle durum panelde "man" bilgisiyle bildirilir.
- **Kombi donanım ayarı:** Kombi ünitesi artık panelden Donanım ayarı alır: dahili LED pini (ESP-01: 1, ESP-01S: 2), röle LED'leri, buton pini ve türü, elle kalma süresi. Kombi için `ev1/kombi/donanim*` konuları Mosquitto yetkisine eklendi (sunucu açılışında kendiliğinden yenilenir).
- **Cihaz ekleme ekranı:** "Cihazdaki LED ne anlama gelir?" rehberi: kurulum modu, Wi-Fi yok, sunucu yok, bağlı, röle durumu, buton.
- Yeni yazılım sürümleri: oda 2.8.0, kombi 2.6.0, genel 2.6.0 (panel > Ayarlar > Cihaz yazılımı).

## 1.16.0 - 2026-12-05
- **Program, her cihaza:** Program sayfasında "Hangi cihaza?" seçicisi eklendi; termostatın yanında ekli tüm röle cihazları listelenir. Cihaza program: Aç veya Kapat, istenirse "açık kalma süresi" (dk) ile kendiliğinden kapanma.
- **Başlık yenilendi:** Ortada saat, tarih ve bugünün hava durumu (sıcaklık, en yüksek/en düşük); sağda Tam ekran, Düzenle ve Bildirim düğmeleri. Düğmeler küçüldü, uzaktan okunacak değerler büyük kaldı.
- **Okunabilirlik:** Isıtma kartı soluk turuncu ve siyah yazı yerine koyu turuncu üzerinde beyaz yazı; kartın altındaki kutular dar kartlarda 2x2 olur, "Otomatik" ve "Bugün" gibi değerler artık sığar.
- **Kart ızgarası:** İnce 12 sütunlu ızgara ve ara boyutlar (S, S+, M, M+, L, Tam; telefonda ⅓, ½, ⅔, Tam). Kartlar içeriği kadar yer kaplar, boyut değişince boşluk büyümez. Kartın içindeki yazı ve düğmeler kartın genişliğine göre uyum sağlar.
- **Bilgi kartları kompakt:** Tarih, hava durumu ve namaz vakitleri kısa kartlar; diğer kartları aşağı itmez.
- **Ekranı açık tut:** Ayarlar > Hesap > Ekran. Tabletin 30 dakikalık sınırını aşar (sessiz gizli video + Wake Lock). Tablette varsayılan açık; sayfaya bir kez dokunmak gerekir.
- **Yarı saydam yan menü** (tablet).
- Cihazlar sayfasında sağa taşma düzeltildi.

## 1.15.0 - 2026-12-05
- **Bilgi kartları:** Ana ekrana isteğe bağlı üç yeni kart: **Tarih** (gün, ay, hicri tarih), **Hava durumu** (anlık sıcaklık, hissedilen, nem, rüzgâr, 4 günlük tahmin) ve **Namaz vakitleri** (altı vakit, bir sonraki vakte kalan süre). Düzenle > Kart ekle > "Bilgi" bölümünden eklenir, sıralanır ve boyutlandırılır.
- **Konum:** Hava ve namaz kartlarındaki 📍 düğmesiyle konum seçilir: "Konumumu bul", hazır büyük şehirler veya ad ile arama. Varsayılan İstanbul.
- Hava durumu internet ister (Open-Meteo, anahtar gerekmez), son veri kaydedilir ve çevrimdışıyken eski haliyle gösterilir. Namaz vakitleri Diyanet yöntemiyle internetten alınır; internet yoksa cihazda yaklaşık hesaplanır, panel çevrimdışı da çalışır.

## 1.14.0 - 2026-12-05
- **Panelden TX6 komutu (yalnız yönetici):** Ayarlar > Sistem altındaki "TX6 komutları" kartında tek dokunuşluk hazır komutlar: sunucu durumu, API'yi / Mosquitto'yu yeniden başlat, kayıtları göster, depolama ve bellek, ağ ve internet, veri tabanı yedeği, kayıtları temizle, sürümler. Sonuç kartın altında görünür; kesinti yaratanlar önce onay ister.
- **Serbest komut:** Aynı kartta "Serbest komut" bölümü, Termux'a istediğin komutu yazdırır. Açmak için yönetici şifresi yeniden istenir (5 hatalı denemede 5 dakika kilit), oturum 10 dakika açık kalır. Komutlar 30 saniyede zaman aşımına uğrar, çıktı 64 KB ile sınırlıdır, her komut olay günlüğüne yazılır. Etkileşimli programlar (nano, top) çalışmaz.

## 1.13.0 - 2026-12-05
- **Arayüz baştan tasarlandı ("Termal" tasarım dili):** Nötr grafit / kâğıt zemin; renk yalnızca anlam taşır. Ana sıcaklık kartı ısıtma durumuna göre renk değiştirir: kombi çalışırken kehribar, beklerken soğuk mavi, kapalı veya çevrimdışıyken nötr. Başlık yazı tipi Bricolage Grotesque, metinler sistem yazı tipi. Telefonda yüzen cam alt menü, tablette ve bilgisayarda marka bloklu yan menü (daraltılabilir). Tüm kartlar, düğmeler, form alanları, liste satırları ve pencereler yeni sisteme geçti; açık ve koyu tema desteklenir.
- **Bildirim merkezi:** Başlıktaki çan simgesi etkin uyarı sayısını gösterir; dokununca Etkin ve Geçmiş sekmeli bir pencere açılır. Uyarıların önceliği (kritik / uyarı) ve süresi görünür, dokununca ilgili sayfa açılır. Geçmiş sunucuda saklanır (son 80 kayıt, yönetici temizleyebilir). Ana sayfadaki uyarı şeridi tek satıra indi ve merkezi açar.
- **Anlık bildirimler:** Kritik uyarılar (donma riski, sensör hatası) kapatılana kadar ekranda kalır ve farklı titreşir; "Düzeldi" bildirimleri sessiz gelir. Bildirime dokununca uygulama doğrudan ilgili sayfada açılır.
- **Bildirim ayarları:** Kategorilere (Güvenlik, Cihaz bağlantısı, Sunucu) ayrılmış, açıklamalı anahtar satırları ve cihazın bildirim durumunu gösteren özet kutusu.
- Toast mesajları ikonlu ve daha okunaklı; dokununca kapanır.
- **Cihaz LED'leri:** Oda ünitesi 2.7.0, kombi ünitesi 2.5.0, genel cihaz 2.5.0, temel yazılım 1.2.0. ESP-12 kartlarında hem GPIO16 hem GPIO2 üzerindeki LED bağlantı durumunu gösterir. Kombi ünitesinde ESP-01 üzerindeki mavi LED kullanılır (Seri hata ayıklama varsayılan olarak kapalı); röle açıkken sürekli yanar. Nokia ekranda ve DHT sensörün GPIO2 kullandığı durumlarda LED otomatik susar. Desenler FIRMWARE.md içinde.

## 1.12.0 - 2026-12-04
- **Arayüz yenilendi:** Başlık tek satır, "Düzenle" düğmesi başlığın sağında. Telefonda ana ekrandaki kadran küçüldü; sıcaklık, hedef, ±0,1 düğmeleri ve mod seçimi ilk ekranda görünüyor. Tabletteki kadran kartı dikeyde ortalandı, boş alan kalmadı.
- Kartlar, düğmeler ve durum rozetleri tutarlı hâle geldi: ince üst ışık, yumuşak gölge, basınca küçülme, net odak çerçevesi, 44 px dokunma yüksekliği. Alt sekme çubuğunda etkin sekme parlıyor. Açık ve koyu temada denendi.

## 1.11.1 - 2026-12-04
- Oda ünitesi 2.6.1: kombi simgesi gerçek alev şekline çevrildi (nem damlasından ayrıldı), konfor cetveline taban çizgisi eklendi.

## 1.11.0 - 2026-12-04
- **Yönetici bildirimleri (telefon):** Sunucu sorunları (MQTT aracısı kapalı, TX6 aşırı ısınma, depolama/bellek azalması, uzun süre yüksek işlemci) 1 dakika sürerse yönetici hesabının telefonuna bildirim gelir; sorun düzelince "Düzeldi" bildirimi gelir. Ayarlar > Bildirimler'de "Sunucu sorunları" seçeneği yalnız yöneticide görünür. Bildirimin telefona ulaşması için TX6'nın internete çıkması gerekir.
- **Oda ünitesi ekranları yenilendi (oda/pilli oda 2.6.0):** 128×64 OLED'de simgeli, daha okunaklı ve verimli yeni düzen: nem damlası, hedef nişanı, titreyen kombi alevi, Wi‑Fi/sunucu çubukları, sıcaklığın hedefe göre durduğunu gösteren konfor cetveli, sıcaklık eğilim oku; Detay görünümünde üç kutucuk; Grafik görünümünde eksen değerleri, saat işaretleri ve son ölçüm noktası. Güncelleme: Cihazlar > Oda ünitesi > Yazılım güncelleme.

## 1.10.1 - 2026-12-04
- **Sunucu durumu (Ayarlar > Sistem, yönetici):** TX6 açık kalma süresi, sunucu yazılımı, MQTT aracısı, işlemci ve yük, sıcaklık (okunabiliyorsa), bellek, depolama, veritabanı boyutu, sunucu saati ve saat dilimi. 5 saniyede bir yenilenir.
- **Yönetici uyarıları:** MQTT aracısı kapalı, TX6 çok ısındı, depolama veya bellek azaldı, işlemci uzun süre yoğun, sunucu saati telefondan farklı ve "Sunucuya ulaşılamıyor" (TX6 kapalı veya ağda değil) ana sayfanın üstünde çıkar.
- **Günlük:** "Bağlantılar" (Mosquitto kaydı: cihaz giriş hataları) ve "Sunucu" (sunucu çıktısı) görünümleri eklendi.
- Cihazlar ekranında bazı kurulumlarda çıkan "Cannot set properties of null" hatası giderildi.
- Oda ünitesi 2.5.1: grafik geçmişi ayrıştırması daha güvenli. Yükleyici uyarı metni telefon için güncellendi.

## 1.10.0 - 2026-12-03
- **Cihazlar ekranı yenilendi:** Oda ve kombi ünitesi de listede. Cihaza dokununca özelliğine göre detay açılır: oda ünitesinde sensör seçimi, kalibrasyon ve sihirbaz, donanım ayarı, yazılım güncelleme; her cihazda adı değiştirme. Ayarlar'daki Cihazlar sekmesi kalktı.
- **Cihaz ekle** artık seçenekli: temel yazılımlı ESP, boş ESP'ye yazılım yükle, Sonoff / eWeLink, Tasmota, kendi yaptığım.
- Uyarı kutusu tek satırlık özet, dokununca açılır. Başlık ve Düzenle satırı sıkılaştırıldı. Tablet menüsü daha dar ve daraltılabilir.
- **Günlük sekmesi (yönetici):** Sunucu ve cihaz olayları, hatalar; kopyala ve temizle.
- **Cihaz yükleyici panelden:** Ayarlar > Sistem > Cihaz yükleyici (yönetici). Dosya indirmek gerekmez.
- Kurulum bitince "Yeni cihaz bulundu" kutusu takılı kalmaz.
- Sunucu, oda ünitesi ekranındaki grafik için son 8 saati saklar; cihaz yeniden açılınca grafik eski verilerle dolar, kapalı kalınan süre boş görünür.
- **Cihaz yazılımı (oda/pilli oda 2.5.0, kombi/genel 2.4.0, temel 1.1.0):** Durum LED'i (hızlı: Wi-Fi'a bağlanıyor, çift kısa: sunucuya bağlanamıyor, yavaş: kurulum ağı, 3 sn'de bir nabız: bağlı). Wi-Fi denemesi 25 sn arayla yapılır ve modem uykusu kapatıldı (yeniden açılışta bağlanma sorunu). Donanım ayarı uygulanınca oluşan komut-yanki döngüsü (bağlantı kopup gelme) giderildi. Kurulum sayfasına "Şifreyi göster" eklendi.

## 1.9.0 - 2026-12-03
- **Ana ekran kartlarla:** Termostat, hızlı ayar, tatil modu, geçmiş, ısıtma süresi, oda sıcaklığı, kombi durumu, her cihaz (priz, röle, sensör) ve kamera kutuları birer karttır. "Düzenle" ile kart ekler, kaldırır, sırasını ve boyutunu (küçük, orta, büyük, tam genişlik) seçersin. Büyük sensör kartı 24 saatlik grafik gösterir. Priz ve röle kartından doğrudan aç / kapat yapılır.
- Düzen telefon ve tablet için ayrı, o cihazın tarayıcısında saklanır.
- Kadranda dokununca çıkan beyaz çerçeve kaldırıldı.

## 1.8.1 - 2026-12-03
- **Yeni arayüz kabuğu:** Telefonda alt sekme çubuğu, tablette (900 px ve üstü) solda kenar menüsü. Daha sakin renkler, düz kartlar ve 10 px köşeli düğmeler.
- **Ayarlar sekmeli:** Termostat, Cihazlar, Bildirim ve hesap, Sistem. Güncelleme olan sekmede turuncu nokta çıkar. Son açılan sekme hatırlanır.
- **Kameralar sekmesi (hazırlık):** 1, 2 veya 3 sütunlu canlı görüntü ızgarası ve ana ekranda kısayol kartı. Kamera bağlantısı henüz yok. V380 Pro kameraların RTSP veya ONVIF desteği modele göre değişir, model bilgisi gelince eklenecek.
- Cihazlar sayfası tablette iki, geniş ekranda üç sütun.

## 1.8.0 - 2026-12-02
- **Temel yazılım:** Cihaza USB ile bir kez küçük "temel yazılım" yazılır (ESP-12 ve ESP-01 / Sonoff için ayrı). Cihaz panelde "Yeni cihaz bulundu" olarak çıkar, sen ne olarak kullanılacağını (oda ünitesi, pilli oda, kombi, priz / röle / sensör) ve ekran, sensör, tema varyasyonunu seçip onaylarsın; sunucu o rolün yazılımını ve ayarlarını cihaza kablosuz yükler. Ayrıntı: TEMEL.md.
- **Uzaktan donanım ayarı:** Çalışan cihazların ekran, ekran teması, sensör ve pin ayarları panelden değişir (cihaz kartında "Donanım ayarı"). USB gerekmez.
- **Güncelleme noktası:** Yazılımı eski kalan cihazın kartında ve Cihazlar sekmesinde nokta çıkar, "Güncelle" ile sunucu yeni yazılımı yükler.
- Yükleyicide "Temel yazılım" seçenekleri eklendi, MQTT parolası artık yazılmıyor.
- Cihaz yazılımları: oda ve pilli oda 2.4.0, kombi ve genel 2.3.0, temel 1.0.0. 4 MB'lık kartlar için kombi ve genel cihaz yazılımı ayrı derlendi.

## 1.7.0 - 2026-12-02
- **Cihaz eşleştirme: MQTT parolası artık elle yazılmaz.** Panelde Ayarlar > Cihaz eşleştirme > "Eşleştirmeyi aç (10 dk)" düğmesine bas, sonra yeni cihazı aç ve kurulum sayfasına yalnızca Wi‑Fi adı ve şifresini yaz. Cihaz TX6'yı ağda kendisi bulur, kendi MQTT bilgisini alır ve kaydeder. Eşleştirme penceresi kısa sürelidir, yalnızca ev ağından ve yalnızca oda, kombi ve genel cihaz rolleri için çalışır.
- Cihaz yazılımları: oda ve pilli oda 2.3.0, kombi ve genel cihaz 2.2.0. Kurulum sayfasında sunucu bilgileri "Gelişmiş" bölümüne taşındı. Oda ünitesi ekranı eşleşme beklerken bunu gösterir.
- Güncelleme için: panelden Sistem güncelleme, sonra Cihaz yazılımı bölümünden cihazları güncelle. Zaten çalışan cihazların ayarları korunur, yeniden eşleştirmeye gerek yoktur.

## 1.6.0 - 2026-12-02
- **Oda ünitesi (prizli ve pilli, yazılım 2.2.0): ekran ve görünüm seçilebilir.** OLED 0.42 / 0.66 / 0.69 / 0.91 / 0.96 / 1.3 inç, Nokia 3310/5110 (84×48), nokta matris 32×8 ve 8×8 (MAX7219). Görünümler: klasik, büyük, detay, grafik (son 8 saat), dönen ve kayan yazı. Kurulum sayfasındaki Donanım bölümünden seçilir, yazılım değiştirmek gerekmez. Ayrıntı: EKRANLAR.md.
- Ekran ters duruyorsa 180 derece çevirme seçeneği, Nokia için arka ışık pini.
- Kurulum modunda her ekran bağlanılacak Wi‑Fi bilgisini gösterir.

## 1.5.2 - 2026-12-01
- Haven UI kit'inden esinlenen rötuş: rakamlar ve başlıklar için Space Grotesk (uygulamayla birlikte gelir, SIL OFL), hap biçimli düğmeler ve kaydırıcılar.

## 1.5.1 - 2026-12-01
- **Tablet panosu:** geniş ekranda (900 px ve üstü) sol yan menü, büyük kadran, saat, tam ekran düğmesi ve çok sütunlu kartlar. Duvara asılan tablet için.
- Ana sayfaya özet kutucukları (nem, mod, bugünkü ısıtma süresi, pil ya da hedefe fark).
- Daha profesyonel ölçek: düğmeler, form alanları, menü ve yazılar küçültüldü.

## 1.5.0 - 2026-12-01
- **Yeni arayüz:** yuvarlak sıcaklık kadranı (halkayı sürükleyerek veya ±düğmeleriyle hedef ayarı; mevcut ısı ile hedef arasındaki fark halkada renkli görünür), kombi çalışırken arka planda kehribar ışık, alttan yükselen yüzey, yüzen alt menü, sade cihaz kartları ve aç-kapa düğmeleri. Açık/koyu tema.
- Yazı tipi uygulamayla birlikte gelir (Bricolage Grotesque, internet gerekmez).
- Tatil modu kapalı başlayan bölüme alındı. Metinler sadeleşti ("Kombi çalışıyor", "Oda ünitesi bağlı").
- TX6: açılışta otomatik başlatma betiği ağı bekleyip sunucuyu başlatır ve `logs/boot.log` tutar.

## 1.4.1 - 2026-11-30
- Cihaz yazılımı kartı: sürümünü bildirmeyen eski yazılımlı cihazlar için yanıltıcı "Yükle" düğmesi kaldırıldı; "bir kez USB ile yükle" uyarısı gösteriliyor.

## 1.4.0 - 2026-11-30
- Tüm cihaz yazılımları yeni sisteme taşındı (v2.1): **Genel cihaz** (priz, röle, Sonoff Basic/TH/Mini, ESP-01, sensör, OLED) ve **Pilli oda ünitesi** (2×AA ve 18650 sürümleri). Wi-Fi/sunucu bilgisi artık kodda değil, telefondaki kurulum sayfasında.
- **Donanım ayarı kurulum sayfasından:** röle/buton/LED/sensör pinleri, sensör türü (DS18B20, DHT11/22, AHT10, SHT3x), OLED türü (SH1106/SSD1306), pil türü. Sonoff ve ESP-01 için hazır profiller.
- Enerjiyi 3 kez hızlıca aç-kapa (pilli ünitede RESET'e 3 kez bas) ile kurulum sayfasını istediğin zaman açabilirsin.
- Panelden güncelleme artık genel cihazları ve pilli oda ünitesini de kapsıyor (pilli ünite uyanınca günceller).
- Yükleyici uygulaması 5 yazılım içerir. Yeni belge: URUN-GAMI.md (PDF portföyü ile karşılaştırma ve yol haritası).
- Oda, kombi yazılımları 2.1.0: kurulum sayfasına hızlı açma ve (oda için) pin/ekran seçimi eklendi. Panelde Ayarlar > Cihaz yazılımı'ndan güncelle, önce oda ünitesinde dene.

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
