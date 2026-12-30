import Foundation
import CryptoKit
import Security

/// Kiosk configuration: one JSON document (Resources/Web/default-config.json is the schema and the
/// defaults). Saved keys win over defaults (shallow merge, same as the Android ConfigStore).
/// The admin PIN hash lives in the Keychain, never in the JSON.
final class ConfigStore {
    private let defaults: UserDefaults
    private let keychain: KeychainStore
    private let webDirectory: URL
    private let configKey = "kiosk.config"

    init(defaults: UserDefaults = .standard, keychain: KeychainStore = KeychainStore(service: "de.verein.kiosk"),
         webDirectory: URL = ConfigStore.bundledWebDirectory()) {
        self.defaults = defaults
        self.keychain = keychain
        self.webDirectory = webDirectory
    }

    static func bundledWebDirectory() -> URL {
        if let url = Bundle.main.url(forResource: "Web", withExtension: nil) { return url }
        return Bundle.main.bundleURL.appendingPathComponent("Web")
    }

    // MARK: Config JSON

    func defaultConfig() -> [String: Any] {
        let url = webDirectory.appendingPathComponent("default-config.json")
        guard let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
        return json
    }

    func load() -> [String: Any] {
        var merged = defaultConfig()
        if let saved = defaults.string(forKey: configKey), let data = saved.data(using: .utf8),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            for (k, v) in json { merged[k] = v }
        }
        return merged
    }

    func loadJSONString() -> String {
        (try? JSONSerialization.data(withJSONObject: load())).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }

    @discardableResult
    func save(json: String) -> Bool {
        guard let data = json.data(using: .utf8),
              (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] != nil else { return false }
        defaults.set(json, forKey: configKey)
        return true
    }

    func reset() {
        defaults.removeObject(forKey: configKey)
        defaults.removeObject(forKey: pinKey)
        keychain.delete("pinHash")
        pinGuard.reset()
    }

    var testMode: Bool { load()["testMode"] as? Bool ?? true }
    var affiliateKeyOverride: String { (load()["affiliateKey"] as? String ?? "").trimmingCharacters(in: .whitespaces) }

    // MARK: PIN
    // The hash goes to the Keychain; if the Keychain is unavailable (unsigned simulator builds on CI
    // return errSecMissingEntitlement) the hash is kept in UserDefaults instead — still never the PIN itself.

    private let pinKey = "kiosk.pinHash"

    private func storedPinHash() -> String? {
        keychain.read("pinHash") ?? defaults.string(forKey: pinKey)
    }

    private func pinMatches(_ pin: String) -> Bool {
        if let stored = storedPinHash() { return stored == hash(pin) }
        let fallback = defaultConfig()["pin"] as? String ?? "1234"
        return pin == fallback
    }

    /// Lock-out counters (see `PinGuard`) live in UserDefaults, so they survive an app restart.
    private final class GuardState: PinGuardState {
        private let defaults: UserDefaults
        init(_ defaults: UserDefaults) { self.defaults = defaults }
        var failures: Int {
            get { defaults.integer(forKey: "kiosk.pinFailures") }
            set { defaults.set(newValue, forKey: "kiosk.pinFailures") }
        }
        var lockedUntil: Int64 {
            get { Int64(defaults.integer(forKey: "kiosk.pinLockedUntil")) }
            set { defaults.set(Int(newValue), forKey: "kiosk.pinLockedUntil") }
        }
        var lastFailureAt: Int64 {
            get { Int64(defaults.integer(forKey: "kiosk.pinLastFailureAt")) }
            set { defaults.set(Int(newValue), forKey: "kiosk.pinLastFailureAt") }
        }
    }
    /// Wall clock in ms; replaced in tests.
    var clock: () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }
    private(set) lazy var pinGuard: PinGuard = PinGuard(state: GuardState(defaults), now: { [unowned self] in self.clock() })

    /// The only way a PIN is checked: counts wrong PINs and refuses every attempt while locked.
    func checkPin(_ pin: String) -> Bool {
        pinGuard.attempt { pinMatches(pin) }
    }

    /// For the PIN dialog: {"locked":true,"seconds":28,"failures":5}.
    func pinStatusJSON() -> String {
        let ms = pinGuard.remainingMs()
        return "{\"locked\":\(ms > 0),\"seconds\":\((ms + 999) / 1000),\"failures\":\(pinGuard.failures)}"
    }

    @discardableResult
    func setPin(_ pin: String) -> Bool {
        // ASCII digits only: the kiosk's PIN pad has no other keys (an Arabic-Indic digit could never be typed there)
        guard pin.count >= 4, pin.count <= 8, pin.unicodeScalars.allSatisfy({ $0.value >= 48 && $0.value <= 57 }) else { return false }
        let h = hash(pin)
        if keychain.write("pinHash", value: h) {
            defaults.removeObject(forKey: pinKey)
        } else {
            defaults.set(h, forKey: pinKey)
        }
        pinGuard.reset()
        return true
    }

    var hasCustomPin: Bool { storedPinHash() != nil }

    private func hash(_ pin: String) -> String {
        let digest = SHA256.hash(data: Data("kiosk:\(pin)".utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }
}

/// Minimal Keychain wrapper (generic password items, this app only, device-only, no iCloud).
final class KeychainStore {
    private let service: String
    init(service: String) { self.service = service }

    func read(_ account: String) -> String? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                    kSecAttrAccount as String: account, kSecReturnData as String: true,
                                    kSecMatchLimit as String: kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    func write(_ account: String, value: String) -> Bool {
        delete(account)
        let add: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                  kSecAttrAccount as String: account, kSecValueData as String: Data(value.utf8),
                                  kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }

    func delete(_ account: String) {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                    kSecAttrAccount as String: account]
        _ = SecItemDelete(query as CFDictionary)
    }
}

/// Where the SumUp affiliate key comes from, in priority order:
/// 1. the settings page ("Erweitert") → config.affiliateKey, 2. the build (Info.plist SumUpAffiliateKey,
/// injected from the SUMUP_AFFILIATE_KEY build setting / CI secret).
enum AffiliateKey {
    static func resolve(store: ConfigStore) -> String {
        let override = store.affiliateKeyOverride
        if !override.isEmpty { return override }
        let built = Bundle.main.object(forInfoDictionaryKey: "SumUpAffiliateKey") as? String ?? ""
        return built.trimmingCharacters(in: .whitespaces)
    }
}
