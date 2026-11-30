# Sorun giderme rehberi

Belirtiyi bul, sırayla önerileri dene. Numaralar BASLANGIC.md'deki "Olmazsa" notlarına karşılık gelir. Çözemezsen sayfanın sonundaki **"Bana nasıl yazarsın"** bölümüne göre bilgileri topla ve gönder.

**İçindekiler**
1. Arduino IDE ve derleme
2. Yazılım yükleme (USB-TTL), Seri Monitör
3. Sunucu (Docker, Mosquitto, API)
4. Panel (telefon/tarayıcı)
5. Wi-Fi ve MQTT bağlantısı (cihaz tarafı)
6. Oda ünitesi (sensör, ekran, butonlar)
7. Kombi ünitesi ve röle
8. Gerçek sunucu (Oracle, DuckDNS, sertifika)
9. Kendi priz/röle/sensör cihazı (Genel cihaz)
10. Sonoff ve hazır ürünler (Tasmota, köprü)
11. Pilli oda ünitesi
12. Kablosuz güncelleme (OTA) ve sertifika doğrulama
13. Uyarılar ve bildirim
14. Genel: logları okuma, sıfırlama, yedek

---

## 1. Arduino IDE ve derleme

### 1.1 Arduino IDE açılmıyor / kurulmuyor
- Windows: sürüm 10 veya 11 olmalı. Yöneticiden çalıştırmayı dene.
- Kurulum sırasında "sürücü yüklensin mi" sorusuna **Evet** de.
- Bilgisayarı yeniden başlat. Hâlâ açılmıyorsa eski sürüm yerine "Arduino IDE 2.3.x" dene.

### 1.2 Kart paketi (esp8266) kurulmuyor
| Belirti | Çözüm |
|---|---|
| Kart Yöneticisi'nde `esp8266` bulunmuyor | Tercihler'deki "Ek Kart Yöneticisi URL'leri" kutusuna adresi doğru yazdığını kontrol et (`https://arduino.esp8266.com/stable/package_esp8266com_index.json`), Tamam de, IDE'yi **kapatıp tekrar aç**. |
| İndirme takılıyor / hata veriyor | İnternet bağlantını, VPN/güvenlik yazılımını kontrol et. Tekrar dene. Kurumsal ağda engel olabilir, telefon hotspot'u ile dene. |
| "Disk alanı yetersiz" | Pakete 400 MB boş yer ver. |
| Paket yüklü ama Araçlar → Kart içinde yok | IDE'yi yeniden başlat. |

### 1.3 Kütüphane bulunamıyor
Derleme hatası şuna benzer: `fatal error: PubSubClient.h: No such file or directory`.
- **Dosya adından kütüphaneyi bul ve kur:**

| Hata metninde geçen | Kurulacak kütüphane |
|---|---|
| `PubSubClient.h` | PubSubClient |
| `ArduinoJson.h` | ArduinoJson (7.x) |
| `U8g2lib.h` | U8g2 |
| `OneWire.h` | OneWire |
| `DallasTemperature.h` | DallasTemperature |
| `Adafruit_AHTX0.h` | Adafruit AHTX0 (+ BusIO, Unified Sensor) |
| `DHT.h` | DHT sensor library (Adafruit) |
| `Adafruit_Sensor.h` | Adafruit Unified Sensor |
| `Adafruit_BusIO...` | Adafruit BusIO |
- Kütüphane Yöneticisi'nde arama yaparken tam adı yaz.
- Kurduktan sonra IDE'yi yeniden başlatmak gerekebilir.

### 1.4 Derleme hataları (kırmızı hata)
Çıktının **en üstündeki ilk hata satırına** bak, alttakiler genelde onun sonucu.

| Hata | Anlamı / Çözüm |
|---|---|
| `'ThermoInput' does not name a type` (veya `'Btn' does not name a type`) | Eski dosya sürümü. Arduino IDE, fonksiyon bildirimlerini otomatik üretip yapının (struct) tanımından önce koyuyor. Güncel `kombi_unit.ino` ve `oda_unit.ino` dosyalarında yapı en üste taşındı; yeni zip'teki dosyaları kullan. Dosyada `THERMO-TYPES-BEGIN` satırı varsa güncel sürümdür. |
| `Some indexes could not be updated. Download failed ... arduino.esp8266.com ... forcibly closed` | Bulunduğun ağ (iş yeri, okul) bu siteyi engelliyor. Kart paketi zaten kuruluysa **önemsiz uyarıdır**, derleme ve yükleme çalışır. Yeni kart paketi indirmen gerekirse evdeki ağda dene. |
| `... does not name a type` / `was not declared in this scope` | Genelde bir kütüphane eksik veya yanlış sürüm. Önce 1.3'e bak. Kodu elle düzenlediysen silinmiş noktalı virgül/parantez olabilir. |
| `JsonDocument` ile ilgili hatalar | ArduinoJson 6.x yüklü. 7.x kur: Kütüphane Yöneticisi'nde ArduinoJson'ı bul, sürümü 7.x seç. |
| `#error Bu Sonoff modelinde sensor yok` | Bu Sonoff modelinde sensör yok. `SENSOR_TYPE SENSOR_NONE` yap (TH modeli için `BOARD_SONOFF_TH` seç). |
| `Sketch too big` / `section ... will not fit in region` / `text section exceeds` | Flash Size ayarı yanlış veya küçük. Araçlar → Flash Size: kombi/cihaz için **1MB (FS:none OTA:~502KB)**, oda için **4MB (FS:2MB OTA:~1019KB)**. ESP-01 512 KB ise bana yaz. |
| `Error compiling for board Generic ESP8266 Module.` | Bu satır sadece "hata var" der, asıl hata yukarıdadır. |
| `exit status 1` ve yukarıda `ca_isrg.h: No such file` | `ca_isrg.h` `.ino` ile aynı klasörde olmalı. Zip'teki klasör yapısını bozma. |
| `multiple definition` | Aynı kodu iki kez yapıştırmış olabilirsin. Dosyayı zip'ten yeniden al. |
| `Invalid library found` uyarıları | Zararsız. Hata değildir. |
| `'WiFiClientSecure' ... BearSSL` | ESP8266 paketi 3.x olmalı. Kart Yöneticisi'nden 3.1.2 kur. |
| Sarı uyarılar (`warning:`) | Yok say. Sadece `error` önemlidir. |
| `Sketch dosyası ve klasör adı aynı olmalı` | `oda_unit.ino` dosyası `oda_unit` klasöründe durmalı. Dosyayı başka klasöre taşıdıysan geri koy. |

---

## 2. Yazılım yükleme (USB-TTL) ve Seri Monitör

### 2.1 Port (COM) listede görünmüyor
1. USB kablosunu değiştir. Bazı kablolar yalnızca şarj eder (veri taşımaz). En sık sebep budur.
2. Başka USB girişine tak. USB hub kullanıyorsan doğrudan bilgisayara tak.
3. Sürücü kur: dönüştürücü üzerindeki çip adına bak (CH340, CP2102, FT232). Üreticisinin sürücüsünü kur, bilgisayarı yeniden başlat.
4. Windows → Aygıt Yöneticisi → "Bağlantı Noktaları (COM ve LPT)" altında görünüyor mu? Sarı ünlem varsa sürücü sorunu.
5. Linux: `sudo usermod -aG dialout $USER`, sonra çıkış-giriş yap. Hâlâ yoksa `ls /dev/ttyUSB*` komutuna bak.
6. Mac: Güvenlik ayarlarında sürücüye izin ver (CH340 için), yeniden başlat.

