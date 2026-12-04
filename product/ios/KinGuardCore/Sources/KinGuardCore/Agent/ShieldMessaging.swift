import Foundation

/// Child-facing copy for the shield screen and the home screen. Pure so it can be tested and
/// shared with the ShieldConfiguration extension.
public enum ShieldMessaging {
    public struct Copy: Equatable, Sendable {
        public var title: String
        public var subtitle: String
        public var canAskForMoreTime: Bool
    }

    public static func copy(for plan: ShieldPlan?, appName: String?, requestPending: Bool, timeZone: TimeZone = .current) -> Copy {
        let name = appName ?? "This"
        let reasons = plan?.reasons ?? []
        let formatter = DateFormatter()
        formatter.timeZone = timeZone
        formatter.timeStyle = .short
        formatter.dateStyle = .none

        var title = "\(name) is blocked"
        var subtitle = "Your parent set this rule with KinGuard."
        var canAsk = true

        if let r = reasons.first(where: { if case .locked = $0 { return true }; return false }) ?? reasons.first(where: { if case .paused = $0 { return true }; return false }) {
            title = "Device paused"
            switch r {
            case .locked(let until), .paused(let until):
                subtitle = until.map { "Your parent paused this device until \(formatter.string(from: $0))." } ?? "Your parent paused this device."
            default: break
            }
            canAsk = false
        } else if let r = reasons.first(where: { if case .schedule = $0 { return true }; return false }),
                  case let .schedule(_, scheduleName, _, endsAt) = r {
            title = "\(scheduleName)"
            subtitle = "\(name) is available again at \(formatter.string(from: endsAt))."
        } else if let r = reasons.first(where: { if case .budgetExhausted = $0 { return true }; return false }),
                  case let .budgetExhausted(minutes) = r {
            title = "Screen time is up"
            subtitle = "You used today's \(minutes) minutes."
        } else if reasons.contains(where: { if case .appLimitReached = $0 { return true }; return false }) {
            title = "Time limit reached"
            subtitle = "You reached today's limit for \(appName ?? "this app")."
        } else if reasons.contains(where: { if case .approvalRequired = $0 { return true }; return false }) {
            title = "Ask first"
            subtitle = "\(appName ?? "This app") needs a parent's OK."
        }

        if requestPending {
            subtitle += " Request sent. Waiting for your parent."
        }
        return Copy(title: title, subtitle: subtitle, canAskForMoreTime: canAsk && !requestPending)
    }
}
