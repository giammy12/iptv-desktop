import SwiftUI
import Shared

@main
struct iOSApp: App {
    init() {
        let defaults = UserDefaults.standard
        let attempts = defaults.integer(forKey: "launch_attempts")
        if attempts >= 2 {
            defaults.removeObject(forKey: "playlist")
            defaults.set(0, forKey: "launch_attempts")
        } else {
            defaults.set(attempts + 1, forKey: "launch_attempts")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) {
            defaults.set(0, forKey: "launch_attempts")
        }
        KoinKt.doInitKoin()
        IosVlcBridge.shared.present = { url, userAgent, referrer in
            VlcPresenter.shared.present(url: url, userAgent: userAgent, referrer: referrer)
        }
        IosVlcBridge.shared.dismiss = {
            VlcPresenter.shared.dismiss()
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
