import UIKit
import WebKit

/// Hosts the shared web UI (Resources/Web) in a WKWebView and implements the native side of the
/// bridge. Payments go through `PaymentCoordinator`; the SumUp SDK presents its own screens on top
/// of this view controller.
@MainActor
final class KioskViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {

    let store: ConfigStore
    let donations: DonationLog
    let filesDirectory: URL
    let webDirectory: URL
    let isUITesting: Bool

    private(set) var webView: WKWebView!
    private(set) var coordinator: PaymentCoordinator!
    private let sumup = SumUpGateway()
    private let testGateway = TestModeGateway()
    private lazy var imageImporter = ImageImporter(filesDirectory: filesDirectory)
    private var bridge: KioskBridge!
    private(set) var settingsUnlocked = false

    init(store: ConfigStore, donations: DonationLog, filesDirectory: URL, webDirectory: URL, isUITesting: Bool) {
        self.store = store
        self.donations = donations
        self.filesDirectory = filesDirectory
        self.webDirectory = webDirectory
        self.isUITesting = isUITesting
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    // MARK: - Lifecycle

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.91, green: 0.925, blue: 0.914, alpha: 1)

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(KioskSchemeHandler(webDirectory: webDirectory, filesDirectory: filesDirectory),
                                   forURLScheme: KioskSchemeHandler.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        bridge = KioskBridge(host: self)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: KioskBridge.handlerName)
        if isUITesting {
            // Short timers so the UI tests can observe idle resets and the success screen quickly.
            let script = "window.__KIOSK_TEST = { retryIdleMs: 3000, homeIdleMs: 30000, paymentTimeoutMs: 15000, successMs: 2500 };"
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.accessibilityIdentifier = "kioskWebView"
        view.addSubview(webView)

        coordinator = PaymentCoordinator(gateway: testGateway,
                                         timeouts: isUITesting ? PaymentTimeouts(confirming: 30, preparing: 5, checkout: 15) : .standard)
        coordinator.host = self
        coordinator.skipHardwarePreflight = isUITesting
        coordinator.onStateChange = { [weak self] state in self?.report(state) }
        coordinator.onReceipt = { [weak self] request, receipt in
            self?.donations.append(.init(ts: Int(Date().timeIntervalSince1970 * 1000), amountCents: request.amountCents,
                                         category: request.category, txCode: receipt.transactionCode, test: receipt.isTest,
                                         foreignId: request.foreignTransactionID))
        }

        loadKiosk()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
    }

    // MARK: - Navigation between the two pages

    func loadKiosk() {
        settingsUnlocked = false
        webView.load(URLRequest(url: KioskSchemeHandler.kioskURL))
    }

    func loadSettings() {
        settingsUnlocked = true
        webView.load(URLRequest(url: KioskSchemeHandler.settingsURL))
    }

