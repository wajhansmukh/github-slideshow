import Foundation
import KinGuardCore

/// Localization helpers shared by the app and extensions. Strings live in
/// App/Shared/Localization/{en,ar}.lproj/Localizable.strings, bundled into every target that
/// shows child-facing text. SwiftUI `Text("key")` resolves the same table automatically.
enum L10n {
    static func string(_ key: String, _ english: String) -> String {
        NSLocalizedString(key, tableName: nil, bundle: .main, value: english, comment: "")
    }

    static func format(_ key: String, _ english: String, _ args: CVarArg...) -> String {
        String(format: string(key, english), locale: Locale.current, arguments: args)
    }

    static let localizer: ShieldMessaging.Localizer = { key, english in string(key, english) }

    static func number(_ n: Int) -> String {
        let f = NumberFormatter()
        f.locale = Locale.current
        return f.string(from: NSNumber(value: n)) ?? String(n)
    }

    static func notification(_ n: ChildNotification) -> (title: String, body: String) {
        let k = n.localizationKey
        switch n {
        case .moreTimeApproved(let m):
            return (string(k + ".title", "Request approved"), format(k + ".body", "You have %@ more minutes.", number(m)))
        case .appUnlocked(let m):
            return (string(k + ".title", "Request approved"), format(k + ".body", "The app is unlocked for %@ minutes.", number(m)))
        case .siteUnlocked(let d, let m):
            return (string(k + ".title", "Request approved"), format(k + ".body", "%1$@ is unlocked for %2$@ minutes.", d, number(m)))
        case .requestDenied:
            return (string(k + ".title", "Request declined"), string(k + ".body", "Your parent said no this time."))
        case .budgetWarning(let m):
            return (string(k + ".title", "Screen time almost up"), format(k + ".body", "%@ minutes left today.", number(m)))
        }
    }
}
