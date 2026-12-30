import XCTest
@testable import SpendenKiosk

// MARK: - PIN lock-out (same rules and tests as the Android app's SecurityTest.kt)

final class PinGuardTests: XCTestCase {
    private final class Mem: PinGuardState {
        var failures = 0
        var lockedUntil: Int64 = 0
        var lastFailureAt: Int64 = 0
    }

    private var clock: Int64 = 1_000_000_000_000
    private var mem: Mem!
    private var pinGuard: PinGuard!
    private var checks = 0

    override func setUp() {
        super.setUp()
        clock = 1_000_000_000_000; checks = 0
        mem = Mem()
        pinGuard = PinGuard(state: mem, now: { [unowned self] in self.clock })
    }

    private func tryPin(_ pin: String) -> Bool { pinGuard.attempt { checks += 1; return pin == "4711" } }

    func testFourWrongPinsOnlyCount() {
        for _ in 0..<4 { XCTAssertFalse(tryPin("0000")); XCTAssertFalse(pinGuard.isLocked) }
        XCTAssertEqual(pinGuard.failures, 4)
        XCTAssertTrue(tryPin("4711"))
        XCTAssertEqual(pinGuard.failures, 0)
    }

    func testFifthWrongPinLocksFor30Seconds() {
        for _ in 0..<5 { _ = tryPin("0000") }
        XCTAssertTrue(pinGuard.isLocked)
        XCTAssertEqual(pinGuard.remainingMs(), 30_000)
        clock += 29_999; XCTAssertTrue(pinGuard.isLocked)
        clock += 1; XCTAssertFalse(pinGuard.isLocked)
    }

    func testWhileLockedNoPinIsCheckedNotEvenTheRightOne() {
        for _ in 0..<5 { _ = tryPin("0000") }
        let before = checks
        XCTAssertFalse(tryPin("4711"))
        XCTAssertFalse(tryPin("0000"))
        XCTAssertEqual(checks, before, "no PIN comparison while locked")
        XCTAssertEqual(pinGuard.failures, 5, "locked attempts do not extend the lock")
        clock += 30_000
        XCTAssertTrue(tryPin("4711"))
        XCTAssertEqual(pinGuard.failures, 0)
    }

    func testLockDoublesAndIsCappedAt5Minutes() {
        for _ in 0..<4 { _ = tryPin("0000") }
        for seconds: Int64 in [30, 60, 120, 240, 300, 300, 300] {
            XCTAssertFalse(tryPin("0000"))
            XCTAssertEqual(pinGuard.remainingMs(), seconds * 1000)
            clock += seconds * 1000
        }
        XCTAssertEqual(PinGuard.lockFor(failures: 1_000_000), 300_000)
        XCTAssertEqual(PinGuard.lockFor(failures: 4), 0)
    }

    func testGuessingAllFourDigitPinsTakesMoreThanAMonth() {
        let day: Int64 = 24 * 3600 * 1000
        var waitOut: Int64 = 0
        for n in 1...10_000 { waitOut += PinGuard.lockFor(failures: n) }
        let forget = Int64(10_000 / PinGuard.freeAttempts) * PinGuard.forgetAfterMs
        XCTAssertGreaterThan(waitOut, 30 * day, "waiting out the locks")
        XCTAssertGreaterThan(forget, 30 * day, "waiting for the counter to reset")
    }

    func testCounterIsForgottenAfterHalfAnHourWithoutWrongPins() {
        for _ in 0..<4 { _ = tryPin("0000") }
        clock += PinGuard.forgetAfterMs + 1
        XCTAssertFalse(tryPin("0000"))
        XCTAssertEqual(pinGuard.failures, 1, "old failures forgotten, this one counts as the first")
        XCTAssertFalse(pinGuard.isLocked)
    }

    func testClockSetBackCannotLockForever() {
        for _ in 0..<5 { _ = tryPin("0000") }
        clock -= 365 * 24 * 3600 * 1000
        XCTAssertEqual(pinGuard.remainingMs(), PinGuard.maxLockMs)
        clock += PinGuard.maxLockMs
        XCTAssertFalse(pinGuard.isLocked)
        XCTAssertTrue(tryPin("4711"))
    }

    func testClockSetForwardEndsTheLockButKeepsCounting() {
        for _ in 0..<5 { _ = tryPin("0000") }
        clock += 60_000
        XCTAssertFalse(tryPin("0000"))
        XCTAssertEqual(pinGuard.remainingMs(), 60_000)
    }
}

// MARK: - The PIN in the real store: lock-out, persistence, digits

final class ConfigStorePinSecurityTests: XCTestCase {
    private var defaults: UserDefaults!
    private var suite = ""
    private var clock: Int64 = 1_700_000_000_000

    private func makeStore() -> ConfigStore {
        let s = ConfigStore(defaults: defaults, keychain: KeychainStore(service: "de.verein.kiosk.sec-\(suite)"))
        s.clock = { [unowned self] in self.clock }
        return s
    }

