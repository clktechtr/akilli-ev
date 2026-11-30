# Adım adım kurulum rehberi

*Sürüm: Aşama 5 (kombi termostatı, oda ünitesi, panel, Sonoff, kablosuz güncelleme, tatil modu, istatistik, zamanlayıcı, uyarılar).*

Yazılım ve donanım bilgin az olsa da bu rehberi sırayla izleyerek sistemi kurabilirsin. Dört belge birlikte çalışır:

| Belge | Ne zaman |
|---|---|
| **BASLANGIC.md** (bu dosya) | Sırayla yapılacaklar |
| **DONANIM.md** | Bağlantı şemaları, güvenlik, parçalar |
| **SORUN-GIDERME.md** | Bir şey çalışmayınca (belirtiye göre arayıp çözümü bul) |
| **SOZLUK.md** | Bilmediğin bir terim görürsen |
| README.md, SONOFF.md | Teknik ayrıntılar ve Sonoff rehberi |

**Her adımda üç şey var:**
- **Yap:** ne yapacağın.
- **Göreceksin:** doğru gittiğinin işareti.
- **Olmazsa:** en olası nedenler. Çözümün tamamı SORUN-GIDERME.md'de, numarası verilmiş.

**Altın kural:** Bir aşama çalışmadan sonrakine geçme. Takıldığında hangi aşama ve adımda olduğunu, gördüğün hata mesajını (kopyalayıp) bana yaz.

**Yol haritası ve tahmini süre**

| Aşama | Ne yapıyoruz | Süre |
|---|---|---|
| 0 | Bilgisayarı hazırlama | 1 saat |
| 1 | Sunucuyu bilgisayarında çalıştırma | 30 dk |
| 2 | Paneli telefonda açma | 15 dk |
| 3 | Kombi ünitesi | 1 saat |
| 4 | Oda ünitesi | 1–2 saat |
| 5 | İkisini birlikte deneme | 30 dk |
| 6 | Gerçek internet sunucusu (Oracle) | 2–3 saat |
| 7 | Paneli yayınlama (Cloudflare) | 30 dk |
| 8–13 | Ek özellikler (priz, Sonoff, pilli ünite, güncelleme, bildirim) | İstediğin zaman |

> **Önemli:** Aşama 1–5'i evde, **bilgisayarını geçici sunucu yaparak** denersin. Gerçek internet sunucusu (Aşama 6) sistem çalıştıktan sonra gelir. Hemen kombiye bağlama: önce masada, röle sadece tık sesi çıkarsın.

---

## Aşama 0: Hazırlık (bilgisayarında)

### 0.1 Zip dosyasını aç
**Yap:** `akilli-ev.zip` dosyasını bir klasöre çıkar. Windows kullanıyorsan **kolay yol adı** seç (örn. `C:\akilli-ev`, Türkçe karakter/boşluk olmasın). Arduino IDE bazen Türkçe karakterli yollarda sorun çıkarır.

**Göreceksin:** İçinde `backend`, `frontend`, `firmware`, `home-bridge` klasörleri ve `.md` dosyaları.

### 0.2 Arduino IDE'yi kur
**Yap:** arduino.cc/en/software adresinden **Arduino IDE 2.x** indir ve kur.

**Göreceksin:** Programı açınca boş bir "sketch" penceresi.

**Olmazsa:** SORUN-GIDERME 1.1.

### 0.3 ESP8266 kart paketini ekle
**Yap:**
1. Arduino IDE → **Dosya → Tercihler** (Windows) veya **Arduino IDE → Settings** (Mac).
2. "Ek Kart Yöneticisi URL'leri" kutusuna yapıştır: `https://arduino.esp8266.com/stable/package_esp8266com_index.json` → Tamam.
3. Soldaki **Kart Yöneticisi** simgesine (veya Araçlar → Kart → Kart Yöneticisi) tıkla, arama kutusuna `esp8266` yaz.
4. **"esp8266 by ESP8266 Community"** paketini bul, sürüm **3.1.2** seç (bu sürümle derleme test edildi), **Yükle** de. 200-400 MB indirir, birkaç dakika sürer.

**Göreceksin:** Araçlar → Kart listesinde "ESP8266 Boards" başlığı.

**Olmazsa:** SORUN-GIDERME 1.2.

### 0.4 USB-TTL sürücüsü
**Yap:** USB-TTL dönüştürücüsünü (veya NodeMCU/Wemos kartını) bilgisayara tak. Araçlar → **Bağlantı Noktası (Port)** menüsünde bir **COM** (Windows) veya `/dev/cu.usbserial...` (Mac) girişi görünmeli.

**Olmazsa:** Port görünmüyorsa sürücü gerekir (çip adı dönüştürücünün üstünde yazar):
- **CH340/CH341:** "CH340 driver" aratıp üreticinin (WCH) sürücüsünü kur.
- **CP2102:** Silicon Labs "CP210x driver".
- Ayrıca kabloyu değiştir: bazı USB kabloları sadece şarj eder, veri taşımaz. Bkz. SORUN-GIDERME 2.1.

### 0.5 Kütüphaneleri kur
**Yap:** Soldaki **Kütüphane Yöneticisi** simgesi (veya Taslak → Kütüphane Ekle → Kütüphaneleri Yönet). Her birini ara ve **Yükle** de (bağımlılık sorarsa "Tümünü yükle"):

