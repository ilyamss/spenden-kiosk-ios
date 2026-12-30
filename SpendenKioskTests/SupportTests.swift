import XCTest
@testable import SpendenKiosk

// MARK: - SumUp error → shared failure vocabulary

final class SumUpErrorMapperTests: XCTestCase {
    private func sdkError(_ code: Int) -> NSError { NSError(domain: SumUpErrorMapper.domain, code: code, userInfo: nil) }

    func testKnownCodes() {
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(21)), .notLoggedIn)
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(54)), .notLoggedIn)
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(51)), .sdkBusy)
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(53)), .duplicateId)
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(60)), .readerUnavailable)
    }

    func testOtherCodesAreUnknownWithCode() {
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(52)).reason, "unknown")
        XCTAssertEqual(SumUpErrorMapper.failure(for: sdkError(52)).code, 52)
    }

    func testNilErrorMeansDeclinedOrCancelledOnReader() {
        XCTAssertEqual(SumUpErrorMapper.failure(for: nil), .declined)
    }

    func testForeignDomainIsUnknown() {
        let e = NSError(domain: "NSURLErrorDomain", code: -1009, userInfo: nil)
        XCTAssertEqual(SumUpErrorMapper.failure(for: e).reason, "unknown")
    }

    func testReasonStringsMatchTheWebUIVocabulary() {
        let expected = ["notLoggedIn", "readerUnavailable", "noConnectivity", "timeout", "sdkBusy", "duplicateId", "declined", "cancelled", "unknown"]
        let all: [PaymentFailure] = [.notLoggedIn, .readerUnavailable, .noConnectivity, .timeout, .sdkBusy, .duplicateId, .declined, .cancelled, .unknown(code: 0, message: "")]
        XCTAssertEqual(all.map(\.reason), expected)
    }
}

// MARK: - ConfigStore

