import XCTest

/// End-to-end flows through the real app on the simulator, launched with `-uiTesting`
/// (fresh config, test mode = no SumUp, short timers). WebKit exposes the web UI's buttons and
/// texts to accessibility, so XCUITest can tap them by their visible labels.
final class KioskUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-uiTesting"]
        app.launch()
        XCTAssertTrue(amount("20€").waitForExistence(timeout: 15), "kiosk home did not render")
    }

    private var web: XCUIElement { app.webViews.firstMatch }
    private func amount(_ label: String) -> XCUIElement { web.buttons[label].firstMatch }
    private func button(_ label: String) -> XCUIElement { web.buttons[label].firstMatch }
    private func text(_ label: String) -> XCUIElement { web.staticTexts[label].firstMatch }

    private func attachScreenshot(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    // MARK: Home

    func testHomeShowsCategoriesAndAmounts() {
        for cat in ["Moschee-Spende", "Neue Moschee", "Zakat", "Dienste & Gebühren"] {
            XCTAssertTrue(button(cat).exists, cat)
        }
        for amt in ["5€", "10€", "20€", "50€", "100€", "500€"] {
            XCTAssertTrue(amount(amt).exists, amt)
        }
        XCTAssertTrue(button("Anderer Betrag").exists)
        XCTAssertTrue(text("TESTMODUS – es wird kein Geld abgebucht").exists)
        attachScreenshot("home-de")
    }

    // MARK: Payment (test mode)

    func testDonationSucceedsInTestMode() {
        button("Zakat").tap()
        amount("20€").tap()
        XCTAssertTrue(button("Jetzt spenden").waitForExistence(timeout: 3), "confirm warning")
        XCTAssertTrue(text("20 €").exists)
        button("Jetzt spenden").tap()
        XCTAssertTrue(text("Zahlung am Terminal").waitForExistence(timeout: 3))
        XCTAssertTrue(text("Baraka Allahu Feek").waitForExistence(timeout: 10), "test-mode payment completes")
        attachScreenshot("success")
        // success screen auto-returns home (successMs = 2.5 s under -uiTesting)
        XCTAssertTrue(amount("20€").waitForExistence(timeout: 10))
    }

    func testConfirmCancelReturnsHomeWithoutPayment() {
        amount("50€").tap()
        XCTAssertTrue(button("Abbrechen").waitForExistence(timeout: 3))
        button("Abbrechen").tap()
        XCTAssertFalse(text("Zahlung am Terminal").waitForExistence(timeout: 1))
        XCTAssertTrue(amount("50€").isHittable)
    }

    func testCustomAmountKeypadLimits() {
        button("Anderer Betrag").tap()
        XCTAssertTrue(text("Betrag eingeben (€)").waitForExistence(timeout: 3))
        for key in ["9", "9", "9", "9"] { button(key).tap() }
        button("OK").tap()
        XCTAssertTrue(text("Bitte einen Betrag zwischen 1 € und 500 € eingeben.").waitForExistence(timeout: 2))
        button("C").tap()
        for key in ["7", "5"] { button(key).tap() }
        button("OK").tap()
        XCTAssertTrue(text("75 €").waitForExistence(timeout: 3), "confirm shows the custom amount")
        button("Abbrechen").tap()
    }

    // MARK: Admin PIN

    func testPinWrongThenRightOpensSettings() {
        let logo = web.images["Logo"].firstMatch
        XCTAssertTrue(logo.exists)
        for _ in 0..<5 { logo.tap() }
        XCTAssertTrue(button("OK").waitForExistence(timeout: 3), "PIN keypad")
        for key in ["1", "1", "1", "1"] { button(key).tap() }
        button("OK").tap()
        XCTAssertTrue(text("Falsche PIN").waitForExistence(timeout: 2))
        for key in ["1", "2", "3", "4"] { button(key).tap() }
        button("OK").tap()
        XCTAssertTrue(text("Einstellungen – Spenden-Kiosk").waitForExistence(timeout: 5))
        attachScreenshot("settings")
        button("← Zurück zum Kiosk").tap()
        XCTAssertTrue(amount("20€").waitForExistence(timeout: 5))
    }

    // MARK: Languages / RTL

    func testLanguageSwitchToArabicAndEnglish() {
        button("Deutsch").tap()
        XCTAssertTrue(button("العربية").waitForExistence(timeout: 3), "language menu open")
        button("العربية").tap()
        XCTAssertTrue(text("تبرع الآن").waitForExistence(timeout: 3), "Arabic subtitle")
        XCTAssertTrue(button("مبلغ آخر").exists)
        attachScreenshot("home-ar-rtl")
        button("العربية").tap()
        XCTAssertTrue(button("English").waitForExistence(timeout: 3), "language menu open again")
        button("English").tap()
        XCTAssertTrue(text("Donate now").waitForExistence(timeout: 3))
        XCTAssertTrue(button("Other amount").exists)
        attachScreenshot("home-en")
    }

    // MARK: Idle reset

    func testHomeIdleResetsToDefaultLanguage() {
        button("Deutsch").tap()
        button("English").tap()
        XCTAssertTrue(text("Donate now").waitForExistence(timeout: 3))
        // homeIdleMs = 30 s under -uiTesting: with nobody touching the screen the kiosk returns to German.
        XCTAssertTrue(text("Spende jetzt").waitForExistence(timeout: 40), "idle reset to default language")
    }
}
