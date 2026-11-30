#!/usr/bin/env bash
# Tum cihaz yazilimlarinin paylasilabilir .bin dosyalarini uretir -> bin/ (+ manifest.json)
# Gereken: arduino-cli + esp8266 karti + PubSubClient, ArduinoJson, U8g2, OneWire, DallasTemperature, Adafruit AHTX0, DHT.
#   bash firmware/build-bin.sh                      (ARDUINO_CLI=/yol/arduino-cli ile arac yolu verilebilir)
# Dosyalarda Wi-Fi/parola YOKTUR (ayarlar cihazin kurulum sayfasindan girilir), bu yuzden herkese dagitilabilir.
set -euo pipefail
cd "$(dirname "$0")"
bash ortak-esitle.sh --kontrol || bash ortak-esitle.sh
CLI="${ARDUINO_CLI:-arduino-cli}"
OUT="bin"; mkdir -p "$OUT"
BUILD="$(mktemp -d)"

build() { # klasor eesz ad [ek_flag] [mode]
  local dir="$1" eesz="$2" name="$3" extra="${4:-}" mode="${5:-}"
  local fq="esp8266:esp8266:generic:eesz=$eesz"; [ -n "$mode" ] && fq="$fq,FlashMode=$mode"
  rm -rf "$BUILD/$name"
  "$CLI" compile --fqbn "$fq" ${extra:+--build-property "compiler.cpp.extra_flags=$extra"} --build-path "$BUILD/$name" "$dir" >"$BUILD/$name.log" 2>&1 || { cat "$BUILD/$name.log"; echo "DERLEME HATASI: $name"; exit 1; }
  cp "$BUILD/$name/$dir.ino.bin" "$OUT/$name.bin"
  echo "$name: $(stat -c %s "$OUT/$name.bin") bayt"
}
ver() { grep -E '^#define AO_FW_VERSION' "$1/$1.ino" | sed 's/.*"\(.*\)".*/\1/'; }

build oda_unit 4M2M oda_unit
build kombi_unit 1M64 kombi_unit
build genel_unit 1M64 genel_unit "" dout          # Sonoff (ESP8285) icin DOUT sart; ESP-01/ESP-12'de de calisir
build oda_unit_pil 4M2M oda_pil "-DBATT_MODE=1"    # 2 x AA, ESP.getVcc()
build oda_unit_pil 4M2M oda_pil_li "-DBATT_MODE=2" # 18650 + bolucu, A0
python3 - "$OUT/manifest.json" "$(ver oda_unit)" "$(ver kombi_unit)" "$(ver genel_unit)" "$(ver oda_unit_pil)" <<'PY'
import json,sys
out,vo,vk,vg,vp=sys.argv[1:6]
n="İlk sürüm: kurulum sayfası ve panelden güncelleme"
m={"oda":{"version":vo,"file":"oda_unit.bin","label":"Oda ünitesi","notes":n},
   "kombi":{"version":vk,"file":"kombi_unit.bin","label":"Kombi ünitesi","notes":n},
   "genel":{"version":vg,"file":"genel_unit.bin","label":"Genel cihaz (priz / röle / sensör)","notes":n},
   "oda_pil":{"version":vp,"file":"oda_pil.bin","label":"Pilli oda ünitesi (2×AA)","notes":n},
   "oda_pil_li":{"version":vp,"file":"oda_pil_li.bin","label":"Pilli oda ünitesi (18650 + bölücü)","notes":n}}
json.dump(m,open(out,"w"),ensure_ascii=False,indent=2)
PY
rm -rf "$BUILD"
ls -l "$OUT"
