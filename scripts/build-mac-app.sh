#!/bin/zsh
# Builds hum for Mac (mac/HumMac.swift) into ~/Applications/hum.app. Needs Xcode's command-line tools.
#   ./scripts/build-mac-app.sh
set -e
cd "${0:A:h}/.."
APP="build/mac/hum.app"
rm -rf "build/mac/hum.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

echo "Compiling…"
swiftc -O -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos13" \
  -framework AppKit -framework WebKit mac/HumMac.swift -o "$APP/Contents/MacOS/hum"

echo "Making the icon…"
ICONSET="build/mac/hum.iconset"; rm -rf "build/mac/hum.iconset"; mkdir -p "$ICONSET"
# hum's wave logo as a rounded Mac icon with a purple dot (mac/icon.svg → PNG)
SRC="build/mac/icon-1024.png"
swift mac/svg2png.swift mac/icon.svg "$SRC" 1024 >/dev/null
for s in 16 32 128 256 512; do
  sips -z $s $s "$SRC" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$SRC" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/hum.icns"

cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>hum</string>
  <key>CFBundleDisplayName</key><string>hum</string>
  <key>CFBundleIdentifier</key><string>com.danielzusman.hum.mac</string>
  <key>CFBundleExecutable</key><string>hum</string>
  <key>CFBundleIconFile</key><string>hum</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M)</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>HumProject</key><string>$PWD</string>
</dict>
</plist>
PL

codesign --force -s - "$APP" >/dev/null 2>&1
mkdir -p "$HOME/Applications"
rm -rf "${HOME:?}/Applications/hum.app"
ditto "$APP" "$HOME/Applications/hum.app"
echo "Installed: ~/Applications/hum.app (find it in Launchpad or Spotlight: \"hum\")"
