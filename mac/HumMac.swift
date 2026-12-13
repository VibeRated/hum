// hum for Mac: a small native window around hum's web app, served by the hum server on this Mac.
// Build it with ./scripts/build-mac-app.sh (no Xcode project needed). It:
//  - starts the hum server if it isn't running (through the helper on :5174, or start-bg.sh)
//  - keeps playing when you close the window (click the Dock icon to bring it back)
//  - handles alerts, file pickers and links like a normal Mac app
import AppKit
import WebKit

private let server = URL(string: "http://localhost:5173/")!
private let base = NSColor(red: 0.027, green: 0.024, blue: 0.039, alpha: 1) // matches the page's --base

@main
@MainActor
final class HumMac: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate {
    static func main() {
        let app = NSApplication.shared
        let delegate = HumMac()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }

    private var window: NSWindow!
    private var web: WKWebView!
    private var loaded = false

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.setValue(true, forKey: "developerExtrasEnabled") // right-click → Inspect Element
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = "humMac" // tells the page to use the desktop layout
        web = WKWebView(frame: .zero, configuration: config)
        web.setValue(false, forKey: "drawsBackground")
        web.uiDelegate = self
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "hum"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = base
        window.minSize = NSSize(width: 960, height: 620)
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        if !window.setFrameUsingName("hum-desktop") { window.center() }
        window.setFrameAutosaveName("hum-desktop")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        showStatus("Starting hum…")
        Task { await self.ensureServer() }
    }

    // MARK: - server

    private func serverUp() async -> Bool {
        var req = URLRequest(url: server.appendingPathComponent("api/config")); req.timeoutInterval = 2
        return ((try? await URLSession.shared.data(for: req))?.1 as? HTTPURLResponse)?.statusCode == 200
    }

    private func ensureServer() async {
        if await serverUp() { return load() }
        // ask the always-on helper to start it; if the helper isn't installed, run the script ourselves
        var req = URLRequest(url: URL(string: "http://localhost:5174/start")!); req.httpMethod = "POST"; req.timeoutInterval = 65
        if (try? await URLSession.shared.data(for: req)) == nil, let project = Bundle.main.object(forInfoDictionaryKey: "HumProject") as? String {
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/bin/zsh")
            p.arguments = [project + "/scripts/start-bg.sh"]
            try? p.run()
        }
        for _ in 0..<60 {
            if await serverUp() { return load() }
            try? await Task.sleep(for: .seconds(1))
        }
        showStatus("hum’s server didn’t start", detail: "Run ./start.sh in the hum folder, then press ⌘R.")
    }

    private func load() {
        loaded = true
        web.load(URLRequest(url: server))
    }

    private func showStatus(_ title: String, detail: String = "") {
        web.loadHTMLString("""
        <html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#07060a;color:#f3f1f8;font:600 17px -apple-system,sans-serif;text-align:center">
        <div><div style="width:34px;height:34px;margin:0 auto 18px;border-radius:50%;border:3px solid #2b2935;border-top-color:#a46cff;animation:s 1s linear infinite"></div>
        \(title)<div style="font-weight:400;font-size:14px;color:#aaa6ba;margin-top:8px">\(detail)</div></div>
        <style>@keyframes s{to{transform:rotate(360deg)}}</style></body></html>
        """, baseURL: nil)
    }

    @objc private func reload() {
        if loaded { web.reload() } else { Task { await ensureServer() } }
    }

    // MARK: - window: closing hides it, so the music keeps playing

    func windowShouldClose(_ sender: NSWindow) -> Bool { sender.orderOut(nil); return false }
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil); return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }

    // MARK: - web view

    // the page drawing process ended (rare): load it again instead of showing a blank window
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // links to other sites (YouTube, Spotify's developer page…) open in the browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, let host = url.host, url.scheme?.hasPrefix("http") == true else { return .allow }
        if ["localhost", "127.0.0.1"].contains(host) { return .allow }
        NSWorkspace.shared.open(url)
        return .cancel
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.runModal()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        return a.runModal() == .alertFirstButtonReturn
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        return panel.runModal() == .OK ? panel.urls : nil
    }

    // MARK: - menu (Edit is what makes ⌘C / ⌘V work in the search field)

    private func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let item = NSMenuItem(); let menu = NSMenu(title: title)
            items.forEach(menu.addItem); item.submenu = menu; main.addItem(item)
        }
        add("hum", [
            NSMenuItem(title: "Hide hum", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"),
            .separator(),
            NSMenuItem(title: "Quit hum", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"),
        ])
        add("Edit", [
            NSMenuItem(title: "Undo", action: Selector(("undo:")), keyEquivalent: "z"),
            NSMenuItem(title: "Redo", action: Selector(("redo:")), keyEquivalent: "Z"),
            .separator(),
            NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"),
            NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"),
            NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"),
            NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"),
        ])
        let reload = NSMenuItem(title: "Reload", action: #selector(reload), keyEquivalent: "r"); reload.target = self
        add("View", [reload])
        add("Window", [
            NSMenuItem(title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"),
            NSMenuItem(title: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"),
        ])
        NSApp.mainMenu = main
    }
}
