import Foundation

/// Child-facing copy for the shield screen and the home screen.
///
/// Core stays free of bundles: callers pass a `Localizer` that maps a key (plus English default)
/// to a localized format string. The app and extensions pass one backed by their
/// `Localizable.strings` (en, ar). Dates/numbers are formatted with the given locale so Arabic
/// users get Arabic digits and 12/24h conventions; times are shown in the CHILD's time zone.
public enum ShieldMessaging {
    public typealias Localizer = (_ key: String, _ englishDefault: String) -> String

    public static let english: Localizer = { _, d in d }

    public struct Copy: Equatable, Sendable {
        public var title: String
        public var subtitle: String
        public var canAskForMoreTime: Bool
    }

    public static func copy(for plan: ShieldPlan?, appName: String?, requestPending: Bool,
                            timeZone: TimeZone = TimeZone(identifier: ChildTimeZone.launchDefaultIdentifier)!,
                            locale: Locale = Locale(identifier: "en_US"),
                            localize: Localizer = english) -> Copy {
        let reasons = plan?.reasons ?? []
        let timeFormatter = DateFormatter()
        timeFormatter.timeZone = timeZone
        timeFormatter.locale = locale
        timeFormatter.timeStyle = .short
        timeFormatter.dateStyle = .none
        let numberFormatter = NumberFormatter()
        numberFormatter.locale = locale
        func num(_ n: Int) -> String { numberFormatter.string(from: NSNumber(value: n)) ?? String(n) }
        func fmt(_ key: String, _ english: String, _ args: CVarArg...) -> String {
            String(format: localize(key, english), locale: locale, arguments: args)
        }
        let thisApp = appName ?? localize("shield.thisApp", "This app")

        var title = fmt("shield.blocked.title", "%@ is blocked", thisApp)
        var subtitle = localize("shield.blocked.subtitle", "Your parent set this rule with KinGuard.")
        var canAsk = true

        func first(_ match: (ShieldReason) -> Bool) -> ShieldReason? { reasons.first(where: match) }

        if let r = first({ if case .locked = $0 { return true }; return false })
            ?? first({ if case .paused = $0 { return true }; return false }) {
            title = localize("shield.paused.title", "Device paused")
            var until: Date?
            switch r {
            case .locked(let u), .paused(let u): until = u
            default: break
            }
            subtitle = until.map { fmt("shield.paused.until", "Your parent paused this device until %@.", timeFormatter.string(from: $0)) }
                ?? localize("shield.paused.subtitle", "Your parent paused this device.")
            canAsk = false
        } else if let r = first({ if case .schedule = $0 { return true }; return false }),
                  case let .schedule(_, scheduleName, _, endsAt) = r {
            title = scheduleName
            subtitle = fmt("shield.schedule.subtitle", "%1$@ is available again at %2$@.", thisApp, timeFormatter.string(from: endsAt))
        } else if let r = first({ if case .budgetExhausted = $0 { return true }; return false }),
                  case let .budgetExhausted(minutes) = r {
            title = localize("shield.budget.title", "Screen time is up")
            subtitle = fmt("shield.budget.subtitle", "You used today's %@ minutes.", num(minutes))
        } else if first({ if case .appLimitReached = $0 { return true }; return false }) != nil {
            title = localize("shield.limit.title", "Time limit reached")
            subtitle = fmt("shield.limit.subtitle", "You reached today's limit for %@.", thisApp)
        } else if first({ if case .approvalRequired = $0 { return true }; return false }) != nil {
            title = localize("shield.approval.title", "Ask first")
            subtitle = fmt("shield.approval.subtitle", "%@ needs a parent's OK.", thisApp)
        }

        if requestPending {
            subtitle += " " + localize("shield.requestPending", "Request sent. Waiting for your parent.")
        }
        return Copy(title: title, subtitle: subtitle, canAskForMoreTime: canAsk && !requestPending)
    }
}