| Kütüphane | Hangi yazılım için |
|---|---|
| **PubSubClient** (Nick O'Leary) | Hepsi |
| **ArduinoJson** (Benoit Blanchon) sürüm **7.x** | oda_unit, oda_unit_pil |
| **U8g2** (olikraus) | oda_unit, oda_unit_pil (OLED) |
| **OneWire** (Paul Stoffregen) | DS18B20 kullanan |
| **DallasTemperature** (Miles Burton) | DS18B20 kullanan |
| **Adafruit AHTX0** (+ **Adafruit BusIO**, **Adafruit Unified Sensor**) | AHT10 kullanan |
| **DHT sensor library** (Adafruit) | DHT11/DHT22 kullanan |

> ArduinoJson'ı yüklerken sürüm kutusunda 7.x olduğundan emin ol. 6.x eski kodla uyumsuz.

**Olmazsa:** SORUN-GIDERME 1.3.

### 0.6 Docker'ı kur (sunucu için)
Docker, sunucu programlarını (MQTT, API) tek komutla çalıştıran bir araçtır. Sen sadece kurup komut yazacaksın.

**Windows 10/11:**
1. docker.com → **Docker Desktop** indir ve kur. Kurulumda "Use WSL 2" seçili kalsın. Bilgisayarı yeniden başlat.
2. Docker Desktop'ı aç, çalışır hale gelmesini bekle (sol altta yeşil "Engine running").
3. Başlat menüsünden **"Ubuntu"** yaz. Yoksa PowerShell'i **yönetici** olarak açıp `wsl --install` yaz, yeniden başlat, Ubuntu'yu aç, kullanıcı adı ve şifre belirle.
4. Docker Desktop → Settings → Resources → **WSL Integration** → Ubuntu'yu aç → Apply.
5. **Bundan sonraki tüm komutlar Ubuntu penceresinde** yazılır.
6. Ubuntu penceresinde zip'i WSL'e kopyala ve aç (kullanıcı adını kendininkiyle değiştir; zip'i İndirilenler klasöründe sanıyorum):
   ```bash
   sudo apt update && sudo apt install -y unzip openssl
   cp /mnt/c/Users/KULLANICI_ADIN/Downloads/akilli-ev.zip ~
   cd ~ && unzip akilli-ev.zip && cd akilli-ev
   ls
   ```

**Mac:** Docker Desktop kur, Terminal'de `cd` ile klasöre gir.

**Linux:** `curl -fsSL https://get.docker.com | sh` ve `sudo usermod -aG docker $USER`, çıkıp tekrar giriş yap.

**Kontrol:** `docker --version` ve `docker compose version` sürüm yazmalı.

**Olmazsa:** SORUN-GIDERME 3.1.

### 0.7 Bilgisayarının yerel IP adresini bul
Cihazlar ve telefon bilgisayarına bu adresle ulaşacak.

**Yap:**
- **Windows:** PowerShell'de `ipconfig` yaz. "Kablosuz LAN bağdaştırıcısı Wi-Fi" altındaki **IPv4 Adresi**'ne bak (örn. `192.168.1.50`).
- **Mac:** Sistem Ayarları → Wi-Fi → Ayrıntılar → IP adresi.
- **Linux/WSL:** `hostname -I` WSL'de WSL'in iç adresini verir, yanlıştır. Windows'ta yukarıdaki gibi bak.

**Not al:** Bu rehberde bu adrese **BILGISAYAR_IP** diyeceğim.

**Önemli:** Bilgisayar, telefon ve ESP cihazları **aynı Wi-Fi ağında** olmalı. Misafir ağı kullanma (cihazlar birbirini görmez). Router'da bilgisayarına **DHCP rezervasyonu** (sabit IP) verirsen adres değişmez. Değişirse cihazlara yeni adresi yazman gerekir.

---

## Aşama 1: Sunucuyu bilgisayarında çalıştır

### 1.1 Kurulum betiğini çalıştır
**Yap:** Ubuntu/Terminal'de zip'i açtığın klasörde:
```bash
cd backend
./setup.sh local
```
**Göreceksin:** Birkaç saniye sonra `KURULUM TAMAM` yazısı ve altında **kullanıcı adları ve parolalar** (Oda ünitesi, Kombi ünitesi, Kendi cihazlar, Hazır cihazlar). `sudo` şifresi isteyebilir, WSL şifreni yaz.

> **Parolaları bir yere kopyala.** Dosyada da durur: `backend/device-credentials.txt`. Bu dosyayı kimseyle paylaşma.
>
> **Bu dosya indirdiğin zip'in içinde YOKTUR.** Güvenlik için zip'e konmaz, `./setup.sh local` çalışınca senin bilgisayarında oluşur. Açmak için Ubuntu'da:
> ```bash
> cat ~/akilli-ev/backend/device-credentials.txt
> ```
> Veya Windows'tan: Dosya Gezgini adres çubuğuna `\\wsl$\Ubuntu\home\clk\akilli-ev\backend` yaz (`clk` yerine Ubuntu kullanıcı adın). Dosyayı ekran görüntüsüyle veya mesajla kimseyle paylaşma.

**Olmazsa:** "Permission denied" → `chmod +x *.sh` yazıp tekrar dene. "docker: command not found" → 0.6'ya dön. SORUN-GIDERME 3.2.

### 1.2 Sunucuyu başlat
**Yap:**
```bash
docker compose -f docker-compose.local.yml up -d --build
```
İlk seferde 3-8 dakika sürer (indirme ve derleme). Çok yazı akar, normal.

**Göreceksin:** Sonunda `Started` / `Running` satırları.

### 1.3 Çalıştığını doğrula
**Yap:**
```bash
docker compose -f docker-compose.local.yml ps
curl http://localhost:3000/api/health
```
**Göreceksin:** `ps` çıktısında iki satır (`mosquitto` ve `api`) ve durum `Up`. `curl` çıktısı: `{"ok":true,"mqtt":true}`.

**Olmazsa:**
- `mqtt:false` → birkaç saniye bekle, tekrar dene. Hâlâ ise SORUN-GIDERME 3.4.
- `curl: Connection refused` → `docker compose -f docker-compose.local.yml logs api` ile hataya bak. SORUN-GIDERME 3.3.
- `docker ps` satırında `Restarting` → SORUN-GIDERME 3.4 (Mosquitto izin hatası).

### 1.4 Bilgisayarın güvenlik duvarına izin ver
Telefon ve cihazlar 1883 (cihazlar), 3000 (panel API) ve 8080 (panel sayfası) portlarına ulaşacak.

**Windows:** Docker Desktop port yayınlarken genellikle güvenlik duvarı sorusu çıkar, "Özel ağlar"a izin ver. Çıkmadıysa: Başlat → "Güvenlik Duvarı ile Gelişmiş Güvenlik" → Gelen Kuralları → Yeni Kural → Bağlantı Noktası → TCP, belirli: `1883,3000,8080` → Bağlantıya izin ver → Yalnızca **Özel** ağ seç.

**Mac:** Sistem Ayarları → Ağ → Güvenlik Duvarı kapalıysa gerek yok.

**Kontrol (aynı Wi-Fi'ye bağlı telefonda):** Tarayıcıya `http://BILGISAYAR_IP:3000/api/health` yaz. `{"ok":true,"mqtt":true}` görmelisin.

**Olmazsa:** SORUN-GIDERME 3.5.

---

## Aşama 2: Paneli (uygulamayı) telefonda aç

### 2.1 Panel adresi (yerel testte hiçbir şey yapma)
Bu sürümde `frontend/config.js` **kendi kendine ayarlanır**: Panel hangi adresten açıldıysa API'yi aynı bilgisayarın 3000 portunda arar. Yani `config.js`'i **değiştirmen gerekmez**. Bilgisayarın IP'si değişse bile telefonda yeni IP ile açman yeterli.

> **Eski sürümden geldiysen** (`config.js` içinde `API_URL: "http://localhost:3000"` yazıyorsa ve telefonda panel "Sunucuya ulaşılamadı" diyorsa): yeni zip'ten `frontend/config.js` ve `frontend/sw.js` dosyalarını al, veya Ubuntu'da şunu yaz (IP'yi kendininkiyle değiştir):
> ```bash
> sed -i 's#http://localhost:3000#http://192.168.9.119:3000#' ~/akilli-ev/frontend/config.js
> ```
> Düzenleyicide "izin yok / read-only" diyorsa dosyayı Windows'tan (`\\wsl$\...`) değil, **Ubuntu içinden** (`nano` veya yukarıdaki `sed`) düzenle. Telefonda eski sürüm görünüyorsa sayfayı yenile ve gerekirse tarayıcı verisini temizle (SORUN-GIDERME 4.4).

> **IP neden değişir?** Modem her cihaza adres dağıtır (DHCP). Bilgisayarın IP'si modem yeniden başlayınca veya zamanla değişebilir (sende `.117` iken sonra `.119` oldu). Panelde sorun olmaz, ama **ESP'lerin içine yazdığın sunucu IP'si** bozulur. Çözüm: modem arayüzünde (genelde `192.168.x.1` veya modemin altındaki adres) **DHCP rezervasyonu / sabit IP** menüsünden bilgisayarını bu IP'ye sabitle. Menü adı modemden modeme değişir ("Statik DHCP", "IP-MAC bağlama", "Adres rezervasyonu"). Bulamazsan modem markasını yaz, birlikte bakarız.

### 2.2 Paneli yayınla (Docker ile, en kolay yol)
**Yap:** `akilli-ev` klasöründe (backend'in bir üstü):
```bash
docker run --rm -d --name akilli-panel -p 8080:80 -v "$PWD/frontend":/usr/share/nginx/html:ro nginx:alpine
```
**Göreceksin:** Uzun bir kod (container kimliği) yazar.

Durdurmak için: `docker stop akilli-panel`. Bilgisayarı yeniden başlatırsan bu komutu tekrar yaz.

### 2.3 Telefondan aç ve yönetici hesabı oluştur
**Yap:** Telefon tarayıcısında `http://BILGISAYAR_IP:8080` aç. İlk ekranda e-posta ve şifre (en az 8 karakter) yaz → **hesap oluşturur ve yönetici olursun.**

**Göreceksin:** Ana ekranda "--.-" sıcaklık, "Oda ünitesi" ve "Kombi" rozetleri kırmızı/gri (henüz cihaz yok, normal).

**Olmazsa:** "Sunucuya ulaşılamadı" → SORUN-GIDERME 4.1. Sayfa hiç açılmıyorsa SORUN-GIDERME 4.2.

> **Not:** Yerel `http://` adreste "Ana ekrana ekle" ve bildirim çalışmaz, çünkü tarayıcılar bunları yalnızca https'te açar. Bunlar Aşama 6–7'den sonra çalışır. Şimdilik panel tarayıcıda normal çalışır.

---

## Aşama 3: Kombi ünitesi (ESP-01 + röle)

Hâlâ kombiye bağlama. Masada, 220 V'a dokunmadan dene.

### 3.1 Ayarları yaz
> **Yeni (cihaz yazılımı v2.0, sürüm 1.2.0 ve sonrası):** Wi-Fi, sunucu adresi ve parolalar artık `.ino` dosyasına **yazılmaz**. Dosyayı olduğu gibi yükle; cihaz ilk açılışta kendi Wi-Fi ağını ("AkilliEv-...") açar, telefonla bağlanıp kurulum sayfasına bu bilgileri yazarsın. Adım adım: **FIRMWARE.md**. Aşağıdaki tablo eski (v1) yöntemi anlatır; yalnızca `DEFAULT_...` ile koda sabitlemek istersen işine yarar.

**Yap:** Arduino IDE'de **Dosya → Aç** → `firmware/kombi_unit/kombi_unit.ino`. En üstteki **AYARLAR** bölümünde şunları değiştir:

| Satır | Ne yaz |
|---|---|
| `WIFI_SSID` | Wi-Fi adın (büyük/küçük harfe dikkat) |
| `WIFI_PASS` | Wi-Fi şifren |
| `MQTT_HOST` | `"BILGISAYAR_IP"` (örn. `"192.168.1.50"`) |
| `USE_TLS` | `false` (bu aşamada) |
| `MQTT_PORT` | `1883` |
| `MQTT_USER` | `"kombi"` (hazır) |
| `MQTT_PASS` | **Kombi ünitesi parolası** (dosya: `~/akilli-ev/backend/device-credentials.txt`, Aşama 1.1'de oluşmuştu; zip'in içinde yoktur. Açmak için Ubuntu'da `cat ~/akilli-ev/backend/device-credentials.txt`) |
| `OTA_PASS` | Kendi seçtiğin bir parola |
| `RELAY_PIN` | Rölenin bağlı olduğu GPIO (varsayılan 2) |
| `RELAY_ACTIVE_LOW` | Röle modülün low-trigger ise `true`, high-trigger ise `false` (bilmiyorsan `true` bırak, test ederiz) |

Dosyadaki diğer şeylere dokunma. Tırnakları ve noktalı virgülleri silme.

### 3.2 Kart ayarlarını yap
**Yap:** **Araçlar** menüsünde:
- Kart: **Generic ESP8266 Module**
- Flash Size: **1MB (FS:none OTA:~502KB)**
- Upload Speed: **115200**
- Flash Mode: normal ESP-01 için DIO; ESP-01S/ESP8285 ise **DOUT**. Emin değilsen DOUT seç (ikisinde de çalışır).
- Port: USB-TTL'in portu

> **ESP-01'in flash boyutu 512 KB mi?** Eski siyah ESP-01'lerde 512 KB olur, bu yazılım sığmaz. Mavi "ESP-01S" 1 MB'dir. Emin değilsen yüklerken Çıktı penceresinde `flash size` satırına bak. 512 KB ise bana yaz, ayarı sana göre düzenlerim.

### 3.3 Derle (yüklemeden önce deneme)
**Yap:** Üstteki **✓ (Doğrula/Derle)** düğmesine bas.

**Göreceksin:** Altta "Derleme tamamlandı" ve "Sketch uses 289xxx bytes (27%)..." benzeri satırlar.

**Olmazsa:** Kırmızı hata → SORUN-GIDERME 1.4 (hatanın başındaki ifadeye göre bul).

### 3.4 Yükleme moduna al ve yükle
**Yap:**
1. Bağlantıyı DONANIM.md bölüm 4'e göre yap (GPIO0 GND'ye bağlı).
2. USB-TTL'i bilgisayara tak.
3. **→ (Yükle)** düğmesine bas.

**Göreceksin:** Alt pencerede `Connecting....` ve ilerleme yüzdesi, sonunda `Hard resetting via RTS pin...` ve "Yükleme tamamlandı".

**Olmazsa:** `Connecting......_____` hata → SORUN-GIDERME 2.2 (en yaygın sorun GPIO0 bağlantısı ve besleme).

### 3.5 Normal çalışmaya al ve izle
**Yap:** GPIO0 kablosunu GND'den çıkar. USB-TTL'i çıkarıp tekrar tak. **Araçlar → Seri Monitör**, sağ altta hızı **115200 baud** yap.

**Göreceksin:**
```
Kombi unitesi basliyor
Wi-Fi'ye baglaniliyor: WIFI_ADIN
Wi-Fi baglandi. IP=192.168.1.77 sinyal=-58 dBm
MQTT baglandi (192.168.1.50:1883)
```
(İlk satırlardan önce ESP'nin kendi kısa çöp karakterleri çıkabilir, normal.)

**Panelde:** "Kombi" rozeti yeşil/çevrimiçi olmalı.

**Olmazsa:**
- `Wi-Fi'ye baglaniliyor` tekrarlanıyor → SORUN-GIDERME 5.1
- `MQTT baglanamadi, kod=-2` → SORUN-GIDERME 5.2
- `kod=4` veya `5` → parola/kullanıcı yanlış, SORUN-GIDERME 5.3
- Seri monitörde hiç yazı yok → SORUN-GIDERME 2.4

### 3.6 Röleyi panelden dene
**Yap:** Panelde **Hedef sıcaklığı** o anki sıcaklıktan çok yüksek yap (örn. 30). Henüz oda ünitesi yok, kombi **ısıtmaz** (güvenlik: sıcaklık verisi yok). Bu doğru davranıştır. Röle denemesi için Aşama 5'te oda ünitesi bağlanınca gerçek testi yapacağız.

Hemen röle denemek istersen: Seri monitörde kombi mesajlarını izle, panelde mod "Kapalı" ↔ "Otomatik" değiştir ve `MQTT mesaj:` satırlarının geldiğini gör. Bu, iletişimin sağlam olduğunu gösterir.

---

## Aşama 4: Oda ünitesi (ESP-12 + sensör + ekran)

### 4.1 Bağlantıları yap
**Yap:** DONANIM.md bölüm 6'ya göre (önce adaptör kartı ile, sonra çıplak ESP'ye geçersin). En az **bir sensör** (DS18B20 önerilir) ve OLED bağla.

### 4.2 Ayarları yaz
> **Yeni (cihaz yazılımı v2.0, sürüm 1.2.0 ve sonrası):** Wi-Fi, sunucu adresi ve parolalar artık `.ino` dosyasına **yazılmaz**. Dosyayı olduğu gibi yükle; cihaz ilk açılışta kendi Wi-Fi ağını ("AkilliEv-...") açar, telefonla bağlanıp kurulum sayfasına bu bilgileri yazarsın. Adım adım: **FIRMWARE.md**. Aşağıdaki tablo eski (v1) yöntemi anlatır; yalnızca `DEFAULT_...` ile koda sabitlemek istersen işine yarar.

**Yap:** `firmware/oda_unit/oda_unit.ino` aç, AYARLAR:
- `WIFI_SSID`, `WIFI_PASS`, `MQTT_HOST` (`"BILGISAYAR_IP"`), `USE_TLS false`, `MQTT_PORT 1883`
- `MQTT_USER "oda"`, `MQTT_PASS` = device-credentials.txt'deki **Oda ünitesi parolası**
- `OTA_PASS` kendin seç
- Pinler: bağlantına göre (varsayılan SDA 4, SCL 5, DS18B20 14, butonlar 12 ve 13). Adaptör kartında **D etiketi ≠ GPIO** olduğunu unutma (DONANIM.md bölüm 3 tablosu).
- `USE_SH1106`: 1,3" ekranda `true`, 0,96" ekranda `false`.

### 4.3 Kart ayarı ve yükleme
- Kart: **Generic ESP8266 Module** (adaptör kartında **NodeMCU 1.0** de olur)
- Flash Size: **4MB (FS:2MB OTA:~1019KB)**. Dosya sistemi (FS) şart: kalibrasyon ve hedef buraya kaydedilir.
- Port seç, **✓** ile derle, **→** ile yükle. Adaptör kartında yükleme moduna kendisi girer. Çıplak ESP-12'de GPIO0'ı GND'ye bağlayarak yükle.

### 4.4 İzle
**Göreceksin (Seri Monitör 115200):** `Oda unitesi basliyor`, `DS18B20 bulundu`, `MQTT baglandi`. OLED'de sıcaklık ve hedef görünür.

**Panelde:** Ana ekranda sıcaklık (örn. 22.4), "Oda ünitesi" rozeti çevrimiçi.

**Olmazsa:**
- OLED boş → SORUN-GIDERME 6.1
- `DS18B20 YOK` veya ekranda "SENSOR YOK" → SORUN-GIDERME 6.2
- Sıcaklık saçma (-127, 85 °C) → SORUN-GIDERME 6.3
- `LittleFS baslatilamadi` → Flash Size ayarı yanlış, 4MB (FS:2MB) seç, tekrar yükle.
- MQTT bağlanmıyor → SORUN-GIDERME 5.

### 4.5 Sensör seçimi
**Yap:** Panel → **Ayarlar → Aktif sensör**: bağladığın sensörü seç (DS18B20 / AHT10 / DHT11). Kaydet.

> **Sensör seçimi iki yerde yapılır.** (1) `oda_unit.ino` ayarlarında `#define DEFAULT_SENSOR "dht11"` (veya `"aht10"` / `"ds18b20"`): cihaz sunucuya bağlanmadan önce bunu kullanır, seri monitörde `DHT11 secildi` yazar. (2) Panelde Ayarlar → Aktif sensör: sunucuya bağlanınca bu geçerli olur. **İkisini aynı seç**, yoksa panelin varsayılanı (DS18B20) cihazı eski sensöre geri çevirir.
>
> **DHT11 bağlantısı:** VCC → 3,3 V, GND → GND, DATA → GPIO2 (adaptör kartında **D4** etiketi olabilir, `DONANIM.md`). DATA ile 3,3 V arasında 10 kΩ direnç gerekir (çoğu 3 pinli DHT11 modülünde hazırdır). DHT11 ±2 °C hassastır ve tam derece verir (21, 22 ...), termostat için DS18B20 daha iyidir.

**Göreceksin:** Birkaç saniye içinde OLED'de ve panelde değer.

---

## Aşama 5: İkisini birlikte dene (kombiyi masada test)

### 5.1 Röleyi tetikle
**Yap:** İki ünite de açık, panelde ikisi de çevrimiçi. Hedef sıcaklığı odanın **0,5–1 °C üstüne** ayarla (örn. oda 22,0 ise hedef 23,0), mod **Otomatik**.

**Göreceksin:** Birkaç saniye içinde panelde "Kombi" rozeti **açık** olur ve röleden **tık** sesi gelir. Kombi seri monitörde `ROLE ACIK (kombi isitiyor)` yazar.

Sonra hedefi odanın **altına** al (örn. 20). Röle kapanır (en az 60 sn açık kalma süresi vardır, hemen kapanmaz).

**Olmazsa:** SORUN-GIDERME 7.1.

### 5.2 Veri kesilince güvenli kapanmayı dene
**Yap:** Röle açıkken oda ünitesinin fişini çek. 5 dk sonra (ölçüm aralığı 10 sn için) kombi ünitesi röleyi **kapatır**. Bu bilinçli bir güvenlik özelliğidir.

### 5.3 Hedefi cihazdan ayarla
**Yap:** Oda ünitesindeki butonlarla hedefi değiştir (OLED'de görünür). Panelde de aynı değeri görmelisin.

### 5.4 Kalibrasyon
Referans bir termometre ile aynı yerde 10–15 dk bekle, panel → Ayarlar → Kalibrasyon'dan değer ver (ayrıntı README bölüm 6).

### 5.5 Kombiye bağla
**Ancak** her şey masada sağlıklı çalıştıktan sonra, DONANIM.md bölüm 1 ve 5'teki güvenlik uyarılarını okuyarak ve gerekirse teknisyen yardımıyla.

---

## Aşama 6: Gerçek internet sunucusu (Oracle Cloud, ücretsiz)

> **Oracle hesabı açılmıyorsa** (kart reddi vb.) veya internet kesilince de çalışmasını istiyorsan: evdeki Android TV box'ı (Tanix TX6) sunucu yap, **`TX6.md`** rehberini izle. Oracle'a sonra köprüyle bağlanır.

Bu aşama bilgisayarın kapalıyken de sistemin çalışması, telefonun dışarıdan (mobil veri) erişmesi içindir. Aşama 1–5 çalışmadan başlama.

### 6.1 Oracle Cloud hesabı
**Yap:** cloud.oracle.com → ücretsiz hesap aç (kredi/banka kartı doğrulaması ister, Always Free kaynaklarda ücret kesmez). "Home region" seçimi sonradan değişmez, Frankfurt veya Amsterdam gibi yakın bir bölge seç.

**Olmazsa:** SORUN-GIDERME 8.1 (kart reddi, bölge kapasitesi).

### 6.2 Sanal makine (VM) oluştur
**Yap:** Compute → Instances → Create instance:
- Image: **Ubuntu 22.04**
- Shape: **VM.Standard.E2.1.Micro** (AMD, Always Free). ARM A1 seçeneği varsa daha güçlüdür ama stokta olmayabilir.
- Networking: Public IPv4 adresi ata.
- SSH anahtarı: "Save private key" ile `.key` dosyasını indir. **Kaybetme.**

### 6.3 Sabit IP ve portlar
**Yap:**
1. VM'in genel IP'sini **Reserved Public IP** yap (Networking → IP Management → Reserved public IPs), VM'e ata. Böylece IP değişmez.
2. Networking → Virtual Cloud Networks → VCN'in → Security Lists → **Default Security List** → Add Ingress Rules. Üç kural ekle: Source CIDR `0.0.0.0/0`, IP Protocol TCP, Destination Port **80**, sonra **443**, sonra **8883**. (22 zaten açıktır.)
3. VM'de iptables (Oracle'ın Ubuntu imajı ayrıca engeller):
   ```bash
   for p in 80 443 8883; do sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport $p -j ACCEPT; done
   sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
   ```

### 6.4 DuckDNS alan adı
**Yap:** duckdns.org → giriş (Google/GitHub ile) → bir alt alan adı oluştur (örn. `evim`) → IP kutusuna VM'in genel IP'sini yaz → update. **Token**'ı not al.

**Kontrol:** Bilgisayarda `ping evim.duckdns.org` VM'in IP'sini göstermeli.

### 6.5 VM'e bağlan ve Docker kur
**Yap (bilgisayarında):**
```bash
chmod 600 anahtar.key
ssh -i anahtar.key ubuntu@VM_IP
```
(İlk bağlanışta "yes" yaz.) Windows'ta Ubuntu/WSL penceresinden de yapabilirsin, anahtarı WSL'e kopyala.
VM'de:
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
exit
```
Sonra tekrar `ssh` ile bağlan (grup değişikliği için).

### 6.6 Dosyaları yükle ve kur
**Yap (kendi bilgisayarında).** Önemli: Aşama 1'de yerel test için oluşan dosyaları (`.env`, parolalar) sunucuya **gönderme**. Zip'i **ikinci kez, temiz bir klasöre** aç ve onun içinden gönder:
```bash
cd ~
mkdir akilli-ev-sunucu && cd akilli-ev-sunucu
unzip ../akilli-ev.zip          # zip'in yolu farklıysa düzelt
scp -i anahtar.key -r akilli-ev/backend ubuntu@VM_IP:~/akilli-ev
```
(`akilli-ev/backend` yolu zip'in içindeki klasör adına göre değişebilir; `ls` ile bak.)
**VM'de:**
```bash
cd ~/akilli-ev
chmod +x *.sh
./setup.sh
```
Sorular: alan adın (`evim.duckdns.org`), DuckDNS alt alan (`evim`), token, PWA adresi (şimdi boş bırak, Aşama 7'de ekleriz). Sonunda yeni parolalar yazılır. **Yeni parolaları not al**, yerel testteki parolalardan farklıdır.

```bash
./start.sh
```
**Göreceksin:** Sertifika alınırken bekleme, sonra `Hazır.` Kontrol:
```bash
curl https://evim.duckdns.org/api/health
```
`{"ok":true,"mqtt":true}` görmelisin.

**Olmazsa:** SORUN-GIDERME 8.3 (sertifika alınamadı en yaygını), SSH bağlanamazsan 8.2.

### 6.7 Sertifika yenileme (bir kerelik)
**Yap (VM'de):**
```bash
sudo crontab -e
```
(Editör sorarsa nano seç.) En alta ekle (kullanıcı adı `ubuntu` değilse yolu düzelt):
```
0 4 * * * /home/ubuntu/akilli-ev/sync-certs.sh >> /var/log/akilli-sync.log 2>&1
```
Kaydet (nano: Ctrl+O, Enter, Ctrl+X).

### 6.8 Cihazları gerçek sunucuya geçir
**Yap:** Her cihaz yazılımında:
- `MQTT_HOST "evim.duckdns.org"`
- `USE_TLS true`
- `MQTT_PORT 8883`
- Parolalar **yeni** `device-credentials.txt`'deki değerler
Yeniden yükle (kablosuz güncelleme açıksa Port menüsünden ağ cihazını seçmek yeter, bkz. Aşama 11).

**Göreceksin:** Seri monitörde `MQTT baglandi (evim.duckdns.org:8883)`.

**Olmazsa:** SORUN-GIDERME 5.4.

---

## Aşama 7: Paneli yayınla (Cloudflare Pages, ücretsiz)

**Yap:**
1. `frontend/config.js` içinde `API_URL: "https://evim.duckdns.org"` yap.
2. dash.cloudflare.com → ücretsiz hesap → **Workers & Pages** → Create → **Pages** → **Upload assets** (Direct Upload) → proje adı ver → `frontend` klasörünün içindekileri (klasörü değil, içindekileri) sürükle → Deploy.
3. Sana `https://proje-adi.pages.dev` adresi verir.
4. **VM'de** `.env` dosyasını aç (`nano .env`), `CORS_ORIGINS` satırının başına bu adresi ekle (virgülle ayır): `CORS_ORIGINS=https://proje-adi.pages.dev,https://localhost,capacitor://localhost,http://localhost`. Kaydet.
5. `docker compose up -d api` (restart değil, `up -d` gerekir).

**Göreceksin:** Telefonda `https://proje-adi.pages.dev` açılır, giriş yapabilirsin. Tarayıcı menüsünden **Ana ekrana ekle** ile uygulama gibi kurulur.

**Olmazsa:** SORUN-GIDERME 4.1 (CORS).

---

## Aşama 8: Kendi priz/röle/sensör cihazın (Genel cihaz)

**Yap:**
1. Panel → **Cihazlar → + Cihaz ekle** → Kendi yaptığım. Ad (örn. "Salon prizi"), tür **Röle/Priz** → Ekle. Panel bir **cihaz kodu** verir (örn. `salon-prizi`).
2. Cihaza **yükleyici uygulamasıyla** "Genel cihaz" yazılımını yükle (Arduino IDE gerekmez, YUKLEYICI.md).
3. Telefonla `AkilliEv-CIHAZ-xxxx` ağına bağlan (şifre `akilliev1`), `192.168.4.1`: Wi-Fi, sunucu, MQTT kullanıcı **cihaz** + parolası, **Cihaz kodu = panelin verdiği kod (birebir)**. **Donanım** bölümünde hazır profil seç (Sonoff Basic, ESP-01 + röle...) veya pinleri yaz. Kaydet.

**Göreceksin:** Panelde kart "çevrimiçi", **Aç/Kapat** düğmesi rölenin tık sesini verir. Kartta 30 dk/1 sa/2 sa/4 sa zamanlayıcı düğmeleri var.

**Olmazsa:** SORUN-GIDERME 9.

---

## Aşama 9: Sonoff veya hazır ürün (SONOFF.md)

`SONOFF.md` içinde iki yol anlatılır. Şimdi **tek bir ucuz Sonoff Basic/Mini ile deneme yap.** Önce çip modelini kontrol et. Yazılım yüklerken **şebeke çekili** olmalı. Takılırsan SORUN-GIDERME 10.

---

## Aşama 10: Pilli oda ünitesi

Yükleyiciden "Pilli oda ünitesi" (2×AA için ilki, 18650 için ikincisi). Wi-Fi ve donanım ayarı telefondan yapılır. Aşama 4 prizli ünite çalıştıktan sonra yap. Bağlantı ve pil seçimi için DONANIM.md bölüm 7 ve README bölüm 11. Çıplak ESP-12 (4MB) gerekir.

**Önemli:** GPIO16→RST teli yükleme sırasında **çıkarılır**, yükleme bitince takılır. Kurulum ağını açmak için RESET'e 3 kez hızlıca bas.

**Göreceksin (Seri Monitör):**
```
uyanis: sebep=... interaktif=0 sensor=ds18b20 iv=300
Wi-Fi hizli 450 ms
olcum: ham=22.31 kal=22.31 nem=-1.0 pil=3.05V %85 ok=1
uyku 299 sn (uyanik kalinan: 1050 ms)
```
Panelde ana sayfada **pil rozeti** ve "son ölçüm X dk önce". Ölçüm aralığı Ayarlar'dan değişir.

**Olmazsa:** SORUN-GIDERME 11.

---

## Aşama 11: Kablosuz güncelleme (OTA) ve sertifika doğrulama

**OTA:** İlk yüklemeyi kabloyla yaptıktan sonra (cihazda `OTA_ENABLED true`), sonraki güncellemeleri Wi-Fi ile yaparsın:
1. Bilgisayar ve cihaz **aynı Wi-Fi'de** olsun.
2. Arduino IDE → Araçlar → **Bağlantı Noktası** → listede **"Ağ bağlantı noktaları"** altında cihaz adı (kombi: `kombi1`, oda: `oda1`, cihaz: cihaz kodu) görünür.
3. Seç ve **Yükle**. Parola sorarsa `OTA_PASS` değerini yaz.

Görünmezse SORUN-GIDERME 12.1.

**Sertifika doğrulama (`TLS_VERIFY`):** Gerçek sunucu çalıştıktan sonra güvenlik için aç:
1. Önce `USE_TLS true`, `TLS_VERIFY false` ile çalıştığını gör.
2. `TLS_VERIFY true` yap, yükle. `ca_isrg.h` dosyası `.ino` ile aynı klasörde olmalı (zip'te hazır).
3. `MQTT_HOST` bir **alan adı** olmalı (IP olmaz).
Bağlanmazsa `false`'a dön ve SORUN-GIDERME 12.2'ye bak.

---

## Aşama 12: Tatil modu, ısıtma süresi, zamanlayıcı

Yeni cihaz yazılımı gerekmez. Sunucu güncellendiyse (`docker compose up -d --build api`) panelde şunlar vardır:
- **Ana sayfa → Tatil modu:** süreyi ve tatil hedefini seç → "Evden çıkıyorum". "Eve döndüm" ile bitir. Önceki hedef ve mod geri gelir.
- **Isıtma süresi** kartı: günlük kombi çalışma süresi. Kombi çalıştıkça dolar.
- **Cihazlar:** priz kartında 30 dk gibi zamanlayıcı düğmeleri.

---

## Aşama 13: Uyarılar ve telefona bildirim

Gerçek sunucu ve **https** panel gerekir (Aşama 6–7 bittikten sonra).
1. Telefonda paneli `https://...pages.dev` adresinden aç. iPhone'da önce "Ana Ekrana Ekle" ve oradan aç.
2. **Ayarlar → Bildirimler → Bu cihazda aç** → izin ver → **Test gönder**.
3. Hangi durumlarda haber verileceğini kutulardan seç. Uyarılar ana sayfanın üstünde de kırmızı bantta görünür.

Olmazsa SORUN-GIDERME 13.

---

## Kurulum sonrası: bakım ve güvenlik kontrol listesi

- [ ] `device-credentials.txt` ve `.env` dosyalarını **yedekle** (şifreli bir yere), kimseyle paylaşma.
- [ ] Her cihazda `OTA_PASS` kendi parolan.
- [ ] 1883 portu internete **açık değil** (yalnızca 80, 443, 8883).
- [ ] Gerçek sunucu açıldıktan sonra cihazlarda `USE_TLS true`.
- [ ] Router'da cihaz ve bilgisayarlara **DHCP rezervasyonu**.
- [ ] Yedek: sunucuda `api-data` klasörünü ara sıra kopyala (`scp -r`). Kullanıcılar, geçmiş ve ayarlar burada.
- [ ] Güncelleme: yeni dosya paketi aldığında sunucuda `docker compose up -d --build api` ve paneli yeniden yayınla. Cihaz yazılımlarını Arduino IDE ile (OTA) güncelle.
- [ ] Tamamen kapatmak/silmek: `docker compose down`. Veriyi de silmek için `api-data` klasörünü kaldır.

## Takılırsan bana şunları yaz
1. **Aşama ve adım numarası** (örn. "Aşama 3.5")
2. **Gördüğün hata metni** (Arduino'nun alt penceresinden veya Seri Monitör'den kopyala, ekran görüntüsü de olur)
3. **Hangi kart/adaptör** ve hangi sensörü kullandığın
4. İşe yaramayan denemelerin
