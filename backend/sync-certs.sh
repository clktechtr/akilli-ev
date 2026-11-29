#!/usr/bin/env bash
# Caddy'nin aldigi sertifikayi Mosquitto icin kopyalar. Degistiyse Mosquitto'yu yeniden baslatir.
# Otomatik yenileme icin root crontab'a ekle (README'de anlatildi):
#   0 4 * * * /yol/akilli-ev/backend/sync-certs.sh >> /var/log/akilli-sync.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"
NO_RESTART=0
[ "${1:-}" = "--no-restart" ] && NO_RESTART=1

DOMAIN="$(grep -E '^DOMAIN=' .env | cut -d= -f2)"
CRT="$($SUDO find caddy/data/caddy/certificates -name "$DOMAIN.crt" 2>/dev/null | head -n1 || true)"
[ -n "$CRT" ] || { echo "sertifika henuz yok"; exit 1; }
KEY="${CRT%.crt}.key"

mkdir -p mosquitto/certs
CHANGED=0
if ! $SUDO cmp -s "$CRT" mosquitto/certs/fullchain.pem 2>/dev/null; then CHANGED=1; fi
$SUDO cp "$CRT" mosquitto/certs/fullchain.pem
$SUDO cp "$KEY" mosquitto/certs/privkey.pem
$SUDO chown 1883:1883 mosquitto/certs/fullchain.pem mosquitto/certs/privkey.pem
$SUDO chmod 600 mosquitto/certs/fullchain.pem mosquitto/certs/privkey.pem

if [ "$CHANGED" -eq 1 ] && [ "$NO_RESTART" -eq 0 ]; then
  docker compose restart mosquitto
  echo "sertifika guncellendi, mosquitto yeniden baslatildi"
fi
exit 0
