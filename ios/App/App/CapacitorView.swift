import SwiftUI
import Capacitor

/**
 * Native recording guard:
 *  - iOS cannot block screen capture; UIScreen.isCaptured is the reliable
 *    detection signal (also covers AirPlay mirroring).
 *  - The plugin broadcasts capture state to the web layer, which pauses audio,
 *    blocks playback, shows the recording overlay, and logs the event.
 */
@objc(PlaybackGuardPlugin)
public class PlaybackGuardPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PlaybackGuardPlugin"
    public let jsName = "PlaybackGuard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise)
    ]

    private var captureObserver: NSObjectProtocol?

    override public func load() {
        captureObserver = NotificationCenter.default.addObserver(
            forName: UIScreen.capturedDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.broadcastCaptureState()
        }
        broadcastCaptureState()
    }

    @objc func enable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.broadcastCaptureState()
            call.resolve(["enabled": true, "capturing": UIScreen.main.isCaptured])
        }
    }

    private func broadcastCaptureState() {
        notifyListeners("captureStateChanged", data: ["capturing": UIScreen.main.isCaptured])
    }

    deinit {
        if let observer = captureObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        PlaybackBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Registers the app-local PlaybackGuard plugin before the web layer loads.
final class PlaybackBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PlaybackGuardPlugin())
    }
}
