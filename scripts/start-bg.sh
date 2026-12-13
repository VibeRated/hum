#!/bin/zsh
# Starts the hum server in the background and returns once it's answering.
# This is what the "Start hum" Shortcut on the iPhone runs over SSH (Remote Login).
# Safe to run any number of times: if hum is already up it just says so.
cd "${0:A:h}/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
PORT=5173
LOG="$HOME/Library/Logs/hum.log"

up() { curl -s -o /dev/null --max-time 2 "http://localhost:$PORT/api/config"; }

if up; then echo "hum is already running"; exit 0; fi

mkdir -p "${LOG:h}"
# detach fully so the SSH session can close; caffeinate keeps the Mac from idle-sleeping while hum runs
nohup caffeinate -i ./start.sh >>"$LOG" 2>&1 </dev/null &!

for i in {1..45}; do
  sleep 1
  if up; then echo "hum started"; exit 0; fi
done
echo "hum didn't start within 45s. Last lines of $LOG:"
tail -5 "$LOG"
exit 1
