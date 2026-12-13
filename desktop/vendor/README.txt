Bundled third-party binaries for the hum desktop app (Electron)
================================================================

Fetched and verified by scripts/fetch-desktop-bins.sh. Do not edit by hand;
delete a file and re-run the script to refresh it.

mac/yt-dlp        yt-dlp "yt-dlp_macos" (universal2: arm64 + x86_64)
  Source:   https://github.com/yt-dlp/yt-dlp/releases/latest
  Version:  2026.12.12 (at time of fetch; the script always takes the latest release)
  Verified: SHA-256 against the release's SHA2-256SUMS file
  License:  The Unlicense (public domain) - https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE
            (the PyInstaller bundles also include third-party Python components
            under their own licenses; see the yt-dlp repository)

mac/ffmpeg        FFmpeg 6.0 static, universal binary made with `lipo -create`
                  from ffmpeg-darwin-arm64 + ffmpeg-darwin-x64
  Source:   https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.0
            (assets ffmpeg-darwin-arm64.gz, ffmpeg-darwin-x64.gz)
  Upstream: ffmpeg-static repackages third-party static builds, as documented in
            that repository: John Van Sickle (Linux), evermeet.cx / Helmut K. C. Tessarek
            (macOS x64), and Gyan Doshi (Windows; not used here). The per-platform LICENSE/README
            assets of the b6.0 release list the exact build and its licenses.
  License:  GPL (these builds are configured with --enable-gpl, so GPLv3/GPLv2+ applies).
            FFmpeg source code: https://ffmpeg.org (https://ffmpeg.org/download.html)
            When distributing, the corresponding FFmpeg source must be made available.
