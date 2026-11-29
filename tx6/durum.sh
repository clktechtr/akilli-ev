#!/usr/bin/env bash
# Sunucu calisiyor mu? Kisa durum raporu.
cd "$(dirname "$0")/.."
DIR="$(pwd)"
PIDFILE="$DIR/logs/baslat.pid"
if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then echo "Gozetmen   : calisiyor (pid $(cat "$PIDFILE"))"; else echo "Gozetmen   : DURUYOR (bash tx6/baslat.sh arka)"; fi
pgrep -f "mosquitto -c $DIR/backend/mosquitto/mosquitto.termux.conf" >/dev/null && echo "Mosquitto  : calisiyor" || echo "Mosquitto  : DURUYOR"
pgrep -f "node server.js" >/dev/null && echo "API        : calisiyor" || echo "API        : DURUYOR"
H="$(curl -s --max-time 5 http://127.0.0.1:3000/api/health || true)"
echo "Saglik     : ${H:-cevap yok}   (beklenen: {\"ok\":true,\"mqtt\":true})"
IP=""
command -v ip >/dev/null 2>&1 && IP="$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1)"
[ -n "$IP" ] && echo "IP adresi  : $IP   -> panel: http://$IP:3000   MQTT: $IP:1883"
echo "Son log satirlari: tail -n 20 logs/api.log   |   tail -n 20 logs/mosquitto.log"
