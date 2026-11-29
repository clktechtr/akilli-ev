#!/usr/bin/env bash
# Akilli Ev guncelleme betigi (TX6 / Termux).
#   bash tx6/guncelle.sh                 GitHub'daki en son surumu indirir ve uygular (UPDATE_REPO ayarli olmali)
#   bash tx6/guncelle.sh paket.tar.gz    elindeki bir paketten (tar.gz veya zip) uygular
#   --force                              ayni/eski surumu de uygula
#   --dizin KLASOR                       baska bir kurulum klasorunu guncelle (ilk gecis icin)
# Guvenli: once yedek alir; parolalara (.env, passwd), veritabanina (api-data) ve loglara DOKUNMAZ;
# yeni surum acilmazsa eski surume kendiliginden doner.
set -u

FORCE=0; PKG=""; DIR=""
SELF="$(cd "$(dirname "$0")" 2>/dev/null && pwd)/$(basename "$0")"
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --api) ;;
    --dizin) shift; DIR="${1:-}" ;;
    -*) echo "Bilinmeyen secenek: $1"; exit 2 ;;
    *) PKG="$1" ;;
  esac
  shift
done
[ -n "$DIR" ] || DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$(cd "$DIR" 2>/dev/null && pwd)" || { echo "HATA: klasor bulunamadi"; exit 1; }
cd "$DIR" || exit 1
[ -f backend/.env ] || { echo "HATA: $DIR bir kurulum klasoru degil (backend/.env yok). Once bash tx6/termux-kur.sh"; exit 1; }
mkdir -p logs backups
LOG="$DIR/logs/guncelle.log"; STATUS="$DIR/logs/guncelle.status"; LOCK="$DIR/logs/guncelle.lock"
TMP="$DIR/.guncelle-tmp"

durum() { # durum ad mesaj
  printf '%s\t%s\t%s\n' "$1" "$2" "$(date +%s)" > "$STATUS"
  echo "[$(date '+%F %T')] $1: $2" | tee -a "$LOG"
}

# Ayni anda iki guncelleme olmasin
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +15 2>/dev/null)" ]; then rm -rf "$LOCK"; mkdir "$LOCK" 2>/dev/null || exit 1
  else echo "Baska bir guncelleme suruyor."; exit 1; fi
fi
cleanup() { rm -rf "$TMP"; rmdir "$LOCK" 2>/dev/null; [ -n "${AKILLI_REEXEC:-}" ] && rm -f "$DIR/logs/guncelle-yeni.sh" "$DIR/logs/paket.bin"; }
trap cleanup EXIT
fail() { durum hata "$1"; exit 1; }

set -a; . "$DIR/backend/.env"; set +a
PORT="${PORT:-3000}"

# ------------------------------------------------------------ 1) paketi al
rm -rf "$TMP"; mkdir -p "$TMP/new" "$TMP/old"
if [ -z "$PKG" ]; then
  [ -n "${UPDATE_REPO:-}" ] || fail "Guncelleme ayarli degil: bash tx6/guncelle-ayar.sh (ya da bir paket dosyasi ver)"
  durum indiriyor "GitHub'dan indiriliyor ($UPDATE_REPO)"
  CH=(-H "User-Agent: akilli-ev-updater" -H "Accept: application/vnd.github+json")
  [ -n "${UPDATE_TOKEN:-}" ] && CH+=(-H "Authorization: Bearer $UPDATE_TOKEN")
  curl -fsSL --max-time 240 "${CH[@]}" -o "$TMP/pkg" "${UPDATE_API_BASE:-https://api.github.com}/repos/$UPDATE_REPO/tarball/${UPDATE_REF:-main}" \
    || fail "Indirilemedi (internet, depo adi veya anahtar?)"
  PKG="$TMP/pkg"
else
  [ -f "$PKG" ] || fail "Paket dosyasi yok: $PKG"
  PKG="$(cd "$(dirname "$PKG")" && pwd)/$(basename "$PKG")"
fi

MAGIC="$(head -c2 "$PKG" | od -An -tx1 | tr -d ' \n')"
case "$MAGIC" in
  1f8b)
    if tar -tzf "$PKG" 2>/dev/null | grep -Eq '(^|/)\.\.(/|$)|^/'; then fail "Paket guvenli degil (yol disina cikiyor)"; fi
    tar -xzf "$PKG" -C "$TMP/new" --no-same-owner 2>>"$LOG" || fail "Paket acilamadi (tar)" ;;
  504b)
    command -v unzip >/dev/null 2>&1 || fail "unzip yok: pkg install unzip"
    unzip -q "$PKG" -d "$TMP/new" 2>>"$LOG" || fail "Paket acilamadi (zip)" ;;
  *) fail "Bilinmeyen paket bicimi (tar.gz veya zip olmali)" ;;
