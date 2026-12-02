import Foundation
import UIKit
import SumUpSDK

// MARK: - Gateway protocol

/// Everything the coordinator needs from a payment provider. The SumUp SDK sits behind this so the
/// state machine and the bridge can be tested with `TestModeGateway` / mocks.
@MainActor
protocol PaymentGateway: AnyObject {
    var isLoggedIn: Bool { get }
    var merchantCode: String? { get }
    var currencyCode: String? { get }
    var readerIsActive: Bool? { get }
    var checkoutInProgress: Bool { get }

    /// Wake the reader / warm up the session. Completion receives `true` when a reader is ready.
    func prepare(completion: @escaping (Bool, Error?) -> Void)
    /// Present the provider's checkout UI from `host` and report the outcome.
    func checkout(_ request: PaymentRequest, from host: UIViewController,
                  completion: @escaping (Result<PaymentReceipt, PaymentFailure>) -> Void)
    func presentLogin(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void)
    func logout(completion: @escaping (Bool, Error?) -> Void)
    func presentReaderSettings(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void)
}

// MARK: - SumUp error mapping

enum SumUpErrorMapper {
    /// The SDK's NSError domain, re-exported so tests don't need to import the SDK.
    static let domain: String = SumUpSDKErrorDomain

    /// Maps an SDK `NSError` (domain `SumUpSDKErrorDomain`) to the shared failure vocabulary.
    /// Codes come from SMPSumUpSDK.h (SDK 7.3.0).
    static func failure(for error: Error?) -> PaymentFailure {
        guard let error else { return .declined }
        let ns = error as NSError
        guard ns.domain == domain else {
            return .unknown(code: ns.code, message: "\(ns.domain): \(ns.localizedDescription)")
        }
        switch ns.code {
        case 21, 54:            // AccountNotLoggedIn, InvalidAccessToken
            return .notLoggedIn
        case 51:                // CheckoutInProgress
            return .sdkBusy
        case 53:                // DuplicateForeignID
            return .duplicateId
        case 60:                // PrepareCheckoutReaderWakeFailed (incl. never paired)
            return .readerUnavailable
        case 1, 20, 22, 50, 52, 55, 56, 57, 0:
            return .unknown(code: ns.code, message: ns.localizedDescription)
        default:
            return .unknown(code: ns.code, message: ns.localizedDescription)
        }
    }
}

// MARK: - Live SumUp gateway

@MainActor
final class SumUpGateway: PaymentGateway {
    private var didSetup = false

    init() {}

    /// Idempotent. Setting up twice logs a warning in the SDK, so we guard it here.
    func setupIfNeeded(affiliateKey: String) -> Bool {
        guard !didSetup, !affiliateKey.isEmpty else { return didSetup }
        didSetup = SumUpSDK.setup(affiliateKey: affiliateKey)
        return didSetup
    }

    var isLoggedIn: Bool { didSetup && SumUpSDK.isLoggedIn }
    var merchantCode: String? { SumUpSDK.currentMerchant?.merchantCode }
    var currencyCode: String? { SumUpSDK.currentMerchant?.currencyCode }
    var readerIsActive: Bool? { SumUpSDK.lastReaderStatus?.isActive }
    var checkoutInProgress: Bool { didSetup && SumUpSDK.checkoutInProgress }

    func prepare(completion: @escaping (Bool, Error?) -> Void) {
        guard didSetup else { completion(false, nil); return }
        SumUpSDK.prepare(forCheckout: { success, error in
            DispatchQueue.main.async { completion(success, error) }
        })
    }

    func checkout(_ request: PaymentRequest, from host: UIViewController,
                  completion: @escaping (Result<PaymentReceipt, PaymentFailure>) -> Void) {
        guard didSetup else { completion(.failure(.notLoggedIn)); return }
        guard let currency = SumUpSDK.currentMerchant?.currencyCode, !currency.isEmpty else {
            completion(.failure(.notLoggedIn)); return
        }
        let total = NSDecimalNumber(mantissa: UInt64(request.amountCents), exponent: -2, isNegative: false)
        let sdkRequest = CheckoutRequest(total: total, title: request.title, currencyCode: currency)
        sdkRequest.foreignTransactionID = request.foreignTransactionID
        // The kiosk shows its own "Baraka Allahu Feek" / retry screens.
        sdkRequest.skipScreenOptions = [.success, .failed]
        sdkRequest.successScreenTimeout = 5
        SumUpSDK.checkout(with: sdkRequest, from: host) { result, error in
            DispatchQueue.main.async {
                if let result, result.success {
                    completion(.success(PaymentReceipt(transactionCode: result.transactionCode ?? "", isTest: false)))
                } else if let error {
                    completion(.failure(SumUpErrorMapper.failure(for: error)))
                } else {
                    // success == false and no error: cancelled on the device or declined on the reader.
                    completion(.failure(.declined))
                }
            }
        }
    }

    func presentLogin(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void) {
        guard didSetup else { completion(false, NSError(domain: "kiosk", code: 1, userInfo: [NSLocalizedDescriptionKey: "Affiliate key missing"])); return }
        SumUpSDK.presentLogin(from: host, animated: true) { success, error in
            DispatchQueue.main.async { completion(success, error) }
        }
    }

    func logout(completion: @escaping (Bool, Error?) -> Void) {
        guard didSetup else { completion(true, nil); return }
        SumUpSDK.logout { success, error in
            DispatchQueue.main.async { completion(success, error) }
        }
    }

    func presentReaderSettings(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void) {
        guard didSetup else { completion(false, nil); return }
        SumUpSDK.presentCardReaderSettings(from: host, animated: true) { success, error in
            DispatchQueue.main.async { completion(success, error) }
        }
    }
}

// MARK: - Test-mode gateway (no SDK, no money)

/// Used when `testMode` is on in the config and by the UI tests. Simulates a successful card
/// payment after a short delay, or a scripted failure when `scriptedFailure` is set.
@MainActor
final class TestModeGateway: PaymentGateway {
    var scriptedFailure: PaymentFailure?
    var delay: TimeInterval = 2.0

    var isLoggedIn: Bool { true }
    var merchantCode: String? { "TESTMODE" }
    var currencyCode: String? { "EUR" }
    var readerIsActive: Bool? { true }
    var checkoutInProgress: Bool { false }

    func prepare(completion: @escaping (Bool, Error?) -> Void) { completion(true, nil) }

    func checkout(_ request: PaymentRequest, from host: UIViewController,
                  completion: @escaping (Result<PaymentReceipt, PaymentFailure>) -> Void) {
        let failure = scriptedFailure
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            if let failure { completion(.failure(failure)) }
            else { completion(.success(PaymentReceipt(transactionCode: "TEST-\(Int(Date().timeIntervalSince1970))", isTest: true))) }
        }
    }

    func presentLogin(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void) { completion(true, nil) }
    func logout(completion: @escaping (Bool, Error?) -> Void) { completion(true, nil) }
    func presentReaderSettings(from host: UIViewController, completion: @escaping (Bool, Error?) -> Void) { completion(true, nil) }
}
