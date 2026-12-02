import XCTest
import WebKit
@testable import SpendenKiosk

/// Loads the real shared web UI (Resources/Web) in a WKWebView through the real scheme handler and the
/// real KioskBridge, with a fake host behind it. This proves the JS ↔ Swift contract end to end:
/// promises resolve, config renders, payments start, results map to the right screens, RTL works.
@MainActor
final class WebUIBridgeTests: XCTestCase {

    final class FakeHost: KioskHost {
        let store = ConfigStore(defaults: UserDefaults(suiteName: "WebUIBridgeTests-\(UUID().uuidString)")!,
                                keychain: KeychainStore(service: "de.verein.kiosk.webtests-\(UUID().uuidString)"))
        var payments: [(Int, String, String)] = []
        var opened: [String] = []
        func getConfig() -> String { store.loadJSONString() }
        func saveConfig(_ json: String) -> Bool { store.save(json: json) }
        func checkPin(_ pin: String) -> Bool { store.checkPin(pin) }
        func setPin(_ pin: String) -> Bool { store.setPin(pin) }
        func hasCustomPin() -> Bool { store.hasCustomPin }
        func openSettings(pin: String) -> Bool { opened.append(pin); return store.checkPin(pin) }
        func exitSettings() {}
        func pickImage(kind: String) {}
        func deleteFile(path: String) {}
        func startPayment(amountCents: Int, title: String, category: String) { payments.append((amountCents, title, category)) }
        func prepareReader() {}
        func sumupLogin() {}
        func sumupLogout() {}
        func sumupStatus() -> String { "{\"loggedIn\":false,\"affiliateKeySet\":true,\"platform\":\"ios\",\"guidedAccess\":false}" }
        func openReaderPage() {}
        func getDonations(limit: Int) -> String { "[]" }
        func donationTotals() -> String { "{\"todayCents\":0,\"allCents\":0,\"count\":0}" }
        func shareDonations() {}
        func appVersion() -> String { "1.0.0 (1)" }
        func platform() -> String { "ios" }
    }

