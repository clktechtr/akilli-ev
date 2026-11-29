#!/usr/bin/env bash
# TX6 yeniden acilinca (elektrik kesintisi dahil) sunucunun kendiliginden baslamasi icin.
# Once Play Store/F-Droid'den "Termux:Boot" uygulamasini kur ve BIR KEZ ac. Sonra:  bash tx6/boot-kur.sh
cd "$(dirname "$0")/.."
DIR="$(pwd)"
mkdir -p "$HOME/.termux/boot"
cat > "$HOME/.termux/boot/akilli-ev.sh" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
sleep 20
bash "$DIR/tx6/baslat.sh" arka
EOF
chmod +x "$HOME/.termux/boot/akilli-ev.sh"
echo "Yazildi: $HOME/.termux/boot/akilli-ev.sh"
echo "Test: TX6'yi yeniden baslat, 2 dakika bekle, Termux'u ac ve: bash tx6/durum.sh"
