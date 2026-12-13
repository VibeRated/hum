#!/bin/zsh
# Prints hum's log from the iPhone plugged into this Mac (app launches, screen reloads, page errors, songs played).
#   ./scripts/phone-log.sh        last 60 lines     ./scripts/phone-log.sh 200    last 200 lines
out="$(mktemp -t humlog)"
xcrun devicectl device copy from --device "${HUM_DEVICE:-00008030-001E2D2C36C2802E}" --domain-type appDataContainer \
  --domain-identifier com.danielzusman.hum --source "Library/Application Support/hum.log" --destination "$out" -q \
  || { echo "Couldn't read the log. Plug in the iPhone, unlock it, and open hum once."; exit 1; }
tail -n "${1:-60}" "$out"; rm -f "$out"
