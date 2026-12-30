# Security of the kiosk (iOS)

The rules are the same as in the Android app (its `docs/security.md` has the full table in German); the web UI is
literally the same files. What each layer guarantees and where it is tested:

| Risk | Protection | Test |
|---|---|---|
| Someone reads card data or tampers with a payment | Payments run entirely inside the SumUp SDK and on the reader; the app never sees card data. The reader shows the amount before the card is charged. | – (SumUp) |
| A visitor opens the settings | Admin PIN, checked natively. 5 wrong PINs lock PIN entry: 30 s, then 1, 2, 4, at most 5 minutes. While locked no PIN is checked, not even the right one; the lock survives an app restart. All 10 000 four-digit PINs take more than a month of non-stop attempts. | `PinGuardTests`, `ConfigStorePinSecurityTests`, `testPinDialogLocksAfterFiveWrongPins`, UI test `testFiveWrongPinsLockThePinEntry` |
| A script in the donor-facing page changes settings | `KioskBridge.dispatch` refuses every method in `BridgeAccess.admin` (save config, set PIN, images, SumUp account, donation log, exports) unless the settings or the wizard are open; `openSetup` works from the kiosk page only before setup is done. | `BridgeAccessTests`, `testAdminBridgeMethodsAreRefusedFromTheKioskPage` |
| Config text is executed as HTML/script | Text is inserted as text only; every page carries a Content-Security-Policy (no inline script, nothing from outside the app); images only from the bundle or the imported files. | `testHostileConfigTextStaysTextAndInlineScriptIsBlocked`, Android repo `tests/web/test_ui.py` |
| The web UI reads the donation log or other files | The `app://kiosk/files/…` handler serves only imported images (`logo-…`, `bg-…`, `slide-…`) and only for the app's own scheme and host; the same rule guards deletion. | `MediaFilesTests`, `KioskSchemeHandlerTests` |
| A payment outside the configured range | The app starts a payment only between the configured minimum and maximum. | `AmountsTests` |
| The default PIN 1234 stays in use | Dashboard and the security tab warn until an own PIN is set. | `testSettingsSaveProjectsSubtitleColourAndShowPickedImages` |

The PIN hash is stored in the Keychain (device-only), never in the config JSON. The app registers no URL schemes,
shares no files with the Files app and has no network exceptions (App Transport Security stays on).

## On the iPad

1. Own PIN, ideally 6 digits (Einstellungen → Sicherheit).
2. Single App Mode (supervised iPad) or Guided Access with a passcode – see `deployment.md`. Without it the Home
   gesture leaves the kiosk.
3. iPad passcode on; iPad in a lockable stand with the power button covered.

## Limits

A jailbroken or unlocked iPad in someone else's hands cannot be protected by the app. The donation log holds no
donor data (amount, purpose, time, receipt number); the binding record is the SumUp dashboard.
