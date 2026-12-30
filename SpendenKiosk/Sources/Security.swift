import Foundation

// Small, UI-free security rules (unit-tested in SecurityTests, mirrored in the Android app's Security.kt):
//  - which files the web UI may load or delete,
//  - the lock-out after repeated wrong admin PINs,
//  - the amount range a payment may have,
//  - which bridge methods need the settings to be open.

/// Images imported by the admin (logo-…, bg-…, slide-…). Nothing else in Documents is reachable from the web UI.
enum MediaFiles {
    static func isMedia(_ name: String) -> Bool {
        guard name.utf8.count <= 80 else { return false }
        for prefix in ["logo-", "bg-", "slide-"] where name.hasPrefix(prefix) {
            for ext in [".png", ".jpg"] where name.hasSuffix(ext) {
                let middle = name.dropFirst(prefix.count).dropLast(ext.count)
                let allowed = middle.unicodeScalars.allSatisfy { s in
                    (s.value >= 48 && s.value <= 57) || (s.value >= 65 && s.value <= 90) || (s.value >= 97 && s.value <= 122) || s == "-"
                }
                return !middle.isEmpty && middle.count <= 64 && allowed
            }
        }
        return false
    }
}

/// Where the lock-out counters are kept (UserDefaults in the app, memory in the tests).
protocol PinGuardState: AnyObject {
    var failures: Int { get set }
    var lockedUntil: Int64 { get set }     // wall-clock ms; 0 = not locked
    var lastFailureAt: Int64 { get set }   // wall-clock ms of the latest wrong PIN
}

/// Lock-out for the admin PIN: the first 5 wrong PINs only show an error; from then on every wrong PIN locks
/// PIN entry – 30 s, then doubling up to 5 min. While locked no PIN is checked at all, not even the right one.
/// A correct PIN, or 30 minutes without a wrong one, clears the counter. Trying all 10 000 four-digit PINs
/// therefore takes more than a month of non-stop attempts.
final class PinGuard {
    static let freeAttempts = 5
    static let baseLockMs: Int64 = 30_000
    static let maxLockMs: Int64 = 5 * 60_000
    static let forgetAfterMs: Int64 = 30 * 60_000

    private let state: PinGuardState
    private let now: () -> Int64

    init(state: PinGuardState, now: @escaping () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }) {
        self.state = state
        self.now = now
    }

    /// Lock duration after the given number of consecutive wrong PINs.
    static func lockFor(failures: Int) -> Int64 {
        guard failures >= freeAttempts else { return 0 }
        let doublings = min(failures - freeAttempts, 10)
        return min(baseLockMs << Int64(doublings), maxLockMs)
    }

    /// Milliseconds until a PIN may be tried again (0 = now).
    func remainingMs() -> Int64 {
        let until = state.lockedUntil
        guard until > 0 else { return 0 }
        let t = now()
        let left = until - t
        guard left > 0 else { return 0 }
        // The device clock was set back: never wait longer than the longest lock.
        if left > Self.maxLockMs { state.lockedUntil = t + Self.maxLockMs; return Self.maxLockMs }
        return left
    }

    var isLocked: Bool { remainingMs() > 0 }
    var failures: Int { state.failures }

    /// Runs `check` unless locked and records the outcome. True only for a correct PIN while unlocked.
    func attempt(_ check: () -> Bool) -> Bool {
        if isLocked { return false }
        let t = now()
        if state.failures > 0 && (t - state.lastFailureAt > Self.forgetAfterMs || t < state.lastFailureAt) { state.failures = 0 }
        if check() { reset(); return true }
        let f = state.failures + 1
        state.failures = f
        state.lastFailureAt = t
        let lock = Self.lockFor(failures: f)
        if lock > 0 { state.lockedUntil = t + lock }
        return false
    }

    func reset() {
        state.failures = 0
        state.lockedUntil = 0
        state.lastFailureAt = 0
    }
}

enum Amounts {
    /// A payment must lie inside the range configured by the admin (whole euros in the config, cents here).
    static func isAllowed(amountCents: Int, minEuro: Int, maxEuro: Int) -> Bool {
        let lo = min(max(minEuro, 1), 1_000_000)
        let hi = min(max(maxEuro, lo), 1_000_000)
        return amountCents >= lo * 100 && amountCents <= hi * 100
    }
}

/// Bridge methods of the kiosk page (shown to donors) versus the settings / setup wizard.
enum BridgeAccess {
    /// Callable at any time: read the config, pay, submit a PIN, leave the settings.
    static let open: Set<String> = ["getConfig", "checkPin", "pinStatus", "hasCustomPin", "openSettings", "openSetup", "exitSettings",
                                    "startPayment", "prepareReader", "appVersion", "platform"]
    /// Need the settings or the wizard to be open (PIN accepted natively): everything that changes or reveals something.
    static let admin: Set<String> = ["saveConfig", "setPin", "pickImage", "deleteFile", "sumupLogin", "sumupLogout", "sumupStatus",
                                     "openReaderPage", "getDonations", "donationTotals", "shareDonations", "shareFile"]
}
