#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

iconset="build/tm/icon-source/AppIcon.iconset"
mkdir -p "$iconset"
xmllint --noout assets/logo.macos.svg
rsvg-convert --width 1024 --height 1024 assets/logo.macos.svg --output assets/logo.macos.png

for size in 16 32 128 256 512; do
  rsvg-convert --width "$size" --height "$size" assets/logo.macos.svg \
    --output "$iconset/icon_${size}x${size}.png"
  retina_size=$((size * 2))
  rsvg-convert --width "$retina_size" --height "$retina_size" assets/logo.macos.svg \
    --output "$iconset/icon_${size}x${size}@2x.png"
done

iconutil --convert icns "$iconset" --output assets/logo.macos.icns
