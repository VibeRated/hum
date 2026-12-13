#!/bin/zsh
# Makes build/icon.icns from hum's Mac icon (../mac/icon.svg).
set -e
cd "${0:A:h}"
mkdir -p build
SET="build/icon.iconset"; rm -rf "$SET"; mkdir -p "$SET"
swift ../mac/svg2png.swift ../mac/icon.svg build/icon-1024.png 1024 >/dev/null
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon-1024.png --out "$SET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) build/icon-1024.png --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o build/icon.icns
rm -rf "$SET"
echo "build/icon.icns ready"
