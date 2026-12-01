import Foundation

// MARK: - Domain types

/// What the donor asked for. Amounts are integer cents to avoid floating point.
struct PaymentRequest: Equatable {
    let amountCents: Int
    let category: String
    let title: String
    let foreignTransactionID: String

    static func make(amountCents: Int, category: String, title: String) -> PaymentRequest {
        PaymentRequest(amountCents: amountCents, category: category, title: title,
                       foreignTransactionID: UUID().uuidString.lowercased())
    }
}

struct PaymentReceipt: Equatable {
    let transactionCode: String
    let isTest: Bool
}

/// Platform-independent failure reasons. The same strings are produced by the Android app and
/// consumed by the shared web UI (app.js → FAILURE_SCREEN). See docs/state-machine.md.
enum PaymentFailure: Error, Equatable {
    case notLoggedIn          // no merchant session / token expired / affiliate key rejected
    case readerUnavailable    // Bluetooth off, reader never paired, asleep and could not be woken
    case noConnectivity       // device offline before the checkout could start
    case timeout              // checkout did not finish inside the payment window
    case sdkBusy              // another checkout is still in progress (e.g. after a relaunch)
    case duplicateId          // foreign transaction id already used
    case declined             // SDK finished without success (declined / cancelled on the reader)
    case cancelled            // donor cancelled on the device
    case unknown(code: Int, message: String)

    var reason: String {
        switch self {
        case .notLoggedIn: return "notLoggedIn"
        case .readerUnavailable: return "readerUnavailable"
        case .noConnectivity: return "noConnectivity"
        case .timeout: return "timeout"
        case .sdkBusy: return "sdkBusy"
        case .duplicateId: return "duplicateId"
        case .declined: return "declined"
        case .cancelled: return "cancelled"
        case .unknown: return "unknown"
        }
    }

    var code: Int {
        switch self {
        case .unknown(let code, _): return code
        default: return -1
        }
    }

    var message: String {
        switch self {
        case .unknown(_, let message): return message
        default: return reason
        }
    }
}

// MARK: - States, events, effects

/// Every screen the donor can be on, as far as the payment is concerned.
/// `idle` is the only state without a timeout; every other state has a defined exit.
enum PaymentState: Equatable {
    case idle
    /// The donor tapped an amount; the web UI shows the confirm warning.
    case confirming(PaymentRequest)
    /// Pre-flight checks (session, connectivity, Bluetooth, wake reader) before the SDK UI appears.
    case preparing(PaymentRequest)
    /// The SDK checkout UI is up; the card reader shows the amount.
    case checkout(PaymentRequest)
    case succeeded(PaymentRequest, PaymentReceipt)
    case failed(PaymentRequest, PaymentFailure)

    var isTerminal: Bool {
        switch self {
        case .succeeded, .failed, .idle: return true
        default: return false
        }
    }

    var request: PaymentRequest? {
        switch self {
        case .idle: return nil
        case .confirming(let r), .preparing(let r), .checkout(let r), .succeeded(let r, _), .failed(let r, _): return r
        }
    }
}

enum PaymentEvent: Equatable {
    case amountChosen(PaymentRequest)
    case confirmed
    case cancelled
    case prepared
    case preflightFailed(PaymentFailure)
    case checkoutFinished(Result<PaymentReceipt, PaymentFailure>)
    case timeout
    case reset
    /// The app came back to the foreground (relaunch or SDK UI dismissed by the system).
    case appResumed
}

/// Side effects the coordinator must perform after a transition. The machine itself is pure.
enum PaymentEffect: Equatable {
    case startTimer(seconds: TimeInterval)
    case cancelTimer
    case runPreflight(PaymentRequest)
    case startCheckout(PaymentRequest)
    case report(PaymentState)
}

/// Timeouts per state. Kept here so tests and docs share one source of truth.
struct PaymentTimeouts: Equatable {
    var confirming: TimeInterval = 30
    var preparing: TimeInterval = 20
    var checkout: TimeInterval = 180

    static let standard = PaymentTimeouts()
}

// MARK: - Machine

/// Pure transition function. No timers, no SDK, no UI: `handle` returns the new state and the
/// effects to run. The coordinator owns the timers and the SDK.
struct PaymentStateMachine: Equatable {
    private(set) var state: PaymentState = .idle
    let timeouts: PaymentTimeouts

    init(timeouts: PaymentTimeouts = .standard) {
        self.timeouts = timeouts
    }

    @discardableResult
    mutating func handle(_ event: PaymentEvent) -> [PaymentEffect] {
        switch (state, event) {

        // ---- idle ----------------------------------------------------------------------------
        case (.idle, .amountChosen(let req)):
            state = .confirming(req)
            return [.startTimer(seconds: timeouts.confirming), .report(state)]

        case (.idle, _):
            return []

        // ---- confirming ----------------------------------------------------------------------
        case (.confirming(let req), .confirmed):
            state = .preparing(req)
            return [.startTimer(seconds: timeouts.preparing), .runPreflight(req), .report(state)]

        case (.confirming, .cancelled), (.confirming, .timeout), (.confirming, .reset):
            state = .idle
            return [.cancelTimer, .report(state)]

        case (.confirming, _):
            return []

        // ---- preparing -----------------------------------------------------------------------
        case (.preparing(let req), .prepared):
            state = .checkout(req)
            return [.startTimer(seconds: timeouts.checkout), .startCheckout(req), .report(state)]

        case (.preparing(let req), .preflightFailed(let failure)):
            state = .failed(req, failure)
            return [.cancelTimer, .report(state)]

        case (.preparing(let req), .timeout):
            state = .failed(req, .readerUnavailable)
            return [.cancelTimer, .report(state)]

        case (.preparing(let req), .cancelled), (.preparing(let req), .reset):
            state = .failed(req, .cancelled)
            return [.cancelTimer, .report(state)]

        case (.preparing, _):
            return []

        // ---- checkout ------------------------------------------------------------------------
        case (.checkout(let req), .checkoutFinished(.success(let receipt))):
            state = .succeeded(req, receipt)
            return [.cancelTimer, .report(state)]

        case (.checkout(let req), .checkoutFinished(.failure(let failure))):
            state = .failed(req, failure)
            return [.cancelTimer, .report(state)]

        case (.checkout(let req), .timeout):
            state = .failed(req, .timeout)
            return [.cancelTimer, .report(state)]

        case (.checkout(let req), .appResumed):
            // The SDK UI was dismissed by the system (relaunch, phone call). Treat as not completed;
            // the SDK keeps its own transaction state and the merchant history is the source of truth.
            state = .failed(req, .sdkBusy)
            return [.cancelTimer, .report(state)]

        case (.checkout(let req), .reset):
            state = .failed(req, .cancelled)
            return [.cancelTimer, .report(state)]

        case (.checkout, _):
            return []

        // ---- terminal states -----------------------------------------------------------------
        case (.succeeded, .reset), (.failed, .reset), (.succeeded, .amountChosen), (.failed, .amountChosen):
            // A new donation can start directly from a terminal state (retry button / next donor).
            state = .idle
            var effects: [PaymentEffect] = [.cancelTimer]
            if case .amountChosen(let req) = event {
                state = .confirming(req)
                effects.append(.startTimer(seconds: timeouts.confirming))
            }
            effects.append(.report(state))
            return effects

        case (.succeeded, _), (.failed, _):
            return []
        }
    }
}
