# Payment state machine

Source: `SpendenKiosk/Sources/Payment/PaymentStateMachine.swift` (pure, no SDK, no timers) — driven by
`PaymentCoordinator.swift` (timers, preflight checks, SumUp SDK). Tests: `SpendenKioskTests/PaymentStateMachineTests.swift`
(`testNoStateWithoutExit` proves every reachable state is terminal or has a running timer).

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> confirming: amountChosen (donor taps an amount)
    confirming --> idle: cancelled / timeout 30 s
    confirming --> preparing: confirmed ("Jetzt spenden")
    preparing --> checkout: prepared (session ok, online, Bluetooth on, reader awake)
    preparing --> failed: preflightFailed (notLoggedIn · noConnectivity · readerUnavailable · sdkBusy)
    preparing --> failed: timeout 20 s → readerUnavailable
    checkout --> succeeded: checkoutFinished(success)
    checkout --> failed: checkoutFinished(failure)
    checkout --> failed: timeout 180 s → timeout
    checkout --> failed: appResumed while SDK not busy → sdkBusy (relaunch mid-checkout)
    succeeded --> idle: reset (thank-you screen auto-returns after 6 s)
    failed --> idle: reset (retry screen auto-returns after 30 s)
    succeeded --> confirming: amountChosen (next donor)
    failed --> confirming: amountChosen (retry button)
```

The shared web UI drives `confirming` itself (confirm modal in `app.js`); the native layer receives
`startPayment` once the donor confirmed, which is `amountChosen` + `confirmed` in one step.

## Failure vocabulary (identical on Android and iOS)

| `failure`          | When                                                                 | Kiosk screen (de)            | SumUp iOS code(s) | SumUp Android code(s) |
|--------------------|----------------------------------------------------------------------|------------------------------|-------------------|-----------------------|
| `notLoggedIn`      | no merchant session, token expired, affiliate key rejected           | Kiosk nicht eingerichtet     | 21, 54            | 8, 5, 10              |
| `readerUnavailable`| Bluetooth off / never paired / reader could not be woken / prep timeout | Terminal nicht erreichbar | 60, CoreBluetooth state | —                |
| `noConnectivity`   | device offline before checkout (NWPathMonitor)                       | Terminal nicht erreichbar    | —                 | 6                     |
| `timeout`          | checkout window (180 s) elapsed without a result                     | Terminal nicht erreichbar    | —                 | 14                    |
| `sdkBusy`          | another checkout still in progress (relaunch, foreground return)     | Terminal nicht erreichbar    | 51                | 11                    |
| `duplicateId`      | foreign transaction id reused                                        | Erneut versuchen             | 53                | 9                     |
| `declined`         | SDK finished without success (declined on reader / cancelled there)  | Erneut versuchen             | result.success == false | 2               |
| `cancelled`        | donor cancelled on the device                                        | Erneut versuchen             | —                 | —                     |
| `unknown`          | anything else (raw code and message are logged)                      | Erneut versuchen             | 0, 1, 20, 22, 50, 52, 55–57 | other       |

Every failure screen has two exits: **Erneut versuchen** (same amount, new foreign transaction id) and
**Startseite**, plus an automatic return to the home screen after 30 s (`RETRY_IDLE_MS` in app.js).

## Timeouts

| State        | Timeout | On expiry                     | Where defined                       |
|--------------|---------|-------------------------------|-------------------------------------|
| confirming   | 30 s    | back to idle                  | `PaymentTimeouts.confirming`        |
| preparing    | 20 s    | failed(readerUnavailable)     | `PaymentTimeouts.preparing`         |
| checkout     | 180 s   | failed(timeout)               | `PaymentTimeouts.checkout`, `PAYMENT_TIMEOUT_MS` (web) |
| success shown| 6 s     | home, default language        | `SUCCESS_MS` (web)                  |
| retry shown  | 30 s    | home                          | `RETRY_IDLE_MS` (web)               |
| home idle    | 90 s    | close modals, default language| `HOME_IDLE_MS` (web)                |

Under `-uiTesting` the web timers are shortened (`window.__KIOSK_TEST`, injected by `KioskViewController`).

## What the SDK adds on top

With `skipScreenOptions = [.success, .failed]` the SumUp SDK dismisses its own result screens, so the donor
only ever sees the kiosk's "Baraka Allahu Feek" / retry screens. `successScreenTimeout = 5` is a belt-and-braces
setting for kiosk environments (the SDK documents it for exactly this case). The SDK's own checkout UI
(tap card / PIN) stays visible on the iPad while the Solo shows the amount.
