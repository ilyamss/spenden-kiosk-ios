# Verification checklists — what proves the kiosk works, independent of whoever built it

Automated gates run on every push (`.github/workflows/ios.yml`): unit tests (state machine, error mapping,
config store, donation log, scheme handler, bridge dispatch, the real web UI in a WKWebView through the real
bridge, the security rules of `docs/security.md`) and XCUITests (home incl. header symmetry, projects dialog,
test-mode donation, cancel, custom-amount limits, PIN and PIN lock-out, Arabic/English incl. RTL screenshots,
idle reset). The checklists below cover what no simulator can prove.

## 1. Sandbox checklist (real Solo, no money)

Prerequisites: SumUp **sandbox merchant** login (developer.sumup.com → sandbox), the sandbox test cards,
a Solo paired to the iPad, the app installed with the affiliate key for `de.verein.kiosk`.

| # | Step | Pass when |
|---|------|-----------|
| 1 | Settings → SumUp / Terminal → *Bei SumUp anmelden* with the sandbox account | status shows `✓ Angemeldet – Händler M…` |
| 2 | *Terminal verbinden* → pick the Solo | status shows `Terminal verbunden`; Solo screen shows "connected" |
| 3 | Allgemein → Testmodus **off** → Speichern → Zurück zum Kiosk | orange TESTMODUS banner is gone |
| 4 | Tap *Zakat* → *20€* → *Jetzt spenden* | Solo shows **20,00 €** within 3 s; iPad shows "Zahlung am Terminal" |
| 5 | Tap the sandbox test card on the Solo | iPad shows "Baraka Allahu Feek", returns home after 6 s |
| 6 | SumUp sandbox dashboard → Transactions | the 20,00 € transaction is listed with description `AL HUDA … – Zakat` |
| 7 | Settings → Spenden | row with 20,00 € / zakat / tx code; copy the `foreign_id` from the CSV export |
| 8 | `GET /v2.1/merchants/{code}/transactions?foreign_transaction_id=<foreign_id>` (API key of the sandbox) | returns exactly that transaction with `status: SUCCESSFUL` |
| 9 | Decline path: tap the "declined" test card | iPad shows "Erneut versuchen"; nothing logged under Spenden |
| 10 | Cancel on the Solo during "tap card" | "Erneut versuchen" screen; home after 30 s untouched |
| 11 | Switch Bluetooth off on the iPad → donate | "Terminal nicht erreichbar" **before** any SDK screen appears |
| 12 | Airplane mode → donate | "Terminal nicht erreichbar" (noConnectivity) |
| 13 | Log out in settings → donate | "Kiosk nicht eingerichtet" |
| 14 | Kill the app while the Solo shows an amount, relaunch | kiosk home within 5 s, no stuck screen; next donation works |

## 2. Live 1 € (real money, AL HUDA account)

1. Log out of the sandbox, log in with the AL HUDA SumUp account, Testmodus off.
2. Donate **1 €** (Allgemein → Beträge: add 1 temporarily) with a real card.
3. Pass when the 1,00 € transaction shows in the AL HUDA SumUp dashboard **and** appears in the next payout
   report, and the kiosk's CSV row matches it (amount, time, tx code).
4. Remove the 1 € button again.

## 3. 72-hour soak test (Single App Mode + Solo)

Setup: iPad supervised, Single App Mode on (docs/deployment.md), Solo on its charging dock next to it,
Testmodus **on** (no money), Xcode on a Mac on the same network for Instruments.

- Hour 0: note memory (Xcode → Debug Navigator → Memory) after 5 test donations. Attach Instruments →
  Leaks and Energy Log for 30 min; expect zero leaks, energy impact "Low" when idle.
- Every ~12 h: 3 test donations, one language switch, one PIN open/close. Note memory.
- Let the Solo go to sleep (≥ 15 min untouched), then donate: pass when the Solo wakes and shows the
  amount (SDK `prepareForCheckout`) without staff touching it.
- Pass criteria after 72 h: zero crashes (Settings → Privacy → Analytics → no `SpendenKiosk` crash logs),
  memory within ±15 % of hour 0, screen still on, kiosk still on the home screen, every donation above
  completed.

## 4. Volunteer setup test (10 minutes, no questions)

Give a volunteer who has never seen the app: the iPad with the app installed, a Solo, the SumUp login of
the mosque, and only the README's "Einrichtung" section. Start a timer. Pass when, without asking a
question, they reach a completed test donation and have changed the PIN in under 10 minutes. Write down
every point where they hesitated; each one is a README fix.

## 5. Kids test (one Friday)

Testmodus on, confirm warning on, kiosk in its normal place. Count in Settings → Spenden after prayer:
- number of *completed* test donations that no adult intended (ask the volunteers), and
- number of times the Solo was left showing an amount.
Pass when both are ≈ 0. If not, mount the iPad higher or move the Solo, and re-run.

## 6. Treasurer reconciliation (every month)

Settings → Spenden → *Als CSV exportieren* → email to the Kassenwart. Pass when the CSV totals per day
equal the SumUp dashboard totals for the same days to the cent, and the category column lets Zakat be
booked separately from general donations. Any difference means a donation completed on the Solo but was
not logged (app killed between SDK result and log write) — the SumUp dashboard is the source of truth.
