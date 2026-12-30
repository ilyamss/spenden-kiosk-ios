import Foundation
import WebKit

/// Serves the shared web UI under one origin, mirroring the Android WebViewAssetLoader layout so the
/// config JSON (logo/slide paths) is identical on both platforms:
///   app://kiosk/assets/kiosk/<file>  → bundle Resources/Web/<file>
///   app://kiosk/files/<name>         → Documents/<name>   (only images imported by the admin: logo-/bg-/slide-…,
///                                       never the donation log or anything else in Documents)
final class KioskSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "app"
    static let host = "kiosk"
    static let origin = "app://kiosk"
    static let kioskURL = URL(string: "\(origin)/assets/kiosk/index.html")!
    static let settingsURL = URL(string: "\(origin)/assets/kiosk/settings.html")!
    static let setupURL = URL(string: "\(origin)/assets/kiosk/setup.html")!

    private let webDirectory: URL
    private let filesDirectory: URL

    init(webDirectory: URL, filesDirectory: URL) {
        self.webDirectory = webDirectory
        self.filesDirectory = filesDirectory
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let fileURL = resolve(url),
              let data = try? Data(contentsOf: fileURL) else {
            task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
            return
        }
        let mime = Self.mimeType(for: fileURL.pathExtension)
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": mime, "Content-Length": "\(data.count)",
                                                      "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    /// Maps a request URL to a local file, refusing anything that escapes the two directories.
    func resolve(_ url: URL) -> URL? {
        guard url.scheme == Self.scheme, url.host == Self.host else { return nil }
        let path = url.path
        let base: URL
        let relative: String
        let isImport: Bool
        if path.hasPrefix("/assets/kiosk/") {
            base = webDirectory; relative = String(path.dropFirst("/assets/kiosk/".count)); isImport = false
        } else if path.hasPrefix("/files/") {
            base = filesDirectory; relative = String(path.dropFirst("/files/".count)); isImport = true
        } else {
            return nil
        }
        guard !relative.isEmpty, !relative.contains(".."), !relative.hasPrefix("/") else { return nil }
        if isImport && !MediaFiles.isMedia(relative) { return nil }
        let target = base.appendingPathComponent(relative).standardizedFileURL
        guard target.path.hasPrefix(base.standardizedFileURL.path) else { return nil }
        return target
    }

    static func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "svg": return "image/svg+xml"
        case "webp": return "image/webp"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}
