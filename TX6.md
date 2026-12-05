# TX6 (Android TV box) ile evde sunucu kurulumu

Bu rehber, evdeki **Tanix TX6** TV box'ı akıllı ev sunucusu yapar: Mosquitto (cihazların konuştuğu yer), API ve panel aynı kutuda çalışır. Oracle gerekmez, aylık ücret yoktur, **internet kesilse de ev içinde her şey çalışır.**

> **Durum:** Betikler bilgisayarda gerçek Mosquitto ve Node ile test edildi (giriş, yetki kuralları, cihazlar arası mesajlaşma, panel, çökünce yeniden başlama). **Gerçek TX6'da ve Termux'ta henüz denenmedi**, ilk deneme sende. Takıldığın yeri (ekran görüntüsü veya yazı) bana gönder, rehberi buna göre düzeltirim.

## Ne elde edeceksin

```
oda ünitesi ──┐
kombi ünitesi ┼── Wi-Fi/modem ──► TX6 (Mosquitto + API + panel) ◄── telefon (aynı Wi-Fi'de)
kendi cihazlar┘
```
- Termostat, panel, geçmiş, program, tatil modu: hepsi TX6'da.
- İnternet gitse bile (modem açıksa) hepsi çalışır.
- **Evin dışından** panele ulaşmak ayrı bir konudur (bölüm 11).

## Gerekenler
- Tanix TX6 (Android 9, 4 GB), **Ethernet (LAN) kablosu** ile modeme bağlı. Wi-Fi'den çok daha güvenilirdir.
- TX6 için fare ve klavye ya da hava faresi (kurulum sırasında lazım olacak). Telefondan kumanda uygulaması da olur.
- Bilgisayarında `akilli-ev.zip` (en güncel sürüm).
- İnternet (yalnızca kurulum sırasında paket indirmek için).

> **Önemli:** TX6'yı kumandanın **güç düğmesiyle uykuya alma.** Bazı kutular uyku modunda ağı keser, sunucu erişilemez olur. Sadece televizyonu kapat, kutuyu açık bırak (bölüm 8).

---

## 0. Evde iki modem varsa (çift NAT): önce bunu çöz

Ev ağın şöyleyse: **fiber → ana modem (1) → ikinci modem (2) → TX6**, iki modem iki ayrı ağ kurar. Bu durumda:

```
Ana modem (1)  ağı: 192.168.9.x     ← bazı cihazlar buraya bağlı
   └─ İkinci modem (2) ağı: 192.168.1.x (örnek)  ← TX6 ve bazı cihazlar burada
```
- Modem 2'ye bağlı cihazlar, modem 1 tarafındaki cihazlara **ulaşabilir**.
- Modem 1'e bağlı cihazlar, modem 2'nin arkasındaki **TX6'ya ulaşamaz** (NAT engeller). Yani modem 1'e bağlı oda/kombi ünitesi TX6'ya MQTT ile bağlanamaz, telefon da modem 1 Wi-Fi'sindeyken paneli açamaz.

**Ağın böyle mi?** Modem 2'nin arayüzünde (durum / WAN sayfası) "WAN IP" veya "İnternet IP" adresine bak. `192.168.x.x`, `10.x.x.x` veya `172.16-31.x.x` gibi **özel bir adres** yazıyorsa çift NAT var demektir.

