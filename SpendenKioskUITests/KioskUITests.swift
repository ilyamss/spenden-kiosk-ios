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
        XCTAssertTrue(amount("20 €").waitForExistence(timeout: 30), "kiosk home did not render")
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
        for cat in ["Moscheekauf", "Allgemeine Spende", "Sadaqa", "Zakat"] {
            XCTAssertTrue(button(cat).exists, cat)
        }
        for amt in ["5 €", "10 €", "20 €", "50 €", "100 €", "200 €", "500 €"] {
            XCTAssertTrue(amount(amt).exists, amt)
        }
        XCTAssertTrue(button("Anderer Betrag").exists)
        XCTAssertTrue(text("TESTMODUS – es wird kein Geld abgebucht").exists)
        attachScreenshot("home-de")
    }

    /// Header: one language button, the same size as the support button, the logo exactly between them.
    func testHeaderIsSymmetricAroundTheLogo() {
        let lang = button("Deutsch"), support = button("Hilfe & Support"), logo = web.images["Logo"].firstMatch
        XCTAssertTrue(lang.exists && support.exists && logo.exists)
        XCTAssertFalse(button("English").exists, "the other languages are inside the menu, not on the page")
        XCTAssertEqual(lang.frame.width, support.frame.width, accuracy: 1.5)
        XCTAssertEqual(lang.frame.height, support.frame.height, accuracy: 1.5)
        XCTAssertEqual(lang.frame.midY, support.frame.midY, accuracy: 1.5)
        XCTAssertEqual(logo.frame.midX, web.frame.midX, accuracy: 2, "logo in the middle")
        XCTAssertEqual(lang.frame.minX - web.frame.minX, web.frame.maxX - support.frame.maxX, accuracy: 2, "same distance to both edges")
        XCTAssertLessThan(lang.frame.height, web.frame.height * 0.06, "small buttons")
    }

    func testProjectsDialogShowsTitleAndDescription() {
        button("Die Moschee-Projekte").tap()
        XCTAssertTrue(text("Projekt Moscheekauf – Eisenstraße 51, Dortmund").waitForExistence(timeout: 3))
        XCTAssertTrue(web.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Jede Spende bringt uns dem Ziel näher'")).firstMatch.exists, "description")
        attachScreenshot("projects")
        button("Schließen").tap()
        XCTAssertTrue(amount("20 €").waitForExistence(timeout: 3))
    }

    // MARK: Payment (test mode)

    func testDonationSucceedsInTestMode() {
        button("Zakat").tap()
        amount("20 €").tap()
        XCTAssertTrue(button("Jetzt spenden").waitForExistence(timeout: 3), "confirm warning")
        XCTAssertTrue(text("20 €").exists)
        button("Jetzt spenden").tap()
        XCTAssertTrue(text("Zahlung am Terminal").waitForExistence(timeout: 3))
        XCTAssertTrue(text("Baraka Allahu Feek").waitForExistence(timeout: 10), "test-mode payment completes")
        attachScreenshot("success")
        // success screen auto-returns home (successMs = 2.5 s under -uiTesting)
        XCTAssertTrue(amount("20 €").waitForExistence(timeout: 10))
    }

    func testConfirmCancelReturnsHomeWithoutPayment() {
        amount("50 €").tap()
        XCTAssertTrue(button("Abbrechen").waitForExistence(timeout: 3))
        button("Abbrechen").tap()
        XCTAssertFalse(text("Zahlung am Terminal").waitForExistence(timeout: 1))
        XCTAssertTrue(amount("50 €").isHittable)
    }

    func testCustomAmountKeypadLimits() {
        button("Anderer Betrag").tap()
        XCTAssertTrue(text("Betrag eingeben (€)").waitForExistence(timeout: 3))
        for key in ["9", "9", "9", "9"] { button(key).tap() }
        button("OK").tap()
        XCTAssertTrue(text("Bitte einen Betrag zwischen 1 € und 1000 € eingeben.").waitForExistence(timeout: 2))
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
        XCTAssertTrue(amount("20 €").waitForExistence(timeout: 5))
    }

    /// The real app: five wrong PINs lock the PIN entry; afterwards even the right PIN does not open the settings.
    func testFiveWrongPinsLockThePinEntry() {
        let logo = web.images["Logo"].firstMatch
        for _ in 0..<5 { logo.tap() }
        XCTAssertTrue(button("OK").waitForExistence(timeout: 3), "PIN keypad")
        for attempt in 1...5 {
            for _ in 0..<4 { button("0").tap() }
            button("OK").tap()
            if attempt < 5 { XCTAssertTrue(text("Falsche PIN").waitForExistence(timeout: 3), "attempt \(attempt)") }
        }
        let locked = web.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Zu viele Versuche'")).firstMatch
        XCTAssertTrue(locked.waitForExistence(timeout: 3), "lock-out message with countdown")
        attachScreenshot("pin-locked")
        XCTAssertFalse(button("OK").isEnabled, "OK is disabled while locked")
        for key in ["1", "2", "3", "4"] { button(key).tap() }
        button("OK").tap()
        XCTAssertFalse(text("Einstellungen – Spenden-Kiosk").waitForExistence(timeout: 2), "the right PIN does not open the settings while locked")
        XCTAssertTrue(locked.exists)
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

/// First launch: the wizard runs before the kiosk. Launched with -uiTestingSetup (config reset, setupDone false).
final class SetupWizardUITests: XCTestCase {
    func testFirstLaunchWizardLeadsToTheKiosk() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-uiTesting", "-uiTestingSetup"]
        app.launch()
        let web = app.webViews.firstMatch
        let next = web.buttons["Weiter"].firstMatch
        XCTAssertTrue(web.staticTexts["Willkommen"].waitForExistence(timeout: 15), "wizard opens on first launch")
        next.tap()                                                              // name (prefilled) → logo
        XCTAssertTrue(web.staticTexts["Logo"].waitForExistence(timeout: 3))
        next.tap()                                                              // → hadith
        XCTAssertTrue(web.staticTexts["Hadith / Text"].waitForExistence(timeout: 3))
        next.tap()                                                              // → amounts
        XCTAssertTrue(web.staticTexts["Spendenbeträge"].waitForExistence(timeout: 3))
        web.staticTexts["15 €"].firstMatch.tap()
        next.tap()                                                              // → columns
        XCTAssertTrue(web.staticTexts["Anordnung"].waitForExistence(timeout: 3))
        web.staticTexts["4 Spalten – viele Beträge"].firstMatch.tap()
        next.tap()                                                              // → design
        XCTAssertTrue(web.staticTexts["Design"].waitForExistence(timeout: 3))
        next.tap()                                                              // → slider images
        XCTAssertTrue(web.staticTexts["Bilder (Slider)"].waitForExistence(timeout: 3))
        next.tap()                                                              // → purposes
        XCTAssertTrue(web.staticTexts["Spendenzweck"].waitForExistence(timeout: 3))
        next.tap()                                                              // → SumUp + PIN
        XCTAssertTrue(web.staticTexts["SumUp verbinden"].waitForExistence(timeout: 3))
        web.buttons["Fertig – Kiosk starten"].firstMatch.tap()
        XCTAssertTrue(web.buttons["15 €"].waitForExistence(timeout: 10), "kiosk shows the chosen amounts")
        XCTAssertTrue(web.staticTexts["TESTMODUS – es wird kein Geld abgebucht"].exists, "no SumUp login → test mode")
        let shot = XCTAttachment(screenshot: app.screenshot()); shot.name = "after-wizard-4-columns"; shot.lifetime = .keepAlways; add(shot)
    }
}
