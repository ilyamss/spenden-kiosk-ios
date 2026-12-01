import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let kiosk = KioskViewController(store: ConfigStore(), donations: DonationLog.inDocuments(), filesDirectory: docs,
                                        webDirectory: ConfigStore.bundledWebDirectory(), isUITesting: AppDelegate.isUITesting)
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = kiosk
        window.makeKeyAndVisible()
        self.window = window
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = true
    }
}