esac

NEW="$TMP/new"
for _ in 1 2 3; do
  [ -f "$NEW/VERSION" ] && break
  set -- "$NEW"/*/
  if [ $# -eq 1 ] && [ -d "$1" ]; then NEW="${1%/}"; else break; fi
done
[ -f "$NEW/VERSION" ] && [ -f "$NEW/backend/api/server.js" ] && [ -f "$NEW/frontend/index.html" ] || fail "Paket gecersiz (VERSION / server.js / index.html eksik)"
if command -v node >/dev/null 2>&1; then
  for f in server.js updater.js sqlite.js; do
    [ -f "$NEW/backend/api/$f" ] && { node --check "$NEW/backend/api/$f" 2>>"$LOG" || fail "Yeni surumde sozdizimi hatasi ($f); guncelleme iptal"; }
  done
fi

OLD_V="$(tr -d ' \r\n' < VERSION 2>/dev/null || true)"; [ -n "$OLD_V" ] || OLD_V="0.0.0"
NEW_V="$(tr -d ' \r\n' < "$NEW/VERSION")"
echo "$NEW_V" | grep -Eq '^[0-9]+(\.[0-9]+){0,3}$' || fail "Paketteki surum numarasi gecersiz: $NEW_V"
HIGHEST="$(printf '%s\n%s\n' "$OLD_V" "$NEW_V" | sort -V | tail -1)"
if [ "$OLD_V" = "$NEW_V" ] && [ "$FORCE" = 0 ]; then durum guncel "Zaten guncel (v$OLD_V)"; exit 0; fi
if [ "$HIGHEST" != "$NEW_V" ] && [ "$FORCE" = 0 ]; then fail "Paket (v$NEW_V) kurulu surumden (v$OLD_V) eski; --force ile zorla"; fi

# Paketteki betik, calisan (eski) betikten farkliysa: yeni betikle yeniden baslat. Boylece betige eklenen yeni adimlar
# (ornegin yeni yetki/dosya adimlari) ilk geciste de calisir.
if [ -z "${AKILLI_REEXEC:-}" ] && [ -f "$NEW/tx6/guncelle.sh" ] && [ "$(md5sum < "$NEW/tx6/guncelle.sh")" != "$(md5sum < "$SELF" 2>/dev/null)" ]; then
  cp "$NEW/tx6/guncelle.sh" "$DIR/logs/guncelle-yeni.sh" && cp "$PKG" "$DIR/logs/paket.bin" || fail "Yeni betik hazirlanamadi"
  rm -rf "$TMP"; rmdir "$LOCK" 2>/dev/null; trap - EXIT
  AKILLI_REEXEC=1 exec bash "$DIR/logs/guncelle-yeni.sh" --dizin "$DIR" $([ "$FORCE" = 1 ] && echo --force) "$DIR/logs/paket.bin"
fi

# ------------------------------------------------------------ 2) dosya listesi (SADECE kod; veri/parola yok)
copy_file() { # kaynak hedef  (once gecici dosyaya, sonra mv: calisan betik bozulmaz)
  mkdir -p "$(dirname "$2")"
  cp "$1" "$2.yeni.$$" && mv -f "$2.yeni.$$" "$2"
}
install_tree() { # kaynak_klasor hedef_klasor
  local f
  ( cd "$1" && find . -type f -not -path '*/node_modules/*' ) | while IFS= read -r f; do
    copy_file "$1/$f" "$2/$f" || return 1
  done
}
apply_from() { # kaynak_kok
  local S="$1" d f
  for d in frontend backend/api tx6 firmware home-bridge; do
    [ -d "$S/$d" ] && { install_tree "$S/$d" "$DIR/$d" || return 1; }
  done
  for f in "$S"/*.md "$S"/VERSION "$S"/.gitignore "$S"/backend/*.sh "$S"/backend/Caddyfile "$S"/backend/docker-compose*.yml \
           "$S"/backend/mosquitto/mosquitto.conf "$S"/backend/mosquitto/mosquitto.local.conf; do
    [ -f "$f" ] && { copy_file "$f" "$DIR/${f#$S/}" || return 1; }
  done
  chmod +x "$DIR"/tx6/*.sh "$DIR"/backend/*.sh 2>/dev/null || true
  return 0
}
BACKUP_ITEMS=()
for it in frontend backend/api tx6 firmware home-bridge VERSION .gitignore CHANGELOG.md *.md backend/*.sh backend/Caddyfile backend/docker-compose*.yml backend/mosquitto/mosquitto.conf backend/mosquitto/mosquitto.local.conf; do
  [ -e "$it" ] && BACKUP_ITEMS+=("$it")
done

pkg_sum() { md5sum "$1/backend/api/package.json" 2>/dev/null | cut -d' ' -f1; }
PKG_CHANGED=0
[ "$(pkg_sum "$DIR")" != "$(pkg_sum "$NEW")" ] && PKG_CHANGED=1
[ -d "$DIR/backend/api/node_modules" ] || PKG_CHANGED=1

restart_server() {
  local PIDF="$DIR/logs/baslat.pid" p c
  if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF" 2>/dev/null)" 2>/dev/null; then
    # Gozetmen calisiyor: sadece API surecini kapat, 5 sn sonra yeniden baslatir (Mosquitto acik kalir, cihazlar baglantida kalir)
    for p in $(pgrep -f "node server.js" 2>/dev/null); do
      c="$(readlink "/proc/$p/cwd" 2>/dev/null || true)"
      if [ -z "$c" ] || [ "$c" = "$DIR/backend/api" ]; then kill "$p" 2>/dev/null || true; fi
    done
  else
    nohup bash "$DIR/tx6/baslat.sh" >>"$DIR/logs/baslat.log" 2>&1 </dev/null &
  fi
}
wait_health() { # beklenen_surum -> 0 ise tamam
  local i R
  for i in $(seq 1 45); do
    sleep 2
    R="$(curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true)"
    if echo "$R" | grep -q '"ok":true' && echo "$R" | grep -q '"mqtt":true' && echo "$R" | grep -q "\"version\":\"$1\""; then return 0; fi
  done
  return 1
}
npm_install() { ( cd "$DIR/backend/api" && npm install --omit=dev --omit=optional --no-audit --no-fund >>"$LOG" 2>&1 ); }

geri_al() { # neden
  durum uyguluyor "Geri aliniyor ($1)"
  if [ -f "$BK" ]; then
    rm -rf "$TMP/old"; mkdir -p "$TMP/old"
    tar -xzf "$BK" -C "$TMP/old" 2>>"$LOG" && apply_from "$TMP/old"
    [ "$PKG_CHANGED" = 1 ] && npm_install
  fi
  restart_server
  if wait_health "$OLD_V"; then durum geri-alindi "v$NEW_V acilmadi ($1); v$OLD_V'a donuldu"
  else durum hata "v$NEW_V acilmadi ve geri alma da dogrulanamadi. Elle: bash tx6/baslat.sh arka ; log: logs/api.log"; fi
  exit 1
}

# ------------------------------------------------------------ 3) yedek, uygula
BK="$DIR/backups/$(date +%Y%m%d-%H%M%S)-v$OLD_V.tar.gz"
durum uyguluyor "Yedek aliniyor"
tar -czf "$BK" --exclude=node_modules "${BACKUP_ITEMS[@]}" 2>>"$LOG" || fail "Yedek alinamadi; guncelleme iptal"
ls -1t "$DIR"/backups/*.tar.gz 2>/dev/null | tail -n +4 | while IFS= read -r o; do rm -f "$o"; done

durum uyguluyor "v$OLD_V -> v$NEW_V dosyalar yenileniyor"
apply_from "$NEW" || geri_al "dosyalar kopyalanamadi"
if [ "$PKG_CHANGED" = 1 ]; then
  durum uyguluyor "Bagimliliklar kuruluyor (birkac dakika surebilir)"
  npm_install || geri_al "npm install basarisiz"
fi

# Mosquitto yetki dosyasi (yeni konular eklenmis olabilir): yeniden uret ve Mosquitto'ya "yeniden oku" de (baglantilar kopmaz)
if [ -f "$DIR/backend/make-acl.sh" ] && [ -n "${HOME_PREFIX:-}" ]; then
  ( cd "$DIR/backend" && bash make-acl.sh "$HOME_PREFIX" >>"$LOG" 2>&1 ) || echo "UYARI: ACL yenilenemedi" >>"$LOG"
  pkill -HUP -f "mosquitto -c $DIR/backend/mosquitto/mosquitto.termux.conf" 2>/dev/null || true
fi

durum yeniden-basliyor "Sunucu yeniden baslatiliyor"
restart_server
if wait_health "$NEW_V"; then
  durum tamam "v$OLD_V -> v$NEW_V guncellendi"
  exit 0
fi
geri_al "yeni surum saglik kontrolunu gecemedi"
