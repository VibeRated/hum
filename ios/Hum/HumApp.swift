import SwiftUI
import WebKit

@main
struct HumApp: App {
    var body: some Scene {
        WindowGroup {
            WebContainer()
                .ignoresSafeArea()
                .background(Color(red: 0.071, green: 0.063, blue: 0.051))
                .preferredColorScheme(.dark)
        }
    }
}

/// A small log file on the phone (Application Support/hum.log). The Mac can read it over the cable:
///   xcrun devicectl device copy from --domain-type appDataContainer --domain-identifier com.danielzusman.hum
///     --source "Library/Application Support/hum.log" …
enum HumLog {
    static let url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("hum.log")
    static func write(_ msg: String) {
        let line = "\(ISO8601DateFormatter().string(from: Date())) \(msg)\n"
        print("[hum]", msg)
        guard let data = line.data(using: .utf8) else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        // keep it small: start over past 256 KB
        if let size = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? Int, size > 256_000 { try? FileManager.default.removeItem(at: url) }
        if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(data); try? h.close() }
        else { try? data.write(to: url) }
    }
}

/// Where the Mac server lives. Changeable from Library → server in the app.
enum Settings {
    static let defaultServer = "http://Daniels-MacBook-Neo.local:5173"
    static var server: String {
        get { UserDefaults.standard.string(forKey: "server") ?? defaultServer }
        set { UserDefaults.standard.set(newValue.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/")), forKey: "server") }
    }
}

struct WebContainer: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(context.coordinator.scheme, forURLScheme: "hum")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()
        config.userContentController.addScriptMessageHandler(context.coordinator.player, contentWorld: .page, name: "hum")

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.071, green: 0.063, blue: 0.051, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = false
        web.uiDelegate = context.coordinator
        web.navigationDelegate = context.coordinator
        if #available(iOS 16.4, *) { web.isInspectable = true }
        context.coordinator.player.webView = web
        // developer option: launch with `-startHash "#/artist/…"` to open a specific page
        let startHash = UserDefaults.standard.string(forKey: "startHash") ?? ""
        web.load(URLRequest(url: URL(string: "hum://localhost/index.html\(startHash)")!))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKUIDelegate, WKNavigationDelegate {
        let scheme = SchemeHandler()
        let player = NativePlayer()
        private var lastURL: URL?

        override init() {
            super.init()
            HumLog.write("app launched")
            let nc = NotificationCenter.default
            nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in HumLog.write("app → background") }
            nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in HumLog.write("app → foreground") }
            nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in HumLog.write("memory warning") }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            lastURL = webView.url
            HumLog.write("page loaded \(webView.url?.fragment ?? "")")
        }

        // The screen is drawn by a separate WebKit process. If iOS or WebKit ends it, the view goes blank
        // (black, in hum's colors) and stays that way unless we load the page again.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            HumLog.write("SCREEN PROCESS ENDED — reloading (was at \(webView.url?.fragment ?? lastURL?.fragment ?? "?"))")
            if webView.url != nil { webView.reload() }
            else if let u = lastURL { webView.load(URLRequest(url: u)) }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            HumLog.write("page failed: \(error.localizedDescription)")
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            HumLog.write("page failed to start: \(error.localizedDescription)")
        }

        private var presenter: UIViewController? {
            UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.rootViewController
        }

        // window.open → Safari / YouTube app
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url { UIApplication.shared.open(url) }
            return nil
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            guard let p = presenter else { return completionHandler() }
            p.present(a, animated: true)
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
            guard let p = presenter else { return completionHandler(false) }
            p.present(a, animated: true)
        }
    }
}
