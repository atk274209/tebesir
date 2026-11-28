#!/bin/sh
# Tebeşir'i uygulama penceresinde açar (Pardus / ETAP).
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="file://$DIR/index.html"
# Dersler bu profilde saklanır; her açılışta aynı profil kullanılmalı.
PROFILE="$HOME/.config/tebesir-tarayici"

for b in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --app="$URL" \
      --user-data-dir="$PROFILE" \
      --start-maximized \
      --no-first-run \
      --no-default-browser-check \
      --disable-pinch \
      --overscroll-history-navigation=0 \
      --password-store=basic \
      --touch-events=enabled \
      "$@"
  fi
done

for b in firefox-esr firefox; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --new-window "$URL"
  fi
done

exec xdg-open "$URL"
