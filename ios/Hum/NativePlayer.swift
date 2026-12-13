import AVFoundation
import MediaPlayer
import UIKit
import WebKit

/// Native audio engine. The web UI hands it the whole queue; it plays, auto-advances,
/// and drives the lock screen on its own — so music keeps going while the phone is
/// locked even if iOS suspends the web view's JavaScript.
@MainActor
final class NativePlayer: NSObject, WKScriptMessageHandlerWithReply {
    struct Item { let id: String; let kind: String; let title: String; let artist: String; let art: String }

    weak var webView: WKWebView?
    private let player = AVPlayer()
    private var items: [Item] = []
    private var index = 0
    private var repeatMode = "off"
    private var autoplay = true
    private var autoplayLoading = false
    private var timeObserver: Any?
    private var statusObservation: NSKeyValueObservation?
    private var artwork: MPMediaItemArtwork?
    private var artworkFor = ""
    private var lastEmit = Date.distantPast
    private var failStreak = 0

    private lazy var filesDir: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("imported", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var values = URLResourceValues(); values.isExcludedFromBackup = false
        return dir
    }()
    private var writing: [String: FileHandle] = [:]

    // playlist downloads: YouTube songs saved on the phone (play instantly, no Mac needed)
    private lazy var downloadsDir: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("downloads", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()
    private var dlWanted = Set<String>()
    private var dlQueue: [String] = []
    private var dlRunning = false
    private var dlFailed = Set<String>()

    // cable sync: the Mac (scripts/usb-sync.js) reads sync.json to see which songs are missing,
    // copies them into incoming/ over USB, then drops a done-*.json naming them. We move those
    // finished songs into downloads/, so a half-copied file is never played.
    private lazy var supportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    private lazy var incomingDir: URL = {
        let dir = supportDir.appendingPathComponent("incoming", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()
    private var incomingWatch: DispatchSourceFileSystemObject?

    override init() {
        super.init()
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
        player.automaticallyWaitsToMinimizeStalling = true
        setupRemote()
        timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.emitState() }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(itemEnded), name: .AVPlayerItemDidPlayToEndTime, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        player.addObserver(self, forKeyPath: "timeControlStatus", options: [.new], context: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(becameActive), name: UIApplication.didBecomeActiveNotification, object: nil)
        watchIncoming()
        takeIncoming()
    }

    @objc private func becameActive() { takeIncoming() }

    private func watchIncoming() {
        let fd = open(incomingDir.path, O_EVTONLY)
        guard fd >= 0 else { return }
        let src = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .write, queue: .main)
        src.setEventHandler { [weak self] in MainActor.assumeIsolated { self?.takeIncoming() } }
        src.setCancelHandler { close(fd) }
        src.resume()
        incomingWatch = src
    }

    /// Moves songs the Mac finished copying over the cable into downloads/.
    private func takeIncoming() {
        let fm = FileManager.default
        var moved = 0
        for marker in (try? fm.contentsOfDirectory(atPath: incomingDir.path)) ?? [] where marker.hasPrefix("done-") && marker.hasSuffix(".json") {
            let markerURL = incomingDir.appendingPathComponent(marker)
            guard let data = try? Data(contentsOf: markerURL),
                  let ids = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["ids"] as? [String] else { continue }
            for id in ids {
                let src = incomingDir.appendingPathComponent("\(id).m4a")
                guard fm.fileExists(atPath: src.path) else { continue }
                // before the page has told us what it wants (just launched), keep everything the Mac sent
                if dlWanted.isEmpty || dlWanted.contains(id) {
                    let dest = downloadFile(id)
                    try? fm.removeItem(at: dest)
                    if (try? fm.moveItem(at: src, to: dest)) != nil { moved += 1 }
                } else { try? fm.removeItem(at: src) }
            }
            try? fm.removeItem(at: markerURL)
        }
        guard moved > 0 else { return }
        let have = Set(downloadedIDs())
        dlQueue.removeAll { have.contains($0) }
        dlFailed.subtract(have)
        emitDownloads()
        emit("cable", ["count": moved])
    }

    /// What the Mac's cable sync reads: songs this phone wants and songs it already has.
    private func writeSyncManifest() {
        let m: [String: Any] = ["want": Array(dlWanted), "have": downloadedIDs(), "updated": Date().timeIntervalSince1970]
        if let d = try? JSONSerialization.data(withJSONObject: m) { try? d.write(to: supportDir.appendingPathComponent("sync.json"), options: .atomic) }
    }

    override nonisolated func observeValue(forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey: Any]?, context: UnsafeMutableRawPointer?) {
        Task { @MainActor in
            if self.player.timeControlStatus == .playing { self.failStreak = 0 }
            self.emitState(force: true); self.updateNowPlaying()
        }
    }

