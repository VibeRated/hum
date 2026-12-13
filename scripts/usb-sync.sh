#!/bin/zsh
# Copies the songs your iPhone wants into hum over the USB cable (no Wi-Fi or data needed on the phone).
#   ./scripts/usb-sync.sh          sync once      ./scripts/usb-sync.sh --watch   sync whenever it's plugged in
cd "${0:A:h}/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
exec node scripts/usb-sync.js "$@"
