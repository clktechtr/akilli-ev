#!/usr/bin/env bash
# Ilk kurulum: parolalari uretir, .env / mosquitto passwd / acl dosyalarini olusturur.
#   Uretim (sunucu):   ./setup.sh
#   Yerel test (PC):   ./setup.sh local
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:-prod}"
PREFIX="ev1"
SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"

command -v docker >/dev/null || { echo "Docker kurulu degil."; exit 1; }
command -v openssl >/dev/null || { echo "openssl kurulu degil."; exit 1; }
[ -f .env ] && { echo ".env zaten var. Yeniden kurmak icin .env, mosquitto/passwd ve mosquitto/acl dosyalarini sil."; exit 1; }

rand() { openssl rand -hex 12; }

if [ "$MODE" = "local" ]; then
  DOMAIN="localhost"; DUCK_SUB="-"; DUCK_TOKEN="-"; CORS="*"
else
  read -rp "Alan adin (ornek: evim.duckdns.org): " DOMAIN
  read -rp "DuckDNS alt alan adi (ornek: evim): " DUCK_SUB
  read -rp "DuckDNS token: " DUCK_TOKEN
  read -rp "PWA adresin (ornek: https://akilli-ev.pages.dev) [bos birakabilirsin]: " PWA_URL
  CORS="${PWA_URL},https://localhost,capacitor://localhost,http://localhost"
fi

KOMBI_PASS="$(rand)"; ODA_PASS="$(rand)"; API_PASS="$(rand)"; JWT="$(openssl rand -hex 32)"
CIHAZ_PASS="$(rand)"; PAZAR_PASS="$(rand)"

mkdir -p mosquitto/data mosquitto/certs api-data caddy/data caddy/config

# --- Mosquitto kullanicilari
rm -f mosquitto/passwd; : > mosquitto/passwd
docker run --rm -v "$PWD/mosquitto:/work" eclipse-mosquitto:2 sh -c "
  mosquitto_passwd -b /work/passwd api '$API_PASS' &&
  mosquitto_passwd -b /work/passwd kombi '$KOMBI_PASS' &&
  mosquitto_passwd -b /work/passwd oda '$ODA_PASS' &&
  mosquitto_passwd -b /work/passwd cihaz '$CIHAZ_PASS' &&
  mosquitto_passwd -b /work/passwd pazar '$PAZAR_PASS'"

# --- Yetkiler (her cihaz sadece kendi konularina erisir): make-acl.sh uretir
./make-acl.sh "$PREFIX"

# --- API ayarlari
cat > .env <<EOF
DOMAIN=$DOMAIN
DUCK_SUBDOMAIN=$DUCK_SUB
DUCK_TOKEN=$DUCK_TOKEN
JWT_SECRET=$JWT
MQTT_USER=api
MQTT_PASS=$API_PASS
HOME_PREFIX=$PREFIX
HOME_TZ=Europe/Istanbul
CORS_ORIGINS=$CORS
RETENTION_DAYS=90
EOF
chmod 600 .env

# --- Cihaz parolalarini kaydet
cat > device-credentials.txt <<EOF
MQTT sunucusu : $DOMAIN
Oda unitesi   : kullanici=oda    parola=$ODA_PASS
Kombi unitesi : kullanici=kombi  parola=$KOMBI_PASS
Kendi cihazlar: kullanici=cihaz  parola=$CIHAZ_PASS   (priz, role, sensor: hepsi icin ortak)
Hazir cihazlar: kullanici=pazar  parola=$PAZAR_PASS   (Tasmota, Shelly vb. MQTT ayarina yaz)
(Bu dosyayi kimseyle paylasma. Kodlara yazdiktan sonra sunucudan silebilirsin.)
EOF
chmod 600 device-credentials.txt

# --- Dosya sahipleri (Mosquitto uid 1883, API uid 1000)
$SUDO chown -R 1883:1883 mosquitto/data mosquitto/certs mosquitto/passwd mosquitto/acl || true
$SUDO chmod 600 mosquitto/passwd mosquitto/acl || true
$SUDO chown -R 1000:1000 api-data || true

echo
echo "================ KURULUM TAMAM ================"
cat device-credentials.txt
echo "==============================================="
if [ "$MODE" = "local" ]; then
  echo "Baslat:  docker compose -f docker-compose.local.yml up -d --build"
else
  echo "Baslat:  ./start.sh"
fi
