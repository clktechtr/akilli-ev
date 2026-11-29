#!/usr/bin/env bash
# Evdeki kopruyu kurar:  ./setup.sh evim.duckdns.org PAZAR_PAROLASI
# (PAZAR parolasi sunucudaki device-credentials.txt icinde "pazar" satirinda)
set -euo pipefail
cd "$(dirname "$0")"
[ $# -eq 2 ] || { echo "Kullanim: ./setup.sh ALAN_ADI PAZAR_PAROLASI"; exit 1; }
command -v docker >/dev/null || { echo "Docker kurulu degil."; exit 1; }
[ -f passwd ] && { echo "Zaten kurulu (passwd var). Yeniden kurmak icin passwd ve mosquitto.conf dosyalarini sil."; exit 1; }
ALAN="$1"; PAROLA="$2"
LOCAL_PASS="$(openssl rand -hex 8)"
ID="$(openssl rand -hex 3)"
sed -e "s|__ALAN_ADI__|$ALAN|" -e "s|__PAZAR_PAROLA__|$PAROLA|" -e "s|__ID__|$ID|" mosquitto.conf.template > mosquitto.conf
chmod 600 mosquitto.conf
: > passwd
docker run --rm -v "$PWD:/work" eclipse-mosquitto:2 mosquitto_passwd -b /work/passwd tasmota "$LOCAL_PASS"
chmod 644 passwd
mkdir -p data
docker compose up -d
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "KOPRU KURULDU"
echo "Tasmota > Ayarlar > MQTT:  Sunucu=$IP  Port=1883  Kullanici=tasmota  Parola=$LOCAL_PASS"
echo "Not: Bu kutunun IP'sini router'da sabitle (DHCP rezervasyonu)."
echo "Kontrol: docker compose logs -f mosquitto  ('Connection ... bulut' ve 'bridge' satirlari)"
