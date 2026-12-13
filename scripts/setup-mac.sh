#!/bin/zsh
# One-time setup for a Mac that hasn't run hum before. Run it from the hum folder:
#   ./scripts/setup-mac.sh
# It installs what hum needs (Node, uv, ffmpeg, yt-dlp) and the small helper that lets the
# iPhone's "Start Mac server" button start hum. Safe to run again any time.
set -e
cd "${0:A:h}/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
ok()   { print -P "  %F{green}✓%f $1"; }
warn() { print -P "  %F{yellow}!%f $1"; }
step() { print -P "\n%B$1%b"; }

step "1. Tools hum needs"
missing=()
for t in node uv ffmpeg; do
  if command -v $t >/dev/null; then ok "$t ($(command -v $t))"; else missing+=($t); fi
done
if (( ${#missing} )); then
  if command -v brew >/dev/null; then
    echo "  Installing ${missing[*]} with Homebrew…"
    brew install ${missing[@]}
  else
    warn "Missing: ${missing[*]}"
    echo "  Install Homebrew first (paste this into Terminal, it asks for your Mac password):"
    echo '    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
    echo "  Then run ./scripts/setup-mac.sh again."
    exit 1
  fi
fi

step "2. yt-dlp (finds and downloads the audio)"
if [ ! -x .venv/bin/yt-dlp ]; then
  uv venv -q -p 3.12 .venv && uv pip install -q -p .venv "yt-dlp[default]"
fi
ok "yt-dlp $(.venv/bin/yt-dlp --version)"

step "3. The Start button helper (lets the iPhone start hum with one tap)"
./scripts/install-starter.sh

step "4. Start hum once to check it works"
./scripts/start-bg.sh

host="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
step "Done"
cat <<EOF
  If this is a different Mac than before, in hum go to Library → Streaming from → Change and enter:
      http://$host:5173

  From now on, whenever hum says your Mac is offline, tap "Start Mac server".
  It works while this Mac is on, logged in and on the same Wi-Fi as your iPhone.
  No Wi-Fi? Plug the iPhone into this Mac with a cable: your downloads copy over by themselves.
EOF
