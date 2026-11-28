#!/bin/sh
# Tebeşir'i kaldırır. Kayıtlı dersler (~/.config/tebesir-tarayici) silinmez.
if [ "$(id -u)" = "0" ]; then
  rm -rf /opt/tebesir
  rm -f /usr/share/applications/tebesir.desktop
else
  rm -rf "$HOME/.local/share/tebesir"
  rm -f "$HOME/.local/share/applications/tebesir.desktop"
  DESK="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Masaüstü")"
  rm -f "$DESK/tebesir.desktop"
fi
echo "Tebeşir kaldırıldı. Dersleri de silmek için: rm -rf ~/.config/tebesir-tarayici"