    final class NavDelegate: NSObject, WKNavigationDelegate {
        var finished: (() -> Void)?
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finished?() }
    }

    private var host: FakeHost!
    private var bridge: KioskBridge!
    private var webView: WKWebView!
    private var nav: NavDelegate!

    override func setUp() async throws {
        try await super.setUp()
        host = FakeHost()
        bridge = KioskBridge(host: host)
        let config = WKWebViewConfiguration()
        let handler = KioskSchemeHandler(webDirectory: ConfigStore.bundledWebDirectory(),
                                         filesDirectory: FileManager.default.temporaryDirectory)
        config.setURLSchemeHandler(handler, forURLScheme: KioskSchemeHandler.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: KioskBridge.handlerName)
        config.userContentController.addUserScript(WKUserScript(
            source: "window.__KIOSK_TEST = { retryIdleMs: 60000, homeIdleMs: 60000, paymentTimeoutMs: 60000, successMs: 60000 };",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 1180, height: 820), configuration: config)
        nav = NavDelegate()
        webView.navigationDelegate = nav
    }

    private func load(_ url: URL) async throws {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            nav.finished = { c.resume() }
            webView.load(URLRequest(url: url))
        }
        nav.finished = nil
    }

    @discardableResult
    private func js(_ script: String) async throws -> Any? {
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Any?, Error>) in
            webView.evaluateJavaScript(script) { result, error in
                if let error { c.resume(throwing: error) } else { c.resume(returning: result) }
            }
        }
    }

    /// XCTAssert* take autoclosures, which cannot `await`; evaluate first, then assert.
    private func expect<T: Equatable>(_ script: String, _ expected: T, _ note: String = "",
                                      file: StaticString = #filePath, line: UInt = #line) async throws {
        let value = try await js(script) as? T
        XCTAssertEqual(value, expected, note.isEmpty ? script : note, file: file, line: line)
    }

    private func expectNot<T: Equatable>(_ script: String, _ unexpected: T,
                                         file: StaticString = #filePath, line: UInt = #line) async throws {
        let value = try await js(script) as? T
        XCTAssertNotEqual(value, unexpected, script, file: file, line: line)
    }

    private func waitUntil(_ condition: String, timeout: TimeInterval = 5, file: StaticString = #filePath, line: UInt = #line) async throws {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if (try await js("!!(\(condition))") as? Bool) == true { return }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTFail("timed out waiting for: \(condition)", file: file, line: line)
    }

    // MARK: Tests

    func testKioskRendersConfigThroughThePromiseBridge() async throws {
        try await load(KioskSchemeHandler.kioskURL)
        try await waitUntil("document.querySelectorAll('.amt').length === 6")
        try await expect("window.KioskNative && window.KioskNative.kind", "ios")
        try await expect("document.querySelectorAll('.cat').length", 4)
        try await expect("document.getElementById('t-sub').textContent", "Spende jetzt")
        try await expect("document.getElementById('test-banner').classList.contains('show')", true)
    }

    func testDonationFlowStartsPaymentAndMapsFailureToScreen() async throws {
        try await load(KioskSchemeHandler.kioskURL)
        try await waitUntil("document.querySelectorAll('.amt').length === 6")
        // choose category Zakat, amount 20 € → confirm warning
        try await js("document.querySelectorAll('.cat')[2].click()")
        try await js("document.querySelectorAll('.amt')[2].click()")
        try await expect("document.getElementById('confirm-modal').classList.contains('open')", true)
        try await expect("document.getElementById('confirm-amount').textContent", "20 €")
        try await js("document.getElementById('btn-confirm-yes').click()")
        try await waitUntil("document.getElementById('screen-sending').classList.contains('active')")
        // the bridge delivered the call to the native host
        let deadline = Date().addingTimeInterval(3)
        while host.payments.isEmpty && Date() < deadline { try await Task.sleep(nanoseconds: 50_000_000) }
        XCTAssertEqual(host.payments.count, 1)
        XCTAssertEqual(host.payments.first?.0, 2000)
        XCTAssertEqual(host.payments.first?.2, "zakat")
        XCTAssertTrue(host.payments.first?.1.contains("Zakat") == true)

        // native reports a failure → defined screen
        try await js(KioskBridge.callbackScript("Kiosk_onResult", ["payment", "{\"ok\":false,\"failure\":\"notLoggedIn\",\"resultCode\":21}"]))
        try await waitUntil("document.getElementById('screen-retry').classList.contains('active')")
        let title = try await js("document.getElementById('t-retry-title').textContent") as? String
        XCTAssertEqual(title, "Kiosk nicht eingerichtet")

        // retry from the failure screen → a second payment request
        try await js("document.getElementById('btn-retry-now').click()")
        let deadline2 = Date().addingTimeInterval(3)
        while host.payments.count < 2 && Date() < deadline2 { try await Task.sleep(nanoseconds: 50_000_000) }
        XCTAssertEqual(host.payments.count, 2)

        // success → thank-you screen
        try await js(KioskBridge.callbackScript("Kiosk_onResult", ["payment", "{\"ok\":true,\"txCode\":\"TX1\"}"]))
        try await waitUntil("document.getElementById('screen-success').classList.contains('active')")
    }

    func testEveryFailureReasonHasAScreen() async throws {
        try await load(KioskSchemeHandler.kioskURL)
        try await waitUntil("document.querySelectorAll('.amt').length === 6")
        let expectations: [(String, String)] = [
            ("notLoggedIn", "Kiosk nicht eingerichtet"), ("readerUnavailable", "Terminal nicht erreichbar"),
            ("noConnectivity", "Terminal nicht erreichbar"), ("timeout", "Terminal nicht erreichbar"),
            ("sdkBusy", "Terminal nicht erreichbar"), ("duplicateId", "Erneut versuchen"),
            ("declined", "Erneut versuchen"), ("cancelled", "Erneut versuchen"), ("unknown", "Erneut versuchen"),
        ]
        for (reason, expectedTitle) in expectations {
            try await js("document.querySelectorAll('.amt')[0].click(); document.getElementById('btn-confirm-yes').click();")
            try await waitUntil("document.getElementById('screen-sending').classList.contains('active')")
            try await js(KioskBridge.callbackScript("Kiosk_onResult", ["payment", "{\"ok\":false,\"failure\":\"\(reason)\"}"]))
            try await waitUntil("document.getElementById('screen-retry').classList.contains('active')")
            let title = try await js("document.getElementById('t-retry-title').textContent") as? String
            XCTAssertEqual(title, expectedTitle, reason)
            try await js("document.getElementById('btn-back-home').click()")
            try await waitUntil("document.getElementById('screen-home').classList.contains('active')")
        }
    }

    func testArabicIsRightToLeftAndBackToGerman() async throws {
        try await load(KioskSchemeHandler.kioskURL)
        try await waitUntil("document.querySelectorAll('.amt').length === 6")
        try await js("document.querySelector('.lang-item[data-lang=\"ar\"]').click()")
        try await expect("document.documentElement.dir", "rtl")
        try await expect("document.documentElement.lang", "ar")
        try await expect("document.getElementById('t-sub').textContent", "تبرع الآن")
        try await expect("document.getElementById('btn-custom').textContent", "مبلغ آخر")
        try await js("document.querySelector('.lang-item[data-lang=\"de\"]').click()")
        try await expect("document.documentElement.dir", "ltr")
    }

    func testPinGateCallsNativeOnlyWithTheEnteredPin() async throws {
        try await load(KioskSchemeHandler.kioskURL)
        try await waitUntil("document.querySelectorAll('.amt').length === 6")
        try await js("for (let i = 0; i < 5; i++) document.getElementById('logo').click();")
        try await expect("document.getElementById('pin-modal').classList.contains('open')", true)
        try await js("['1','1','1','1'].forEach(k => [...document.querySelectorAll('#pin-keypad .key')].find(b => b.textContent === k).click()); document.getElementById('btn-pin-ok').click();")
        try await waitUntil("document.getElementById('pin-error').textContent !== ''")
        XCTAssertEqual(host.opened, ["1111"])
        try await js("['1','2','3','4'].forEach(k => [...document.querySelectorAll('#pin-keypad .key')].find(b => b.textContent === k).click()); document.getElementById('btn-pin-ok').click();")
        try await waitUntil("!document.getElementById('pin-modal').classList.contains('open')")
        XCTAssertEqual(host.opened, ["1111", "1234"])
    }

    func testSettingsPageSavesThroughTheBridge() async throws {
        try await load(KioskSchemeHandler.settingsURL)
        try await waitUntil("document.getElementById('org-name').value !== ''")
        try await expect("getComputedStyle(document.querySelector('.android-only')).display", "none")
        try await expectNot("getComputedStyle(document.querySelector('.ios-only')).display", "none")
        try await js("document.getElementById('org-name').value = 'Test Moschee'; document.getElementById('btn-save').click();")
        try await waitUntil("document.getElementById('save-msg').textContent.includes('Gespeichert')")
        XCTAssertEqual((host.store.load()["org"] as? [String: Any])?["name"] as? String, "Test Moschee")
    }
}
