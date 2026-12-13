import Foundation
import WebKit
import UniformTypeIdentifiers

/// Serves the bundled web UI at hum://localhost/… and forwards /api/* to the Mac server.
/// A real (custom-scheme) origin keeps localStorage + IndexedDB working and persistent.
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    private var active = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        active.insert(ObjectIdentifier(task))
        guard let url = task.request.url else { return fail(task, URLError(.badURL)) }
        let path = url.path.isEmpty ? "/" : url.path

        if path.hasPrefix("/api/") {
            var comps = URLComponents(string: Settings.server + path)
            comps?.percentEncodedQuery = URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedQuery
            guard let target = comps?.url else { return fail(task, URLError(.badURL)) }
            var req = URLRequest(url: target)
            req.timeoutInterval = 60
            URLSession.shared.dataTask(with: req) { [weak self] data, resp, err in
                DispatchQueue.main.async {
                    guard let self, self.active.contains(ObjectIdentifier(task)) else { return }
                    if err != nil {
                        let msg = "Can't reach your Mac at \(Settings.server)."
                        let body = try? JSONSerialization.data(withJSONObject: ["error": msg, "offline": true])
                        self.respond(task, url: url, status: 502, type: "application/json", data: body ?? Data())
                        return
                    }
                    let http = resp as? HTTPURLResponse
                    self.respond(task, url: url, status: http?.statusCode ?? 200,
                                 type: http?.value(forHTTPHeaderField: "Content-Type") ?? "application/json",
                                 data: data ?? Data())
                }
            }.resume()
            return
        }

        guard let root = Bundle.main.url(forResource: "public", withExtension: nil) else { return fail(task, URLError(.fileDoesNotExist)) }
        var file = root.appendingPathComponent(path == "/" ? "index.html" : String(path.dropFirst()))
        if !file.standardizedFileURL.path.hasPrefix(root.standardizedFileURL.path) || !FileManager.default.fileExists(atPath: file.path) {
            file = root.appendingPathComponent("index.html")
        }
        guard let data = try? Data(contentsOf: file) else { return fail(task, URLError(.cannotOpenFile)) }
        respond(task, url: url, status: 200, type: mime(for: file), data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        active.remove(ObjectIdentifier(task))
    }

    private func respond(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        guard active.contains(ObjectIdentifier(task)) else { return }
        let headers = ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-cache"]
        let resp = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(resp)
        task.didReceive(data)
        task.didFinish()
        active.remove(ObjectIdentifier(task))
    }

    private func fail(_ task: WKURLSchemeTask, _ error: Error) {
        guard active.contains(ObjectIdentifier(task)) else { return }
        task.didFailWithError(error)
        active.remove(ObjectIdentifier(task))
    }

    private func mime(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "webmanifest", "json": return "application/json"
        default: return UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
