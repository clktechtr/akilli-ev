#!/usr/bin/env bash
# firmware/ortak/akilli_ortak.h dosyasini oda_unit ve kombi_unit klasorlerine kopyalar (Arduino IDE ayni klasordeki dosyayi arar).
# Ortak dosyayi degistirdiysen bunu calistir. Kontrol icin: bash firmware/ortak-esitle.sh --kontrol
cd "$(dirname "$0")"
for d in oda_unit kombi_unit; do
  if [ "${1:-}" = "--kontrol" ]; then cmp -s ortak/akilli_ortak.h "$d/akilli_ortak.h" || { echo "FARKLI: $d/akilli_ortak.h"; exit 1; }
  else cp ortak/akilli_ortak.h "$d/akilli_ortak.h"; fi
done
echo "tamam"