### Çözüm A (önerilen): ikinci modemi "erişim noktası" (AP) yap
İkinci modem yalnızca Wi-Fi/Ethernet çoğaltıcı olur. Tüm cihazlar **tek ağda** olur (modem 1'in ağı), TX6 dahil. Hepsi birbirini görür.

1. Ana modemin ağını öğren: bilgisayardaki `ipconfig` çıktısında "Default Gateway" (örn. `192.168.9.8`) ana modemin adresidir. Ağ `192.168.9.x`. Modem 2'ye bu ağdan **boşta ve yüksek** bir adres seç (örn. `192.168.9.250`).
2. **Modem 2'nin arayüzüne gir** (bilgisayarını modem 2'nin Wi-Fi'sine veya LAN portuna bağla, tarayıcıda adresini aç, genelde `192.168.1.1` veya modemin altındaki etikette yazar).
3. Şunları yap (menü adları modeme göre değişir):
   - **DHCP sunucusunu kapat** (Ağ → LAN → DHCP → Kapalı).
   - **LAN IP adresini** `192.168.9.250` yap, alt ağ maskesi `255.255.255.0`, ağ geçidi `192.168.9.8` (ana modem).
   - Modemde varsa "Çalışma modu → **Erişim Noktası / AP / Bridge**" seç, bu hepsini otomatik yapar.
   - Wi-Fi adı ve şifresini **ana modemle aynı** yap (2,4 GHz). Böylece cihazlar iki modemden hangisi yakınsa ona bağlanır.
4. **Kablo:** Ana modemin bir **LAN** portundan modem 2'nin **LAN** portuna kablo çek. **WAN / İnternet portuna takma.** (Bu en sık hatadır.)
5. Kaydet, modem 2 yeniden başlasın. TX6 artık `192.168.9.x` ağından adres alır.

**Kontrol:** Bilgisayarın ana modemin Wi-Fi'sinde, TX6 modem 2'de iken `ping TX6_IP` cevap vermeli.

### Çözüm B: TX6'yı ana modemin ağına koy
TX6'yı ana modemin bir LAN portuna kabloyla veya ana modemin Wi-Fi'sine bağla. Modem 2 tarafındaki cihazlar TX6'ya (dışarı çıkış yönü) ulaşabilir, ana modem tarafındakiler de ulaşır. Telefon hangi modeme bağlıysa fark etmez. Sorun: TX6'nın IP'sini ana modemin ağında sabitlemen gerekir (ana modemin arayüzü veya TX6'nın kendi statik IP ayarı).

### Çözüm C (son çare): port yönlendirme
TX6 modem 2'nin arkasında kalır. Modem 2'de 1883 ve 3000 portlarını TX6'ya **yönlendirirsin** (Port Forwarding / Sanal Sunucu). Modem 1 tarafındaki cihazlar modem 2'nin **WAN IP'sine** bağlanır, bu IP'nin de sabit olması gerekir. Kırılgandır, A veya B'yi tercih et.

> Hangisi uygunsa onu seç, ondan sonra aşağıdaki bölümlere geç. Çözüm A veya B'den sonra bölüm 1'deki IP, **ana modemin ağından** (örn. `192.168.9.x`) olmalı.

---

## 1. Ethernet kablosunu tak ve IP'yi sabitle

Cihazlar (oda, kombi) sunucuyu **IP adresiyle** bulacak, bu yüzden TX6'nın IP'si hiç değişmemeli. Modeme giremediğin için IP'yi **TX6'nın kendi ayarından** sabitleyeceğiz.

**Yap:**
1. Ethernet kablosunu TX6 ile modem arasına tak.
2. TX6'da **Ayarlar → Ağ ve İnternet → Ethernet** (menü adı kutuya göre değişir: "Ethernet", "Ağ", "LAN").
3. IP ayarını **Statik / Manuel** yap:
   - IP adresi: `192.168.9.230` (çakışmayı azaltmak için yüksek bir numara)
   - Ağ geçidi (Gateway): `192.168.9.8` (modemin adresi)
   - Ağ ön eki / Alt ağ maskesi: `24` veya `255.255.255.0`
   - DNS 1: `8.8.8.8`, DNS 2: `1.1.1.1`
4. Kaydet. TV'de bir sayfa aç, internete çıkıp çıkmadığını kontrol et.

**Kontrol:** Bilgisayarında PowerShell'de `ping 192.168.9.230` yaz. Cevap geliyorsa TX6 görünüyor.

