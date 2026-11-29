#!/usr/bin/env bash
# Uretim sunucusunu baslatir: once Caddy sertifikayi alir, sonra Mosquitto (TLS) acilir.
set -euo pipefail
cd "$(dirname "$0")"

docker compose up -d --build caddy api duckdns

echo "Let's Encrypt sertifikasi bekleniyor (80 ve 443 portlari acik olmali)..."
ok=0
for i in $(seq 1 30); do
  if ./sync-certs.sh --no-restart; then ok=1; break; fi
  sleep 10
done
[ "$ok" -eq 1 ] || { echo "Sertifika alinamadi. 'docker compose logs caddy' ile bak; DNS ve port 80/443 kontrol et."; exit 1; }

docker compose up -d mosquitto
docker compose ps
echo
echo "Hazir. Kontrol:  curl https://\$(grep ^DOMAIN= .env | cut -d= -f2)/api/health"
