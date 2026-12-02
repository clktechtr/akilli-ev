# Temel yazılım: cihazı bir kez yaz, gerisini panelden yap

Cihaza USB ile **bir kez** küçük bir "temel yazılım" yazarsın. Sonrası tamamen panelden ve kablosuz olur: cihazın ne olarak kullanılacağını sen seçersin, sunucu (TX6) o işin yazılımını ve ayarlarını cihaza yükler.

## 1. İlk kurulum (cihaz başına bir kez)

1. Panelde **Ayarlar > Cihaz eşleştirme > Eşleştirmeyi aç (10 dk)** düğmesine bas.
2. Yükleyiciyi aç (`http://TX6_IP:3000/yukleyici.html`, Chrome veya Edge). Cihazına uygun **Temel yazılım**'ı seç:
   - **ESP-12 / NodeMCU** (4 MB): oda ünitesi, pilli oda ünitesi, kombi, priz / röle / sensör olabilir.
   - **ESP-01 / Sonoff** (1 MB): kombi ya da priz / röle / sensör olabilir.
3. Cihaz yazıldıktan sonra telefonla **AkilliEv-TEMEL-xxxx** ağına bağlan (şifre `akilliev1`), açılan sayfaya sadece Wi‑Fi adı ve şifreni yaz, Kaydet.
4. Cihaz Wi‑Fi'a bağlanınca TX6'yı kendisi bulur ve panelde **Cihazlar** sekmesinde **Yeni cihaz bulundu** kutusu çıkar.

## 2. Ne olarak kullanılacağını seç

Kutudan **Bu cihaz ne olarak kullanılacak?** listesini seç. Seçime göre varsayılan donanım gelir:

| Seçim | Varsayılan |
|---|---|
| Oda ünitesi / pilli oda ünitesi | OLED 1.3" ekran, klasik görünüm, AHT10/DS18B20 sensör pinleri |
| Kombi ünitesi | Röle (sabit) |
| Priz / röle / sensör | İlk hazır profil. Adını sen yazarsın |

İstersen **Hazır profil** listesinden başka bir ekran (OLED boyutları, Nokia 3310, nokta matris) veya sensör seç. **Ekran teması** (klasik, büyük sıcaklık, detaylı, grafik, dönen, kayan yazı) ve pinler "Ayrıntılar" bölümündedir. **Onayla ve yükle**'ye bas. Cihaz yazılımı kablosuz indirir (yaklaşık bir dakika), seçilen rolde yeniden başlar ve panelde cihaz listesine girer.

## 3. Sonradan: güncelleme ve ayar değiştirme

- **Güncelleme:** Yeni yazılım gelince (Ayarlar > Sistem güncelleme ile TX6 güncellenince) ilgili cihazın kartında turuncu bir **nokta** ve **Güncelle** düğmesi çıkar, Cihazlar sekmesinin üstünde de nokta görünür. Düğmeye basıp onaylarsan sunucu yeni yazılımı cihaza yükler.
- **Donanım ayarı:** Cihaz kartında (oda ünitesi için Ayarlar > Cihaz yazılımı satırında) **Donanım ayarı**: ekran, ekran teması, sensör ve pinleri değiştir, **Ayarları uygula**'ya bas. Cihaz kaydeder ve yeniden başlar. USB gerekmez.
- Pilli cihaz uykuda olduğu için komutu bir sonraki uyanışta (birkaç dakika) uygular.

## 4. Kural ve sınırlar

- Yongaya göre **iki grup** vardır: ESP-12 (4 MB) ve ESP-01 / Sonoff (1 MB). Bir cihaz kendi grubunun yazılımlarına dönüşebilir. ESP-01'i oda ünitesi yapamazsın (ekran yazılımı sığmaz). Rol değiştirmek için cihazı panelden silip temel yazılımı yeniden yazman gerekir (sonraki sürümde panelden "temele dön" eklenecek).
- Bu özellik yalnızca TX6 / Termux kurulumunda çalışır (parolalar sunucu dosyasında durur).
- Kurulum yarıda kalırsa (elektrik gitti, indirme bozuldu) cihaz eski ayarına döner ve kutuda yeniden görünür.
- Güvenlik: Eşleştirme penceresi 10 dakikadır. Parola yalnızca o cihaza özel MQTT konusundan gider ve sadece ev ağında dolaşır.
