#!/bin/zsh
# Downloads and verifies the yt-dlp and ffmpeg binaries bundled by the Electron
# desktop app (desktop/vendor/mac, macOS universal). Idempotent: files already present and
# valid are skipped. Delete a file (or desktop/vendor) to force a re-download.
#
# Sources (official GitHub release URLs only):
#   yt-dlp  : https://github.com/yt-dlp/yt-dlp/releases/latest  (verified with SHA2-256SUMS)
#   ffmpeg  : https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.0
set -e

ROOT="${0:A:h:h}"
VENDOR="$ROOT/desktop/vendor"
MAC="$VENDOR/mac"
FFMPEG_TAG="b6.0"
YTDLP_BASE="https://github.com/yt-dlp/yt-dlp/releases/latest/download"
FFMPEG_BASE="https://github.com/eugeneware/ffmpeg-static/releases/download/$FFMPEG_TAG"

mkdir -p "$MAC"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fetch() { # url dest
  echo "  downloading $1" >&2
  curl -fL --retry 5 --retry-delay 2 --retry-all-errors --connect-timeout 20 -sS -o "$2" "$1"
}

sha256() { shasum -a 256 "$1" | awk '{print $1}'; }

SUMS="$TMP/SHA2-256SUMS"
expected_sum() { # asset name
  awk -v n="$1" '$2 == n || $2 == "*"n {print $1}' "$SUMS"
}

# yt-dlp: valid if its hash matches the latest release's SHA2-256SUMS.
get_ytdlp() { # asset dest
  local asset="$1" dest="$2" want
  want="$(expected_sum "$asset")"
  [[ -n "$want" ]] || { echo "ERROR: $asset not listed in SHA2-256SUMS" >&2; exit 1; }
  if [[ -f "$dest" && "$(sha256 "$dest")" == "$want" ]]; then
    echo "ok   $dest (matches latest SHA2-256SUMS)"
    return
  fi
  echo "get  $dest"
  fetch "$YTDLP_BASE/$asset" "$TMP/$asset"
  local got="$(sha256 "$TMP/$asset")"
  if [[ "$got" != "$want" ]]; then
    echo "ERROR: checksum mismatch for $asset: got $got want $want" >&2; exit 1
  fi
  mv "$TMP/$asset" "$dest"
  chmod +x "$dest"
  echo "     verified sha256 $got"
}

# ffmpeg-static asset -> gunzipped file
get_ffmpeg_gz() { # asset dest
  fetch "$FFMPEG_BASE/$1" "$TMP/$1"
  gunzip -c "$TMP/$1" > "$2"
}

echo "== yt-dlp (latest release)"
fetch "$YTDLP_BASE/SHA2-256SUMS" "$SUMS"
# the folder build (yt-dlp_macos.zip) starts in well under a second; the one-file build unpacks itself
# on every run (~10 s), which made each new song slow to start
WANT="$(expected_sum yt-dlp_macos.zip)"
[[ -n "$WANT" ]] || { echo "ERROR: yt-dlp_macos.zip not listed in SHA2-256SUMS" >&2; exit 1; }
# kept as the verified zip: the app unpacks it on first launch (code signing can't handle its Python folder)
if [[ -f "$MAC/yt-dlp_macos.zip" && "$(sha256 "$MAC/yt-dlp_macos.zip")" == "$WANT" ]]; then
  echo "ok   $MAC/yt-dlp (matches latest SHA2-256SUMS)"
else
  echo "get  $MAC/yt-dlp"
  fetch "$YTDLP_BASE/yt-dlp_macos.zip" "$TMP/yt-dlp_macos.zip"
  GOT="$(sha256 "$TMP/yt-dlp_macos.zip")"
  [[ "$GOT" == "$WANT" ]] || { echo "ERROR: checksum mismatch for yt-dlp_macos.zip: got $GOT want $WANT" >&2; exit 1; }
  mv "$TMP/yt-dlp_macos.zip" "$MAC/yt-dlp_macos.zip"
  echo "     verified sha256 $GOT"
fi

echo "== ffmpeg (eugeneware/ffmpeg-static $FFMPEG_TAG)"
if [[ -f "$MAC/ffmpeg" ]] && lipo "$MAC/ffmpeg" -verify_arch arm64 2>/dev/null && lipo "$MAC/ffmpeg" -verify_arch x86_64 2>/dev/null; then
  echo "ok   $MAC/ffmpeg (universal arm64+x86_64)"
else
  echo "get  $MAC/ffmpeg"
  get_ffmpeg_gz ffmpeg-darwin-arm64.gz "$TMP/ffmpeg-arm64"
  get_ffmpeg_gz ffmpeg-darwin-x64.gz   "$TMP/ffmpeg-x64"
  lipo "$TMP/ffmpeg-arm64" -verify_arch arm64
  lipo "$TMP/ffmpeg-x64" -verify_arch x86_64
  lipo -create "$TMP/ffmpeg-arm64" "$TMP/ffmpeg-x64" -output "$TMP/ffmpeg-universal"
  mv "$TMP/ffmpeg-universal" "$MAC/ffmpeg"
  chmod +x "$MAC/ffmpeg"
fi

# Sanity check: the mac binaries must run on this machine.
if [[ "$(uname)" == "Darwin" ]]; then
  echo "== check"
  rm -rf "$TMP/ytcheck"; ditto -x -k "$MAC/yt-dlp_macos.zip" "$TMP/ytcheck"
  echo "  yt-dlp $("$TMP/ytcheck/yt-dlp_macos" --version)"
  echo "  $("$MAC/ffmpeg" -version | head -1)"
fi
echo "done: $VENDOR"
