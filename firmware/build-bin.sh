#!/usr/bin/env bash
# Oda ve kombi unitesi icin paylasilabilir .bin dosyalarini uretir -> bin/ (+ manifest.json)
# Gereken: arduino-cli + esp8266 karti + PubSubClient, ArduinoJson, U8g2, OneWire, DallasTemperature, Adafruit AHTX0, DHT.
#   bash firmware/build-bin.sh                      (ARDUINO_CLI=/yol/arduino-cli ile arac yolu verilebilir)
#   FW_NOTES_ODA="..." FW_NOTES_KOMBI="..." bash firmware/build-bin.sh
# Dosyalarda Wi-Fi/parola YOKTUR (ayarlar cihazin kurulum sayfasindan girilir), bu yuzden herkese dagitilabilir.
set -euo pipefail
cd "$(dirname "$0")"
bash ortak-esitle.sh --kontrol || bash ortak-esitle.sh
CLI="${ARDUINO_CLI:-arduino-cli}"
OUT="bin"; mkdir -p "$OUT"
BUILD="$(mktemp -d)"

build() { # klasor eesz ad
  local dir="$1" eesz="$2" name="$3"
  "$CLI" compile --fqbn "esp8266:esp8266:generic:eesz=$eesz" --build-path "$BUILD/$dir" "$dir" >"$BUILD/$dir.log" 2>&1 || { cat "$BUILD/$dir.log"; echo "DERLEME HATASI: $dir"; exit 1; }
  cp "$BUILD/$dir/$dir.ino.bin" "$OUT/$dir.bin"
  grep -E "Sketch uses|Code in flash" "$BUILD/$dir.log" | head -1
}
ver() { grep -E '^#define AO_FW_VERSION' "$1/$1.ino" | sed 's/.*"\(.*\)".*/\1/'; }

build oda_unit 4M2M oda
build kombi_unit 1M64 kombi
VO="$(ver oda_unit)"; VK="$(ver kombi_unit)"
python3 - "$OUT/manifest.json" "$VO" "$VK" "${FW_NOTES_ODA:-}" "${FW_NOTES_KOMBI:-}" <<'PY'
import json,sys
out,vo,vk,no,nk=sys.argv[1:6]
json.dump({"oda":{"version":vo,"file":"oda_unit.bin","label":"Oda ünitesi","notes":no},
           "kombi":{"version":vk,"file":"kombi_unit.bin","label":"Kombi ünitesi","notes":nk}},
          open(out,"w"),ensure_ascii=False,indent=2)
PY
rm -rf "$BUILD"
ls -l "$OUT"
