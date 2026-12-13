import Foundation
import AVFoundation
import Capacitor

@objc(AcousticAudioSessionPlugin)
public class AcousticAudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AcousticAudioSessionPlugin"
    public let jsName = "AcousticAudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepareAcousticPlayAlong", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "teardownAudioSession", returnType: CAPPluginReturnPromise)
    ]

    @objc func prepareAcousticPlayAlong(_ call: CAPPluginCall) {
        let session = AVAudioSession.sharedInstance()
        do {
            // Use .measurement mode to disable Apple voice AGC/processing and route playback to speaker (never earpiece)
            try session.setCategory(
                .playAndRecord,
                mode: .measurement,
                options: [.defaultToSpeaker, .allowBluetoothA2DP]
            )
            try session.setPreferredIOBufferDuration(0.005)
            try session.setActive(true)
            call.resolve([
                "route": "speaker",
                "sampleRate": session.sampleRate
            ])
        } catch {
            call.reject("Failed to configure AVAudioSession: \(error.localizedDescription)")
        }
    }

    @objc func teardownAudioSession(_ call: CAPPluginCall) {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setActive(false, options: .notifyOthersOnDeactivation)
        } catch {
            // Ignore deactivation errors if audio playback is still draining
        }
        call.resolve()
    }
}
