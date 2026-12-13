#!/bin/zsh
# Starts hum. First run sets up yt-dlp in a local Python env (needs `uv`).
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:$PATH"
if [ ! -x .venv/bin/yt-dlp ]; then
  echo "Setting up yt-dlp…"
  uv venv -q -p 3.12 .venv && uv pip install -q -p .venv "yt-dlp[default]"
fi
# keep yt-dlp fresh — YouTube changes often and old versions break
uv pip install -q -p .venv -U "yt-dlp[default]" 2>/dev/null
exec node server.js
