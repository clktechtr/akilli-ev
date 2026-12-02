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
# Kablosuz rol degisimi: dosya sistemi (ayarlar) ayni yerde kalsin diye temel ve rol yazilimi AYNI bellek duzeninde olmali
build temel_unit 4M2M temel_12 "" dout            # ESP-12 / NodeMCU (4 MB)
build temel_unit 1M64 temel_01 "" dout            # ESP-01 / Sonoff (1 MB)
build kombi_unit 4M2M kombi_12                    # kombi, 4 MB'lik kartta
build genel_unit 4M2M genel_12 "" dout            # genel cihaz, 4 MB'lik kartta
python3 - "$OUT/manifest.json" "$(ver oda_unit)" "$(ver kombi_unit)" "$(ver genel_unit)" "$(ver oda_unit_pil)" "$(ver temel_unit)" <<'PY'
import json,sys
out,vo,vk,vg,vp,vt=sys.argv[1:7]
n="İlk sürüm: kurulum sayfası ve panelden güncelleme"
# grup: yongaya gore (esp12 = 4 MB, esp01 = 1 MB). rol: panelde "ne olarak kullanilacak" secenegi (yoksa temel/ara yazilim).
def e(v,f,l,grup,rol=None,mqtt=None,ad=None):
    d={"version":v,"file":f,"label":l,"notes":n,"grup":grup}
    if rol: d["rol"]=rol; d["mqtt"]=mqtt; d["rolAd"]=ad
    return d
m={"oda":e(vo,"oda_unit.bin","Oda ünitesi","esp12","oda","oda","Oda ünitesi (termostat: sıcaklık, ekran)"),
   "oda_pil":e(vp,"oda_pil.bin","Pilli oda ünitesi (2×AA)","esp12","oda_pil","oda","Pilli oda ünitesi (2×AA)"),
   "oda_pil_li":e(vp,"oda_pil_li.bin","Pilli oda ünitesi (18650 + bölücü)","esp12","oda_pil_li","oda","Pilli oda ünitesi (18650)"),
   "kombi_12":e(vk,"kombi_12.bin","Kombi ünitesi","esp12","kombi","kombi","Kombi ünitesi (röle)"),
   "genel_12":e(vg,"genel_12.bin","Genel cihaz (priz / röle / sensör)","esp12","genel","cihaz","Priz / röle / sensör"),
   "kombi":e(vk,"kombi_unit.bin","Kombi ünitesi","esp01","kombi","kombi","Kombi ünitesi (röle)"),
   "genel":e(vg,"genel_unit.bin","Genel cihaz (priz / röle / sensör)","esp01","genel","cihaz","Priz / röle / sensör"),
   "temel_12":e(vt,"temel_12.bin","Temel yazılım (ESP-12)","esp12"),
   "temel_01":e(vt,"temel_01.bin","Temel yazılım (ESP-01 / Sonoff)","esp01")}
json.dump(m,open(out,"w"),ensure_ascii=False,indent=2)
PY
python3 katalog.py "$OUT/donanim.json"
rm -rf "$BUILD"
ls -l "$OUT"
