#!/bin/sh
# Tebeşir kurulumu (Pardus / ETAP)
#   Yalnızca bu kullanıcı için:   sh kur.sh
#   Tahtadaki tüm kullanıcılar:   sudo sh kur.sh
set -e

SRC="$(cd "$(dirname "$0")" && pwd)"

if [ "$(id -u)" = "0" ]; then
  DEST="/opt/tebesir"
  APPS="/usr/share/applications"
else
  DEST="$HOME/.local/share/tebesir"
  APPS="$HOME/.local/share/applications"
fi

echo "Tebeşir kuruluyor: $DEST"
mkdir -p "$DEST" "$APPS"
if [ "$SRC" != "$DEST" ]; then
  rm -rf "$DEST/css" "$DEST/js" "$DEST/vendor" "$DEST/icons"
  cp -r "$SRC/index.html" "$SRC/css" "$SRC/js" "$SRC/vendor" "$SRC/icons" "$SRC/tebesir.sh" "$SRC/kaldir.sh" "$DEST/"
  [ -f "$SRC/BENIOKU.md" ] && cp "$SRC/BENIOKU.md" "$DEST/"
fi
chmod +x "$DEST/tebesir.sh" "$DEST/kaldir.sh"

DESKTOP_FILE="$APPS/tebesir.desktop"
cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Tebeşir
GenericName=Akıllı Tahta Defteri
Comment=Akıllı tahtada yazı, çizim ve PDF üzerine not alma
Exec=$DEST/tebesir.sh
Icon=$DEST/icons/tebesir.svg
Terminal=false
Categories=Education;Office;Graphics;
Keywords=tahta;kalem;not;pdf;çizim;ders;
StartupNotify=true
EOF
chmod 644 "$DESKTOP_FILE"

# Masaüstü kısayolu (yalnızca kullanıcı kurulumunda)
if [ "$(id -u)" != "0" ]; then
  DESK="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  [ -z "$DESK" ] && DESK="$HOME/Masaüstü"
  if [ -d "$DESK" ]; then
    cp "$DESKTOP_FILE" "$DESK/tebesir.desktop"
    chmod +x "$DESK/tebesir.desktop"
    gio set "$DESK/tebesir.desktop" metadata::trusted true 2>/dev/null || true
  fi
fi

update-desktop-database "$APPS" >/dev/null 2>&1 || true

if ! command -v chromium >/dev/null 2>&1 && ! command -v chromium-browser >/dev/null 2>&1 && ! command -v google-chrome >/dev/null 2>&1; then
  echo "Not: Chromium bulunamadı. Tebeşir Firefox ile açılacak."
  echo "     En iyi deneyim için: sudo apt install chromium"
fi

echo "Kurulum tamam. Uygulama menüsünde 'Tebeşir' adıyla bulabilirsiniz."