    // MARK: - JS bridge

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return (nil, "bad message") }
        switch cmd {
        case "queue":
            let raw = body["items"] as? [[String: Any]] ?? []
            items = raw.map { Item(id: $0["id"] as? String ?? "", kind: $0["kind"] as? String ?? "yt",
                                   title: $0["title"] as? String ?? "", artist: $0["artist"] as? String ?? "",
                                   art: $0["art"] as? String ?? "") }
            index = body["index"] as? Int ?? 0
            repeatMode = body["repeat"] as? String ?? "off"
            autoplay = body["autoplay"] as? Bool ?? true
            if body["restart"] as? Bool == true { start() } else { prefetchNext() }
        case "play": play()
        case "pause": player.pause()
        case "seek": seek(to: body["t"] as? Double ?? 0)
        case "fileBegin":
            guard let id = body["id"] as? String else { break }
            let ext = (body["ext"] as? String ?? "m4a").lowercased()
            existingFile(id).map { try? FileManager.default.removeItem(at: $0) }
            let url = filesDir.appendingPathComponent("\(id).\(ext)")
            FileManager.default.createFile(atPath: url.path, contents: nil)
            writing[id] = try? FileHandle(forWritingTo: url)
        case "fileChunk":
            guard let id = body["id"] as? String, let b64 = body["data"] as? String, let data = Data(base64Encoded: b64) else { return (nil, "bad chunk") }
            try? writing[id]?.write(contentsOf: data)
        case "fileEnd":
            guard let id = body["id"] as? String else { break }
            try? writing[id]?.close(); writing[id] = nil
        case "files":
            let names = (try? FileManager.default.contentsOfDirectory(atPath: filesDir.path)) ?? []
            return (names.map { ($0 as NSString).deletingPathExtension }, nil)
        case "fileDelete":
            if let id = body["id"] as? String { existingFile(id).map { try? FileManager.default.removeItem(at: $0) } }
        case "syncDownloads":
            let ids = body["ids"] as? [String] ?? []
            dlWanted = Set(ids)
            for id in downloadedIDs() where !dlWanted.contains(id) {
                try? FileManager.default.removeItem(at: downloadFile(id))
            }
            let have = Set(downloadedIDs())
            dlFailed = []
            dlQueue = ids.filter { !have.contains($0) }
            writeSyncManifest()
            runDownloads()
            return (["have": Array(have), "pending": dlQueue.count], nil)
        case "haptic":
            switch body["style"] as? String ?? "light" {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
        case "startMac":
            // the hum starter helper on the Mac (scripts/starter.js, port 5174) starts the server
            var comps = URLComponents(string: Settings.server)
            comps?.port = 5174; comps?.path = "/start"; comps?.query = nil
            guard let url = comps?.url else { return (nil, "bad server address") }
            var req = URLRequest(url: url); req.httpMethod = "POST"; req.timeoutInterval = 65
            do {
                let (data, _) = try await URLSession.shared.data(for: req)
                return ((try? JSONSerialization.jsonObject(with: data)) ?? ["ok": false], nil)
            } catch {
                return (["ok": false, "unreachable": true, "message": error.localizedDescription], nil)
            }
        case "current":
            // lets the page pick up what's playing after it reloads (e.g. after the screen process was ended)
            return (["items": items.map { ["id": $0.id, "kind": $0.kind, "title": $0.title, "artist": $0.artist, "art": $0.art] },
                     "index": index, "playing": player.timeControlStatus != .paused], nil)
        case "log":
            HumLog.write("page: \(body["msg"] as? String ?? "")")
        case "getServer":
            return (Settings.server, nil)
        case "setServer":
            if let s = body["url"] as? String, !s.isEmpty { Settings.server = s.hasPrefix("http") ? s : "http://\(s)" }
            return (Settings.server, nil)
        default:
            return (nil, "unknown command \(cmd)")
        }
        return (true, nil)
    }

    private func emit(_ type: String, _ data: [String: Any] = [:]) {
        guard let web = webView,
              let json = try? JSONSerialization.data(withJSONObject: ["type": type, "data": data]),
              let s = String(data: json, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__humNative && window.__humNative(\(s))", completionHandler: nil)
    }

    private func emitState(force: Bool = false) {
        if !force && Date().timeIntervalSince(lastEmit) < 0.45 { return }
        lastEmit = Date()
        let d = player.currentItem?.duration.seconds ?? .nan
        emit("state", ["playing": player.timeControlStatus != .paused,
                       "t": player.currentTime().seconds.isFinite ? player.currentTime().seconds : 0,
                       "d": d.isFinite ? d : 0,
                       "index": index])
    }

    // MARK: - playback

    private func downloadFile(_ id: String) -> URL { downloadsDir.appendingPathComponent("\(id).m4a") }
    private func downloadedIDs() -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: downloadsDir.path)) ?? [])
            .filter { $0.hasSuffix(".m4a") }.map { ($0 as NSString).deletingPathExtension }
    }

    private func emitDownloads() {
        writeSyncManifest()
        emit("downloads", ["have": downloadedIDs(), "pending": dlQueue.count, "failed": dlFailed.count])
    }

    /// Downloads queued songs one at a time from the Mac server.
    private func runDownloads() {
        guard !dlRunning, !dlQueue.isEmpty else { emitDownloads(); return }
        dlRunning = true
        let id = dlQueue.removeFirst()
        // already here (copied over the cable meanwhile)
        if FileManager.default.fileExists(atPath: downloadFile(id).path) { dlRunning = false; return runDownloads() }
        guard let url = URL(string: "\(Settings.server)/api/stream/\(id)") else { dlRunning = false; return runDownloads() }
        Task { @MainActor in
            var req = URLRequest(url: url); req.timeoutInterval = 120
            do {
                let (tmp, resp) = try await URLSession.shared.download(for: req)
                guard (resp as? HTTPURLResponse)?.statusCode ?? 0 < 300 else { throw URLError(.badServerResponse) }
                if self.dlWanted.contains(id) {
                    let dest = self.downloadFile(id)
                    try? FileManager.default.removeItem(at: dest)
                    try FileManager.default.moveItem(at: tmp, to: dest)
                }
            } catch {
                // retry once at the end of the queue, then give up until the next sync
                if !self.dlFailed.contains(id) { self.dlFailed.insert(id); self.dlQueue.append(id) }
            }
            self.dlRunning = false
            self.emitDownloads()
            self.runDownloads()
        }
    }

    private func existingFile(_ id: String) -> URL? {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: filesDir.path)) ?? []
        return names.first { ($0 as NSString).deletingPathExtension == id }.map { filesDir.appendingPathComponent($0) }
    }

    private func start() {
        guard items.indices.contains(index) else { player.pause(); return }
        let it = items[index]
        let url: URL?
        if it.kind == "file" { url = existingFile(it.id) }
        else if FileManager.default.fileExists(atPath: downloadFile(it.id).path) { url = downloadFile(it.id) }
        else { url = URL(string: "\(Settings.server)/api/stream/\(it.id)") }
        guard let url else {
            emit("error", ["message": "“\(it.title)” isn’t on this phone yet — skipping"])
            return advance(user: false)
        }
        try? AVAudioSession.sharedInstance().setActive(true)
        let item = AVPlayerItem(url: url)
        item.preferredForwardBufferDuration = 30
        statusObservation = item.observe(\.status) { [weak self] item, _ in
            guard item.status == .failed else { return }
            Task { @MainActor in
                guard let self, self.player.currentItem === item else { return }
                self.failStreak += 1
                if self.failStreak >= 3 {
                    self.failStreak = 0
                    self.player.pause()
                    self.emit("error", ["message": "Stopped — 3 songs in a row wouldn’t play. Is the Mac server running?"])
                    return
                }
                self.emit("error", ["message": "Couldn’t play “\(it.title)” — skipping"])
                try? await Task.sleep(nanoseconds: 1_200_000_000)
                if self.player.currentItem === item { self.advance(user: false) }
            }
        }
        player.replaceCurrentItem(with: item)
        player.play()
        emit("track", ["index": index])
        updateNowPlaying()
        loadArtwork(for: it)
        prefetchNext()
    }

    private func play() {
        if player.currentItem == nil { return start() }
        try? AVAudioSession.sharedInstance().setActive(true)
        player.play()
    }

    private func seek(to t: Double) {
        player.seek(to: CMTime(seconds: max(0, t), preferredTimescale: 600)) { [weak self] _ in
            Task { @MainActor in self?.updateNowPlaying(); self?.emitState(force: true) }
        }
    }

    @objc private func itemEnded(_ note: Notification) {
        guard (note.object as? AVPlayerItem) === player.currentItem else { return }
        if repeatMode == "one" { seek(to: 0); player.play(); return }
        advance(user: false)
    }

    private func advance(user: Bool) {
        guard !items.isEmpty else { return }
        if index < items.count - 1 { index += 1 }
        else if repeatMode == "all" { index = 0 }
        else if autoplay, items[index].kind == "yt" { return autoplayMore() }
        else if user { index = 0 }
        else { player.pause(); seek(to: 0); return }
        start()
    }

    /// Queue ran out: fetch songs similar to the last one and keep going (Spotify's Autoplay).
    private func autoplayMore() {
        guard !autoplayLoading, let seed = items.last, let url = URL(string: "\(Settings.server)/api/radio/\(seed.id)") else { return }
        autoplayLoading = true
        Task { @MainActor in
            defer { self.autoplayLoading = false }
            do {
                let (data, _) = try await URLSession.shared.data(from: url)
                let list = (try JSONSerialization.jsonObject(with: data) as? [[String: Any]]) ?? []
                let have = Set(self.items.map(\.id))
                let fresh = list.filter { !have.contains($0["id"] as? String ?? "") }.prefix(20)
                guard !fresh.isEmpty else { throw URLError(.zeroByteResource) }
                self.items += fresh.map { Item(id: $0["id"] as? String ?? "", kind: "yt", title: $0["title"] as? String ?? "",
                                                artist: $0["artist"] as? String ?? "", art: $0["thumb"] as? String ?? "") }
                self.emit("autoplay", ["items": Array(fresh)])
                self.index += 1
                self.start()
            } catch {
                self.player.pause(); self.seek(to: 0)
            }
        }
    }

    private func previous() {
        if player.currentTime().seconds > 3 || index == 0 { seek(to: 0); return }
        index -= 1
        start()
    }

    /// Ask the Mac to have the next 3 songs saved so they start instantly.
    private func prefetchNext() {
        guard !items.isEmpty else { return }
        for k in 1...3 {
            let j = index + k
            guard j < items.count || repeatMode == "all" else { break }
            let n = items[j % items.count]
            guard n.kind == "yt", !FileManager.default.fileExists(atPath: downloadFile(n.id).path),
                  let url = URL(string: "\(Settings.server)/api/prefetch/\(n.id)") else { continue }
            URLSession.shared.dataTask(with: url).resume()
        }
    }

    @objc private func interrupted(_ note: Notification) {
        guard let info = note.userInfo, let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              AVAudioSession.InterruptionType(rawValue: raw) == .ended else { return }
        let opts = AVAudioSession.InterruptionOptions(rawValue: info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
        if opts.contains(.shouldResume) { player.play() }
    }

    // MARK: - lock screen

    private func setupRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in self?.play(); return .success }
        c.pauseCommand.addTarget { [weak self] _ in self?.player.pause(); return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let self else { return .commandFailed }
            self.player.timeControlStatus == .paused ? self.play() : self.player.pause(); return .success
        }
        c.nextTrackCommand.addTarget { [weak self] _ in self?.advance(user: true); return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in self?.previous(); return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            self?.seek(to: e.positionTime); return .success
        }
        c.skipForwardCommand.isEnabled = false
        c.skipBackwardCommand.isEnabled = false
    }

    private func updateNowPlaying() {
        guard items.indices.contains(index) else { return }
        let it = items[index]
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: it.title,
            MPMediaItemPropertyArtist: it.artist,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: player.currentTime().seconds.isFinite ? player.currentTime().seconds : 0,
            MPNowPlayingInfoPropertyPlaybackRate: player.timeControlStatus == .playing ? 1.0 : 0.0,
        ]
        if let d = player.currentItem?.duration.seconds, d.isFinite { info[MPMediaItemPropertyPlaybackDuration] = d }
        if artworkFor == it.id, let artwork { info[MPMediaItemPropertyArtwork] = artwork }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func loadArtwork(for it: Item) {
        guard artworkFor != it.id else { return }
        artwork = nil; artworkFor = ""
        let fallback = { [weak self] in
            guard let self, let icon = UIImage(named: "AppIcon") ?? Bundle.main.url(forResource: "public/icon-512", withExtension: "png").flatMap({ UIImage(contentsOfFile: $0.path) }) else { return }
            self.artwork = MPMediaItemArtwork(boundsSize: icon.size) { _ in icon }
            self.artworkFor = it.id; self.updateNowPlaying()
        }
        guard !it.art.isEmpty, let url = URL(string: it.art) else { return fallback() }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data, let img = UIImage(data: data) else { return }
            let square = Self.squareCrop(img)
            Task { @MainActor [weak self] in
                guard let self, self.items.indices.contains(self.index), self.items[self.index].id == it.id else { return }
                self.artwork = MPMediaItemArtwork(boundsSize: square.size) { _ in square }
                self.artworkFor = it.id
                self.updateNowPlaying()
            }
        }.resume()
    }

    /// YouTube hqdefault thumbs are 4:3 with letterbox bars; take the centre square of the 16:9 picture.
    nonisolated private static func squareCrop(_ img: UIImage) -> UIImage {
        guard let cg = img.cgImage else { return img }
        let w = CGFloat(cg.width), h = CGFloat(cg.height)
        let contentH = abs(w / h - 4.0 / 3.0) < 0.01 ? w * 9 / 16 : h
        let side = min(w, contentH)
        let rect = CGRect(x: (w - side) / 2, y: (h - side) / 2, width: side, height: side).integral
        guard let c = cg.cropping(to: rect) else { return img }
        return UIImage(cgImage: c)
    }
}
