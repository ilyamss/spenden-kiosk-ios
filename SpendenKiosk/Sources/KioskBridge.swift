import Foundation
import WebKit

/// The native side of bridge.js. The web UI calls
/// `window.webkit.messageHandlers.kiosk.postMessage({ method, args })` and awaits the reply.
/// Method names and return types mirror the Android `KioskBridge` exactly (see bridge.js).
@MainActor
protocol KioskHost: AnyObject {
    func getConfig() -> String
    func saveConfig(_ json: String) -> Bool
    func checkPin(_ pin: String) -> Bool
    func pinStatus() -> String
    /// True only while the settings or the setup wizard are open (PIN accepted). Gates `BridgeAccess.admin`.
    func isAdminUnlocked() -> Bool
    func isSetupDone() -> Bool
    func setPin(_ pin: String) -> Bool
    func hasCustomPin() -> Bool
    func openSettings(pin: String) -> Bool
    func openSetup()
    func exitSettings()
    func pickImage(kind: String)
    func deleteFile(path: String)
    func startPayment(amountCents: Int, title: String, category: String)
    func prepareReader()
    func sumupLogin()
    func sumupLogout()
    func sumupStatus() -> String
    func openReaderPage()
    func getDonations(limit: Int) -> String
    func donationTotals() -> String
    func shareDonations()
    func shareFile(name: String, base64: String, mime: String)
    func appVersion() -> String
    func platform() -> String
}

final class KioskBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let handlerName = "kiosk"
    private weak var host: KioskHost?

    init(host: KioskHost) {
        self.host = host
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let method = body["method"] as? String else {
            replyHandler(nil, "bad message"); return
        }
        let args = body["args"] as? [Any] ?? []
        Task { @MainActor in
            guard let host = self.host else { replyHandler(nil, "no host"); return }
            do {
                let result = try Self.dispatch(method: method, args: args, host: host)
                replyHandler(result, nil)
            } catch {
                replyHandler(nil, "\(error)")
            }
        }
    }

    enum BridgeError: Error, Equatable { case unknownMethod(String), badArguments(String), locked(String) }

    /// Pure dispatch so it can be unit-tested with a fake host.
    @MainActor
    static func dispatch(method: String, args: [Any], host: KioskHost) throws -> Any? {
        func str(_ i: Int) -> String { (args.count > i ? args[i] as? String : nil) ?? "" }
        func int(_ i: Int) throws -> Int {
            guard args.count > i else { throw BridgeError.badArguments(method) }
            if let n = args[i] as? Int { return n }
            if let d = args[i] as? Double { return Int(d) }
            if let s = args[i] as? String, let n = Int(s) { return n }
            throw BridgeError.badArguments(method)
        }
        // The kiosk page (shown to donors) may only read the config, pay and submit a PIN. Everything that changes
        // or reveals something works only while the settings / wizard are open – see BridgeAccess.
        if BridgeAccess.admin.contains(method) && !host.isAdminUnlocked() { throw BridgeError.locked(method) }
        switch method {
        case "getConfig": return host.getConfig()
        case "saveConfig": return host.saveConfig(str(0))
        case "checkPin": return host.checkPin(str(0))
        case "pinStatus": return host.pinStatus()
        case "setPin": return host.setPin(str(0))
        case "hasCustomPin": return host.hasCustomPin()
        case "openSettings": return host.openSettings(pin: str(0))
        case "openSetup":
            // from the kiosk page only on first launch (setup not done yet); later only from the settings
            guard host.isAdminUnlocked() || !host.isSetupDone() else { throw BridgeError.locked(method) }
            host.openSetup(); return NSNull()
        case "exitSettings": host.exitSettings(); return NSNull()
        case "pickImage": host.pickImage(kind: str(0)); return NSNull()
        case "deleteFile": host.deleteFile(path: str(0)); return NSNull()
        case "startPayment": host.startPayment(amountCents: try int(0), title: String(str(1).prefix(80)), category: String(str(2).prefix(64))); return NSNull()
        case "prepareReader": host.prepareReader(); return NSNull()
        case "sumupLogin": host.sumupLogin(); return NSNull()
        case "sumupLogout": host.sumupLogout(); return NSNull()
        case "sumupStatus": return host.sumupStatus()
        case "openReaderPage": host.openReaderPage(); return NSNull()
        case "getDonations": return host.getDonations(limit: (try? int(0)) ?? 100)
        case "donationTotals": return host.donationTotals()
        case "shareDonations": host.shareDonations(); return NSNull()
        case "shareFile": host.shareFile(name: str(0), base64: str(1), mime: str(2)); return NSNull()
        case "appVersion": return host.appVersion()
        case "platform": return host.platform()
        default: throw BridgeError.unknownMethod(method)
        }
    }

    /// JavaScript snippet that calls a global callback with string arguments, safely quoted.
    static func callbackScript(_ function: String, _ args: [String]) -> String {
        let quoted = args.map { arg -> String in
            let data = (try? JSONSerialization.data(withJSONObject: [arg])) ?? Data("[\"\"]".utf8)
            let text = String(data: data, encoding: .utf8) ?? "[\"\"]"
            return String(text.dropFirst().dropLast())   // strip the array brackets → a JSON string literal
        }.joined(separator: ",")
        return "window.\(function) && window.\(function)(\(quoted));"
    }
}
