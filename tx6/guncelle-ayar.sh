#!/usr/bin/env bash
# Guncelleme kaynagini (GitHub deposu) ayarlar. Bir kez calistirilir.
#   bash tx6/guncelle-ayar.sh
cd "$(dirname "$0")/.."
[ -f backend/.env ] || { echo "Once kurulum gerekli (backend/.env yok)."; exit 1; }

echo "GitHub deposu (ornek: kullaniciadi/akilli-ev):"
read -r REPO
echo "$REPO" | grep -Eq '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' || { echo "Bicim hatali. Ornek: ahmet/akilli-ev"; exit 1; }
echo "Depo ozelse GitHub erisim anahtari (token). Herkese aciksa bos birak ve Enter'a bas."
echo "(Yazarken ekranda gorunmez; yapistirip Enter'a bas.)"
read -r -s TOKEN
echo

grep -v '^UPDATE_' backend/.env > backend/.env.yeni || true
{
  echo "UPDATE_REPO=$REPO"
  echo "UPDATE_REF=main"
  [ -n "$TOKEN" ] && echo "UPDATE_TOKEN=$TOKEN"
} >> backend/.env.yeni
mv backend/.env.yeni backend/.env
chmod 600 backend/.env
echo "Kaydedildi."

echo "Deneniyor..."
H=(-H "User-Agent: akilli-ev-updater" -H "Accept: application/vnd.github.raw")
[ -n "$TOKEN" ] && H+=(-H "Authorization: Bearer $TOKEN")
V="$(curl -fsS --max-time 20 "${H[@]}" "https://api.github.com/repos/$REPO/contents/VERSION?ref=main" 2>/dev/null | tr -d ' \r\n')"
if [ -n "$V" ]; then
  echo "TAMAM: depodaki surum v$V (kurulu: v$(cat VERSION 2>/dev/null || echo ?))."
  echo "Panelden de gorunmesi icin sunucuyu yeniden baslat: bash tx6/durdur.sh && bash tx6/baslat.sh arka"
else
  echo "UYARI: depoya ulasilamadi. Depo adi, anahtar veya internet baglantisini kontrol et."
fi
