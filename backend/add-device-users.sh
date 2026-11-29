#!/usr/bin/env bash
# Cihaz altyapisindan ONCE kurulum yaptiysan bunu bir kez calistir:
# "cihaz" ve "pazar" MQTT kullanicilarini ve yetkilerini ekler. Yeni kurulumlarda gerek yok (setup.sh yapar).
set -euo pipefail
cd "$(dirname "$0")"

SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"
PREFIX="$(grep -E '^HOME_PREFIX=' .env | cut -d= -f2)"
[ -f mosquitto/passwd ] || { echo "Once ./setup.sh calistir."; exit 1; }
if $SUDO grep -q '^user cihaz' mosquitto/acl; then echo "Cihaz kullanicilari zaten ekli."; exit 0; fi

rand() { openssl rand -hex 12; }
CIHAZ_PASS="$(rand)"; PAZAR_PASS="$(rand)"

$SUDO docker run --rm -v "$PWD/mosquitto:/work" eclipse-mosquitto:2 sh -c "
  mosquitto_passwd -b /work/passwd cihaz '$CIHAZ_PASS' &&
  mosquitto_passwd -b /work/passwd pazar '$PAZAR_PASS'"

./make-acl.sh "$PREFIX"

cat >> device-credentials.txt <<EOF
Kendi cihazlar: kullanici=cihaz  parola=$CIHAZ_PASS   (priz, role, sensor: hepsi icin ortak)
Hazir cihazlar: kullanici=pazar  parola=$PAZAR_PASS   (Tasmota, Shelly vb. MQTT ayarina yaz)
EOF

$SUDO chown 1883:1883 mosquitto/passwd mosquitto/acl || true
$SUDO chmod 600 mosquitto/passwd mosquitto/acl || true

# Mosquitto'yu yeniden baslat (yerel testte docker-compose.local.yml kullan)
if docker compose ps --services 2>/dev/null | grep -q '^caddy$'; then
  docker compose restart mosquitto
else
  docker compose -f docker-compose.local.yml restart mosquitto
fi

echo
echo "Eklendi:"
tail -n 2 device-credentials.txt
