#!/usr/bin/env bash
# Sunucuyu durdurur.
cd "$(dirname "$0")/.."
DIR="$(pwd)"
PIDFILE="$DIR/logs/baslat.pid"
if [ -f "$PIDFILE" ]; then
  PID="$(cat "$PIDFILE")"
  kill "$PID" 2>/dev/null || true
  sleep 1
  kill -9 "$PID" 2>/dev/null || true
  rm -f "$PIDFILE"
fi
pkill -f "mosquitto -c $DIR/backend/mosquitto/mosquitto.termux.conf" 2>/dev/null || true
pkill -f "node server.js" 2>/dev/null || true
command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock
echo "Durduruldu."
