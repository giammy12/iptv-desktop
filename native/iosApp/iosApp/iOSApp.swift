import SwiftUI
import Shared

@main
struct iOSApp: App {
    init() {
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
