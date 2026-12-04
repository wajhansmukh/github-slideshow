import Foundation

/// Stable string keys that connect contract rules to the opaque Screen Time tokens a parent picks
/// on the child device with `FamilyActivityPicker`. The app stores one `FamilyActivitySelection`
/// per key in the App Group (see App/Shared/TokenStore.swift).
///
/// Apple never exposes a bundle id -> ApplicationToken mapping, so a contract `AppRule` with a
/// bundle id can only be enforced once a parent has picked the matching app on this device.
public enum RuleKey {
    /// Per contract AppRule (iOS platform), e.g. "app:com.google.ios.youtube".
    public static func app(_ appId: String) -> String { "app:\(appId)" }
    /// Category/app selection standing in for a contract web category, e.g. "webcat:social_media".
    public static func webCategory(_ c: WebCategory) -> String { "webcat:\(c.rawValue)" }
    /// What counts toward the daily screen-time budget (parent should select all categories).
    public static let budgetScope = "budget.scope"
    /// Apps that stay usable during allow-list-only schedules / when the budget is used up, in
    /// addition to contract `allow` rules. Local-only convenience for apps with no bundle id rule.
    public static let alwaysAllowed = "local.alwaysAllowed"

    public static func appId(fromRuleKey key: String) -> String? {
        key.hasPrefix("app:") ? String(key.dropFirst(4)) : nil
    }
}

/// Names of DeviceActivity monitors and events. Kept here so the app and the monitor extension
/// agree, and so parsing is unit-testable.
public enum ActivityName: Equatable, Sendable {
    /// Daily repeating monitor per contract schedule.
    case schedule(id: String)
    /// Midnight-to-midnight monitor that carries budget and per-app limit threshold events.
    case daily
    /// One-shot monitor used to wake the extension when a pause/lock/grant expires.
    case wake

    public static let prefix = "kg."

    public var rawValue: String {
        switch self {
        case .schedule(let id): return "kg.schedule.\(id)"
        case .daily: return "kg.daily"
        case .wake: return "kg.wake"
        }
    }

    public init?(rawValue: String) {
        if rawValue == "kg.daily" { self = .daily }
        else if rawValue == "kg.wake" { self = .wake }
        else if rawValue.hasPrefix("kg.schedule.") { self = .schedule(id: String(rawValue.dropFirst("kg.schedule.".count))) }
        else { return nil }
    }
}

public enum ActivityEventName: Equatable, Sendable {
    case budget
    case budgetWarning
    case limit(ruleKey: String)

    public var rawValue: String {
        switch self {
        case .budget: return "kg.budget"
        case .budgetWarning: return "kg.budget.warn"
        case .limit(let key): return "kg.limit.\(key)"
        }
    }

    public init?(rawValue: String) {
        if rawValue == "kg.budget" { self = .budget }
        else if rawValue == "kg.budget.warn" { self = .budgetWarning }
        else if rawValue.hasPrefix("kg.limit.") { self = .limit(ruleKey: String(rawValue.dropFirst("kg.limit.".count))) }
        else { return nil }
    }
}