**Olmazsa:**
- **"Statik IP" seçeneği yok.** Bazı kutularda sadece Wi-Fi ayarında bulunur. O zaman Wi-Fi'den dene, veya modemin DHCP rezervasyonuna girebildiğinde TX6'ya sabit IP ver (modeme eriştiğinde).
- **Önce ping ile `192.168.9.230`'un boş olduğunu doğrula.** Cevap gelirse başka cihaz kullanıyordur, `.231`, `.232` dene.
- Ağ numaran farklıysa (bilgisayarında `ipconfig` ile "Default Gateway"e bak) ilk üç sayıyı ona göre değiştir.
- Bu IP'yi aşağıda `TX6_IP` diye kullanacağız. Bir yere yaz.

---

## 2. Termux'u kur

Termux, Android'in içinde Linux komut satırı açan uygulamadır.

> **Google Play'deki Termux eski ve bozuk, onu kurma.** F-Droid sürümünü kur.

**Yap:**
1. TX6'nın tarayıcısında `https://f-droid.org/packages/com.termux/` adresini aç. Kutuda tarayıcı yoksa bilgisayardan indirip USB bellekle at.
2. Sayfanın altındaki **evrensel (universal) APK**'yı indir. İşlemci türüne bakmadan çalışır.
3. İndirileni aç. "Bilinmeyen kaynaklardan kurulum" izni isterse ver. Kur.
4. **Termux**'u aç. İlk açılışta bir şeyler indirir, 1-2 dakika bekle.

Siyah bir terminal ve `$` işareti görürsen oldu.

**Olmazsa:** APK kurulmuyorsa Ayarlar → Güvenlik → **Bilinmeyen kaynaklar** açık mı bak.

**Kontrol:** Termux'ta `uname -m` yaz. `aarch64` (64-bit) veya `armv7l` / `armv8l` (32-bit) yazar. İkisi de çalışır. Aklında dursun, hata olursa lazım olabilir.

---

## 3. Android'in Termux'u kapatmasını engelle

Android, arka plandaki uygulamaları enerji tasarrufu için kapatabilir. Sunucumuz Termux'ta çalışacak, kapanmamalı.

