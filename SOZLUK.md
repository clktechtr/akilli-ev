# Sözlük (bilmediğin terimler)

| Terim | Ne demek |
|---|---|
| **ESP8266 / ESP-01 / ESP-12** | Wi-Fi'li küçük, ucuz mikrodenetleyici çipi/modülü. ESP-01 çok küçük (2 pin), ESP-12 daha çok pinli. Kodu içine yüklersin, kendi başına çalışır. |
| **Firmware / yazılım** | ESP'nin içine yüklediğin program (`.ino` dosyaları). |
| **Arduino IDE** | Kodu derleyip ESP'ye yüklediğin program. |
| **Derlemek (compile)** | Kodu ESP'nin anlayacağı biçime çevirmek. "Doğrula" düğmesi bunu yapar. |
| **Yüklemek (upload/flash)** | Derlenmiş kodu ESP'nin belleğine yazmak. |
| **USB-TTL dönüştürücü** | Bilgisayarın USB'sini ESP'nin seri (TX/RX) pinlerine çeviren küçük kart (CH340, CP2102, FT232). Yükleme için gerekir. |
| **Seri Monitör** | Arduino IDE'de ESP'nin gönderdiği yazıları (log) gördüğün pencere. Hız **115200 baud** olmalı. |
| **GPIO** | ESP'nin genel amaçlı pinleri. "GPIO2" 2 numaralı pin. Adaptör kartlarında etiket (D4) farklı olabilir. |
| **3,3 V / 5 V** | Elektrik gerilimi. ESP **3,3 V** ile çalışır. 5 V doğrudan verirsen yanar. |
| **GND** | Eksi (toprak) hattı. Tüm parçaların GND'si ortak bağlanır. |
| **TX / RX** | Seri haberleşme pinleri (gönder/al). Çapraz bağlanır: TX→RX, RX→TX. |
| **I2C (SDA/SCL)** | İki kabloyla birden fazla sensör/ekranı bağlama yöntemi. OLED ve AHT10 böyle bağlanır. |
| **Pull-up (çekme) direnci** | Bir pini 3,3 V'a bağlayan direnç (DS18B20 için 4,7 kΩ). Hat boşken yüksek seviyede kalmasını sağlar. |
| **DS18B20 / AHT10 / DHT11** | Sıcaklık sensörleri. DS18B20 hassas (0,1 °C), AHT10 sıcaklık+nem, DHT11 kaba (1 °C). |
| **OLED (SH1106/SSD1306)** | Küçük ekran. 1,3" olan SH1106, 0,96" olan SSD1306'dır. |
| **Röle** | Elektrikle çalışan anahtar. Kombiyi "ısıt" konumuna getirir. |
| **Low-trigger / high-trigger** | Rölenin hangi seviyede çektiği. Low-trigger: pin düşükken çeker. Koddaki `RELAY_ACTIVE_LOW` bunu belirler. |
| **COM / NO / NC** | Röle çıkış uçları: ortak / normalde açık / normalde kapalı. Kombi için COM ve NO kullanılır. |
| **Kuru kontak** | Gerilim taşımayan, sadece iki ucu birleştirip ayıran anahtar bağlantısı. |
| **Histerezis** | Termostatın sık açılıp kapanmaması için bırakılan aralık. 0,3 °C ise hedef 22,0 iken 21,7'nin altında açılır. |
| **Hedef sıcaklık (setpoint)** | Odanın ulaşmasını istediğin sıcaklık. |
| **Wi-Fi 2,4 GHz** | ESP8266'nın tek desteklediği Wi-Fi bandı. 5 GHz ağlara bağlanmaz. |
| **MQTT** | Cihazların birbirine küçük mesajlar yolladığı hafif haberleşme yöntemi. |
| **Broker (Mosquitto)** | MQTT mesajlarını dağıtan sunucu programı. |
| **Konu (topic)** | MQTT mesajının adresi, örn. `ev1/oda/sicaklik`. |
| **Retained** | Mesajın broker'da saklanması: yeni bağlanan cihaz son değeri hemen alır. |
| **LWT** | Cihaz beklenmedik koparsa broker'ın yayınladığı "çevrimdışı" mesajı. |
| **API** | Sunucudaki program: panel ve MQTT arasındaki köprü, kullanıcıları ve geçmişi yönetir. |
| **Panel / PWA** | Telefonda açtığın uygulama sayfası. PWA, "ana ekrana ekle" ile uygulama gibi çalışan web sitesidir. |
| **APK** | Android uygulama dosyası. Panelden Capacitor ile üretilebilir (README 7). |
| **Docker / compose** | Sunucu programlarını hazır paketlerle (kapsayıcı) çalıştıran araç. `docker compose up -d` hepsini başlatır. |
| **WSL** | Windows içinde Linux çalıştıran özellik. Komutlar orada yazılır. |
| **Terminal / komut satırı** | Komut yazdığın pencere (Windows'ta Ubuntu veya PowerShell, Mac'te Terminal). |
| **VM** | Sanal makine: bulutta kiraladığın (ücretsiz) bilgisayar. |
| **Oracle Cloud Always Free** | Oracle'ın ücretsiz kalıcı sanal makine hizmeti. |
| **DuckDNS** | Ücretsiz alan adı hizmeti (`evim.duckdns.org`). |
| **Cloudflare Pages** | Paneli ücretsiz yayınlayan hizmet. |
| **Caddy** | Sunucuda https sertifikasını otomatik alan program. |
| **TLS / https / 8883** | Şifreli bağlantı. MQTT'nin şifreli portu 8883'tür. İnternete açılan her şey şifreli olmalı. |
| **Sertifika doğrulama** | Cihazın bağlandığı sunucunun gerçekten senin sunucun olduğunu kontrol etmesi (`TLS_VERIFY`). |
| **Let's Encrypt** | Ücretsiz https sertifikası veren kuruluş. |
| **CORS** | Tarayıcının, bir sitenin başka adresten veri çekmesine izin kuralı. Panel adresi sunucuda izin listesinde olmalı. |
| **DHCP rezervasyonu** | Router'da bir cihaza hep aynı yerel IP'yi vermek. |
| **IP adresi** | Ağdaki cihazın adresi (örn. 192.168.1.50). |
| **Port** | Bir IP üzerindeki kapı numarası (örn. 1883, 3000, 8883). |
| **Güvenlik duvarı (firewall)** | Hangi bağlantılara izin verileceğini belirleyen koruma. |
| **OTA** | Kablosuz (Wi-Fi ile) yazılım güncelleme. |
| **Derin uyku (deep sleep)** | ESP'nin neredeyse hiç enerji harcamadan uyuması (pilli ünite). |
| **Tasmota** | Sonoff ve benzeri cihazlar için açık kaynak hazır yazılım. |
| **Sonoff** | Çin yapımı popüler akıllı röle/priz markası. |
| **eWeLink** | Sonoff'un kendi uygulaması ve bulutu. |
| **Köprü (bridge)** | Evdeki küçük MQTT sunucusunun cihazları buluta taşıması (Tasmota için). |
| **Kalibrasyon** | Sensör hatasını referans termometreye göre düzeltmek (offset/eğim). |
| **Offset / gain** | Kalibrasyon: sabit fark (offset) ve ölçek farkı (eğim). |
| **JWT** | Giriş yaptıktan sonra panelin kimliğini kanıtlayan anahtar (sen görmezsin). |
| **VAPID / Web Push** | Telefona bildirim göndermede kullanılan standart ve anahtar. |
