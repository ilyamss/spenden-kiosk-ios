# Deployment guide

Three stages: **A** test on your own iPad for free, **B** pilot in the mosque via TestFlight,
**C** production: Unlisted App Store distribution + Single App Mode on a supervised iPad.

## A. Test install without an Apple Developer account (free Apple ID, 7 days)

Every push to `main` builds `spenden-kiosk-unsigned.ipa` (GitHub → Releases → *latest*). Sign and install it
with a free Apple ID:

1. On a Windows PC or Mac install **Sideloadly** (sideloadly.io) — or AltStore.
2. Connect the iPad by cable, open Sideloadly, drag the `.ipa` in, enter your Apple ID, *Start*.
3. On the iPad: Settings → General → VPN & Device Management → trust your Apple ID.
4. Open *Spenden-Kiosk*. It starts in **Testmodus** (no SumUp, no money).

Limits of a free Apple ID: the app expires after **7 days** (re-run Sideloadly), max 3 sideloaded apps,
no TestFlight. Enough for the sandbox checklist in docs/verification.md with a real Solo.
Bluetooth, location and the SumUp SDK all work in a sideloaded build.

## B. Pilot via TestFlight (needs the Apple Developer Program, 99 $/year)

1. App Store Connect → create the app *Spenden-Kiosk*, bundle id `de.verein.kiosk`.
2. Users and Access → Integrations → App Store Connect API → generate a key (role App Manager).
3. Create a private git repo for `fastlane match` certificates (e.g. `spenden-kiosk-certs`).
4. GitHub → repo *Settings → Secrets and variables → Actions*:
   - secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_CONTENT` (contents of the `.p8`), `APPLE_TEAM_ID`,
     `MATCH_GIT_URL`, `MATCH_PASSWORD`, `MATCH_GIT_BASIC_AUTHORIZATION` (base64 of `user:token`),
     `SUMUP_AFFILIATE_KEY`
   - variable `TESTFLIGHT_ENABLED = true`
5. Run `fastlane match appstore` once from a Mac (or `fastlane match appstore --readonly false` on CI) to
   create the certificate and profile in the match repo.
6. Every push to `main` now also uploads a signed build to TestFlight. Invite the mosque's iPad Apple ID as an
   external tester (public link works too). TestFlight builds expire after 90 days — fine for a pilot, not
   for production.

## C. Production

### C1. Unlisted App Store distribution

The app passes App Review like any app but is only reachable by link, never searchable in the App Store —
the right fit for software you hand to specific organisations.

1. Submit the app for review from App Store Connect (TestFlight build → *Add for Review*).
   Review notes: "In-person donation kiosk for mosques; payments are taken on a SumUp card reader via the
   SumUp SDK, no digital goods, no in-app purchase. Test mode is on by default; reviewer login not needed."
2. Request unlisted distribution: https://developer.apple.com/contact/request/unlisted-app/ — state the
   audience (mosque associations) and that the app is not for general consumers.
3. After approval, share the App Store link with each mosque. Updates arrive through the App Store.

Alternative for larger rollouts: Apple Business Manager → **Custom Apps**, assigned to each mosque's
ABM organisation; or an MDM with App Store app deployment.

### C2. Single App Mode (the real kiosk lock)

Guided Access (triple-click → PIN) is a fallback for a single evening. Single App Mode is what keeps an
unattended iPad in the app across reboots and prevents anyone from leaving it.

Requirements: a **supervised** iPad. Supervision happens once, at setup, and wipes the device:

1. Mac with **Apple Configurator** (free, Mac App Store). Connect the iPad by cable.
2. Apple Configurator → *Prepare* → Manual configuration → *Supervise devices* ✓ → (optionally add to
   Apple Business Manager) → finish. The iPad resets and restarts supervised.
3. Set up the iPad (Wi-Fi, no Apple ID needed on the device for Custom Apps/MDM; for App Store install use the
   mosque's Apple ID), install *Spenden-Kiosk*, log in to SumUp, pair the Solo, finish the settings, **turn
   Testmodus off**, change the PIN.
4. Apple Configurator → select the iPad → *Actions → Advanced → Start Single App Mode* → choose
   *Spenden-Kiosk*. Options to set: Disable Touch ✗, Disable Device Rotation ✗, Disable Volume Buttons ✓,
   Disable Sleep/Wake Button ✓, Disable Auto Lock ✓, Enable Voice Over ✗.
5. Leave Single App Mode later with *Actions → Advanced → Stop Single App Mode* (cable + Configurator), or via
   MDM. Without a Mac at hand, a mosque cannot leave Single App Mode — that is the point.

With an MDM (Mosyle, SimpleMDM, Jamf Now — all have free or small tiers) the same is done remotely:
Autonomous Single App Mode / "Kiosk mode" profile with bundle id `de.verein.kiosk`, plus Lost Mode and
remote updates. Recommended once more than two or three mosques run the kiosk.

iPad settings to apply in any case: Display → Auto-Lock *Never* (the app also disables the idle timer),
brightness fixed, Bluetooth on, Wi-Fi with auto-join, notifications off, Do Not Disturb on.

### C3. Hardware per mosque

- iPad (9th/10th gen or any iPad with iPadOS 16+), a locking stand with cable channel, continuous power.
- SumUp Solo (or Solo Lite) on its charging dock next to the iPad, same Wi-Fi as the iPad.
- The SumUp account of the mosque (its own payouts), the affiliate key lives in the app build.

## CI secrets summary

| Secret / variable                | Needed for                                  |
|----------------------------------|---------------------------------------------|
| `SUMUP_AFFILIATE_KEY`            | baking the key into the app (else set it in Settings → Erweitert) |
| `TESTFLIGHT_ENABLED` (variable)  | turns the `testflight` job on                |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_CONTENT` | App Store Connect API key           |
| `APPLE_TEAM_ID`                  | code signing team                            |
| `MATCH_GIT_URL`, `MATCH_PASSWORD`, `MATCH_GIT_BASIC_AUTHORIZATION` | fastlane match certificates repo |
