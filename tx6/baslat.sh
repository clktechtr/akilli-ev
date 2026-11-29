#!/usr/bin/env bash
# Sunucuyu baslatir (Mosquitto + API + panel). Bir cokme olursa 5 sn sonra kendiliginden yeniden baslatir.
#   Kullanim:   bash tx6/baslat.sh          (on planda, Ctrl+C ile durur)
#               bash tx6/baslat.sh arka     (arka planda calisir, Termux'u kapatsan da devam eder)
cd "$(dirname "$0")/.."
DIR="$(pwd)"
mkdir -p logs
PIDFILE="$DIR/logs/baslat.pid"
[ -f backend/.env ] || { echo "Once kurulum gerekli: bash tx6/termux-kur.sh (backend/.env yok)"; exit 1; }

if [ "${1:-}" = "arka" ]; then
  if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then echo "Zaten calisiyor (pid $(cat "$PIDFILE"))."; exit 0; fi
  nohup bash "$0" >>"$DIR/logs/baslat.log" 2>&1 &
  sleep 3
  bash "$DIR/tx6/durum.sh"
  exit 0
fi

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null && [ "$(cat "$PIDFILE")" != "$$" ]; then
  echo "Zaten calisiyor (pid $(cat "$PIDFILE"))."; exit 0
fi
echo $$ > "$PIDFILE"

# Android uyku moduna gecip islemi durdurmasin (Termux:API paketi yoksa sessizce gecer)
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock

# Eski loglari kucult
for f in logs/mosquitto.log logs/api.log logs/baslat.log; do
  [ -f "$f" ] && [ "$(wc -c < "$f")" -gt 2000000 ] && tail -c 500000 "$f" > "$f.tmp" && mv "$f.tmp" "$f"
done

set -a; . ./backend/.env; set +a
export MQTT_URL="mqtt://127.0.0.1:1883"
export DB_PATH="$DIR/backend/api-data/akilli-ev.db"
export PANEL_DIR="$DIR/frontend"
export PORT="${PORT:-3000}"

dongu() { # ad komut...
  local ad="$1"; shift
  while true; do
    "$@" >>"$DIR/logs/$ad.log" 2>&1
    local kod=$?
    echo "[$(date '+%F %T')] $ad durdu (kod $kod), 5 sn sonra yeniden baslatiliyor" >>"$DIR/logs/baslat.log"
    sleep 5
  done
}

trap 'kill 0' EXIT INT TERM
echo "[$(date '+%F %T')] baslatiliyor (pid $$)" >>"$DIR/logs/baslat.log"
dongu mosquitto mosquitto -c "$DIR/backend/mosquitto/mosquitto.termux.conf" &
sleep 2
( cd "$DIR/backend/api" && dongu api node server.js ) &
wait
