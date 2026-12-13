<div align="center">

<img src="docs/banner.svg" alt="hum — ad-free music for Mac and iPhone" width="100%">

<br>

<a href="https://github.com/VibeRated/hum/releases/latest"><img alt="macOS" src="https://img.shields.io/badge/macOS-Apple%20Silicon%20%2B%20Intel-a46cff?style=for-the-badge&logo=apple&logoColor=white&labelColor=16111f"></a>
<img alt="iOS" src="https://img.shields.io/badge/iOS-SwiftUI-a46cff?style=for-the-badge&logo=apple&logoColor=white&labelColor=16111f">
<img alt="ad-free" src="https://img.shields.io/badge/ads-none-f3f1f8?style=for-the-badge&labelColor=16111f">
<img alt="no npm dependencies" src="https://img.shields.io/badge/npm%20deps-0-f3f1f8?style=for-the-badge&logo=nodedotjs&logoColor=white&labelColor=16111f">

<h3>Search a song. Press play. That's it.</h3>

<p>
A small, quiet music player for your Mac and iPhone.<br>
No ads, no account, no subscription — just music, a library and a play button.
</p>

<a href="https://github.com/VibeRated/hum/releases/latest"><b>⬇ Download for Mac</b></a>
&nbsp;·&nbsp;
<a href="#run-from-source">Run from source</a>
&nbsp;·&nbsp;
<a href="#iphone-app">iPhone app</a>
&nbsp;·&nbsp;
<a href="#how-it-works">How it works</a>

</div>

---

## ✦ What it does

|   |   |
|---|---|
| 🔎 **Search everything** | Searches YouTube Music, official studio versions first, and streams just the audio. |
| 💜 **Your library** | Liked songs, playlists, recently played, downloaded albums — and search across all of it. |
| 🎛 **A real player** | Queue, play next, shuffle, repeat one / all, the next songs load ahead of time. |
| 📥 **Import playlists** | Bring in a Spotify or YouTube playlist from a link; hum finds every song. |
| ✨ **Recommendations** | Suggestions based on what you actually listen to. |
| 📱 **iPhone app** | Native audio, lock-screen and Control Center controls, offline downloads. |
| 🔌 **Cable sync** | Plug the iPhone into your computer and your downloads copy over USB — no Wi-Fi or data needed. |
| 🖥 **Desktop app** | One Mac app that bundles everything it needs. Nothing else to install. |

## ⬇ Download

