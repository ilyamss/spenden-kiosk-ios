# Spenden-Kiosk (iOS + SumUp Solo)

iPad app for donation terminals in mosques and associations. Same screens, categories, settings and
config as the Android app ([spenden-kiosk-android](https://github.com/ilyamss/spenden-kiosk-android)):
the web UI is literally the same files, hosted in a WKWebView; payments go through the SumUp iOS SDK to a
Solo / Solo Lite card reader over Bluetooth. No PC, no server.

## Einrichtung in der Moschee (5 Minuten)

1. App installieren (siehe `docs/deployment.md` — zum Testen per Sideloadly, später App-Store-Link).
2. App öffnen. Sie startet im **Testmodus** (orange Leiste): alles ausprobieren, es wird kein Geld abgebucht.
3. 5× schnell auf das Logo tippen → PIN `1234` → Einstellungen.
4. **SumUp / Terminal** → *Bei SumUp anmelden* (eigenes SumUp-Konto der Moschee) → *Terminal verbinden*
   (Solo einschalten, Bluetooth am Solo aktiv).
5. **Allgemein**: Name, Logo, Farbe, Sprachen · **Kategorien**: an/aus, Texte · **Beträge** · **Texte**
   (Überschrift, Hadith, Projekte, Kontakt) · **Bilder**.
6. **Allgemein** → *Testmodus* ausschalten → *Speichern* → *Zurück zum Kiosk*.
7. **Sicherheit**: PIN ändern. Dann iPad in den Single App Mode (siehe `docs/deployment.md`).

Spenden kontrollieren: Einstellungen → **Spenden** (Tag/Gesamt, Liste, CSV-Export für den Kassenwart);
die vollständige Abrechnung ist immer das SumUp-Dashboard.

## Repository layout

```
project.yml                     XcodeGen spec → `xcodegen generate` creates SpendenKiosk.xcodeproj
SpendenKiosk/Sources/           Swift app (UIKit, WKWebView host, bridge, payment state machine, SumUp gateway)
SpendenKiosk/Resources/Web/     shared web UI (copied from the Android repo, scripts/sync-web.sh)
SpendenKioskTests/              unit tests: state machine, error mapping, config/PIN, donation log, bridge,
                                the real web UI loaded in a WKWebView through the real bridge
SpendenKioskUITests/            XCUITests through the app in test mode (incl. RTL screenshots)
fastlane/                       test / build_unsigned / beta (match + gym + TestFlight)
.github/workflows/ios.yml       CI: tests on an iPad simulator, unsigned .ipa, release "latest", optional TestFlight
docs/state-machine.md           payment states, failures, timeouts
docs/verification.md            sandbox / live / soak / volunteer / kids / treasurer checklists
docs/deployment.md              Sideloadly test install, TestFlight, Unlisted App Store, Single App Mode, MDM
```

## How the pieces fit

- `KioskSchemeHandler` serves `app://kiosk/assets/kiosk/*` (bundle) and `app://kiosk/files/*` (logos, slides),
  the same paths the Android `WebViewAssetLoader` uses, so one `default-config.json` fits both apps.
- `bridge.js` (in the web UI) turns both bridges into one promise API; `KioskBridge.swift` is the iOS side
  (`WKScriptMessageHandlerWithReply`), `KioskViewController` implements `KioskHost`.
- `PaymentStateMachine` is pure; `PaymentCoordinator` adds timers, preflight (session, network, Bluetooth,
  reader wake) and the `PaymentGateway` (SumUp SDK or `TestModeGateway`).
- Results reach the web UI as `Kiosk_onResult('payment', {ok, failure, txCode, …})` with the shared
  failure vocabulary → defined screen for every case.

## Build locally (Mac)

```
brew install xcodegen
xcodegen generate
open SpendenKiosk.xcodeproj         # or:
xcodebuild test -project SpendenKiosk.xcodeproj -scheme SpendenKiosk -destination 'platform=iOS Simulator,name=iPad (10th generation)'
```

The SumUp affiliate key is read from the Info.plist key `SumUpAffiliateKey` (build setting
`SUMUP_AFFILIATE_KEY`, CI secret) or, if empty, from Einstellungen → SumUp → Erweitert. It must be the key
registered for the application id `de.verein.kiosk` in the SumUp dashboard (For Developers → Affiliate Keys).