    /// First-launch wizard (setup.html), opened by the kiosk page while config.setupDone is false.
    func loadSetup() {
        settingsUnlocked = true
        webView.load(URLRequest(url: KioskSchemeHandler.setupURL))
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // Only our own origin may load; everything else (links in texts) is refused in kiosk mode.
        if let url = navigationAction.request.url, url.scheme == KioskSchemeHandler.scheme, url.host == KioskSchemeHandler.host {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, contextMenuConfigurationForElement elementInfo: WKContextMenuElementInfo,
                 completionHandler: @escaping (UIContextMenuConfiguration?) -> Void) {
        completionHandler(nil)
    }

    // MARK: - Native → web

    func callJS(_ function: String, _ args: String...) {
        let script = KioskBridge.callbackScript(function, args)
        webView.evaluateJavaScript(script) { _, _ in }
    }

    private func report(_ state: PaymentState) {
        switch state {
        case .succeeded(let req, let receipt):
            let payload: [String: Any] = ["ok": true, "resultCode": 1, "message": receipt.isTest ? "TEST" : "OK",
                                          "txCode": receipt.transactionCode, "amountCents": req.amountCents,
                                          "category": req.category, "foreignId": req.foreignTransactionID]
            callJS("Kiosk_onResult", "payment", Self.json(payload))
        case .failed(let req, let failure):
            let payload: [String: Any] = ["ok": false, "failure": failure.reason, "resultCode": failure.code,
                                          "message": failure.message, "amountCents": req.amountCents,
                                          "category": req.category, "foreignId": req.foreignTransactionID]
            callJS("Kiosk_onResult", "payment", Self.json(payload))
        case .idle, .confirming, .preparing, .checkout:
            break
        }
    }

    static func json(_ object: [String: Any]) -> String {
        (try? JSONSerialization.data(withJSONObject: object)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }

    // MARK: - Gateway selection

    /// Payments: the test gateway while test mode is on, otherwise the SumUp SDK.
    private func activeGateway() -> PaymentGateway {
        if store.testMode { return testGateway }
        return accountGateway()
    }

    /// Login, logout, reader page and status always talk to the real SumUp SDK (also during setup in test mode).
    private func accountGateway() -> SumUpGateway {
        _ = sumup.setupIfNeeded(affiliateKey: AffiliateKey.resolve(store: store))
        return sumup
    }
}

// MARK: - KioskHost (the bridge)

extension KioskViewController: KioskHost {
    func getConfig() -> String { store.loadJSONString() }
    func saveConfig(_ json: String) -> Bool { store.save(json: json) }
    func checkPin(_ pin: String) -> Bool { store.checkPin(pin) }
    func pinStatus() -> String { store.pinStatusJSON() }
    func isAdminUnlocked() -> Bool { settingsUnlocked }
    func isSetupDone() -> Bool { store.load()["setupDone"] as? Bool ?? false }
    func setPin(_ pin: String) -> Bool { store.setPin(pin) }
    func hasCustomPin() -> Bool { store.hasCustomPin }

    func openSettings(pin: String) -> Bool {
        guard store.checkPin(pin) else { return false }
        loadSettings()
        return true
    }

    func openSetup() { loadSetup() }
    func exitSettings() { loadKiosk() }

    func pickImage(kind: String) {
        let k: ImageImporter.Kind = ImageImporter.Kind(rawValue: kind) ?? .slide
        imageImporter.pick(k, from: self) { [weak self] path in
            self?.callJS("Kiosk_onImagePicked", k.rawValue, path ?? "")
        }
    }

    func deleteFile(path: String) { imageImporter.delete(name: path) }

    func startPayment(amountCents: Int, title: String, category: String) {
        // The page checks the range too; the app never starts a payment outside the range the admin configured.
        let cfg = store.load()
        guard Amounts.isAllowed(amountCents: amountCents, minEuro: cfg["minAmount"] as? Int ?? 1, maxEuro: cfg["maxAmount"] as? Int ?? 500) else {
            callJS("Kiosk_onResult", "payment", Self.json(["ok": false, "failure": "unknown", "resultCode": -2,
                                                           "message": "INVALID_AMOUNT", "amountCents": amountCents]))
            return
        }
        coordinator.gateway = activeGateway()
        if !store.testMode && !isUITesting { coordinator.startBluetoothMonitoring() }
        coordinator.startPayment(amountCents: amountCents, category: category, title: title)
    }

    func prepareReader() {
        guard !store.testMode else { return }
        coordinator.gateway = activeGateway()
        coordinator.prepareReaderEarly()
    }

    func sumupLogin() {
        let gateway = accountGateway()
        gateway.presentLogin(from: self) { [weak self] success, error in
            let payload: [String: Any] = ["ok": success, "message": error?.localizedDescription ?? (success ? "" : "cancelled")]
            self?.callJS("Kiosk_onResult", "login", Self.json(payload))
        }
    }

    func sumupLogout() {
        accountGateway().logout { [weak self] _, _ in self?.callJS("Kiosk_onResult", "logout", "{}") }
    }

    func sumupStatus() -> String {
        let gateway = accountGateway()
        var payload: [String: Any] = ["loggedIn": gateway.isLoggedIn, "platform": "ios", "testMode": store.testMode,
                                      "affiliateKeySet": !AffiliateKey.resolve(store: store).isEmpty,
                                      "guidedAccess": UIAccessibility.isGuidedAccessEnabled]
        if let code = gateway.merchantCode { payload["merchantCode"] = code }
        if let cur = gateway.currencyCode { payload["currency"] = cur }
        if let active = gateway.readerIsActive { payload["readerActive"] = active }
        return Self.json(payload)
    }

    func openReaderPage() {
        accountGateway().presentReaderSettings(from: self) { [weak self] success, error in
            let payload: [String: Any] = ["ok": success, "message": error?.localizedDescription ?? ""]
            self?.callJS("Kiosk_onResult", "reader", Self.json(payload))
        }
    }

    func getDonations(limit: Int) -> String { donations.recentJSON(limit: limit) }
    func donationTotals() -> String { donations.totalsJSON() }

    func shareDonations() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("spenden.csv")
        guard (try? donations.csv().data(using: .utf8)?.write(to: url, options: .atomic)) != nil else { return }
        let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        activity.popoverPresentationController?.sourceView = view
        activity.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(activity, animated: true)
    }

    /// Report bytes (xlsx / pdf) generated by the dashboard page → share sheet.
    func shareFile(name: String, base64: String, mime: String) {
        guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters) else { return }
        let safe = (name as NSString).lastPathComponent.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(safe.isEmpty ? "bericht.bin" : safe)
        guard (try? data.write(to: url, options: .atomic)) != nil else { return }
        let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        activity.popoverPresentationController?.sourceView = view
        activity.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(activity, animated: true)
    }

    func appVersion() -> String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
        return "\(v) (\(b))"
    }

    func platform() -> String { "ios" }
}
