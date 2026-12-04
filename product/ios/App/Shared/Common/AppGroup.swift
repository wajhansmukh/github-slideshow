import Foundation
import KinGuardCore

/// Build-time configuration read from each target's Info.plist (set via xcconfig / project.yml).
enum AppConfig {
    /// Must match the `com.apple.security.application-groups` entitlement of every target.
    static let appGroupId = "group.com.kinguard.child"

    static var apiBaseURL: URL {
        let raw = Bundle.main.object(forInfoDictionaryKey: "KGAPIBaseURL") as? String ?? ""
        return URL(string: raw) ?? URL(string: "https://api.kinguard.invalid")!
    }

    /// "$(AppIdentifierPrefix)com.kinguard.shared": lets the app and extensions share the device token.
    static var keychainAccessGroup: String? {
        Bundle.main.object(forInfoDictionaryKey: "KGKeychainAccessGroup") as? String
    }
}

/// Paths inside the App Group container shared by the app and all extensions.
enum AppGroup {
    static var container: URL {
        guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: AppConfig.appGroupId) else {
            assertionFailure("App Group \(AppConfig.appGroupId) missing from entitlements")
            return FileManager.default.temporaryDirectory
        }
        return url.appendingPathComponent("KinGuard", isDirectory: true)
    }

    static var stateURL: URL { container.appendingPathComponent("state.json") }
    static var tokensURL: URL { container.appendingPathComponent("tokens.json") }
    static var spoolURL: URL { container.appendingPathComponent("spool", isDirectory: true) }

    static var defaults: UserDefaults { UserDefaults(suiteName: AppConfig.appGroupId) ?? .standard }
}
