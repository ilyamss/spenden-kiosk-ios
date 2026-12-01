import XCTest
@testable import SpendenKiosk

/// The state machine is pure, so every path the kiosk can take is pinned down here.
/// Invariant under test: from any non-idle state, every event sequence ends in a *defined* terminal
/// state (succeeded / failed / idle) — the kiosk can never be stuck.
final class PaymentStateMachineTests: XCTestCase {

    private let req = PaymentRequest(amountCents: 2000, category: "zakat", title: "Test – Zakat", foreignTransactionID: "ftx-1")
    private let receipt = PaymentReceipt(transactionCode: "TX1", isTest: false)

    private func machine(_ events: [PaymentEvent]) -> (PaymentStateMachine, [PaymentEffect]) {
        var m = PaymentStateMachine(timeouts: PaymentTimeouts(confirming: 30, preparing: 20, checkout: 180))
        var effects: [PaymentEffect] = []
        for e in events { effects += m.handle(e) }
        return (m, effects)
    }

    // MARK: Happy path

    func testHappyPath() {
        let (m, effects) = machine([.amountChosen(req), .confirmed, .prepared, .checkoutFinished(.success(receipt))])
        XCTAssertEqual(m.state, .succeeded(req, receipt))
        XCTAssertTrue(effects.contains(.runPreflight(req)))
        XCTAssertTrue(effects.contains(.startCheckout(req)))
        XCTAssertTrue(effects.contains(.startTimer(seconds: 180)))
        XCTAssertEqual(effects.last, .report(.succeeded(req, receipt)))
    }

    func testConfirmingStartsConfirmTimer() {
        let (m, effects) = machine([.amountChosen(req)])
        XCTAssertEqual(m.state, .confirming(req))
        XCTAssertEqual(effects, [.startTimer(seconds: 30), .report(.confirming(req))])
    }

    // MARK: Every failure has a defined end screen

    func testPreflightFailuresEndInFailedState() {
        for failure in [PaymentFailure.notLoggedIn, .readerUnavailable, .noConnectivity, .sdkBusy] {
            let (m, effects) = machine([.amountChosen(req), .confirmed, .preflightFailed(failure)])
            XCTAssertEqual(m.state, .failed(req, failure), "\(failure)")
            XCTAssertTrue(effects.contains(.cancelTimer))
            XCTAssertEqual(effects.last, .report(.failed(req, failure)))
        }
    }

    func testCheckoutFailuresEndInFailedState() {
        for failure in [PaymentFailure.declined, .cancelled, .duplicateId, .notLoggedIn, .unknown(code: 50, message: "x")] {
            let (m, _) = machine([.amountChosen(req), .confirmed, .prepared, .checkoutFinished(.failure(failure))])
            XCTAssertEqual(m.state, .failed(req, failure), "\(failure)")
        }
    }

    func testTimeoutsAreMappedPerState() {
        XCTAssertEqual(machine([.amountChosen(req), .timeout]).0.state, .idle)
        XCTAssertEqual(machine([.amountChosen(req), .confirmed, .timeout]).0.state, .failed(req, .readerUnavailable))
        XCTAssertEqual(machine([.amountChosen(req), .confirmed, .prepared, .timeout]).0.state, .failed(req, .timeout))
    }

    func testCancelDuringConfirmReturnsToIdleWithoutPayment() {
        let (m, effects) = machine([.amountChosen(req), .cancelled])
        XCTAssertEqual(m.state, .idle)
        XCTAssertFalse(effects.contains(.runPreflight(req)))
        XCTAssertFalse(effects.contains(.startCheckout(req)))
    }

    func testAppRelaunchMidCheckoutEndsInSdkBusy() {
        let (m, _) = machine([.amountChosen(req), .confirmed, .prepared, .appResumed])
        XCTAssertEqual(m.state, .failed(req, .sdkBusy))
    }

    func testLateResultsAreIgnoredAfterTimeout() {
        // The timer fired first; a late SDK result must not flip the terminal state.
        let (m, _) = machine([.amountChosen(req), .confirmed, .prepared, .timeout, .checkoutFinished(.success(receipt))])
        XCTAssertEqual(m.state, .failed(req, .timeout))
    }

    func testDuplicateEventsAreNoOps() {
        var m = PaymentStateMachine()
        XCTAssertEqual(m.handle(.confirmed), [])
        XCTAssertEqual(m.handle(.prepared), [])
        XCTAssertEqual(m.handle(.checkoutFinished(.success(receipt))), [])
        XCTAssertEqual(m.state, .idle)
        m.handle(.amountChosen(req)); m.handle(.confirmed)
        XCTAssertEqual(m.handle(.confirmed), [], "confirmed twice is ignored")
        XCTAssertEqual(m.handle(.amountChosen(req)), [], "a second amount while preparing is ignored")
    }

    // MARK: Terminal states

    func testNextDonationCanStartFromTerminalStates() {
        var m = PaymentStateMachine()
        m.handle(.amountChosen(req)); m.handle(.confirmed); m.handle(.prepared); m.handle(.checkoutFinished(.success(receipt)))
        let effects = m.handle(.amountChosen(req))
        XCTAssertEqual(m.state, .confirming(req))
        XCTAssertEqual(effects, [.cancelTimer, .startTimer(seconds: 30), .report(.confirming(req))])

        var f = PaymentStateMachine()
        f.handle(.amountChosen(req)); f.handle(.confirmed); f.handle(.preflightFailed(.notLoggedIn))
        f.handle(.reset)
        XCTAssertEqual(f.state, .idle)
    }

    /// Exhaustive: from every reachable state, every event leads to a state that is either terminal
    /// or has a timer running — i.e. there is no state the kiosk can sit in forever.
    func testNoStateWithoutExit() {
        let allEvents: [PaymentEvent] = [.amountChosen(req), .confirmed, .cancelled, .prepared, .preflightFailed(.notLoggedIn),
                                         .checkoutFinished(.success(receipt)), .checkoutFinished(.failure(.declined)),
                                         .timeout, .reset, .appResumed]
        let seeds: [[PaymentEvent]] = [[], [.amountChosen(req)], [.amountChosen(req), .confirmed],
                                       [.amountChosen(req), .confirmed, .prepared]]
        for seed in seeds {
            for event in allEvents {
                var m = PaymentStateMachine()
                var timerRunning = false
                for e in seed + [event] {
                    for effect in m.handle(e) {
                        if case .startTimer = effect { timerRunning = true }
                        if effect == .cancelTimer { timerRunning = false }
                    }
                }
                XCTAssertTrue(m.state.isTerminal || timerRunning, "stuck after \(seed + [event]) in \(m.state)")
            }
        }
    }
}