    override func setUp() {
        super.setUp()
        suite = "ConfigStorePinSecurityTests-\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
    }

    func testWrongPinsLockTheStoreAndTheStatusReportsSeconds() {
        let store = makeStore()
        XCTAssertEqual(store.pinStatusJSON(), #"{"locked":false,"seconds":0,"failures":0}"#)
        for _ in 0..<5 { XCTAssertFalse(store.checkPin("9999")) }
        XCTAssertEqual(store.pinStatusJSON(), #"{"locked":true,"seconds":30,"failures":5}"#)
        XCTAssertFalse(store.checkPin("1234"), "the right PIN is refused while locked")
        clock += 12_300
        XCTAssertEqual(store.pinStatusJSON(), #"{"locked":true,"seconds":18,"failures":5}"#)
        clock += 17_700
        XCTAssertTrue(store.checkPin("1234"))
        XCTAssertEqual(store.pinStatusJSON(), #"{"locked":false,"seconds":0,"failures":0}"#)
    }

    func testLockSurvivesAnAppRestart() {
        let first = makeStore()
        for _ in 0..<6 { _ = first.checkPin("0000") }
        clock += 30_000; _ = first.checkPin("0000")           // 6th counted wrong PIN → 60 s
        let afterRestart = makeStore()                          // same UserDefaults, new object
        XCTAssertFalse(afterRestart.checkPin("1234"), "restarting the app does not clear the lock")
        XCTAssertTrue(afterRestart.pinStatusJSON().contains("\"locked\":true"))
        clock += 60_000
        XCTAssertTrue(afterRestart.checkPin("1234"))
    }

    func testSettingANewPinClearsTheLockAndOnlyAsciiDigitsAreAccepted() {
        let store = makeStore()
        for _ in 0..<5 { _ = store.checkPin("0000") }
        XCTAssertTrue(store.setPin("246810"))
        XCTAssertTrue(store.checkPin("246810"))
        for bad in ["١٢٣٤", "12３4", "1234 ", "½234", "12a4", "123", "123456789", ""] { XCTAssertFalse(store.setPin(bad), bad) }
        XCTAssertTrue(store.checkPin("246810"), "a rejected PIN changes nothing")
    }
}

// MARK: - Files, amounts, bridge access

final class MediaFilesTests: XCTestCase {
    func testOnlyImportedImagesAreReachable() {
        for ok in ["logo-1766000000.png", "bg-1766000000.jpg", "slide-3f2a9c1e-7b1d-4c55-9a43-0d1f2e3a4b5c.jpg"] { XCTAssertTrue(MediaFiles.isMedia(ok), ok) }
        for bad in ["donations.jsonl", "../Library/Preferences/de.verein.kiosk.plist", "slide-../../x.jpg", "slide-a.jpg/../donations.jsonl",
                    "logo-1.png.exe", "slide-.jpg", "", "slide-a.JPG", "logo-a.svg", "bg-a.jpg\n", "x/logo-1.png", "%2e%2e/donations.jsonl", "slide-ä.jpg"] {
            XCTAssertFalse(MediaFiles.isMedia(bad), bad)
        }
    }

    func testSchemeHandlerServesOnlyImportedImagesFromDocuments() {
        let h = KioskSchemeHandler(webDirectory: URL(fileURLWithPath: "/tmp/web"), filesDirectory: URL(fileURLWithPath: "/tmp/files"))
        XCTAssertEqual(h.resolve(URL(string: "app://kiosk/files/logo-1766000000.png")!)?.path, "/tmp/files/logo-1766000000.png")
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/donations.jsonl")!), "the donation log is not served to the web UI")
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/slide-a.jpg/../donations.jsonl")!))
        XCTAssertNil(h.resolve(URL(string: "app://kiosk/files/%2e%2e/Library/Preferences/x.plist")!))
        XCTAssertNil(h.resolve(URL(string: "app://evil/assets/kiosk/index.html")!), "only the app's own host")
        XCTAssertNil(h.resolve(URL(string: "https://kiosk/assets/kiosk/index.html")!), "only the app's own scheme")
        XCTAssertNotNil(h.resolve(URL(string: "app://kiosk/assets/kiosk/index.html")!))
    }

    @MainActor
    func testDeleteRemovesOnlyImportedImages() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("media-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let log = dir.appendingPathComponent("donations.jsonl"), slide = dir.appendingPathComponent("slide-abc.jpg")
        try Data("x".utf8).write(to: log); try Data("x".utf8).write(to: slide)
        let importer = ImageImporter(filesDirectory: dir)
        importer.delete(name: "donations.jsonl")
        importer.delete(name: "/files/../donations.jsonl")
        importer.delete(name: "/files/slide-abc.jpg")
        XCTAssertTrue(FileManager.default.fileExists(atPath: log.path), "the donation log cannot be deleted through the bridge")
        XCTAssertFalse(FileManager.default.fileExists(atPath: slide.path))
    }
}

final class AmountsTests: XCTestCase {
    func testPaymentAmountMustBeInsideTheConfiguredRange() {
        XCTAssertTrue(Amounts.isAllowed(amountCents: 100, minEuro: 1, maxEuro: 1000))
        XCTAssertTrue(Amounts.isAllowed(amountCents: 100_000, minEuro: 1, maxEuro: 1000))
        for bad in [0, -500, 99, 100_001, Int.max, Int.min] { XCTAssertFalse(Amounts.isAllowed(amountCents: bad, minEuro: 1, maxEuro: 1000), "\(bad)") }
        XCTAssertFalse(Amounts.isAllowed(amountCents: 400, minEuro: 5, maxEuro: 500), "below the admin's minimum")
        XCTAssertTrue(Amounts.isAllowed(amountCents: 100, minEuro: 0, maxEuro: 500), "broken config (min 0) still means at least 1 €")
        XCTAssertFalse(Amounts.isAllowed(amountCents: 50, minEuro: 0, maxEuro: 500))
        XCTAssertFalse(Amounts.isAllowed(amountCents: 600, minEuro: 5, maxEuro: 2), "max below min: only the minimum is allowed")
    }
}

@MainActor
final class BridgeAccessTests: XCTestCase {
    private typealias Host = KioskBridgeDispatchTests.FakeHost

    /// The method list the web UI actually uses (bridge.js) – every one must be classified.
    private func webMethods() throws -> [String] {
        let js = try String(contentsOf: ConfigStore.bundledWebDirectory().appendingPathComponent("bridge.js"), encoding: .utf8)
        let start = try XCTUnwrap(js.range(of: "const METHODS = ["))
        let end = try XCTUnwrap(js.range(of: "];", range: start.upperBound..<js.endIndex))
        return js[start.upperBound..<end.lowerBound].split(separator: ",").map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " '\n\t")) }.filter { !$0.isEmpty }
    }

    func testEveryBridgeMethodIsEitherOpenOrAdminOnly() throws {
        let methods = try webMethods()
        XCTAssertGreaterThan(methods.count, 20)
        XCTAssertTrue(BridgeAccess.open.isDisjoint(with: BridgeAccess.admin))
        for m in methods {
            XCTAssertTrue(BridgeAccess.open.contains(m) != BridgeAccess.admin.contains(m), "\(m) must be in exactly one access list")
        }
        XCTAssertEqual(Set(methods), BridgeAccess.open.union(BridgeAccess.admin), "access lists and bridge.js are in sync")
    }

    func testAdminMethodsAreRefusedWhileTheKioskIsShown() throws {
        let host = Host(); host.unlocked = false
        let args: [String: [Any]] = ["saveConfig": ["{\"testMode\":false}"], "setPin": ["0000"], "pickImage": ["logo"], "deleteFile": ["/files/slide-a.jpg"],
                                     "getDonations": [10], "shareFile": ["a.pdf", "QUJD", "application/pdf"]]
        for method in BridgeAccess.admin.sorted() {
            XCTAssertThrowsError(try KioskBridge.dispatch(method: method, args: args[method] ?? [], host: host), method) { error in
                XCTAssertEqual(error as? KioskBridge.BridgeError, .locked(method))
            }
        }
        XCTAssertEqual(host.calls, [], "nothing reached the app")
        // the donor-facing calls still work
        XCTAssertNotNil(try KioskBridge.dispatch(method: "getConfig", args: [], host: host))
        _ = try KioskBridge.dispatch(method: "startPayment", args: [500, "x", "masjid"], host: host)
        XCTAssertEqual(try KioskBridge.dispatch(method: "openSettings", args: ["0000"], host: host) as? Bool, false)
        XCTAssertEqual(try KioskBridge.dispatch(method: "pinStatus", args: [], host: host) as? String, "{\"locked\":false,\"seconds\":0,\"failures\":0}")
    }

    func testAdminMethodsWorkOnceTheSettingsAreOpen() throws {
        let host = Host(); host.unlocked = true
        for method in BridgeAccess.admin.sorted() {
            XCTAssertNoThrow(try KioskBridge.dispatch(method: method, args: method == "getDonations" ? [10] : ["x", "QUJD", "application/pdf"], host: host), method)
        }
    }

    func testSetupWizardOpensFromTheKioskOnlyBeforeSetupIsDone() throws {
        let host = Host(); host.unlocked = false
        host.setupDone = false
        _ = try KioskBridge.dispatch(method: "openSetup", args: [], host: host)
        XCTAssertEqual(host.calls, ["openSetup"], "first launch")
        host.setupDone = true
        XCTAssertThrowsError(try KioskBridge.dispatch(method: "openSetup", args: [], host: host)) { XCTAssertEqual($0 as? KioskBridge.BridgeError, .locked("openSetup")) }
        host.unlocked = true
        _ = try KioskBridge.dispatch(method: "openSetup", args: [], host: host)
        XCTAssertEqual(host.calls, ["openSetup", "openSetup"], "from the settings (Einrichtung erneut starten)")
    }
}