Grab the latest release from **[github.com/VibeRated/hum/releases/latest](https://github.com/VibeRated/hum/releases/latest)**:

| Platform | File | Notes |
|---|---|---|
| **macOS** | `hum-1.0-mac.dmg` | Universal — Apple Silicon and Intel |

Open the `.dmg` and drag **hum** into Applications. The app bundles its own server, `yt-dlp` and `ffmpeg`, so it runs with nothing else installed. Your library lives in the system's app-data folder (`~/Library/Application Support/hum`).

> [!NOTE]
> **First launch.** hum isn't signed with an Apple developer certificate, so macOS will refuse to open it with a double-click the first time.
> Double-click hum once (macOS says it can't verify it — click **Done**), then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. On older macOS versions, **right-click hum → Open → Open** also works.
> You only need to do this once.

## Run from source

You need **Node 20+**, **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** and **[ffmpeg](https://ffmpeg.org)**. There are no npm dependencies.

```bash
git clone https://github.com/VibeRated/hum.git
cd hum
./start.sh          # or: node server.js
```

Then open **http://localhost:5173**. `start.sh` installs `yt-dlp` into a local `.venv/` on first run and updates it on every start — YouTube changes often, and old versions stop working. It also prints an address for your phone on the same Wi-Fi.

Optional settings go in `.env` (copy `.env.example`): `PORT`, `AUDIO_CODEC` (`opus` by default, or `aac`), Spotify keys.

## Build the desktop app

The Mac app lives in `desktop/`: an Electron window around hum's web app that runs the server inside the app. `npm run dist` downloads and checks yt-dlp and ffmpeg (`scripts/fetch-desktop-bins.sh`), makes the icon and builds the `.dmg` into `desktop/dist/`.

```bash
cd desktop
npm install
npm start           # run it from source
npm run dist        # → desktop/dist/hum-<version>-mac.dmg (universal)
```

## iPhone app

The iPhone app (`ios/`) is SwiftUI around a web view, with **native audio playback**, lock-screen controls and offline downloads. It streams from hum running on your computer.

1. Open `ios/Hum.xcodeproj` in Xcode.
2. Under **Signing & Capabilities**, pick **your own team** and change the **bundle identifier** to something unique (e.g. `com.yourname.hum`).
3. Plug in your iPhone, select it and press **Run**.
4. In hum, go to **Library → Streaming from** and enter the address your computer printed.

> [!TIP]
> With a free Apple ID, apps you install yourself expire after **7 days** — just run it from Xcode again to re-sign. A paid developer account lasts a year.

## How it works

```mermaid
flowchart LR
    subgraph clients[" "]
        UI["Web UI<br/><sub>public/</sub>"]
        IOS["iPhone app<br/><sub>SwiftUI + WKWebView<br/>native audio</sub>"]
    end
    subgraph host["Your computer"]
        S["server.js<br/><sub>Node, no deps</sub>"]
        YTM["ytmusic.js<br/><sub>search</sub>"]
        Y["yt-dlp"]
        F["ffmpeg"]
        C[("audio cache")]
    end
    D["Desktop app<br/><sub>Electron wrapper</sub>"] -. bundles .-> host
    UI -- "search / stream :5173" --> S
    IOS -- "Wi-Fi / Tailscale" --> S
    IOS <-. "USB cable sync" .-> host
    S --> YTM --> YT(("YouTube<br/>Music"))
    S --> Y --> YT
    Y --> F --> C --> S
```

The server asks YouTube Music for matches, lets `yt-dlp` find the audio stream, repackages it with `ffmpeg` (Opus in MP4, so iPhones play it natively) and serves it from a local cache. The next few songs in the queue are fetched ahead of time to hide YouTube's startup delay. Your library (likes, playlists) is stored on each device.

## Project layout

```text
hum/
├── server.js          # HTTP server: search, audio proxy, cache, static files
├── ytmusic.js         # YouTube Music search client
├── start.sh           # installs/updates yt-dlp, starts the server
├── public/            # web UI (HTML, CSS, JS, service worker)
├── ios/               # iPhone app — Hum.xcodeproj, SwiftUI + native audio
├── desktop/           # Electron desktop app (bundles server, yt-dlp, ffmpeg)
├── mac/               # native macOS wrapper + icon
├── scripts/           # Mac setup, start helper, USB sync, app build
└── docs/              # README assets
```

<details>
<summary><b>More: cable sync, the Start-Mac button, Spotify search, Tailscale</b></summary>

<br>

**Download over a cable.** Plug the iPhone into the Mac with a USB cable and unlock it. Every song hum is set to download is copied straight into the app, usually within a minute. hum keeps a wish-list (`sync.json`); the Mac copies missing songs into an `incoming` folder and drops a "done" marker, so a half-copied song is never played. It runs automatically once the helper is installed (see below), or by hand with `./scripts/usb-sync.sh`. Needs: iPhone unlocked and trusting the Mac, hum installed from that Mac with Xcode, and Xcode's command-line tools.

**Start the Mac from your iPhone.** `./scripts/setup-mac.sh` installs everything hum needs via Homebrew (Node, uv, ffmpeg, yt-dlp) plus a tiny LaunchAgent helper (`scripts/starter.js`, port 5174). When hum can't reach your Mac, an orange **Start Mac server** button appears; the helper runs `scripts/start-bg.sh`, which starts hum in the background and keeps the Mac awake while it runs. The helper can only start hum, nothing else. The Mac must be on, awake and logged in. Remove it with `./scripts/install-starter.sh --remove`.

**Search Spotify playlists.** Type a playlist name in Search and matching public Spotify playlists show up above the songs; **Import & play** turns one into a hum playlist. This needs a free key: create an app at developer.spotify.com/dashboard (Redirect URI `http://127.0.0.1:5173/`, **Web API** ticked), then paste the Client ID and secret into **Library → Spotify playlist search** on the computer running hum. Keys are saved to `.env` and can only be set from that computer. Pasting a playlist link works without any key. Spotify's own editorial playlists are limited to their first 100 songs.

**Listen away from home.** Your phone has to reach your computer. [Tailscale](https://tailscale.com) (free) is the easiest way: install it on both, run `tailscale serve 5173`, and use the private `https://…ts.net` address. HTTPS also enables offline mode in the browser version.

**Speed.** A song you've never played takes ~5–8 s to start — YouTube makes new stream links wait. hum hides this by loading the next 3 queued songs and the top search results ahead of time.

</details>

## Disclaimer

hum is a personal project, made **for personal use**. It streams audio from YouTube using [yt-dlp](https://github.com/yt-dlp/yt-dlp), which may be against [YouTube's Terms of Service](https://www.youtube.com/t/terms). This project does not host, store or distribute any content — everything is fetched by your own computer, for you. Please don't run it as a service for other people.

**Respect artists.** If you love someone's music, support them: buy the album, go to the show, get the merch.

<div align="center">
<br>
<sub>made with 💜 and a lot of headphones</sub>
</div>
