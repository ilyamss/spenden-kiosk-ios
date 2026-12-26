import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    /// `xcodebuild test` / XCUITest launch the app with `-uiTesting`: fresh config, test mode, short timers.
    static var isUITesting: Bool {
        CommandLine.arguments.contains("-uiTesting") || ProcessInfo.processInfo.environment["KIOSK_UI_TEST"] == "1"
    }

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // The kiosk never sleeps while the app is in front (Single App Mode keeps it in front).
        application.isIdleTimerDisabled = true
        if Self.isUITesting {
            let store = ConfigStore()
            store.reset()
            // The kiosk tests start on the kiosk; the wizard test (-uiTestingSetup) starts on the first-launch wizard.
            if !CommandLine.arguments.contains("-uiTestingSetup") { store.save(json: "{\"setupDone\":true}") }
            let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            try? FileManager.default.removeItem(at: docs.appendingPathComponent("donations.jsonl"))
        }
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
