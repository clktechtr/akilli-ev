# Akıllı Ev: Kombi Termostatı

Oda ünitesi (ESP-12, prizli veya pilli) sıcaklığı ölçüp sunucuya yollar; **termostat kararını kombi ünitesi (ESP-01 + röle) verir** (histerezis, minimum açık/kapalı süresi, veri gelmezse güvenli kapanma). Telefon (PWA/APK) ve oda ünitesinden hedef sıcaklık ayarlanır. Her şey ücretsiz/açık kaynak yazılımlarla çalışır.

```
 Oda ünitesi ──┐                      ┌── PWA (Cloudflare Pages) ─► sonra Capacitor ile APK
 (ESP-12)      ├─ MQTT (TLS 8883) ─►  │
 Kombi ünitesi ┘     Mosquitto ◄─ API (Node.js + SQLite) ◄─ HTTPS (Caddy) ◄─┘
 (ESP-01+röle)       └───────── Oracle Cloud Always Free VM ─────────┘
```

| Dosya | İçerik |
|---|---|
| `BASLANGIC.md` | **Önce bunu oku:** sıfırdan adım adım kurulum (her adımda "göreceksin / olmazsa") |
| `DONANIM.md` | Parçalar, bağlantı şemaları, güvenlik, pin tabloları |
| `TEMEL.md` | Temel yazılım: cihazı bir kez yaz, ne olarak kullanılacağını panelden seç, güncelleme ve ayarı kablosuz yap |
| `EKRANLAR.md` | Desteklenen ekranlar (OLED, Nokia 3310, nokta matris), görünümler ve bağlantılar |
| `SORUN-GIDERME.md` | Belirtiye göre hata çözümleri (derleme, yükleme, sunucu, panel, MQTT, sensör, röle, Sonoff, pil, bildirim) |
| `SOZLUK.md` | Teknik terimlerin sade açıklaması |
| `TX6.md` | Evdeki Android TV box'ı (Tanix TX6) sunucu yapma: Docker'siz, Termux ile, internetsiz de çalışır; bölüm 14: panelden güncelleme |
| `YUKLEYICI.md` | Arduino IDE olmadan, tarayıcıdan cihaza yazılım yükleme (yükleyici uygulaması) |
| `FIRMWARE.md` | Cihaz yazılımı v2.0: kurulum sayfası (Wi-Fi/sunucu cihazın hafızasında), ilk yükleme, panelden yazılım güncelleme |
| `URUN-GAMI.md` | PDF portföyü ile karşılaştırma: hangi ürün var, hangisi yok, yol haritası, güvenlik/mevzuat notları |
| `CHANGELOG.md` | Sürümlerde neler değişti (panelde güncelleme kartında da görünür) |
| `SONOFF.md` | Sonoff ve benzeri Çin ürünlerini ekleme (kendi firmware'imiz veya Tasmota + köprü) |
| `home-bridge/` | Evde çalışan MQTT köprüsü (Tasmota gibi TLS bilmeyen cihazlar için) |
| `backend/` | Docker ile Mosquitto + API + Caddy + DuckDNS, kurulum betikleri |
| `frontend/` | PWA paneli (ayrı servis, APK'ya çevrilecek) |
| `firmware/oda_unit/` | Oda ünitesi, prizli (ESP-12, 10 sn'de bir ölçer) |
| `firmware/oda_unit_pil/` | Oda ünitesi, pilli / derin uykulu (bölüm 11) |
| `firmware/kombi_unit/` | Kombi ünitesi kodu (ESP-01) |
| `firmware/genel_unit/` | Genel cihaz: priz/röle/sensör/OLED, Sonoff dahil; donanım kurulum sayfasından seçilir (FIRMWARE.md bölüm 9) |

---

## 1. Donanım bağlantıları

**Oda ünitesi (ESP-12)** (pinler `oda_unit.ino` başında değiştirilebilir)

| Parça | Bağlantı |
|---|---|
| OLED 1,3" (SH1106, 4 pin) | GND, VCC→3,3V, SCL→GPIO5, SDA→GPIO4 |
| AHT10 | VCC→3,3V, GND, SCL→GPIO5, SDA→GPIO4 (OLED ile aynı hat; adresler farklı) |
| DS18B20 | VCC→3,3V, GND, DATA→GPIO14, DATA ile 3,3V arasına 4,7 kΩ |
| DHT11 (isteğe bağlı) | DATA→GPIO2 (10 kΩ ile 3,3V'a çekili), VCC, GND |
| Buton + | GPIO12 ile GND arası |
| Buton − | GPIO13 ile GND arası |

- Çıplak modülde: EN ve GPIO0 → 10 kΩ ile 3,3V, GPIO15 → 10 kΩ ile GND. Yazılım yüklerken GPIO0'ı GND'ye çek.
- Besleme 3,3V ve en az 300 mA olmalı.
- Adaptör kartında (NodeMCU/Wemos tipi) D-pin etiketleri GPIO numarasından farklıdır: D1=GPIO5, D2=GPIO4, D5=GPIO14, D6=GPIO12, D7=GPIO13, D4=GPIO2.
- Sensörü ESP modülünün ve regülatörün ısısından uzak tut (kablo ile uzağa al). Yakın olursa 1 °C'ye varan hata yapar.

**Kombi ünitesi (ESP-01 + röle):** senin kurduğun devre aynen kalır. Röle girişi GPIO2'de. Röle kombinin oda termostatı girişine kuru kontak olarak (COM + NO) bağlanır. 220 V şebekeye dokunma.

---

## 2. Önce yerel test (önerilen)

Sunucuya geçmeden bilgisayarında dene. Bilgisayarda Docker, Node.js ve bash (Linux/Mac veya Windows'ta WSL) olmalı.

```bash
cd backend
./setup.sh local
docker compose -f docker-compose.local.yml up -d --build
curl http://localhost:3000/api/health      # {"ok":true,"mqtt":true}
cat device-credentials.txt                 # cihaz parolaları
```

Panel için yeni bir terminal:

```bash
cd frontend
npx serve -l 8080 .          # veya: python3 -m http.server 8080
```

- `frontend/config.js` içinde `API_URL` değerini bilgisayarının yerel IP'si yap (örn. `http://192.168.1.50:3000`).
- Telefonla `http://192.168.1.50:8080` adresini aç. İlk girişte yönetici hesabını oluşturursun.
- Cihaz kodlarında `MQTT_HOST` yine bilgisayarının IP'si, `USE_TLS false`, `MQTT_PORT 1883` olsun.
- Windows güvenlik duvarında 1883, 3000 ve 8080 portlarına izin ver.

---

## 3. Firmware yükleme (Arduino IDE)

1. Arduino IDE 2.x kur. Dosya → Tercihler → "Ek Kart Yöneticisi URL'leri" alanına `https://arduino.esp8266.com/stable/package_esp8266com_index.json` ekle. Kart Yöneticisi'nden **esp8266** paketini kur.
2. Kütüphane Yöneticisi'nden kur:
   - Kombi ünitesi: **PubSubClient**
   - Oda ünitesi: PubSubClient, **ArduinoJson (7.x)**, **U8g2**, **OneWire**, **DallasTemperature**, **Adafruit AHTX0** (bağımlılıkları da kur diyince gelir), **DHT sensor library** (Adafruit)
   - Genel cihaz (`genel_unit`): PubSubClient + yalnızca seçtiğin sensörün kütüphanesi (DS18B20: OneWire + DallasTemperature, DHT: DHT sensor library, AHT10: Adafruit AHTX0)
3. Her `.ino` dosyası kendi adındaki klasörde durmalı (zaten öyle: `oda_unit/oda_unit.ino`, `kombi_unit/kombi_unit.ino`).
4. (Oda/kombi v2.0: Wi-Fi ve sunucu bilgisi koda yazılmaz, cihazın kurulum sayfasına girilir, bkz. **FIRMWARE.md**.) Eski yöntem: dosyanın başındaki **AYARLAR** bölümünü doldur: Wi-Fi adı/şifresi, `MQTT_HOST`, `MQTT_USER`/`MQTT_PASS` (`device-credentials.txt` içinden), pinler.
5. Kart ayarları:
   - **Kombi (ESP-01):** Generic ESP8266 Module, Flash Size 1MB.
   - **Oda (ESP-12):** Generic ESP8266 Module (veya adaptörüne uygun kart), **Flash Size: 4MB (FS:2MB ...)**. Dosya sistemi şart, kalibrasyon ve hedef değer buraya kaydedilir.
6. USB-TTL ile yükle. ESP-01 ve çıplak ESP-12'de GPIO0'ı GND'ye çekip resetle, yükleme bitince GPIO0'ı bırak.
7. Seri Monitör (115200) ile logları izle.

> **Not:** Dört firmware (`oda_unit`, `oda_unit_pil`, `kombi_unit`, `genel_unit`) ESP8266 çekirdeği 3.1.2 ile gerçekten **derlendi** (farklı sensör/pil/ekran seçenekleriyle). Kombi termostat mantığı bilgisayarda 26 testle, sunucu ve panel sahte MQTT ile uçtan uca test edildi. Ancak **donanım üzerinde denenmedi**, özellikle pil ömrü rakamları tahmindir. Hata alırsan metnini bana yaz.

---

## 4. Sunucu kurulumu (Oracle Cloud Always Free + DuckDNS)

1. **Oracle Cloud hesabı** aç (kredi kartı doğrulama ister, Always Free kaynaklardan ücret kesmez). Bir **Ubuntu 22.04** sanal makinesi oluştur (AMD `VM.Standard.E2.1.Micro` her zaman bulunur, ARM A1 stok varsa daha güçlüdür). Genel IP'yi **Reserved** (sabit) yap. SSH anahtarını indir.
2. **Portları aç.** Oracle konsolunda VCN → Security List → Ingress Rules: TCP **80, 443, 8883** (kaynak 0.0.0.0/0). Ayrıca VM içinde (Oracle'ın Ubuntu imajı iptables ile kapatır):
   ```bash
   for p in 80 443 8883; do sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport $p -j ACCEPT; done
   sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
   ```
3. **DuckDNS:** duckdns.org'a giriş yap, bir alt alan adı oluştur (örn. `evim` → `evim.duckdns.org`), IP olarak VM'in genel IP'sini yaz. Token'ı not al.
4. **Docker kur:**
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER      # sonra çıkıp tekrar bağlan
   ```
5. **Dosyaları yükle** (kendi bilgisayarından):
   ```bash
   scp -i anahtar.key -r backend ubuntu@VM_IP:~/akilli-ev
   ```
6. **Kur ve başlat** (VM'de):
   ```bash
   cd ~/akilli-ev
   ./setup.sh        # alan adı, DuckDNS alt alanı, token, PWA adresi (sonra da eklenebilir) sorar
   ./start.sh        # Caddy sertifikayı alır, sonra Mosquitto TLS ile açılır
   curl https://evim.duckdns.org/api/health
   ```
7. **Sertifika yenileme:** Let's Encrypt sertifikası 90 günde yenilenir, Mosquitto'ya kopyalanması için root cron ekle:
   ```bash
   sudo crontab -e
   # şu satırı ekle (yolu kendine göre düzelt):
   0 4 * * * /home/ubuntu/akilli-ev/sync-certs.sh >> /var/log/akilli-sync.log 2>&1
   ```
8. Cihaz kodlarını güncelle: `MQTT_HOST "evim.duckdns.org"`, `USE_TLS true`, `MQTT_PORT 8883`. Sertifikayı şimdilik doğrulamıyoruz (`setInsecure`), trafik yine şifreli gider. Ticari sürümde sertifika doğrulaması eklenecek.

Faydalı komutlar: `docker compose logs -f api`, `docker compose ps`, `docker compose up -d api` (`.env` değişince bu komutu kullan, `restart` yetmez).

---

## 5. PWA'yı yayınlama (Cloudflare Pages)

1. `frontend/config.js` içindeki `API_URL` değerini `https://evim.duckdns.org` yap.
2. Cloudflare hesabı aç → Workers & Pages → Create → Pages → **Direct Upload** → `frontend` klasörünü yükle. `https://xxx.pages.dev` adresi verir.
3. Bu adresi sunucuda `.env` dosyasındaki `CORS_ORIGINS` listesine ekle (virgülle), sonra `docker compose up -d api`.
4. Telefonda adresi aç. İlk girişte yönetici hesabını oluşturursun. Tarayıcı menüsünden "Ana ekrana ekle" ile uygulama gibi kurulur.

Panelde: anlık sıcaklık/nem, hedef ayarı (0,1 adımla), mod (Otomatik/Kapalı), geçmiş grafiği, haftalık program, sensör seçimi, histerezis, kalibrasyon sihirbazı, kullanıcı ekleme.

---

## 6. Hassas ölçüm ve kalibrasyon

- 0,1 °C **çözünürlük** DS18B20 (12 bit) ile gelir. 0,1 °C **doğruluk** için iyi bir referans termometre gerekir. DS18B20'nin fabrika toleransı yaklaşık ±0,5 °C'dir, kalibrasyon bunu düzeltir. Referans termometre hatalıysa onun hatasına kalibre edersin.
- DHT11 1 °C çözünürlüklü ve ±2 °C hatalıdır, 0,1 hedefi için uygun değil. AHT10 yaklaşık ±0,3 °C ile idare eder.
- Kalibrasyon: Panel → Ayarlar → Kalibrasyon. Sensörü ve referans termometreyi yan yana, aynı yerde 10-15 dakika bekle. Referans değeri yaz, "Noktayı kaydet" de.
- Tek nokta yalnızca offset düzeltir. İki nokta (offset + eğim) için ikinci ölçümü en az 3 °C farklı bir sıcaklıkta yap (oda sıcaklığı ve ılık ortam gibi).
- DS18B20 çıplak haldeyse suya sokma. Suya batıracaksan su geçirmez poşete koy.
- Ölçüm son 30 saniyenin ortalamasıdır, ekran oynamaz.

---

## 7. APK (Capacitor)

```bash
mkdir akilli-ev-app && cd akilli-ev-app
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
mkdir www && cp -r ../frontend/* www/
npx cap init "Akıllı Ev" com.senin.akilliev --web-dir=www
npx cap add android
npx cap sync
npx cap open android      # Android Studio'dan Build > Build APK
```

- API adresi **https** olmalı (Android'de http engellenir). Sunucu kurulumunda zaten https.
- CORS ayarına `https://localhost` ve `capacitor://localhost` zaten eklendi.
- Web dosyalarını değiştirince `cp -r ../frontend/* www/ && npx cap sync` çalıştır.

---

## 8. Yeni cihaz ekleme (priz, röle, sensör, hazır ürünler)

Panelde **Cihazlar** sekmesi → **+ Cihaz ekle** (yalnızca yönetici). İki yol var:

### 8.1 Kendi yaptığın cihaz (ESP-01 veya diğer ESP8266)

1. Panelde ad ver (örn. "Salon prizi"), tür seç: **Röle / Priz**, **Sensör** veya **Röle + Sensör**. Sana bir **cihaz kodu** verir (örn. `salon-prizi`).
2. Yükleyici ile "Genel cihaz" yazılımını yükle, telefonla kurulum sayfasına Wi-Fi, sunucu, MQTT parolası (**cihaz** parolası), cihaz kodunu ve **Donanım** bölümüne pin/sensör seçimini yaz.
3. Yükle. Cihaz bağlanınca panelde kartı "çevrimiçi" olur. Röle için aç/kapa düğmesi, sensör için sıcaklık/nem ve 24 saatlik grafik görünür.

Aynı yazılımı her cihaz için kullanırsın, sadece kurulum sayfasındaki ayarlar değişir. Örnek ayarlar (eski kod adlarıyla; kurulum sayfasındaki karşılıkları: röle pini, sensör, sensör pini):

| Cihaz | `RELAY_PIN` | `SENSOR_TYPE` | `SENSOR_PIN` |
|---|---|---|---|
| Akıllı priz (ESP-01 + röle) | 2 | `SENSOR_NONE` | - |
| Sıcaklık sensörü (ESP-01 + DS18B20) | -1 | `SENSOR_DS18B20` | 0 |
| Röle + sıcaklık (ESP-01) | 2 | `SENSOR_DS18B20` veya `SENSOR_DHT22` | 0 |
| Sıcaklık + nem (AHT10) | - | `SENSOR_AHT10` | I2C: `I2C_SDA`/`I2C_SCL` (ESP-12 veya ESP-01S) |

- ESP-01'de yalnızca GPIO0 ve GPIO2 serbest. İkisi de açılışta yüksek olmalı: röle "low-trigger" olsun, sensör veri hattı 4,7 kΩ ile 3,3V'a çekili olsun.
- Pin yetmezse bir sonraki ucuz modele (ESP-12, ESP-01S, ESP32-C3 vb.) geçersin, aynı sunucu ve panel çalışır. Koddaki pin numaralarını değiştirmen yeter.
- `AUTO_OFF_SEC` ile rölenin belli süre sonra kendiliğinden kapanmasını sağlayabilirsin (pompa gibi cihazlarda güvenlik).
- Cihaz kodu ve MQTT bilgilerini sonradan görmek için kartta **Bağlantı bilgisi**'ne bas.

### 8.2 Piyasadan hazır cihaz (MQTT konuşan ürünler)

Cihaz tipi olarak **Hazır cihaz (MQTT)** seç, bir şablon seç:

| Şablon | Ne için |
|---|---|
| **Tasmota** | Tasmota yüklü Sonoff (Basic, Mini, TH, POW, 4CH), akıllı priz: kanal, sensör ve güç ölçümü listeden seçilir (ayrıntı: `SONOFF.md`) |
| **Shelly (Gen1)** | Shelly 1, Plug, H&T gibi (kimliği yaz, örn. `shelly1-AABBCC`) |
| **Özel MQTT** | MQTT ile konuşan her şey: komut/durum/sıcaklık/nem konularını ve mesajları kendin eşlersin |

Sonra ürünün kendi ayar sayfasında MQTT'yi şuna bağla: sunucu = alan adın, kullanıcı = **pazar**, parola = `device-credentials.txt` içindeki **pazar** parolası. Panel, kartta gerekli bilgiyi gösterir.

- **TLS notu:** Sunucuya internet üzerinden yalnızca TLS (8883) ile bağlanılır. Tasmota'nın hazır ESP8266 sürümleri TLS desteklemez. Bunun için evde `home-bridge/` köprüsü kurulur (`SONOFF.md`, Yol B). Shelly'de destek modele ve sürüme bağlıdır. 1883 portunu internete açma.
- **Yeni bir ürün ailesi eklemek** istersen `backend/api/server.js` içindeki `PRESETS` listesine bir şablon eklemen yeter (bana yaz, ben ekleyeyim). Panel formu şablondan kendiliğinden oluşur.
- Bulut tabanlı kapalı markalar (Tuya, Xiaomi vb.) ve kameralar bu sürümde yok, ayrı bir aşama olarak ekleriz.

### 8.3 Güvenlik ve kurulum notları

- Kendi cihazların ortak `cihaz` kullanıcısını paylaşır. Her cihaz yalnızca kendi koduna ait konulara yazıp okuyabilir (MQTT istemci kimliği = cihaz kodu olmak zorunda). Ancak parolayı ele geçiren biri başka bir cihazı taklit edebilir. Ticari sürümde cihaz başına ayrı parola (Mosquitto Dynamic Security) ekleriz.
- **Cihaz altyapısından önce kurulum yaptıysan** sunucuda bir kez `./add-device-users.sh` çalıştır (`cihaz` ve `pazar` kullanıcılarını ekler, Mosquitto'yu yeniden başlatır). Yeni kurulumlarda `setup.sh` bunu zaten yapar.
- API'yi güncelledikten sonra: `docker compose up -d --build api`.

---

## 9. Dikkat edilecekler

- **İnternet/ölçüm kesilirse:** kombi son geçerli ölçümden itibaren `max(300 sn, ölçüm aralığı×2,5+60 sn)` içinde yeni ölçüm gelmezse güvenlik gereği kapanır (5 dk aralıkta yaklaşık 13,5 dk). Isıtma kesilmesin istiyorsan ileride Mosquitto'yu evde bir Raspberry Pi/mini PC'ye kurup yalnızca cihazları ona bağlarız (ikisi arasında köprü kurulabilir). İstersen bunu bir sonraki adım yapalım.
- Röle en az 60 sn açık ve 60 sn kapalı kalır (`MIN_ON_MS`/`MIN_OFF_MS`), kombiyi korumak için.
- Kombinin kendi donma koruması ve güvenlik devreleri ayrı çalışır, bu sistem onların yerine geçmez.
- `device-credentials.txt` ve `.env` dosyalarını kimseyle paylaşma, git'e koyma.
- Yeni cihaz eklemek için bölüm 8'e bak. Panelden eklenen cihazlar için sunucuda ek ayar gerekmez.

## 10. Sorun giderme

**Ayrıntılı çözümler için `SORUN-GIDERME.md` dosyasına bak.** Aşağıdaki kısa tablo yalnızca özettir.

| Belirti | Bak |
|---|---|
| Panelde "Sunucuya ulaşılamadı" | `config.js` adresi, `CORS_ORIGINS`, `curl .../api/health` |
| Cihaz bağlanmıyor | Seri Monitör logu, kullanıcı/parola, `docker compose logs mosquitto`, 8883 portu açık mı |
| OLED boş | SDA/SCL yer değiştirmiş mi, `USE_SH1106` ayarı (0,96" ekranda `false`), I2C adresi |
| "SENSOR YOK" | DS18B20: 4,7 kΩ direnç ve DATA pini. AHT10: SDA/SCL ve 3,3V |
| Röle ters çalışıyor | `RELAY_ACTIVE_LOW` değerini çevir |
| Kombi açılmıyor | Panelde kombi "çevrimdışı" mı, mod "Otomatik" mi, sıcaklık hedefin altına inmiş mi (histerezis) |
| Sertifika alınamadı | DuckDNS IP'si, 80/443 portları (Oracle konsolu + iptables) |
| Kendi cihazım "çevrimdışı" | `DEVICE_SLUG` panelde verilen kodla birebir aynı mı, `MQTT_USER` = `cihaz`, parola doğru mu, `add-device-users.sh` çalıştırıldı mı |
| Cihaz bağlanıyor ama komut/durum yok | Client id (cihaz kodu) ve konu yetkisi: `docker compose logs mosquitto` içinde "not authorised" ara |
| Hazır cihaz durum göstermiyor | Kartta "Bağlantı bilgisi"ndeki konuları cihazın ayarıyla karşılaştır, kullanıcı `pazar` mı, ürün TLS destekliyor mu |

---

## 11. Pilli oda ünitesi (`firmware/oda_unit_pil`)

Ünite çoğu zaman derin uykuda (~20 µA) kalır, her aralıkta uyanıp ölçer, MQTT ile yollar ve tekrar uyur. Aralık panelde **Ayarlar → Pilli ünite ölçüm aralığı** (30–900 sn, varsayılan 300) ile değişir; ünite bir sonraki uyanışında uygular.

**Bağlantı ve güç**
- **GPIO16 → RST** bağla (uyanma için şart). Yazılım yüklerken bu teli çıkar.
- OLED/butonlar: bu modda ekran kapalıdır. **RESET'e bas** → ekran açılır, ▲/▼ ile hedef ayarlanır, 20 sn işlem yoksa uykuya döner.
- Besleme önerisi: **2×AA alkalin doğrudan 3V3 pinine** (`BATT_MODE BATT_VCC`, A0 boş) veya **1×18650 + düşük bekleme akımlı LDO** (HT7333, MCP1700, XC6206; **AMS1117 kullanma**) ve bölücü (`BATT_DIVIDER`, `BATT_CHEM CHEM_LIION`).
- 3V3 ile GND arasına **470–1000 µF** kondansatör koy (Wi-Fi anında akım darbesi için).
- NodeMCU/Wemos USB kartları uykuda 5–15 mA çeker, pil için uygun değil; çıplak ESP-12 kullan.
- DHT11 beklemede 60–150 µA çeker, pilli kullanma. DS18B20 (önerilen) veya AHT10 kullan.
- Pil yüzdesi ölçümü sapıyorsa multimetre ile ölç, `BATT_CAL` çarpanını ayarla.

**Hızlı bağlanma:** Wi-Fi kanalı/BSSID/IP bilgisi RTC belleğinde saklanır, bağlanma yaklaşık 0,5 sn sürer. Router'da cihaza **DHCP rezervasyonu** ver. Bağlanma başarısızsa önbellek silinip yeniden denenir, ardışık hatalarda uyku aralığı uzar (en çok 4 katı).

**Tahmini pil ömrü (ölçülmedi, kendin doğrula):** uyanış başına yaklaşık 0,04 mAh (düz MQTT), TLS ile 0,08+ mAh. 2000 mAh 18650 ile 5 dk aralıkta düz MQTT'de kabaca 6 ay civarı, TLS'de daha kısa; aralık uzadıkça artar. Alkalin AA'larda soğuk/boşalmış pilde Wi-Fi darbesi voltajı düşürür, ömür daha kısa olabilir.

**Kütüphaneler:** PubSubClient, ArduinoJson 7.x, U8g2, OneWire, DallasTemperature, Adafruit AHTX0. Kart: Generic ESP8266, Flash 4MB (FS:2MB).

**Mevcut kurulumu yükseltme:**
1. Sunucuda `./make-acl.sh --restart`
2. `docker compose up -d --build api`
3. `kombi_unit` ve oda ünitesi yazılımlarını yeniden yükle (kombi artık kararı kendisi verir)
4. PWA'yı yeniden yayınla

**Panelde:** pil rozeti (yüzde), "son ölçüm X dk önce" yazısı. Ünite uykudayken "çevrimdışı" sayılmaz; yalnızca `aralık×2,5+30 sn` boyunca ölçüm gelmezse çevrimdışı olur.

---

## 12. Kablosuz güncelleme (OTA) ve sertifika doğrulama

`kombi_unit`, `oda_unit` ve `genel_unit` (Sonoff dahil) için geçerlidir. Pilli ünitede yoktur (uyanık kalma süresi pil harcar).

### 12.1 Kablosuz güncelleme (OTA)
- İlk yüklemeyi yine kabloyla yaparsın. Ondan sonra yazılım güncellemesi Wi-Fi ile olur, cihazı sökmen gerekmez.
- Dosya başındaki ayarlar: `OTA_ENABLED true`, **`OTA_PASS`** (mutlaka değiştir; her cihaz için aynı olabilir).
- Güncellemek için bilgisayarın cihazla **aynı ev ağında** olmalı. Arduino IDE 2.x: Araçlar → Port → **Ağ portları** altında cihaz adı (kombi: `kombi1`, cihaz: cihaz kodu) görünür. Seç, normal şekilde Yükle de, OTA parolasını sorar.
- Görünmezse: bilgisayarın güvenlik duvarı mDNS'i (UDP 5353) ve 8266'yı engelliyor olabilir. IDE yeniden başlat, cihazın çevrimiçi olduğunu panelden kontrol et.
- Güncelleme başlayınca kombi ve priz **röleyi kapatır** (güvenlik). Bittikten sonra cihaz yeniden başlar.
- ESP-01'de kart ayarı Flash Size **1MB** olmalı. Sonoff'ta 1MB (FS:none).
- OTA açıkken yazılım boyutu büyür (kombi ~286 KB, TLS doğrulamalı ~395 KB). 1MB'a rahat sığar.
- OTA yalnızca ev ağından çalışır, internetten ulaşılamaz.

### 12.2 Sertifika doğrulama (TLS_VERIFY)
Varsayılan `false`: şifreleme var ama sunucunun kimliği doğrulanmaz, ağda araya giren biri sahte sunucu kurabilir. Ticari kullanım ve sunucu internette iken `true` yap.
1. Önce `USE_TLS true`, `MQTT_PORT 8883`, `TLS_VERIFY false` ile çalıştır, panelde cihazın çevrimiçi olduğunu gör.
2. Sonra `TLS_VERIFY true` yap ve yeniden yükle. `ca_isrg.h` dosyası `.ino` ile aynı klasörde durmalı (zip'te zaten var).
3. `MQTT_HOST` **alan adı** olmalı (`evim.duckdns.org`), IP olmaz; sertifika alan adına verilir.
4. Cihaz saati internetten (NTP, UDP 123) alır; saat gelmeden bağlanmaya çalışmaz. İlk bağlanma birkaç saniye gecikebilir.
5. Bağlanmazsa `TLS_VERIFY false` yapıp çalışıp çalışmadığına bak. Çalışıyorsa sorun doğrulamadadır: seri monitör çıktısını bana yaz. (Let's Encrypt zincirinin hangi kök ile bittiği gerçek sunucuda denenmeden kesin söylenemez, bu yüzden hem ISRG Root X1 hem X2 gömülü.)
6. Pilli ünite (`oda_unit_pil`) doğrulama yapmaz: her uyanışta NTP ve sertifika kontrolü pil ömrünü ciddi azaltır. Güvenlik gerekirse pilli ünite evde yerel köprü ile konuşabilir (ayrı aşama).

### 12.3 Henüz yapılmayanlar
- **Cihaz başına ayrı MQTT parolası:** Şimdilik `cihaz` kullanıcısı ortak, parolası ele geçirilen biri başka bir cihazı taklit edebilir. Mosquitto Dynamic Security ile çözülecek, sunucu tarafında gerçek Mosquitto ile test gerektirdiği için sunucuyu kurduktan sonra yapacağız.
- Cihazlardaki Wi-Fi ve MQTT parolaları yazılımın içindedir. Cihazı fiziksel olarak ele geçiren biri okuyabilir; bu sınıftaki ürünlerde yaygın bir sınırdır.

---

## 13. Tatil modu, ısıtma istatistiği ve cihaz zamanlayıcısı

Sunucu (API) ve panel güncellemesidir; cihaz yazılımlarını yeniden yüklemen gerekmez. Güncelleme: `docker compose up -d --build api`, panel dosyalarını yeniden yayınla (Cloudflare Pages).

- **Tatil modu (Ana sayfa):** Süre (12 saat – 14 gün) ve tatil hedefi seç, "Evden çıkıyorum". Hedef düşürülür ve mod Otomatik'e alınır. Süre dolunca önceki hedef ve mod kendiliğinden geri gelir (sunucu yeniden başlasa da). Tatilde haftalık program çalışmaz. Hedefi elle değiştirirsen tatil biter. "Eve döndüm" ile erken bitirebilirsin, önceki ayarlar geri gelir.
- **Isıtma süresi (Ana sayfa):** Son 7 veya 30 gün için günlük kombi çalışma süresi ve günlük ortalama sıcaklık. Süre, kayıtlı ölçümler arasındaki zamandan hesaplanır (iki kayıt arası en fazla 30 dk sayılır), yaklaşık bir değerdir. Gün sınırı `HOME_TZ` (Europe/Istanbul) saatine göredir.
- **Cihaz zamanlayıcısı (Cihazlar):** Röle/priz kartlarında 30 dk, 1 sa, 2 sa, 4 sa düğmeleri. Cihaz açıksa süre sonunda kapatır, kapalıysa açar. Zamanlayıcı sunucuda çalışır, telefon kapalı olsa da işler, sunucu yeniden başlasa da korunur. Cihaz çevrimdışıysa komut o anda kaybolabilir (kendi cihazlarda komutlar saklanmaz).
- API: `POST/DELETE /api/away`, `GET /api/stats?days=7`, `POST/DELETE /api/devices/:id/zamanlayici`.

---

## 14. Uyarılar ve anlık bildirimler

Sunucu, ev durumunu her 15 saniyede kontrol eder ve şu durumlarda uyarı üretir (hepsi Ayarlar → Bildirimler'den tek tek kapatılabilir):
- Oda ünitesi çevrimdışı (2 dk sürerse), kombi ünitesi çevrimdışı (3 dk), pil %15 altı, sensör hatası (10 dk), oda 5 °C altı / donma riski (5 dk).
- Uyarı aktifken ana sayfanın üstünde kırmızı bir bant görünür. Bu, bildirim açık olmasa da çalışır.
- Sunucu açıldıktan sonraki ilk 2 dakikada yanlış alarm olmasın diye bildirim gönderilmez.
- Çevrimdışı ve sensör uyarıları düzelince bir "tekrar çevrimiçi" bildirimi de gider.

**Telefona anlık bildirim (Web Push):**
1. Ayarlar → Bildirimler → **Bu cihazda aç**, tarayıcı izni ver. **Test gönder** ile dene.
2. Gereken: sunucuya **HTTPS** ile (Cloudflare Pages / alan adın) girmek. Yerel `http://` adreste bildirim açılmaz.
3. Android Chrome'da çalışır. iPhone'da iOS 16.4+ ve paneli önce **Ana Ekrana Ekle** yapmak gerekir.
4. Kullanıcı başına en fazla 10 cihaz. Bildirim servisi olarak yalnızca Google, Mozilla, Apple ve Microsoft'un adreslerine izin verilir (sunucunun başka adreslere istek atmasını engeller).
5. VAPID anahtarı ilk açılışta üretilip veritabanına (`api-data`) yazılır. Veritabanını silersen herkes bildirimi yeniden açmalıdır.
6. Güncelleme: `docker compose up -d --build api` (yeni `web-push` paketi kurulur), paneli yeniden yayınla.

**APK (Capacitor) hakkında:** Android WebView içinde Web Push çalışmaz. APK'da bildirim için Firebase Cloud Messaging (ücretsiz) kurulumu gerekir, bu APK aşamasında ayrıca yapılacak. O zamana kadar APK içinde uyarılar ana sayfadaki bantta görünür, bildirimi PWA olarak yüklediğin sürümden alırsın.

