#!/usr/bin/env bash
# TX6 / Android TV box (Termux) icin tek seferlik kurulum.
#   Kullanim (zip'i actigin klasorde):   bash tx6/termux-kur.sh
# Ne yapar: paketleri kurar, API bagimliliklarini yukler, parolalari uretir, Mosquitto ve API ayarlarini yazar.
# Tekrar calistirmak guvenlidir: .env varsa parolalara dokunmaz, sadece eksikleri tamamlar.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(pwd)"
EV="ev1"

say() { printf '\n== %s\n' "$*"; }
rand() { head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

say "1/6 Paketler"
if command -v pkg >/dev/null 2>&1; then
  # Yarim guncelleme paketleri bozar (node/curl 'CANNOT LINK EXECUTABLE' hatasi). Once tam guncelle.
  pkg update -y || true
  yes | pkg upgrade -y || true
  pkg install -y nodejs mosquitto curl || { echo "HATA: paket kurulamadi (internet baglantisini kontrol et, TX6.md bolum 5)"; exit 1; }
else
  echo "(pkg yok: Termux disi bir sistemdesin, paket kurulumu atlandi. nodejs, mosquitto, curl elle kurulu olmali.)"
fi
for c in node mosquitto mosquitto_passwd curl; do
  command -v "$c" >/dev/null 2>&1 || { echo "HATA: '$c' bulunamadi."; exit 1; }
done
for c in node curl mosquitto; do
  # Bazi surumler --version bilmez ve hata koduyla doner; yalnizca baglama (linker) hatasini yakala.
  if "$c" --version 2>&1 </dev/null | grep -qiE 'cannot link|library .* not found|not found:'; then
    echo "HATA: '$c' calismiyor (genelde 'CANNOT LINK EXECUTABLE' hatasi: paketler yari guncel)."; echo "Cozum: 'pkg upgrade -y' yaz (soru sorarsa Enter'a bas), bitince bu betigi tekrar calistir."; exit 1
  fi
done

say "2/6 Node surumu"
NODE_V="$(node -p 'process.versions.node')"
NODE_MAJOR="${NODE_V%%.*}"; REST="${NODE_V#*.}"; NODE_MINOR="${REST%%.*}"
echo "Node $NODE_V"
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 5 ]; }; then
  echo "HATA: Node 22.5 veya daha yeni gerekir (yerlesik SQLite icin). Termux'ta 'pkg upgrade' dene."
  exit 1
fi

say "3/6 API bagimliliklari (birkac dakika surebilir)"
( cd backend/api && npm install --omit=dev --omit=optional --no-audit --no-fund )

say "4/6 Klasorler"
mkdir -p backend/mosquitto/data backend/api-data logs

say "5/6 Parolalar ve Mosquitto ayarlari"
if [ -f backend/.env ]; then
  echo "backend/.env zaten var: parolalara dokunulmadi."
else
  KOMBI_PASS="$(rand)"; ODA_PASS="$(rand)"; API_PASS="$(rand)"; CIHAZ_PASS="$(rand)"; PAZAR_PASS="$(rand)"
  JWT="$(rand)$(rand)$(rand)"
  rm -f backend/mosquitto/passwd; : > backend/mosquitto/passwd
  chmod 600 backend/mosquitto/passwd
  mosquitto_passwd -b backend/mosquitto/passwd api "$API_PASS"
  mosquitto_passwd -b backend/mosquitto/passwd kombi "$KOMBI_PASS"
  mosquitto_passwd -b backend/mosquitto/passwd oda "$ODA_PASS"
  mosquitto_passwd -b backend/mosquitto/passwd cihaz "$CIHAZ_PASS"
  mosquitto_passwd -b backend/mosquitto/passwd pazar "$PAZAR_PASS"
  bash backend/make-acl.sh "$EV"
  cat > backend/.env <<EOF
DOMAIN=localhost
JWT_SECRET=$JWT
MQTT_USER=api
MQTT_PASS=$API_PASS
HOME_PREFIX=$EV
HOME_TZ=Europe/Istanbul
CORS_ORIGINS=*
RETENTION_DAYS=90
EOF
  chmod 600 backend/.env
  cat > backend/device-credentials.txt <<EOF
MQTT sunucusu : (TX6'nin ev agindaki IP adresi)  port 1883
Oda unitesi   : kullanici=oda    parola=$ODA_PASS
Kombi unitesi : kullanici=kombi  parola=$KOMBI_PASS
Kendi cihazlar: kullanici=cihaz  parola=$CIHAZ_PASS   (priz, role, sensor: hepsi icin ortak)
Hazir cihazlar: kullanici=pazar  parola=$PAZAR_PASS   (Tasmota, Shelly vb. MQTT ayarina yaz)
(Bu dosyayi kimseyle paylasma.)
EOF
  chmod 600 backend/device-credentials.txt
fi
sed "s|__DIR__|$DIR|g" tx6/mosquitto.termux.conf.template > backend/mosquitto/mosquitto.termux.conf
chmod 644 backend/mosquitto/mosquitto.termux.conf

say "6/6 Betiklere calistirma izni"
chmod +x tx6/*.sh backend/*.sh 2>/dev/null || true

echo
echo "================ KURULUM TAMAM ================"
IP=""
command -v ip >/dev/null 2>&1 && IP="$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1)"
[ -n "$IP" ] && echo "Bu cihazin ev agindaki IP adresi (su an): $IP"
echo "Cihaz parolalari: cat backend/device-credentials.txt"
echo "Baslat:  bash tx6/baslat.sh"
echo "Panel:   http://CIHAZ_IP:3000   (tarayicida, telefondan veya bilgisayardan)"
echo "==============================================="