**Yap:**
1. **Ayarlar → Uygulamalar → Termux → Pil / Pil optimizasyonu**: **"Optimize etme"** veya **"Sınırlama yok"** seç. (Menü adı kutudan kutuya farklı olabilir: "Pil tasarrufu", "Arka plan kısıtlaması".)
2. Aynı sayfada **izinler** altında bildirimleri açık bırak (Termux'un arka plan kilidi bildirim gösterir).

---

## 4. Zip dosyasını TX6'ya al

**Yöntem A (en kolayı, aynı ağdaki bilgisayardan):**

Bilgisayarında zip'in olduğu klasörde (örn. İndirilenler) PowerShell aç ve yaz:
```
cd $HOME\Downloads
python -m http.server 8000
```
(Python yüklü değilse Yöntem B.) TX6'daki Termux'ta (`BILGISAYAR_IP` = bilgisayarının IP'si, `ipconfig` ile bak):
```
cd ~
curl -O http://BILGISAYAR_IP:8000/akilli-ev.zip
```
İndirme bitince bilgisayarda PowerShell'de **Ctrl+C** ile durdur.

> Windows güvenlik duvarı sorarsa **Özel ağlara izin ver**.

**Yöntem B (USB bellekle):**
1. Zip'i USB belleğe kopyala, TX6'ya tak.
2. TX6'daki bir **dosya yöneticisiyle** zip'i **İç depolama → Download** klasörüne kopyala.
3. Termux'ta:
   ```
   termux-setup-storage
   ```
   (izin sorusuna "İzin ver" de)
   ```
   cp ~/storage/downloads/akilli-ev.zip ~/
   ```

**Zip'i aç (iki yöntem için de):**
```
pkg install -y unzip
cd ~
unzip akilli-ev.zip
cd akilli-ev
ls
```
`backend`, `frontend`, `firmware`, `tx6` klasörlerini görmelisin.

**Olmazsa:**
- `curl: (7) Failed to connect` → bilgisayardaki `python` penceresi açık mı, IP doğru mu, güvenlik duvarı izin verdi mi?
- `pkg: command not found` → Termux'ta değilsin, F-Droid sürümünü kur.
- `Repository is under maintenance or down` → `termux-change-repo` yaz, ok tuşları ve boşlukla bir ayna (mirror) seç, Enter.

---

## 5. Kurulum betiğini çalıştır

**Yap** (`~/akilli-ev` klasöründeyken):
```
bash tx6/termux-kur.sh
```
Betik sırayla: paketleri kurar (Node, Mosquitto), API paketlerini indirir, **parolaları üretir**, ayar dosyalarını yazar. **5-15 dakika** sürebilir, çok yazı akar, normal. Soru sorarsa Enter'a bas (`Y` / `N` sorarsa `Y`).

**Göreceksin:** Sonunda `KURULUM TAMAM` ve kutunun IP adresi.

**Olmazsa:**
| Mesaj | Çözüm |
|---|---|
| `CANNOT LINK EXECUTABLE "node"` (veya `"curl"`): `cannot locate symbol ...` | Termux paketleri yarım güncellenmiş. `pkg upgrade -y` yaz. Bir soru çıkarsa (`openssl.cnf ... [default=N]`) **Enter'a bas** (eski ayar kalsın). Bitince `node --version` ve `curl --version` çalışmalı, sonra `bash tx6/termux-kur.sh`'i tekrar çalıştır. |
| `node -v` yazınca `Cannot find module '.../-v'` | Tire karakteri yanlış yazılmış (uzun tire "—" gibi). Normal tire `-` ile yaz, ya da `node --version` kullan. |
| `Saglik: cevap yok` ve hepsi DURUYOR, `termux-kur.sh` yarım kalmıştı | Kurulum bitmeden başlatma çalışmaz. `bash tx6/termux-kur.sh`'i baştan sona çalıştır, `KURULUM TAMAM` görmelisin. |
| `Node 22.5 veya daha yeni gerekir` | `pkg upgrade -y` yaz, bitince betiği tekrar çalıştır. |
| `npm ERR! network` / `ENOTFOUND` / `ETIMEDOUT` | İnternet bağlantısını kontrol et, tekrar çalıştır. Hâlâ olmazsa `termux-change-repo` ile ayna değiştir. |
| `HATA: paket kurulamadi` | `pkg update` yaz, hatayı oku (genelde ayna sorunu: `termux-change-repo`), betiği tekrar çalıştır. |
| `mosquitto: command not found` | `pkg install -y mosquitto`, sonra betiği tekrar çalıştır. |
| Betik yarıda kalırsa | Güvenle **tekrar çalıştırabilirsin**, mevcut parolalara dokunmaz. |

Parolaları görmek için:
```
cat backend/device-credentials.txt
```
**Bu dosyayı kimseyle paylaşma.** Oda ve kombi parolası burada.

---

## 6. Sunucuyu başlat

```
bash tx6/baslat.sh arka
```
**Göreceksin:** Birkaç saniye sonra durum raporu:
```
Gozetmen   : calisiyor
Mosquitto  : calisiyor
API        : calisiyor
Saglik     : {"ok":true,"mqtt":true}
```
`ExperimentalWarning: SQLite` gibi bir uyarı loglarda çıkabilir, **normaldir**.

Durumu tekrar görmek için `bash tx6/durum.sh`, durdurmak için `bash tx6/durdur.sh`.

**Olmazsa:**
| Belirti | Çözüm |
|---|---|
| `Saglik: cevap yok` | 5-10 sn bekleyip `bash tx6/durum.sh`'i tekrar çalıştır. Olmazsa `tail -n 30 logs/api.log`. |
| `"mqtt":false` | Mosquitto'ya bağlanamıyor. `tail -n 30 logs/mosquitto.log`'a bak. |
| `Address already in use` (log) | Port meşgul. `bash tx6/durdur.sh` sonra `bash tx6/baslat.sh arka`. |
| `Unable to open pwfile` / `Permission denied` | `chmod 600 backend/mosquitto/passwd backend/mosquitto/acl`, sonra tekrar başlat. |
| `JWT_SECRET en az 16 karakter` | `backend/.env` bozuk. Sil (`rm backend/.env backend/mosquitto/passwd backend/mosquitto/acl`), `bash tx6/termux-kur.sh`'i tekrar çalıştır. **Parolalar yeniden üretilir**, cihazlara yeniden yazman gerekir. |

---

## 7. Paneli telefondan aç

Telefon, TX6 ile **aynı Wi-Fi'de** olsun. Tarayıcıya yaz:
```
http://TX6_IP:3000
```
Örn. `http://192.168.9.230:3000`. İlk ekranda e-posta ve şifre (en az 8 karakter) yaz, hesap oluşturur ve **yönetici** olursun. "Oda ünitesi: çevrimdışı, Kombi: çevrimdışı" yazması normal, cihazları daha bağlamadık.

> Bu yeni bir sunucu, bilgisayardaki eski testin hesapları ve geçmişi burada yok. Yeniden hesap açarsın.

Panelin sağlıklı açılıp açılmadığını bilgisayardan da deneyebilirsin: `http://TX6_IP:3000/api/health` → `{"ok":true,"mqtt":true}`.

**Olmazsa:**
- Sayfa açılmıyor → telefonun aynı Wi-Fi'de olduğunu, TX6 IP'sinin doğru olduğunu (Termux'ta `bash tx6/durum.sh` IP'yi yazar) kontrol et. Misafir ağlarında cihazlar birbirini görmez.
- Yalnızca bilgisayardan açılmıyorsa: bilgisayarın IP'si `192.168.9.x` ağında mı?

---

## 8. TX6'yı uyutma, uykuya almasını engelle

- Kumandanın **güç düğmesine basma**. Sadece televizyonu kapat. Kutu açık kalsın.
- **Ayarlar → Ekran / Güç** altında **"Uyku zamanlayıcısı / Otomatik kapanma / Ekran koruyucu"** varsa kapat veya "Hiçbir zaman" yap.
- Termux'ta sunucu çalışırken bir "wake lock" (uyku kilidi) bildirimi görürsün, doğru.

**Sınama:** Kutuyu bir saat boyunca kendi başına bırak, sonra telefondan paneli aç. Açılıyorsa sağlam.

---

## 9. Elektrik kesilince kendiliğinden açılsın (Termux:Boot)

**Yap:**
1. F-Droid'den **Termux:Boot** uygulamasını kur (`https://f-droid.org/packages/com.termux.boot/`).
2. **Termux:Boot'u bir kez aç** (boş bir ekran açılır, sorun değil).
3. Termux'ta:
   ```
   cd ~/akilli-ev
   bash tx6/boot-kur.sh
   ```
4. **Test:** TX6'nın fişini çek, tak. 2-3 dakika bekle. Termux'u aç, `bash tx6/durum.sh` yaz. Hepsi `calisiyor` ise tamam.

Açılışta ne olduğunu görmek için: `cat ~/akilli-ev/logs/boot.log` (ağ bekleme süresi ve başlatma kaydı yazar).

**Olmazsa:** TX6 açıldığında Android bir uygulamayı otomatik başlatmayı kısıtlıyor olabilir. Termux:Boot için de pil optimizasyonunu kapat (bölüm 3). Hâlâ başlamazsa bana yaz (kutunun markası/ayarı farklı olabilir).

---

## 10. Cihazları TX6'ya yönlendir (oda ve kombi)

Cihazlardaki sunucu adresi ve parolalar **yeni sunucuya** göre değişecek (parolalar yeniden üretildi).

**Yeni yazılım (v2.0, FIRMWARE.md):** Bu bilgileri koda yazmana gerek yok. Cihazın kurulum sayfasına ("AkilliEv-..." Wi-Fi ağı) yaz: sunucu `192.168.9.230`, port `1883`, kullanıcı/parola `device-credentials.txt`'den. Aşağıdaki tablo eski (v1) yazılım içindir.

**Yap (eski v1 yazılım):** Arduino IDE'de `kombi_unit.ino` ve `oda_unit.ino` için:

| Satır | Değer |
|---|---|
| `MQTT_HOST` | `"192.168.9.230"` (TX6_IP) |
| `USE_TLS` | `false` |
| `MQTT_PORT` | `1883` |
| `MQTT_PASS` | TX6'daki `backend/device-credentials.txt` içindeki **kendi parolası** (Termux'ta `cat backend/device-credentials.txt`) |

Sonra **yükle**. İlk yüklemeyi USB-TTL ile yaptıysan, bu sefer kablosuz güncelleme (Arduino IDE → Araçlar → Port → "ağ cihazları") de çalışabilir. Bilgisayar ile ESP aynı ağda olmalı. Port listesinde görünmüyorsa USB ile yükle.

**Doğrulama (Seri Monitör, 115200):** `Wi-Fi baglandi`, `MQTT baglandi (192.168.9.230:1883)`. Panelde **Oda ve Kombi çevrimiçi** olmalı.

`MQTT baglanamadi, kod=5` → parola yanlış. `kod=-2` → TX6'ya ulaşamıyor (IP, aynı ağ, Termux çalışıyor mu).

Sonra panelde **Ayarlar → Aktif sensör** seçimini yap, `BASLANGIC.md` Aşama 5 ve sonrasındaki testleri aynen uygula (röle testi, güvenlik testi).

---

## 11. Evin dışından erişim (şimdilik yok)

Yukarıdaki kurulum, **evin içinden** (aynı Wi-Fi) çalışır. Mobil veriyle dışarıdan erişim için ayrı bir çözüm gerekir (Tailscale ile özel ağ, ya da internet sunucusu). Oracle açılınca TX6'yı Oracle'a **köprüyle** bağlayacağız, böylece hem evde internetsiz çalışır hem dışarıdan erişirsin. Bu aşamaya geçince ayrıca anlatırım. **1883 ve 3000 portlarını modemden internete açma.**

---

## 12. Günlük kullanım ve bakım

| İş | Komut (Termux'ta, `~/akilli-ev` içinde) |
|---|---|
| Durum | `bash tx6/durum.sh` |
| Durdur | `bash tx6/durdur.sh` |
| Başlat | `bash tx6/baslat.sh arka` |
| API logu | `tail -n 30 logs/api.log` |
| Mosquitto logu | `tail -n 30 logs/mosquitto.log` |
| Yedek | `backend/.env`, `backend/device-credentials.txt`, `backend/api-data/` klasörünü bir USB'ye kopyala |

**Yeni sürüm gelince:** Yeni zip'i **başka bir klasöre** aç ve sadece değişen dosyaları kopyala. Şunlara **dokunma:** `backend/.env`, `backend/device-credentials.txt`, `backend/api-data/`, `backend/mosquitto/passwd`, `backend/mosquitto/acl`, `backend/mosquitto/data/`. Gerekirse bana "güncelleme" de, hangi dosyaları kopyalayacağını yazarım.

---

## 13. Sık karşılaşılan sorunlar

| Belirti | Çözüm |
|---|---|
| Bir süre sonra panel açılmıyor | TX6 uykuya geçmiş olabilir (bölüm 8), veya Termux kapatılmış (bölüm 3). Kutuyu uyandır, `bash tx6/durum.sh`. |
| TX6'nın IP'si değişti | Bölüm 1'deki statik IP kaydedilmemiş. Yeniden yap. Ağda başka cihaz o IP'yi almış olabilir, farklı numara seç, cihazların `MQTT_HOST`'unu da güncelle. |
| Termux'u kapattım, sunucu durdu | `bash tx6/baslat.sh arka` ile arka planda başlatmış olsan da bazı kutularda Android uygulamayı sonlandırır. Pil optimizasyonunu (bölüm 3) kontrol et. |
| Saat/program yanlış | TX6'nın tarih/saat ayarı "Ağdan otomatik" olsun, saat dilimi **İstanbul** olsun. |
| `Bellek yetersiz` | TX6'da 4 GB var, normalde sorun olmaz. Arka planda başka ağır uygulama (film uygulaması) açıksa kapat. |
| Elektrik kesintisi sonrası cihazlar bağlanamıyor | TX6 açılana kadar 2-3 dk sürer. Hâlâ olmazsa bölüm 9'u kontrol et. |

Başka bir hata görürsen, Termux ekranının **fotoğrafını veya yazısını** at (parolaları içeren bir ekran olmasın), birlikte çözeriz.

---

## 14. Güncelleme (panelden tek tuşla)

Kodu sen değiştirmezsin; yeni özellikler GitHub'daki depoya gelir, TX6 oradan kendini günceller.

### 14.0 EN KOLAY YOL (depo herkese açıksa, anahtar/yapıştırma yok)
GitHub'da depoyu **herkese açık** yap (depo → Settings → en altta Danger Zone → Change visibility → Public; içinde parola/anahtar yok). Sonra TX6 Termux'ta tek satır yaz:
```
curl -fsSL https://raw.githubusercontent.com/clktechtr/akilli-ev/main/tx6/ilk-guncelle.sh | bash
```
Bu komut indirir, uygular ve depo ayarını kendisi yazar. Bittikten sonra panelden güncelleme anahtarsız çalışır. Aşağıdaki 14.1 ve 14.2 yalnızca özel depo için gerekir.

### 14.1 Tek seferlik kurulum (güncelleme sistemini ilk kez almak)
Elinde bu sürümün (1.1.0 veya üstü) zip'i olmalı. TX6'da Termux'ta (zip'i `~/akilli-ev-yeni.zip` olarak koyduğunu varsay; eski yöntemle, `http.server` + `curl`, getirebilirsin):

```
cd ~
bash <(unzip -p akilli-ev-yeni.zip akilli-ev/tx6/guncelle.sh) --dizin ~/akilli-ev ~/akilli-ev-yeni.zip
```
Bu komut yeni sürümü **mevcut kurulumun üstüne güvenle** uygular (parolalar, hesabın ve geçmiş kayıtlar korunur, önce yedek alınır). Son satırda `tamam: ... guncellendi` görmelisin.

> Klasör adın `akilli-ev` değilse `--dizin` kısmına kendi klasörünün yolunu yaz. Zip içindeki üst klasör adı farklıysa (`akilli-ev` yerine başka bir ad) `unzip -p` komutundaki yolu ona göre düzelt. Olmazsa zip'i önce başka bir klasöre aç (`unzip akilli-ev-yeni.zip -d ~/yeni`) ve `bash ~/yeni/akilli-ev/tx6/guncelle.sh --dizin ~/akilli-ev ~/akilli-ev-yeni.zip` yaz.

### 14.2 GitHub deposunu bağla (bir kez)
```
cd ~/akilli-ev
bash tx6/guncelle-ayar.sh
```
Sorar:
1. **Depo adı:** `kullaniciadin/akilli-ev`
2. **Erişim anahtarı (token):** depo özel ise yapıştır (ekranda görünmez), herkese açıksa Enter.

Anahtar nasıl alınır: GitHub → profil resmi → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate. Sadece `akilli-ev` deposunu seç, izin olarak **Contents: Read-only** ver. Anahtarı kimseyle paylaşma, bana da yazma.

Sonra sunucuyu yeniden başlat ki ayar yüklensin:
```
bash tx6/durdur.sh
bash tx6/baslat.sh arka
```

### 14.3 Günlük kullanım
- Panel → **Ayarlar** (yönetici hesabıyla). Yeni sürüm varsa Ayarlar simgesinde turuncu bir nokta çıkar ve "Sistem güncelleme" kartında **Güncelle** düğmesi belirir.
- Değişiklik notlarını oku, **Güncelle**'ye bas. Panel bir iki dakika yanıt vermeyebilir, ekranda durum yazar, bitince sayfa kendiliğinden yenilenir.
- Komut satırından da olur: `bash tx6/guncelle.sh`

### 14.4 Güvenlik ağı
- Her güncellemeden önce `backups/` klasörüne yedek alınır (son 3 tutulur).
- Yeni sürüm sözdizimi kontrolünden geçmezse hiç uygulanmaz.
- Yeni sürüm açılıp 1,5 dakika içinde sağlık kontrolünü geçmezse **otomatik eski sürüme dönülür** (panelde "geri alındı" yazar).
- Mosquitto güncelleme sırasında açık kalır; oda ve kombi ünitesi bağlı kalır, kombi kararlarını kendisi vermeye devam eder.
- Elle geri dönmek istersen: `tar -xzf backups/DOSYA.tar.gz` (bulunduğun klasör `akilli-ev` olmalı), sonra `bash tx6/durdur.sh && bash tx6/baslat.sh arka`.

### 14.5 Güncellemenin dokunmadıkları ve dokunduğu
- **Dokunmaz:** `backend/.env`, `backend/mosquitto/passwd`, `acl`, `backend/api-data/` (veritabanı), `logs/`, `backups/`.
- **Yeniler:** `frontend/`, `backend/api/*.js`, `tx6/`, `firmware/`, rehberler (`*.md`).
- **Cihaz yazılımları (oda/kombi)** panelden güncellenmez; yeni `firmware/` dosyaları gelir, Arduino IDE ile (kablosuz/OTA) yüklersin.
- `frontend/config.js` yeni sürümle yenilenir (adresi kendiliğinden bulduğu için ayar kaybolmaz).

### 14.6 Güncellemede sık sorunlar
| Belirti | Neden / çözüm |
|---|---|
| "GitHub'a ulaşılamadı" | TX6'nın interneti yok ya da kesik. Sonra tekrar dene; panel/cihazlar yine çalışır. |
| "Depo, dal veya dosya bulunamadı" | Depo adı yanlış (`kullanici/depo`), ya da özel depoda anahtar yok/yetkisiz. `bash tx6/guncelle-ayar.sh` ile yeniden gir. |
| "GitHub erişimi reddetti" | Anahtarın süresi dolmuş veya yetkisi eksik (Contents: Read-only). Yenisini oluştur. |
| "Güncelleme ayarlı değil" | 14.2 adımını yap. |
| Kartta "Güncelle" yok ama sürüm var | Panel bu kurulumda güncelleme yapamıyor (Docker kurulumu). TX6'da `bash tx6/guncelle.sh` yaz. |
| "geri alındı" mesajı | Yeni sürüm açılmadı, eski sürüm geri geldi. Sistem çalışmaya devam eder; `tail -n 30 logs/guncelle.log` içeriğini bana gönder. |
| `unzip: not found` | `pkg install -y unzip` |


## Panelden komut çalıştırma

Termux'a bağlanmadan, telefondaki panelden: **Ayarlar > Sistem > TX6 komutları**. Hazır düğmeler (durum, yeniden başlat, kayıtlar, yedek…) tek dokunuşla çalışır. Başka bir şey gerekirse "Serbest komut" bölümünü aç, yönetici şifreni gir ve komutu yaz. Yalnız yöneticiler görür; panelin internete açık olduğu kurulumlarda serbest komutu kullanırken güçlü bir şifre kullan.
