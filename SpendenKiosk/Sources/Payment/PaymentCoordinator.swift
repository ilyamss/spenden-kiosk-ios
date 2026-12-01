import Foundation
import UIKit
import Network
import CoreBluetooth

/// Owns the state machine, the timers and the preflight checks, and talks to the gateway.
/// Reports every state change to `onStateChange` (the kiosk view controller forwards it to the web UI).
@MainActor
final class PaymentCoordinator: NSObject {

    private(set) var machine: PaymentStateMachine
    var gateway: PaymentGateway
    weak var host: UIViewController?
    var onStateChange: ((PaymentState) -> Void)?
    var onReceipt: ((PaymentRequest, PaymentReceipt) -> Void)?

    private var timer: Timer?
    private let pathMonitor = NWPathMonitor()
    private var isOnline = true
    private var central: CBCentralManager?
    private var bluetoothState: CBManagerState = .unknown
    /// Set by the UI tests to skip the Bluetooth / network preflight on the simulator.
    var skipHardwarePreflight = false

    init(gateway: PaymentGateway, timeouts: PaymentTimeouts = .standard) {
        self.gateway = gateway
        self.machine = PaymentStateMachine(timeouts: timeouts)
        super.init()
        pathMonitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor in self?.isOnline = online }
        }
        pathMonitor.start(queue: DispatchQueue(label: "kiosk.path"))
        NotificationCenter.default.addObserver(self, selector: #selector(appDidBecomeActive),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    var state: PaymentState { machine.state }

    // MARK: - Inputs from the web UI

    func amountChosen(amountCents: Int, category: String, title: String) {
        run(.amountChosen(PaymentRequest.make(amountCents: amountCents, category: category, title: title)))
    }

    func confirmed() { run(.confirmed) }
    func cancelled() { run(.cancelled) }
    func reset() { run(.reset) }

    /// The shared web UI drives confirmation itself (confirm modal), so it calls startPayment once
    /// the donor confirmed. This is the equivalent of amountChosen + confirmed in one step.
    func startPayment(amountCents: Int, category: String, title: String) {
        switch machine.state {
        case .idle: break
        case .succeeded, .failed: run(.reset)      // reports .idle, which the host ignores
        default: return                             // a payment is still running; wait for its result
        }
        run(.amountChosen(PaymentRequest.make(amountCents: amountCents, category: category, title: title)))
        run(.confirmed)
    }

    func prepareReaderEarly() {
        guard !gateway.checkoutInProgress else { return }
        gateway.prepare { _, _ in }
    }

    // MARK: - Engine

    private func run(_ event: PaymentEvent) {
        let effects = machine.handle(event)
        for effect in effects { perform(effect) }
    }

    private func perform(_ effect: PaymentEffect) {
        switch effect {
        case .startTimer(let seconds):
            timer?.invalidate()
            timer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
                Task { @MainActor in self?.run(.timeout) }
            }
        case .cancelTimer:
            timer?.invalidate(); timer = nil
        case .runPreflight(let request):
            preflight(request)
        case .startCheckout(let request):
            startCheckout(request)
        case .report(let state):
            if case .succeeded(let req, let receipt) = state { onReceipt?(req, receipt) }
            onStateChange?(state)
        }
    }

    // MARK: - Preflight: every failure here ends in a defined screen before the SDK UI appears

    private func preflight(_ request: PaymentRequest) {
        if gateway.checkoutInProgress { run(.preflightFailed(.sdkBusy)); return }
        if !gateway.isLoggedIn { run(.preflightFailed(.notLoggedIn)); return }
        if skipHardwarePreflight { gateway.prepare { [weak self] _, _ in self?.run(.prepared) }; return }
        if !isOnline { run(.preflightFailed(.noConnectivity)); return }
        if bluetoothState == .poweredOff || bluetoothState == .unauthorized || bluetoothState == .unsupported {
            run(.preflightFailed(.readerUnavailable)); return
        }
        // Wake the reader. The SDK reports wake failures (incl. "never paired") as code 60.
        gateway.prepare { [weak self] success, error in
            guard let self else { return }
            guard case .preparing = self.machine.state else { return }   // timed out / cancelled meanwhile
            if success || error == nil { self.run(.prepared) }
            else { self.run(.preflightFailed(SumUpErrorMapper.failure(for: error))) }
        }
    }

    private func startCheckout(_ request: PaymentRequest) {
        guard let host else { run(.checkoutFinished(.failure(.unknown(code: -2, message: "no host")))); return }
        gateway.checkout(request, from: host) { [weak self] result in
            guard let self else { return }
            guard case .checkout(let current) = self.machine.state, current == request else { return }
            self.run(.checkoutFinished(result))
        }
    }

    // MARK: - Bluetooth state (lazy: creating the manager triggers the permission prompt)

    func startBluetoothMonitoring() {
        guard central == nil else { return }
        central = CBCentralManager(delegate: self, queue: nil, options: [CBCentralManagerOptionShowPowerAlertKey: false])
    }

    @objc private func appDidBecomeActive() {
        if case .checkout = machine.state, !gateway.checkoutInProgress {
            run(.appResumed)
        }
    }
}

extension PaymentCoordinator: CBCentralManagerDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let state = central.state
        Task { @MainActor in self.bluetoothState = state }
    }
}
