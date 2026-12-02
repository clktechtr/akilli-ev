#!/usr/bin/env bash
# firmware/ortak/akilli_ortak.h dosyasini tum cihaz klasorlerine kopyalar (Arduino IDE ayni klasordeki dosyayi arar).
# Ortak dosyayi degistirdiysen bunu calistir. Kontrol icin: bash firmware/ortak-esitle.sh --kontrol
cd "$(dirname "$0")"
for d in oda_unit kombi_unit genel_unit oda_unit_pil temel_unit; do
  if [ "${1:-}" = "--kontrol" ]; then cmp -s ortak/akilli_ortak.h "$d/akilli_ortak.h" || { echo "FARKLI: $d/akilli_ortak.h"; exit 1; }
  else cp ortak/akilli_ortak.h "$d/akilli_ortak.h"; fi
done
# ekran katmani yalnizca oda unitelerine (U8g2 kullananlar)
for d in oda_unit oda_unit_pil; do
  if [ "${1:-}" = "--kontrol" ]; then cmp -s ortak/ao_ekran.h "$d/ao_ekran.h" || { echo "FARKLI: $d/ao_ekran.h"; exit 1; }
  else cp ortak/ao_ekran.h "$d/ao_ekran.h"; fi
done
echo "tamam"
