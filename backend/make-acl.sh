#!/usr/bin/env bash
# Mosquitto yetki dosyasini (mosquitto/acl) BASTAN uretir.
#   ./make-acl.sh            -> .env icindeki HOME_PREFIX ile uretir
#   ./make-acl.sh --restart  -> uretir ve Mosquitto'yu yeniden baslatir (eski kurulumu guncellerken)
# setup.sh bunu kendisi cagirir. Eski kurulumu v2'ye (kombi karari verir, pilli oda unitesi) tasirken:
#   ./make-acl.sh --restart
set -euo pipefail
cd "$(dirname "$0")"

SUDO=""
[ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && SUDO="sudo"
RESTART=0
PREFIX=""
for a in "$@"; do
  case "$a" in
    --restart) RESTART=1 ;;
    *) PREFIX="$a" ;;
  esac
done
[ -n "$PREFIX" ] || PREFIX="$(grep -E '^HOME_PREFIX=' .env | cut -d= -f2)"
[ -n "$PREFIX" ] || { echo "HOME_PREFIX bulunamadi"; exit 1; }

TMP="$(mktemp)"
cat > "$TMP" <<ACL
# --- Bu dosya make-acl.sh ile uretilir, elle degistirme ---

# API: her sey
user api
topic readwrite #

# Oda unitesi (prizli veya pilli): olcum, hedef ve ayar konularinda yazar/okur.
# Kombi durumunu sadece ekranda gostermek icin okur. Role KOMUT GONDEREMEZ.
user oda
topic readwrite $PREFIX/oda/#
topic read $PREFIX/kombi/durum
topic read $PREFIX/kombi/online

# Kombi unitesi: termostat karari burada verilir. Olcumu, hedefi ve ayari okur.
user kombi
topic read $PREFIX/oda/sicaklik
topic read $PREFIX/oda/hedef
topic read $PREFIX/oda/ayar
topic write $PREFIX/kombi/durum
topic write $PREFIX/kombi/online
topic write $PREFIX/kombi/bilgi
topic read $PREFIX/kombi/fw
topic write $PREFIX/kombi/fwdurum
topic write $PREFIX/kombi/donanim
topic read $PREFIX/kombi/donanimkomut
topic write $PREFIX/kombi/donanimdurum

# Kendi yaptigin cihazlar (priz, role, sensor): ortak kullanici "cihaz".
# Her cihaz sadece KENDI koduna ait konulara erisir: client id = cihaz kodu olmak zorunda.
# (pattern satirlari tum kullanicilar icin gecerlidir, %c = baglanan istemcinin client id'si)
pattern readwrite $PREFIX/cihaz/%c/#
user cihaz

# Piyasadan hazir cihazlar (Tasmota, Shelly vb.): ortak kullanici "pazar"
user pazar
topic readwrite cmnd/#
topic readwrite stat/#
topic readwrite tele/#
topic readwrite shellies/#
ACL

mkdir -p mosquitto
$SUDO cp "$TMP" mosquitto/acl
rm -f "$TMP"
$SUDO chown 1883:1883 mosquitto/acl 2>/dev/null || true
$SUDO chmod 600 mosquitto/acl
echo "mosquitto/acl yazildi (ev: $PREFIX)"

if [ "$RESTART" -eq 1 ]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "Docker yok: Mosquitto'yu elle yeniden baslat (TX6/Termux: ./tx6/durdur.sh sonra ./tx6/baslat.sh)."
  elif docker compose ps --services 2>/dev/null | grep -q '^caddy$'; then
    docker compose restart mosquitto
  else
    docker compose -f docker-compose.local.yml restart mosquitto
  fi
fi