### 2.2 Yükleme hatası: `Connecting........_____` veya `Timed out waiting for packet header`
ESP yükleme moduna girmiyor veya haberleşemiyor. Sırayla kontrol et:

| Kontrol | Nasıl |
|---|---|
| **GPIO0 GND'ye bağlı mı?** | Yükleme sırasında GPIO0 GND'de olmalı ve ESP **bu bağlantıyla** açılmalı/resetlenmeli. Önce GPIO0'ı bağla, **sonra** USB'yi tak (veya RST'ye bas). |
| **TX-RX çapraz mı?** | USB-TTL **TX** → ESP **RX**, USB-TTL **RX** → ESP **TX**. Düz (TX→TX) bağlarsan çalışmaz. |
| **Besleme** | USB-TTL 3,3 V pini bazen ESP'yi besleyemez (özellikle ESP-01). ESP resetleniyor olabilir. Ayrı 3,3 V adaptör (en az 300 mA) kullan. Ortak GND bağla. |
| **EN/CH_PD** | ESP-01'de CH_PD, ESP-12'de EN 3,3 V'a bağlı olmalı. |
| **GPIO15 (ESP-12)** | GND'ye (10 kΩ) bağlı olmalı. |
| **Kablolar** | Jumper kabloların bir kısmı kopuk olabilir. Yedek kablo dene. |
| **Hız** | Araçlar → Upload Speed: **115200** yap. |
| **Port** | Doğru port mu? Başka program (Seri Monitör, başka IDE penceresi) portu kullanıyor olabilir, kapat. |
| **Seviye** | USB-TTL 3,3 V konumunda olmalı (5 V değil). |

ESP-01 + röle modülünde: Röle modülünün ESP-01'i beslemesi yetmeyebilir ve röle yükü yükleme sırasını bozar. Yazılımı ESP-01'i röle modülünden **çıkarıp** yükle.

### 2.3 Yükleme başarılı ama cihaz çalışmıyor / sürekli yeniden başlıyor
| Belirti | Çözüm |
|---|---|
| Yükleme bitti ama bir şey olmuyor | **GPIO0'ı GND'den ayır** ve ESP'yi yeniden başlat (USB'yi çıkarıp tak). GPIO0 GND'de kalırsa her seferinde yükleme moduna girer. |
| Sürekli reset (Seri Monitör'de tekrar tekrar başlangıç) | Besleme yetersiz (en sık sebep). 3,3 V ölç. Kapasitör (100–470 µF) ekle. Daha güçlü adaptör kullan. |
| `Exception (28)`, `Exception (29)`, `Soft WDT reset` + yığın izi | Genelde yazılım ayarı veya sensör hatası. Flash Size ayarını kontrol et, yazılımı yeniden yükle, bana yığın izini yaz. |
| `ets_main.c` / `rst cause:2, boot mode:(1,6)` döngüsü | GPIO0 veya GPIO2 yanlış seviyede, GPIO15 yüksek. DONANIM.md bölüm 3'e bak. |
| Röle bağlı olunca açılmıyor | GPIO2 açılışta yüksek olmalı. Low-trigger röle modülü kullan, veya `RELAY_ACTIVE_LOW`'u modülüne göre ayarla. |

### 2.4 Seri Monitör boş veya çöp karakter
- Sağ alttaki hızı **115200 baud** yap.
- Yükleme bitince bir kez **reset** (USB'yi çıkar-tak). Bazı kartlar yüklemeden sonra kendini sıfırlamaz.
- Çöp karakterlerle başlayıp sonra düzgün yazıya geçiyorsa normal: ESP'nin açılış mesajı 74880 baud'dadır, sonra yazılım 115200'e geçer.
- Tamamen boşsa: `SERIAL_DEBUG` false yapılmış olabilir (true yap). ESP-01'de GPIO1/GPIO3 USB-TTL'e doğru bağlı mı (RX/TX çapraz)? TX bağlı olmayabilir.
- Yazı geliyor ama anlamsız: baud yanlış.

### 2.5 Linux: `Permission denied: '/dev/ttyUSB0'`
`sudo usermod -aG dialout $USER` yaz, çıkış-giriş yap.

---

## 3. Sunucu (Docker, Mosquitto, API)

### 3.1 Docker kurulumu ve çalıştırma
| Hata | Çözüm |
|---|---|
| `docker: command not found` | Docker kurulu değil veya WSL'de entegrasyon kapalı. Docker Desktop → Settings → Resources → **WSL integration** → Ubuntu'yu aç, Apply. Terminali kapatıp aç. |
| `Cannot connect to the Docker daemon` | Docker Desktop çalışmıyor. Aç, "Engine running" olana kadar bekle. Linux'ta `sudo systemctl start docker`. |
| `permission denied while trying to connect to the Docker daemon socket` | `sudo usermod -aG docker $USER` yaz, çıkış-giriş yap. Geçici: komutun başına `sudo` koy. |
| Windows'ta WSL yok | PowerShell (yönetici): `wsl --install`, yeniden başlat. |
| Sanallaştırma kapalı hatası | BIOS'ta "Virtualization / SVM / VT-x" seçeneğini aç. |
| `failed to resolve source metadata ... registry-1.docker.io ... dialing` / `failed to do request: Head "https://registry-1.docker.io/..."` | Docker, imajı indirmek için Docker Hub'a ulaşamıyor (kurulum betiğinde sorun yok). Sırayla dene: (1) Windows'ta tarayıcıda internet var mı? (2) Ubuntu'da `curl -sI https://registry-1.docker.io/v2/ \| head -3` → `401` görürsen ulaşılıyor. (3) Docker Desktop simgesi → **Restart**. (4) Docker Desktop → Settings → **Docker Engine** → süslü parantez arasına `"dns": ["8.8.8.8", "1.1.1.1"]` ekle → Apply & restart. (5) VPN/antivirüs HTTPS taramasını kapat; Settings → Resources → **Proxies** içinde eski proxy varsa kapat. (6) Telefon hotspot'una bağlanıp bir kez indir (~200 MB), sonra eve dön. |
| `unknown shorthand flag: 'c' in -compose...` | Komutta `docker -compose` diye boşluk kalmış. Doğrusu `docker compose -f docker-compose.local.yml up -d --build` (`docker` ile `compose` arası boşluk, `docker-compose.local.yml` tek parça). |
| Komut satırına ```` ``` ```` veya `bash` yapıştırdım | Rehberdeki ``` işaretleri komut değil. Sadece kutunun **içindeki** satırı yaz. |
| `no matching manifest for linux/arm64` | Bu rehberdeki imajlar ARM'da da var. Docker'ı güncelle. |

### 3.2 `./setup.sh` sorunları
| Hata | Çözüm |
|---|---|
| `Permission denied` | `chmod +x *.sh` |
| `bad interpreter: /usr/bin/env bash^M` | Dosya Windows satır sonuyla kaydedilmiş. Zip'i WSL içinde aç (Windows Not Defteri'yle düzenleyip kaydetme). Gerekirse `sed -i 's/\r$//' *.sh`. |
| `.env zaten var` | Daha önce kurulmuş. Sıfırdan kurmak için: `.env`, `mosquitto/passwd`, `mosquitto/acl` dosyalarını sil, tekrar çalıştır. (Veriler `api-data` içinde kalır, silmezsen eski kullanıcılar durur.) |
| `docker: command not found` | 3.1'e bak. |
| `openssl kurulu değil` | `sudo apt install openssl` |
| `sudo` parola sorar | Linux/WSL kullanıcı şifreni yaz. |

### 3.3 API (`/api/health`) cevap vermiyor
```bash
docker compose -f docker-compose.local.yml ps
docker compose -f docker-compose.local.yml logs api
```
| Logda | Çözüm |
|---|---|
| `JWT_SECRET` hatası | `.env` yok veya bozuk. 3.2'ye bak. |
| `Cannot find module` | `docker compose ... up -d --build` ile yeniden derle. |
| `EADDRINUSE` / `address already in use` / `port is already allocated` | 3000 portunu başka program kullanıyor. Onu kapat, veya `docker-compose.local.yml` içinde `"3000:3000"` satırını `"3001:3000"` yap (sonra API adresi ve `config.js` 3001 olur). |
| `SQLITE_CANTOPEN` / izin hatası | `api-data` klasörü izinleri: `sudo chown -R 1000:1000 api-data` |
| `mqtt` hatası: `ECONNREFUSED` | Mosquitto açık değil (3.4'e bak). |
| `{"ok":true,"mqtt":false}` | API çalışıyor ama MQTT'ye bağlanamıyor. Mosquitto'yu kontrol et (3.4), parolaları kontrol et. |

Yeniden başlatma: `docker compose -f docker-compose.local.yml up -d --build`

### 3.4 Mosquitto (MQTT) çalışmıyor
```bash
docker compose -f docker-compose.local.yml logs mosquitto
```
| Logda | Çözüm |
|---|---|
| `Unable to open pwfile` / `Permission denied` / sürekli `Restarting` | Dosya sahibi: `sudo chown 1883:1883 mosquitto/passwd mosquitto/acl && sudo chmod 600 mosquitto/passwd mosquitto/acl`, sonra `docker compose -f docker-compose.local.yml restart mosquitto` |
| `Error: Invalid ACL` / `acl_file` | `./make-acl.sh ev1 --restart` ile ACL'yi yeniden üret. |
| `Client ... not authorised` | Parola veya yetki hatası: cihazın kullanıcı adı/parolası yanlış, ya da konuya yazma yetkisi yok. Cihaz kodları ve `MQTT_USER`'ı kontrol et. |
| `Socket error on client ... disconnecting` | Genelde cihaz bağlanıp koptu (zayıf Wi-Fi). Cihazın seri çıktısına bak. |
| `Address already in use` | 1883 portunu başka bir MQTT programı kullanıyor (bilgisayarında kurulu başka Mosquitto olabilir). Onu kapat. |

### 3.5 Telefon/ESP sunucuya ulaşamıyor (yerel test)
- Bilgisayar, telefon ve ESP **aynı Wi-Fi'de mi?** Misafir ağı/AP izolasyonu olan ağlarda cihazlar birbirini göremez.
- `BILGISAYAR_IP` doğru mu? Windows'ta `ipconfig`. WSL içinden `hostname -I` yanlış adres verir.
- Windows güvenlik duvarı: 1883, 3000, 8080 TCP portlarına **özel ağ** için izin ver (BASLANGIC 1.4).
- Telefon tarayıcısında `http://BILGISAYAR_IP:3000/api/health` açılıyor mu? Açılıyorsa sorun güvenlik duvarı değil.
- Bilgisayarın IP'si değişmiş olabilir (DHCP; `.117` iken `.119` olabilir). Telefonda yeni IP ile aç. ESP'ler eski IP'yi kullanıyorsa modemde **DHCP rezervasyonu / sabit IP** ver (BASLANGIC 2.1).
- PC'de panel açılıyor ama telefonda açılmıyorsa: büyük olasılık **Windows güvenlik duvarı** (1.4). Önce telefonda `http://BILGISAYAR_IP:3000/api/health` dene.
- VPN açıksa kapat.

---

## 4. Panel (telefon/tarayıcı)

### 4.1 "Sunucuya ulaşılamadı" veya giriş/istek hatası
Tarayıcı geliştirici konsolunda (F12 → Console) `CORS` ya da `Failed to fetch` yazar.
1. `frontend/config.js` içinde `API_URL` doğru mu? Sonunda `/` olmamalı. Yerel test: `http://BILGISAYAR_IP:3000`. Gerçek: `https://evim.duckdns.org`.
2. Telefondan `API_URL/api/health` doğrudan açılıyor mu? Açılmıyorsa sorun sunucuda (3.3) veya ağda (3.5).
3. **CORS:** Panel adresi (örn. `https://proje.pages.dev`) sunucuda `.env` → `CORS_ORIGINS` listesinde olmalı. Ekleyip `docker compose up -d api` yap (`restart` yetmez).
4. **Karışık içerik:** Panel `https://` ise API de `https://` olmalı. Tarayıcı `https` sayfadan `http` API'ye istek atmaz.
5. Değişiklikten sonra sayfayı **sert yenile** (Ctrl+Shift+R, telefonda sekmeyi kapatıp aç). Bkz. 4.4.

### 4.2 Sayfa hiç açılmıyor (yerel test)
- Panel sunucusu çalışıyor mu? `docker ps` içinde `akilli-panel` var mı? Yoksa yeniden başlat: `docker run --rm -d --name akilli-panel -p 8080:80 -v "$PWD/frontend":/usr/share/nginx/html:ro nginx:alpine`
- `port is already allocated` → 8080 başka bir programda. `-p 8081:80` yap ve adresi 8081 ile aç.
- Adres `http://BILGISAYAR_IP:8080` mi (https değil)?

### 4.3 Giriş yapamıyorum / şifremi unuttum
- E-posta ve şifre doğru mu (şifre en az 8 karakter)?
- **İlk kayıt olan kişi yöneticidir.** Hesap varsa kayıt ekranı çıkmaz, giriş ekranı çıkar.
- Şifre sıfırlama (sunucuda, `backend` klasöründe, yerel için `-f docker-compose.local.yml` ekle):
  ```bash
  docker compose exec api node -e "const D=require('better-sqlite3'),b=require('bcryptjs');const d=new D('/data/akilli-ev.db');console.log(d.prepare('UPDATE users SET pass=? WHERE email=?').run(b.hashSync('YENI_SIFRE_12345',10),'senin@epostan.com').changes+' kullanici guncellendi')"
  ```
  `1 kullanici guncellendi` görmelisin. `YENI_SIFRE_12345` ve e-postayı kendine göre değiştir. `0` görürsen e-posta yanlış.

### 4.4 Eski sürüm görünüyor / yenilik gelmedi
Panel kendini önbelleğe alır (hızlı açılsın diye). Yeni sürüm yayınlayınca:
- Tarayıcıda sert yenile (Ctrl+Shift+R). Telefonda sekmeyi/uygulamayı tamamen kapat, tekrar aç, bir kez daha aç.
- Ana ekrana eklenmişse bir kez kapatıp açmak yetebilir.
- Olmazsa tarayıcı ayarlarından site verilerini temizle.

### 4.5 Sıcaklık "--.-" veya "Veri güncel değil"
- Oda ünitesi çevrimiçi mi (rozet)? Seri monitörde `MQTT baglandi` var mı?
- Ünite pilliyse son ölçüm eski olabilir ("Son ölçüm X dk önce" yazısına bak). Aralık 300 sn ise 13 dk sonra çevrimdışı sayılır.
- "Sensör hatası: ölçüm alınamıyor" → bölüm 6.2.

### 4.6 Grafik boş
Kayıtlar birkaç dakikada bir tutulur. Cihaz bağlandıktan sonra 5–10 dakika bekle. 6 saatlik görünümde boşsa birkaç dakika sonra yenile.

---

## 5. Wi-Fi ve MQTT bağlantısı (cihaz tarafı)

Seri Monitör mesajlarına bak.

### 5.1 Wi-Fi'ye bağlanmıyor
`Wi-Fi'ye baglaniliyor` satırı tekrar tekrar çıkıyor, "baglandi" yok.
- `WIFI_SSID` ve `WIFI_PASS` **birebir** doğru mu? Büyük/küçük harf, boşluk, Türkçe karakter (ğ, ş, ı) dikkat. Şifreyi telefondan kopyala.
- **ESP8266 yalnızca 2,4 GHz** destekler. Router'ın 5 GHz'e özel adı varsa o ağı kullanma. Router'da 2,4 GHz'i aç. Aynı isimde çift bant (band steering) bazen sorun çıkarır, 2,4 GHz için ayrı isim ver.
- WPA3 yalnızca modda ESP8266 bağlanamaz: router'da WPA2 veya WPA2/WPA3 karışık seç.
- Router'da MAC filtresi açık mı?
- Sinyal zayıfsa router'a yaklaştır. Seri çıktıdaki sinyal -80 dBm'den kötüyse (örn. -90) bağlantı zayıftır.
- Router'ın bağlı cihaz sınırı dolu olabilir.
- Wi-Fi şifresi sonradan değiştiyse yazılımı yeniden yükle.

### 5.2 MQTT `kod=-2` (bağlanılamadı)
Wi-Fi tamam ama sunucuya ulaşılamıyor.
- `MQTT_HOST` doğru mu? Yerel testte `BILGISAYAR_IP`. (IP değişmiş olabilir: `ipconfig`.)
- Sunucu çalışıyor mu? `curl http://localhost:3000/api/health` → `mqtt:true`.
- Güvenlik duvarı 1883'ü engelliyor mu? (3.5)
- `USE_TLS` yerelde `false`, port `1883` olmalı. Port ve TLS uyuşmuyorsa `-2` verir.
- Gerçek sunucuda 8883 portu Oracle'da (VCN Security List **ve** iptables) açık mı? (Aşama 6.3)

### 5.3 MQTT `kod=4` veya `kod=5` (kimlik/yetki)
- `4` = kullanıcı adı veya parola yanlış. `MQTT_USER` ve `MQTT_PASS`'i `device-credentials.txt` ile **birebir** karşılaştır. Fazladan boşluk olmasın. Gerçek sunucuya geçtiysen **yeni** parolaları kullan.
- `5` = yetkisiz. Kullanıcı doğru ama izin yok: `DEVICE_ID`/`DEVICE_SLUG` yanlış olabilir. Kendi cihazlarda MQTT istemci kimliği cihaz koduyla aynı olmak zorunda.
- Sunucuda `docker compose logs mosquitto` içinde `not authorised` satırına bak.
- Kullanıcıları sonradan eklediysen (`add-device-users.sh`) Mosquitto'nun yeniden başlatıldığından emin ol.

### 5.4 TLS (8883) bağlanmıyor
- `USE_TLS true` ve `MQTT_PORT 8883` birlikte olmalı.
- `MQTT_HOST` alan adı olmalı (IP olursa sertifika uyuşmaz, özellikle `TLS_VERIFY true` ise).
- Sunucuda sertifika alınmış mı? `./start.sh` başarıyla bitti mi? `docker compose logs mosquitto` içinde `certs` ile ilgili hata var mı?
- Önce `TLS_VERIFY false` ile dene. Çalışıyorsa sorun doğrulamadadır (12.2).
- Sertifika yenileme cron'u kurulu mu (6.7)? Sertifika süresi dolunca cihazlar bağlanamaz.
- ESP8266'da TLS el sıkışması ~1–3 sn sürer ve bellek harcar. Çevrimiçi ama kopuk kalıyorsa `SERIAL_DEBUG` ile `MQTT baglanamadi` kodunu bana yaz.

### 5.5 Bağlanıyor ama sık kopuyor
- Wi-Fi sinyali zayıf (5.1).
- Router'ın IP kira süresi/yeniden bağlanma sorunu: cihazlara DHCP rezervasyonu ver.
- Besleme dalgalanıyor (2.3).
- Aynı `DEVICE_ID`/client id ile iki cihaz bağlıysa birbirini atar: iki cihaza aynı kimlik yazmış olabilirsin. Her cihaza farklı `DEVICE_ID`/`DEVICE_SLUG`.

---

## 6. Oda ünitesi

### 6.1 OLED ekran boş
1. Bağlantı: VCC→3,3 V, GND, **SDA→GPIO4, SCL→GPIO5**. SDA/SCL çok sık ters bağlanır, yer değiştirip dene.
2. Ekran tipi: 1,3" ekran **SH1106** (`USE_SH1106 true`), 0,96" ekran **SSD1306** (`false`). Yanlış seçersen ekran boş kalır veya kayık/bozuk görünür.
3. Modül 5 V gerektiren bir tipse (nadir) 3,3 V'ta soluk çalışır. Modülün yazısına bak.
4. Adaptör kartında pin etiketleri (D1, D2) ile GPIO numaralarını karıştırma: D1=GPIO5 (SCL), D2=GPIO4 (SDA).
5. Ekran gece/uyku modunda olabilir: 30 sn sonra kararır, butona basınca açılır (`DISPLAY_DIM_MS`).

### 6.2 "SENSOR YOK" / `DS18B20 YOK` / `AHT10 YOK` / "Sensör hatası"
**DS18B20:**
- DATA ile 3,3 V arasında **4,7 kΩ** direnç var mı? Yoksa okumaz.
- DATA doğru pine mi (`PIN_DS18B20`, varsayılan GPIO14 = D5)?
- VCC/GND ters bağlanmış olabilir. **Ters bağlanırsa sensör ısınır ve bozulabilir**, dokununca çok sıcaksa hemen söküp kontrol et.
- Kablo uzunsa (3 m'den fazla) direnci 2,2 kΩ'a düşür.
- Panelde Ayarlar → Aktif sensör **DS18B20** seçili mi? Başka sensör seçiliyse DS18B20'yi okumaz.

**DHT11:**
- Seri monitörde `DHT11 secildi` yazmıyor, `DS18B20 YOK` yazıyorsa seçili sensör yanlış: `oda_unit.ino` içinde `#define DEFAULT_SENSOR "dht11"` yap ve yeniden yükle. Panelde de Aktif sensör **DHT11** olmalı.
- DATA → GPIO2 (D4), VCC → 3,3 V, GND. DATA hattında 10 kΩ pull-up olmalı.
- Seri monitörde her 5 sn'de `DHT11: 22.0 C nem 45 %` yazmalı. `DHT11 okunamadi (NaN)` yazıyorsa sensör yanıt vermiyor: kablo/direnç/pin/besleme sorunu. 4 pinli çıplak DHT11'de pin sırası (soldan, ızgara öne bakarken): VCC, DATA, boş, GND. 3 pinli modülde etiketlere (+, OUT/S, -) bak. **VCC/GND ters bağlanırsa sensör ısınır**, dokununca sıcaksa hemen söküp kontrol et.
- GPIO2 boot sırasında **HIGH** olmalı. DATA hattı boot'ta GND'ye çekilirse cihaz açılmaz.
- Cihaz sürekli yeniden başlıyorsa (`Oda unitesi basliyor` tekrar tekrar): Seri Monitör hızını geçici olarak **74880** yap, açılış satırındaki `rst cause:` sayısına bak. `2` = elektrik/reset hattı (genelde güç yetersizliği), `4` = watchdog, `1` = yazılım hatası. Güç için USB-TTL yerine 3,3 V'u iyi veren bir kaynak veya doğrudan bilgisayar USB girişi kullan, 3,3 V ile GND arasına 100-470 µF kondansatör ekle.

**AHT10:**
- SDA→GPIO4, SCL→GPIO5, 3,3 V. 5 V verme.
- Panel sensör seçimi **AHT10** olmalı.
- AHT10 ve OLED aynı hattı paylaşır (normal). Bir kablo gevşek olursa ikisi de bozulur.
- Sahte/uyumsuz AHT modüllerinde (AHT20/AHT21) farklı olabilir; modül adını bana yaz.

**DHT11:** veri pini GPIO2, 10 kΩ ile 3,3 V'a çekili.

### 6.3 Sıcaklık saçma değer
| Değer | Anlamı |
|---|---|
| **-127 °C** | DS18B20 bağlantı kopuk (DATA/direnç/VCC). |
| **85 °C** | DS18B20 henüz dönüşüm yapmamış (güç/direnç sorunu). Besleme ve 4,7 kΩ'u kontrol et. |
| Çok yüksek (örn. 30+) ama oda soğuk | Sensör ESP veya regülatör yanında ısınıyor, uzağa al. |
| Dalgalı | Kablo ekranı yok/uzun veya zayıf besleme. Kondansatör (100 nF sensör VCC-GND arasına) ekle. |
| NaN / `--` | Sensör okunamıyor (6.2). |

### 6.4 Sıcaklık referanstan farklı
Kalibrasyon gerekir (README bölüm 6): panel → Ayarlar → Kalibrasyon. DHT11 ±2 °C hatalı olabilir, DS18B20 ve AHT10 tercih et. Isıdan uzak, hava akımı olmayan yerde ölç.

### 6.5 Butonlar çalışmıyor
- Bir ucu GPIO12 (+) / GPIO13 (−), diğer ucu **GND**.
- Dahili çekme direnci kullanılıyor, harici direnç gerekmez.
- GPIO12/13 etiketi adaptör kartında D6/D7.
- Bir butona basınca hedef 0,5 °C değişir.

### 6.6 Hedef sıcaklık geri dönüyor
Hedef sunucudan ve cihazdan değişir, son değişiklik geçerlidir. Panelden hedefi değiştirip hemen cihazdan başka değer girersen son girdiğin kalır. Tatil modu aktifse hedef tatil hedefidir. Program saatinde değişiyor olabilir (Program sekmesine bak).

---

## 7. Kombi ünitesi ve röle

### 7.1 Kombi/röle açılmıyor (hedef oda sıcaklığından yüksek olduğu halde)
Sırayla:
1. Panelde **Kombi** rozeti çevrimiçi mi? Değilse bölüm 5.
2. Panelde **Oda ünitesi** çevrimiçi ve sıcaklık güncel mi? Kombi güvenlik gereği **güncel ölçüm yoksa açmaz**.
3. Mod **Otomatik** mi (Kapalı değil)? Tatil modu açık mı?
4. Hedef, ölçülen sıcaklıktan en az **histerezis** (varsayılan 0,3 °C) kadar yüksek mi? Hedef 22,0 ise kombi 21,7'nin **altında** açılır.
5. Röle en az 60 sn kapalı kaldıktan sonra açar; başlangıçta bir dakika bekle.
6. Seri Monitör (kombi): `MQTT mesaj: ev1/oda/sicaklik = {...}` satırları geliyor mu? Gelmiyorsa oda ünitesi veya MQTT sorunu.
7. `ROLE ACIK` yazıyor ama röle çekmiyorsa: bağlantı (GPIO2 → röle IN), röle modülü beslemesi, ters mantık (7.2).

### 7.2 Röle ters çalışıyor (olması gerektiğinde bırakıyor, bırakması gerekirken çekiyor)
Genel cihazda kurulum sayfası > Donanım > "Röle düşük seviyede mi çeker" değerini evet ↔ hayır çevir (kombi ünitesinde `kombi_unit.ino` içindeki `RELAY_ACTIVE_LOW`), kaydet. Low-trigger röle: pin LOW'da çeker (`true`). High-trigger: pin HIGH'ta çeker (`false`).

### 7.3 Röle tıkırdıyor, ESP resetleniyor
Röle çekince akım çekilmesi ESP beslemesini çökertiyor. Çözüm:
- Röle modülünü **ayrı** 5 V ile besle (ortak GND), ESP'yi ayrı 3,3 V regülatörle.
- ESP VCC'ye 220–470 µF elektrolitik kondansatör.
- Daha güçlü adaptör (en az 1 A).

### 7.4 Açılışta röle bir an çekiliyor
Normal bir an olabilir. Kod açılışta pini kapalı seviyeye alır. Sorun devam ediyorsa GPIO2'nin açılış davranışı (modülünün yarı iletkenine bağlı) için bana modülün adını yaz.

### 7.5 Röle kapanmıyor
- Hedefi düşürdün ama röle kapanmıyorsa: en az 60 sn açık kalma süresi var.
- Sıcaklık hedefe ulaşmadı mı? Kombi hedefe **ulaşınca** kapanır.
- Oda ünitesi kesildiyse güvenlik zaman aşımı (yaklaşık 5 dk) sonunda kapanır.
- Mod "Kapalı" yapınca hemen kapanır (60 sn kuralı dışında).

### 7.6 Kombi ısıtmıyor ama röle çekiyor
Bu artık kombi tarafı: termostat terminallerine doğru bağlandı mı (COM-NO), kombinin kendi yaz/kış anahtarı, hat basıncı. Röle girişini geçici olarak bir kabloyla kısa devre yaparak kombinin tepkisini dene (kombi kılavuzuna göre). Gerekirse teknisyene danış.

---

## 8. Gerçek sunucu (Oracle, DuckDNS, sertifika)

### 8.1 Oracle hesabı ve VM
| Sorun | Çözüm |
|---|---|
| Kart doğrulaması reddediliyor | Sanal kart/ön ödemeli kart reddedilebilir. Farklı bir banka kartı dene, bilgilerin kartla birebir aynı olmalı. İnternet alışverişi izni açık olsun. |
| `Out of capacity` (kapasite yok) | Farklı Availability Domain dene veya AMD `VM.Standard.E2.1.Micro` seç, ARM stokta olmayabilir. Sonra tekrar dene. |
| VM oluşturmada bölge seçimi | Hesap açarken seçtiğin bölgede kalmalısın. |
| Ücret kesilir mi? | "Always Free" etiketli kaynaklar ücretsizdir. Yükseltme (upgrade) yapma. |

### 8.2 SSH bağlanamıyorum
- Kullanıcı adı **ubuntu** (Ubuntu imajında). Komut: `ssh -i anahtar.key ubuntu@VM_IP`
- Anahtar izni: `chmod 600 anahtar.key`. Windows'ta WSL içinde dosya izinleri sorun çıkarabilir, anahtarı WSL klasörüne (`~`) kopyalayıp orada `chmod` yap.
- VCN Security List'te 22 (SSH) açık mı (varsayılan açık)? IP adresi doğru mu (Reserved IP)?
- `Permission denied (publickey)` → yanlış anahtar dosyası veya kullanıcı adı.

### 8.3 `./start.sh`: "Sertifika alinamadi"
En yaygın nedenler:
1. **DuckDNS** adı VM'in IP'sine bakmıyor: duckdns.org'da IP'yi kontrol et. `ping evim.duckdns.org` VM IP'sini göstermeli. (DNS yayılması birkaç dakika sürebilir.)
2. **80 veya 443 kapalı.** İki yerde de açılmalı: Oracle Security List ve VM içindeki iptables (Aşama 6.3). Dışarıdan test (telefon mobil veri): `http://evim.duckdns.org` bağlantı açıyor mu?
3. Alan adı `.env` içinde yanlış yazılmış: `grep DOMAIN .env`.
4. Let's Encrypt limit (çok denemede): `docker compose logs caddy` içinde `429` / `rate limit` varsa 1 saat bekle.
5. Log: `docker compose logs caddy | tail -50`.

Düzelince `./start.sh` komutunu tekrar çalıştır.

### 8.4 `curl https://evim.duckdns.org/api/health` hata veriyor
- `certificate` hatası: sertifika henüz alınmadı (8.3).
- `Connection refused` / zaman aşımı: 443 portu (8.3-2).
- `502/503`: API kapalı: `docker compose ps` ve `docker compose logs api`.

### 8.5 Cihazlar gerçek sunucuya bağlanmıyor
- 8883 Oracle'da açık mı (Security List + iptables)?
- Mosquitto TLS sertifikasını kopyaladı mı? `./sync-certs.sh` çalıştır, `docker compose logs mosquitto`.
- Cihazda `MQTT_HOST` alan adı, `USE_TLS true`, `MQTT_PORT 8883`, **yeni** parolalar. (5.4)

### 8.6 Sertifika süresi doldu
Cron kurulu değilse veya çalışmıyorsa: `./sync-certs.sh` elle çalıştır. Cron kontrolü: `sudo crontab -l`. Log: `/var/log/akilli-sync.log`.

### 8.7 Sunucu çökerse / yeniden başlarsa
Docker servisleri `restart: unless-stopped` ile ayarlı, VM açılınca kalkar. Kalkmazsa `cd ~/akilli-ev && ./start.sh`.

### 8.8 DuckDNS IP güncellenmiyor
Reserved IP kullandığın için IP değişmez. Yine de `docker compose logs duckdns` ile bak.

---

## 9. Kendi priz/röle/sensör cihazı (Genel cihaz)

| Belirti | Çözüm |
|---|---|
| Kartta "çevrimdışı" | Kurulum sayfasındaki "Cihaz kodu" panelin verdiği kodla **birebir** aynı mı? MQTT kullanıcı `cihaz` ve **cihaz** parolası mı? Seri monitörde `MQTT baglandi` var mı? (bölüm 5) |
| `MQTT baglandi` var ama panelde çevrimdışı | Slug farklı yazılmış olabilir (büyük harf, boşluk). Kartta "Bağlantı bilgisi"nden kodu kopyala. `EV_ID` (`ev1`) sunucunun `HOME_PREFIX` ile aynı olmalı. |
| Komut gönderiliyor ama röle tepki vermiyor | Donanım bölümündeki röle pini ve "low-trigger" ayarı doğru mu (7.2), röle beslemesi (7.3). `docker compose logs mosquitto` içinde `not authorised` var mı? |
| Sensör "Sensor okunamadi" | Sensör bağlantısı, pin (`SENSOR_PIN`) ve direnç (6.2). ESP-01'de DS18B20 DATA GPIO0'da ise açılışta DATA'nın yüksek olması şart (4,7 kΩ çekme). |
| `AHT10 bulunamadi` | I2C pinleri `I2C_SDA`/`I2C_SCL` ve bağlantı. |
| Röle yazılım yüklenince bir an çekiyor | GPIO0/GPIO2 açılış seviyeleri. Low-trigger kullan. |
| Pin yetmiyor | ESP-12 veya ESP-01S'e geç, pin numaralarını değiştir. |
| Düğme çalışmıyor | `BUTTON_PIN` bir ucu pine, diğer ucu GND. GPIO0'ı buton için kullanırsan basılı açılışta yükleme moduna girebilir, GPIO2'yi dene. |
| Güç kesilince röle durumu | `RELAY_BOOT_STATE false`: açılışta kapalı başlar (güvenli). |

---

## 10. Sonoff ve hazır ürünler

### 10.1 Sonoff'a yazılım yüklenmiyor
- **Şebeke çekili olmalı.** Sadece USB-TTL'in 3,3 V'u.
- Basic/TH: kapağı aç, 4 pinli sıra: 3V3, RX, TX, GND. USB-TTL: 3V3→3V3, GND→GND, TX→RX, RX→TX. Düğmeyi **basılı tutarak** USB-TTL'i bilgisayara tak, 2 sn sonra bırak (yükleme modu).
- Mini'de pinler lehim noktasıdır, GPIO0 ve 3V3/GND/TX/RX pedlerine kablo lehimle. Lehim bilmiyorsan bu modeli seri yüklemeyle uğraşma.
- Kart ayarı: **Generic ESP8285 Module**, Flash **1MB (FS:none)**, Flash Mode **DOUT**.
- `Connecting......` → 2.2'ye bak. 3,3 V yetersizse ayrı 3,3 V besleme kullan.
- **Çipi kontrol et**: ESP32 tabanlı yeni modellerde (örn. Mini R4) bu yazılım çalışmaz.

### 10.2 Yüklendi ama bağlanmıyor
- Seri monitörde (115200) `Wi-Fi`/`MQTT` mesajları. Genel cihazla aynı kurallar (bölüm 5, 9).
- `BOARD` doğru seçildi mi (BASIC/MINI/TH)? Pinler buna göre otomatik ayarlanır.
- LED hızlı yanıp sönüyorsa bağlantı yok demektir (Wi-Fi/MQTT). Sabit yanıyorsa bağlı ve röle açık.

### 10.3 Röle çekiyor ama panelde durum yanlış
- `DEVICE_SLUG` ve Panel kodu aynı mı?
- Basic/TH'da düğme: kısa basış röleyi değiştirir. Düğmeyi basılı tutarsan bazı Sonoff modellerinde 5 sn basılı yeniden başlatma yapabilir.

### 10.4 Tasmota + köprü (Yol B)
| Belirti | Çözüm |
|---|---|
| Köprü `docker compose logs mosquitto` içinde bulut bağlantısı kurmuyor | `./setup.sh` ile verdiğin alan adı ve **pazar** parolası doğru mu? 8883 açık mı? Evdeki kutunun internete çıktığını doğrula. |
| Tasmota köprüye bağlanmıyor | Tasmota → Yapılandırma → MQTT: sunucu = köprü kutunun IP'si, port 1883, kullanıcı `tasmota`, parola köprü kurulumundaki. Köprü kutusunun IP'si sabit olmalı. |
| Panelde cihaz çevrimdışı | Tasmota Topic'i panelde yazdığınla aynı mı? `tele/TOPIC/LWT` mesajı geliyor mu (Tasmota konsolu)? |
| Sıcaklık/güç gelmiyor | Tasmota konsolunda `TelePeriod 60` yaz. Panelde sensör/güç seçeneğini işaretledin mi? |
| Durum bilinmiyor | Panel durumu her 10 dk'da sorar. Tasmota `PowerRetain` kapalıysa ilk durumda boş görünebilir, bir kez aç/kapa yap. |
| Hâlâ çözülmedi | Tasmota konsolundaki MQTT satırlarını bana yaz. |

### 10.5 Tuya / Smart Life ürünleri
Henüz desteklenmiyor (ayrı aşama). Çip tipi bilinmeden yazılım yüklemeyi deneme, yanlış yazılım cihazı kullanılmaz hale getirebilir.

---

## 11. Pilli oda ünitesi

| Belirti | Çözüm |
|---|---|
| Uyanmıyor, bir kez ölçüp bitiyor | **GPIO16→RST** bağlı mı? (derin uykudan uyanma bu teldir). Yükleme sırasında çıkarılması gerekir, sonra tak. |
| Yükleme sırasında hata | GPIO16→RST telini çıkar. |
| Pil çabuk bitiyor | NodeMCU/Wemos USB kartı kullanma (uykuda 5–15 mA). Çıplak ESP-12 + düşük akımlı regülatör (HT7333/MCP1700/XC6206), AMS1117 olmaz. DHT11 kullanma. Ölçüm aralığını 300 sn ve üstü yap. TLS pil harcar. |
| Her uyanışta Wi-Fi'yi 5–10 sn'de buluyor | Router'da cihaza DHCP rezervasyonu ver. Hızlı bağlanma önbelleği silinip yeniden öğreniliyor olabilir. Seri monitörde `Hizli baglanma basarisiz` yazısı çıkar. |
| Pil yüzdesi yanlış | Multimetre ile ölç, `BATT_CAL` çarpanını ayarla (ölçülen/gösterilen). Alkalin ve Li-ion için `BATT_CHEM` doğru olmalı. |
| ESP açılırken resetleniyor | 470–1000 µF kondansatör ekle. Zayıf pil (iç direnç) olabilir. |
| Panelde sürekli çevrimdışı | Aralık × 2,5 + 30 sn geçince çevrimdışı sayılır. Aralığı 300 sn yaptıysan 13 dk. Pilin bitip bitmediğini kontrol et. |
| Ekran açılmıyor | Pilli modda ekran kapalı. **RESET'e bas**, ekran 20 sn açık kalır. |
| Hedef değişikliği gecikiyor | Pilli ünite hedefi yalnızca uyandığında alır (en geç bir aralık sonra). |
| Seri monitörde `uyku` hemen sonra tekrar `uyanis` | Beklenen: ESP uyur ve uyanır. Uyku süresi `iv`'dir. |

---

## 12. Kablosuz güncelleme (OTA) ve sertifika doğrulama

### 12.1 OTA: cihaz "Ağ bağlantı noktaları"nda görünmüyor
- Bilgisayar ve cihaz **aynı Wi-Fi/ağda** mı? (Wi-Fi + kablo ayrı ağ olabilir.)
- Cihaz çevrimiçi mi (panelde)? Pilli ünitede OTA yoktur.
- Windows güvenlik duvarı mDNS'i (UDP 5353) ve 8266 portunu engelleyebilir: Arduino IDE'ye özel ağda izin ver.
- IDE'yi yeniden başlat, bir dakika bekle. Aygıt listesi geç yenilenir.
- Bonjour/mDNS servisi (Windows'ta "Bonjour" veya iTunes ile gelir) yoksa ağ portları görünmeyebilir. Bonjour Print Services'i kurmayı dene.
- Hâlâ olmazsa kabloyla yükle.
- Güncelleme sırasında `OTA_PASS` sorulur. Yanlış parola `Auth Failed` verir.
- `Upload Error: No response from device` → cihaz meşgul veya güvenlik duvarı. Cihazı resetle, tekrar dene.
- Yeni yazılım çok büyükse (flash boyutu) OTA yapılamaz; kabloyla yükle.

### 12.2 `TLS_VERIFY true` ile bağlanmıyor
1. `MQTT_HOST` alan adı mı (IP değil)?
2. Saat NTP'den alınabiliyor mu? (UDP 123 çıkışı açık olmalı.) Router/güvenlik duvarı NTP'yi engellemiş olabilir.
3. `ca_isrg.h` aynı klasörde mi? Derleme hatası vermemiş mi?
4. Sunucu sertifikası geçerli mi? Telefonda tarayıcıdan `https://evim.duckdns.org/api/health` açılıyor mu?
5. Sertifika zinciri farklı bir kök ile bitiyorsa (Let's Encrypt zinciri zamanla değişebilir) doğrulama başarısız olur: `TLS_VERIFY false` yapıp çalıştığını doğrula ve bana seri monitör mesajını yaz, gömülü kök listesini güncelleyeyim.
6. Önce `false` ile çalıştığını kanıtla, sonra `true` dene.

---

## 13. Uyarılar ve bildirim

| Belirti | Çözüm |
|---|---|
| "Bu cihazda aç" düğmesi yok, "anlık bildirim yok" yazıyor | Tarayıcı Web Push'u desteklemiyor veya `http://` adresten açtın. https panel adresini kullan (`...pages.dev`). iPhone'da iOS 16.4+ ve **Ana Ekrana Ekle** ile uygulamadan aç. APK içinde çalışmaz (ayrı kurulum gerekir). |
| "Bildirim izni engellenmiş" | Tarayıcı site ayarlarından bildirime izin ver. Chrome: adres çubuğu soluna kilit → Bildirimler → İzin ver. |
| "Bu servise izin verilmiyor" | Sunucu yalnızca Google/Mozilla/Apple/Microsoft bildirim adreslerine gönderir. Farklı bir tarayıcı/ürün kullanıyorsun. |
| Test bildirimi gelmiyor | Cihazın bildirim ve pil tasarrufu ayarlarına bak (Android: uygulama/tarayıcı için pil optimizasyonunu kapat). Sunucuda `docker compose logs api` içinde `[push]` satırı var mı? |
| Yanlış alarm (açılıştan hemen sonra) | Sunucu açıldıktan sonra 2 dk yok sayar. Sürüyorsa cihazın gerçekten çevrimdışı olup olmadığına bak. |
| Aşırı alarm | Ayarlar → Bildirimler'den ilgili uyarıyı kapat. |
| Veritabanını sildim, bildirimler gelmiyor | Bildirimi tüm cihazlarda kapatıp yeniden aç (yeni anahtar üretildi). |

---

## 14. Genel: logları okuma, sıfırlama, yedek

### 14.1 Faydalı komutlar (sunucuda `backend` klasöründe)
Yerel testte komutların sonuna `-f docker-compose.local.yml` ekle (örn. `docker compose -f docker-compose.local.yml logs api`).

| Ne yapar | Komut |
|---|---|
| Servis durumu | `docker compose ps` |
| API logu (canlı) | `docker compose logs -f api` |
| MQTT logu | `docker compose logs -f mosquitto` |
| Son 100 satır | `docker compose logs --tail 100 api` |
| Yeniden başlat | `docker compose restart api` |
| `.env` değişti | `docker compose up -d api` (restart yetmez) |
| Kod/dosya güncellendi | `docker compose up -d --build api` |
| Hepsini durdur | `docker compose down` |
| MQTT mesajlarını izle (hata ayıklama) | `docker compose exec mosquitto mosquitto_sub -h localhost -u api -P API_PAROLASI -t '#' -v` (API parolası `.env` içinde `MQTT_PASS`) |

MQTT'yi izlemek kimin neyi yayınladığını gösterir: `ev1/oda/sicaklik`, `ev1/oda/hedef`, `ev1/kombi/durum`, `ev1/kombi/online`. Cihaz mesaj atıyorsa ama panelde yoksa sorun API tarafındadır; atmıyorsa cihaz tarafındadır.

### 14.2 Sıfırlama
- **Tek cihazı sıfırlamak:** Yazılımı yeniden yükle.
- **Sunucuyu sıfırdan kurmak:** `docker compose down`; `.env`, `mosquitto/passwd`, `mosquitto/acl`, `api-data` klasörünü sil (**tüm veri gider**); `./setup.sh` ve başlat.
- **Sadece veritabanını sıfırlamak:** `docker compose down`, `api-data` klasörünü sil, yeniden başlat; ilk kayıt yine yönetici olur.

### 14.3 Yedekleme
`api-data` klasörü (veritabanı: kullanıcılar, ayarlar, geçmiş, bildirim aboneliği) ve `.env`, `device-credentials.txt`, `mosquitto/passwd`, `mosquitto/acl` dosyalarını güvenli bir yere kopyala. Sunucudan: `scp -i anahtar.key -r ubuntu@VM_IP:~/akilli-ev/api-data ./yedek-api-data`.

### 14.4 Her şey bozulduysa kontrol sırası
1. Sunucu çalışıyor mu? (`/api/health`)
2. Cihazın Wi-Fi'si (seri monitör)
3. Cihazın MQTT'si (kod -2/4/5)
4. Mosquitto'da mesaj akıyor mu (14.1 son satır)
5. API cihazı görüyor mu (panelde çevrimiçi mi)

---

## Bana nasıl yazarsın

Aşağıdaki bilgilerle yaz; çoğu zaman bir mesajda çözülür:
1. **Aşama/adım numarası** (örn. "BASLANGIC Aşama 3.5").
2. **Ne yapmaya çalıştın, ne oldu, ne olmasını bekliyordun.**
3. **Hata metni**: Arduino alt penceresi veya Seri Monitör çıktısını **kopyalayıp yapıştır** (ekran görüntüsü de olur). Mümkünse ilk 20 satır.
4. **Donanım:** hangi kart (ESP-01/ESP-12/NodeMCU/Sonoff modeli), hangi röle modülü, hangi sensör, nasıl besleniyor.
5. **Sunucu sorunuysa** `docker compose ps` ve `docker compose logs --tail 50 api` (parolaları kırp, paylaşırken `MQTT_PASS`, JWT_SECRET gibi değerleri yazma).
6. Ne denediysen ve sonucu.

## Güncelleme (panelden / guncelle.sh)
| Belirti | Çözüm |
|---|---|
| Panelde "Güncelleme ayarlı değil" | TX6'da `bash tx6/guncelle-ayar.sh`, sonra `bash tx6/durdur.sh && bash tx6/baslat.sh arka` (TX6.md bölüm 14) |
| "GitHub erişimi reddetti" | Erişim anahtarı (token) süresi dolmuş/yetkisiz: yenisini oluştur, `guncelle-ayar.sh` ile gir |
| "geri alındı" | Yeni sürüm açılmadı, eski sürüme dönüldü. `tail -n 30 logs/guncelle.log` |
| Güncelleme sonrası sayfa eski görünüyor | Sayfayı yenile; olmazsa tarayıcıda siteyi kapatıp aç |


## Cihaz yazılımı v2.0 (kurulum sayfası ve panelden güncelleme)
| Belirti | Çözüm |
|---|---|
| Telefonda "AkilliEv-ODA-xxxx" ağı görünmüyor | Cihaz zaten kurulu ve ev Wi-Fi'ına bağlı, kurulum ağı açılmaz. Wi-Fi 10 dakika gelmezse kendiliğinden açılır; ya da FIRMWARE.md bölüm 6 (ayarı sıfırla). |
| Kurulum ağına bağlandım ama sayfa açılmıyor | Tarayıcıya `192.168.4.1` yaz. Telefon "internet yok" diye başka ağa geçiyorsa mobil veriyi kapat. |
| Kurulum sayfasında kaydettim, cihaz yine bağlanmıyor | Ekranda (oda) / Seri Monitörde `Wi-Fi'ye baglaniliyor` satırına bak. Wi-Fi adı büyük/küçük harf ve 2.4 GHz olmalı. MQTT kodu 4 = parola yanlış (parolayı yeniden yaz). |
| Panelde yazılım güncelleme "adres reddedildi" diyor | Panel adresin (192.168.9.230) ile cihaza yazdığın sunucu adresi aynı olmalı. Panele farklı bir adla girdiysen aynı adresi cihazın kurulum sayfasına yaz ya da TX6'da `.env`'e `FW_HOST=192.168.9.230:3000` ekle. |
| Güncelleme "hata: -1 ..." / "hata: 404" | Cihaz TX6'ya ulaşamadı veya dosya yok: Ayarlar > Cihaz yazılımı'nda "dosya yok" yazıyor mu? Sistemi güncelle (panel). |
| Güncelleme sonrası cihaz açılmadı | Çok nadir: USB ile yeniden yükle (FIRMWARE.md bölüm 3). Bu yüzden önce oda ünitesinde dene. |