final class ConfigStoreTests: XCTestCase {
    private var defaults: UserDefaults!
    private var store: ConfigStore!

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: "ConfigStoreTests-\(UUID().uuidString)")
        store = ConfigStore(defaults: defaults, keychain: KeychainStore(service: "de.verein.kiosk.tests-\(UUID().uuidString)"))
    }

    func testDefaultsComeFromBundledJSON() {
        let cfg = store.load()
        XCTAssertEqual(cfg["testMode"] as? Bool, true)
        XCTAssertEqual((cfg["categories"] as? [[String: Any]])?.count, 8)
        XCTAssertEqual((cfg["amounts"] as? [Int]), [5, 10, 20, 50, 100, 200, 500])
        XCTAssertEqual(cfg["setupDone"] as? Bool, false, "first launch opens the wizard")
        XCTAssertEqual(cfg["amountColumns"] as? Int, 2)
        XCTAssertEqual(cfg["buttonShape"] as? String, "square")
    }

    func testSavedKeysWinOverDefaults() {
        XCTAssertTrue(store.save(json: #"{"testMode":false,"amounts":[1,2]}"#))
        let cfg = store.load()
        XCTAssertEqual(cfg["testMode"] as? Bool, false)
        XCTAssertEqual(cfg["amounts"] as? [Int], [1, 2])
        XCTAssertNotNil(cfg["categories"], "untouched keys keep their defaults")
        XCTAssertFalse(store.testMode)
    }

    func testInvalidJSONIsRejected() {
        XCTAssertFalse(store.save(json: "{not json"))
        XCTAssertFalse(store.save(json: "[1,2]"))
        XCTAssertEqual(store.load()["testMode"] as? Bool, true)
    }

    func testPinDefaultsTo1234ThenHashedCustomPin() {
        XCTAssertTrue(store.checkPin("1234"))
        XCTAssertFalse(store.checkPin("0000"))
        XCTAssertFalse(store.setPin("12"), "too short")
        XCTAssertFalse(store.setPin("12ab"), "digits only")
        XCTAssertTrue(store.setPin("998877"))
        XCTAssertTrue(store.hasCustomPin)
        XCTAssertTrue(store.checkPin("998877"))
        XCTAssertFalse(store.checkPin("1234"), "default PIN stops working once a custom one is set")
        store.reset()
        XCTAssertTrue(store.checkPin("1234"))
    }

    func testAffiliateKeyOverrideFromConfig() {
        store.save(json: #"{"affiliateKey":"  abc-123 "}"#)
        XCTAssertEqual(AffiliateKey.resolve(store: store), "abc-123")
    }
}

// MARK: - DonationLog

final class DonationLogTests: XCTestCase {
    private var log: DonationLog!

    override func setUp() {
        super.setUp()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("donations-\(UUID().uuidString).jsonl")
        log = DonationLog(fileURL: url)
    }

    func testAppendTotalsAndCSV() {
        let now = Int(Date().timeIntervalSince1970 * 1000)
        log.append(.init(ts: now, amountCents: 2000, category: "zakat", txCode: "TX1", test: false, foreignId: "f1"))
        log.append(.init(ts: now, amountCents: 500, category: "masjid", txCode: "TEST-1", test: true, foreignId: "f2"))
        log.append(.init(ts: now - 3 * 86_400_000, amountCents: 10_000, category: "masjid", txCode: "TX2", test: false, foreignId: "f3"))

        let t = log.totals()
        XCTAssertEqual(t.count, 2, "test donations are not counted")
        XCTAssertEqual(t.allCents, 12_000)
        XCTAssertEqual(t.todayCents, 2000)

        let csv = log.csv()
        let lines = csv.split(separator: "\n")
        XCTAssertEqual(lines.first, "datum;betrag_eur;kategorie;tx_code;foreign_id;test")
        XCTAssertEqual(lines.count, 4)
        XCTAssertTrue(lines[1].hasSuffix(";20,00;zakat;TX1;f1;nein"), String(lines[1]))
        XCTAssertTrue(lines[2].contains(";5,00;masjid;TEST-1;f2;ja"))

        let recent = log.recentJSON(limit: 2)
        XCTAssertTrue(recent.contains("TEST-1"))
        XCTAssertTrue(recent.contains("\"txCode\":\"TX2\""))
        XCTAssertFalse(recent.contains("\"txCode\":\"TX1\""), "newest first, limited to 2")
    }

    func testEmptyLog() {
        XCTAssertEqual(log.totals(), .init())
        XCTAssertEqual(log.recentJSON(limit: 10), "[]")
        XCTAssertEqual(log.csv().split(separator: "\n").count, 1)
    }
}

// MARK: - Scheme handler path safety

final class KioskSchemeHandlerTests: XCTestCase {
    func testResolvesOnlyInsideTheTwoDirectories() {
        let web = URL(fileURLWithPath: "/tmp/web")
        let files = URL(fileURLWithPath: "/tmp/files")
        let h = KioskSchemeHandler(webDirectory: web, filesDirectory: files)
        XCTAssertEqual(h.resolve(URL(string: "app://kiosk/assets/kiosk/index.html")!)?.path, "/tmp/web/index.html")
        XCTAssertEqual(h.resolve(URL(string: "app://kiosk/files/slide-1.jpg")!)?.path, "/tmp/files/slide-1.jpg")
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/assets/kiosk/../../etc/passwd")!))
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/../web/index.html")!))
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/other/x")!))
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/")!))
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/donations.jsonl")!), "of Documents only imported images are served")
    }

    func testMimeTypes() {
        XCTAssertEqual(KioskSchemeHandler.mimeType(for: "js"), "application/javascript; charset=utf-8")
        XCTAssertEqual(KioskSchemeHandler.mimeType(for: "JPG"), "image/jpeg")
        XCTAssertEqual(KioskSchemeHandler.mimeType(for: "bin"), "application/octet-stream")
    }
}

// MARK: - Bridge dispatch

@MainActor
final class KioskBridgeDispatchTests: XCTestCase {
    final class FakeHost: KioskHost {
        var calls: [String] = []
        var unlocked = true
        var setupDone = true
        func isAdminUnlocked() -> Bool { unlocked }
        func isSetupDone() -> Bool { setupDone }
        func pinStatus() -> String { "{\"locked\":false,\"seconds\":0,\"failures\":0}" }
        func getConfig() -> String { calls.append("getConfig"); return "{\"a\":1}" }
        func saveConfig(_ json: String) -> Bool { calls.append("saveConfig:\(json)"); return true }
        func checkPin(_ pin: String) -> Bool { pin == "1234" }
        func setPin(_ pin: String) -> Bool { calls.append("setPin:\(pin)"); return true }
        func hasCustomPin() -> Bool { false }
        func openSettings(pin: String) -> Bool { calls.append("openSettings:\(pin)"); return pin == "1234" }
        func openSetup() { calls.append("openSetup") }
        func exitSettings() { calls.append("exitSettings") }
        func pickImage(kind: String) { calls.append("pickImage:\(kind)") }
        func deleteFile(path: String) { calls.append("deleteFile:\(path)") }
        func startPayment(amountCents: Int, title: String, category: String) { calls.append("startPayment:\(amountCents):\(title):\(category)") }
        func prepareReader() { calls.append("prepareReader") }
        func sumupLogin() { calls.append("sumupLogin") }
        func sumupLogout() { calls.append("sumupLogout") }
        func sumupStatus() -> String { calls.append("sumupStatus"); return "{\"loggedIn\":false}" }
        func openReaderPage() { calls.append("openReaderPage") }
        func getDonations(limit: Int) -> String { calls.append("getDonations:\(limit)"); return "[]" }
        func donationTotals() -> String { calls.append("donationTotals"); return "{}" }
        func shareDonations() { calls.append("shareDonations") }
        func shareFile(name: String, base64: String, mime: String) { calls.append("shareFile:\(name):\(mime):\(base64.count)") }
        func appVersion() -> String { "1.0" }
        func platform() -> String { "ios" }
    }

    func testDispatchMirrorsTheAndroidBridge() throws {
        let host = FakeHost()
        XCTAssertEqual(try KioskBridge.dispatch(method: "getConfig", args: [], host: host) as? String, "{\"a\":1}")
        XCTAssertEqual(try KioskBridge.dispatch(method: "openSettings", args: ["1234"], host: host) as? Bool, true)
        XCTAssertEqual(try KioskBridge.dispatch(method: "openSettings", args: ["0000"], host: host) as? Bool, false)
        _ = try KioskBridge.dispatch(method: "startPayment", args: [2000.0, "AL HUDA – Zakat", "zakat"], host: host)
        _ = try KioskBridge.dispatch(method: "startPayment", args: [500, "x", "masjid"], host: host)
        _ = try KioskBridge.dispatch(method: "getDonations", args: [50], host: host)
        XCTAssertEqual(try KioskBridge.dispatch(method: "platform", args: [], host: host) as? String, "ios")
        _ = try KioskBridge.dispatch(method: "shareFile", args: ["spenden.xlsx", "QUJD", "application/pdf"], host: host)
        XCTAssertTrue(try KioskBridge.dispatch(method: "exitSettings", args: [], host: host) is NSNull)
        XCTAssertEqual(host.calls, ["getConfig", "openSettings:1234", "openSettings:0000",
                                    "startPayment:2000:AL HUDA – Zakat:zakat", "startPayment:500:x:masjid", "getDonations:50", "shareFile:spenden.xlsx:application/pdf:4", "exitSettings"])
        XCTAssertThrowsError(try KioskBridge.dispatch(method: "nope", args: [], host: host))
        XCTAssertThrowsError(try KioskBridge.dispatch(method: "startPayment", args: ["abc"], host: host))
    }

    func testCallbackScriptQuotesArguments() {
        let s = KioskBridge.callbackScript("Kiosk_onResult", ["payment", "{\"ok\":true,\"msg\":\"a \\\"q\\\" <b>\"}"])
        XCTAssertTrue(s.hasPrefix("window.Kiosk_onResult && window.Kiosk_onResult(\"payment\","))
        XCTAssertTrue(s.contains("\\\"ok\\\":true"))
        XCTAssertTrue(s.hasSuffix(");"))
    }
}
