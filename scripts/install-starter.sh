#!/bin/zsh
# Installs the hum starter as a LaunchAgent: it runs whenever you're logged in, restarts if it
# ever stops, and lets the iPhone's "Start Mac server" button start hum with one tap.
# Remove it with:  ./scripts/install-starter.sh --remove
set -e
cd "${0:A:h}/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
LABEL=com.hum.starter
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
if [[ "$1" == "--remove" ]]; then rm -f "$PLIST"; echo "hum starter removed"; exit 0; fi

NODE="$(command -v node)" || { echo "Node isn't installed (run ./scripts/setup-mac.sh)"; exit 1; }
mkdir -p "${PLIST:h}" "$HOME/Library/Logs"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$NODE</string><string>$PWD/scripts/starter.js</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${NODE:h}:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/hum-starter.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/hum-starter.log</string>
</dict>
</plist>
PL
launchctl bootstrap "gui/$UID" "$PLIST"
for i in {1..10}; do curl -s -o /dev/null --max-time 1 http://localhost:5174/ && { echo "hum starter is running (port 5174)"; exit 0; }; sleep 0.5; done
echo "hum starter didn't come up. See ~/Library/Logs/hum-starter.log"; exit 1
