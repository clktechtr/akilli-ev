#!/usr/bin/env bash
# Ilk guncelleme: depodan en son surumu indirir, kurulumun ustune guvenle uygular ve depoyu otomatik baglar.
# Depo HERKESE ACIK olmalidir (anahtar/token gerekmez). Kullanim (TX6 Termux'ta tek satir):
#   curl -fsSL https://raw.githubusercontent.com/clktechtr/akilli-ev/main/tx6/ilk-guncelle.sh | bash
set -u
REPO="${AKILLI_REPO:-clktechtr/akilli-ev}"
DIR="${AKILLI_DIR:-$HOME/akilli-ev}"
URL="${AKILLI_URL:-https://codeload.github.com/$REPO/tar.gz/refs/heads/main}"
[ -f "$DIR/backend/.env" ] || { echo "HATA: $DIR kurulum klasoru degil. Klasor baska yerdeyse: AKILLI_DIR=/yol bash ..."; exit 1; }
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
echo "1/3 Indiriliyor..."
curl -fsSL --max-time 180 -o "$T/y.tgz" "$URL" || { echo "HATA: indirilemedi. Depo herkese acik mi (GitHub > Settings > Change visibility)? Internet var mi?"; exit 1; }
tar -xzf "$T/y.tgz" -C "$T" --no-same-owner || { echo "HATA: paket acilamadi"; exit 1; }
S="$(ls -d "$T"/*/ | head -1)"
[ -f "$S/tx6/guncelle.sh" ] || { echo "HATA: pakette guncelle.sh yok"; exit 1; }
echo "2/3 Depo ayari yaziliyor..."
cd "$DIR" || exit 1
grep -v '^UPDATE_' backend/.env > backend/.env.yeni || true
printf 'UPDATE_REPO=%s\nUPDATE_REF=main\n' "$REPO" >> backend/.env.yeni
mv backend/.env.yeni backend/.env; chmod 600 backend/.env
echo "3/3 Guncelleniyor (1-2 dakika)..."
bash "$S/tx6/guncelle.sh" --dizin "$DIR" "$T/y.tgz"
echo "Bitti. Panelde Ayarlar > Sistem guncelleme bolumune bak."
