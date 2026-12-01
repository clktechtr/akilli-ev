#!/usr/bin/env bash
# TX6 yeniden acilinca (elektrik kesintisi dahil) sunucunun kendiliginden baslamasi icin.
# Once F-Droid'den "Termux:Boot" uygulamasini kur ve BIR KEZ ac. Sonra:  bash tx6/boot-kur.sh
cd "$(dirname "$0")/.."
DIR="$(pwd)"
mkdir -p "$HOME/.termux/boot" "$DIR/logs"
cat > "$HOME/.termux/boot/akilli-ev.sh" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
# Termux:Boot her acilista calistirir: uyku kilidi al, agi bekle, sunucuyu baslat
termux-wake-lock
LOG="$DIR/logs/boot.log"
echo "[\$(date '+%F %T')] acilis: ag bekleniyor" >> "\$LOG"
i=0
while [ \$i -lt 90 ]; do
  ip -4 addr 2>/dev/null | grep -Eq 'inet (192\.168|10|172)\.' && break
  sleep 2; i=\$((i+1))
done
sleep 5
echo "[\$(date '+%F %T')] ag hazir (\$((i*2)) sn), sunucu baslatiliyor" >> "\$LOG"
bash "$DIR/tx6/baslat.sh" arka >> "\$LOG" 2>&1
echo "[\$(date '+%F %T')] baslat.sh bitti" >> "\$LOG"
EOF
chmod +x "$HOME/.termux/boot/akilli-ev.sh"
echo "Yazildi: $HOME/.termux/boot/akilli-ev.sh"
echo "Kontrol listesi (bir kez):"
echo " 1) Termux:Boot uygulamasi kurulu ve en az bir kez acilmis"
echo " 2) Ayarlar > Uygulamalar > Termux ve Termux:Boot > Pil: 'Optimize etme / Sinirlama yok'"
echo " 3) TV kutusu ayarlari: otomatik uyku / kapanma / ekran koruyucu = Hicbir zaman; Wi-Fi uykuda acik kalsin (mumkunse kablo kullan)"
echo "Test: TX6'yi yeniden baslat, 2 dakika bekle, Termux'u ac ve: bash tx6/durum.sh ; cat logs/boot.log"
