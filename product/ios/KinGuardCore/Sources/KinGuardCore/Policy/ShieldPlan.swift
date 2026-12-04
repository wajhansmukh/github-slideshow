import Foundation

/// Intermediate, framework-free description of what the device should enforce right now.
/// The app/extension layer translates it into `ManagedSettingsStore` and `DeviceActivityCenter` calls.
public struct ShieldPlan: Codable, Equatable, Sendable {
    public enum Restriction: String, Codable, Sendable {
        /// Only individually blocked rules are shielded.
        case none
        /// Shield every app/category except `exceptionRuleKeys` (allow rules + grants).
        case allowListOnly
        /// Shield every app/category except `exceptionRuleKeys` (grants only; empty for pause/lock).
        case blockAll
    }

    public var restriction: Restriction
    public var reasons: [ShieldReason]
    /// Rule keys whose tokens stay usable while `restriction != .none`.
    public var exceptionRuleKeys: [String]
    /// Rule keys whose tokens are shielded individually (block rules, exhausted limits, approval-required).
    public var blockedRuleKeys: [String]
    public var web: WebFilterPlan
    public var denyAppRemoval: Bool
    /// DeviceActivity monitors that should be registered.
    public var activities: [ActivitySpec]
    /// Rules that cannot be enforced yet because no on-device token selection exists for them.
    public var missingTokenRuleKeys: [String]
    public var warnings: [String]
    /// When the foreground app should recompute the plan next.
    public var nextReevaluation: Date?

    public static let empty = ShieldPlan(restriction: .none, reasons: [], exceptionRuleKeys: [], blockedRuleKeys: [],
                                         web: .none, denyAppRemoval: false, activities: [], missingTokenRuleKeys: [],
                                         warnings: [], nextReevaluation: nil)

    public init(restriction: Restriction, reasons: [ShieldReason], exceptionRuleKeys: [String], blockedRuleKeys: [String],
                web: WebFilterPlan, denyAppRemoval: Bool, activities: [ActivitySpec], missingTokenRuleKeys: [String],
                warnings: [String], nextReevaluation: Date?) {
        self.restriction = restriction; self.reasons = reasons; self.exceptionRuleKeys = exceptionRuleKeys
        self.blockedRuleKeys = blockedRuleKeys; self.web = web; self.denyAppRemoval = denyAppRemoval
        self.activities = activities; self.missingTokenRuleKeys = missingTokenRuleKeys; self.warnings = warnings
        self.nextReevaluation = nextReevaluation
    }
}

public enum ShieldReason: Codable, Equatable, Sendable {
    case locked(until: Date?)
    case paused(until: Date?)
    case schedule(id: String, name: String, mode: ScheduleMode, endsAt: Date)
    case budgetExhausted(minutes: Int)
    case appBlocked(ruleKey: String)
    case appLimitReached(ruleKey: String, minutes: Int)
    case approvalRequired(ruleKey: String)
}

/// Maps to `ManagedSettingsStore.webContent.blockedByFilter`
/// (`WebContentSettings.FilterPolicy`). Domains are normalized hostnames.
public enum WebFilterPlan: Codable, Equatable, Sendable {
    case none
    /// Apple's automatic adult-content filter plus extra blocked domains, minus allowed domains.
    case auto(blocked: [String], allowed: [String])
    /// Block only these domains.
    case specific(blocked: [String])
    /// Block everything except these domains.
    case allowListOnly(allowed: [String])
}

/// One DeviceActivity monitor to register.
public struct ActivitySpec: Codable, Equatable, Sendable {
    public enum Interval: Codable, Equatable, Sendable {
        /// Repeats daily between wall-clock times; may cross midnight (start > end).
        case repeatingDaily(start: LocalTime, end: LocalTime)
        /// Non-repeating, absolute. The extension reacts to `intervalWillEndWarning` fired
        /// `warningMinutes` before `end`, which lets us wake at times < 15 min away even though
        /// DeviceActivity intervals must be at least 15 minutes long.
        case oneShot(start: Date, end: Date, warningMinutes: Int)
    }

    public struct EventSpec: Codable, Equatable, Sendable {
        /// `ActivityEventName.rawValue`.
        public var name: String
        /// Rule key whose token selection the event counts (e.g. budget.scope, app:...).
        public var tokenRuleKey: String
        public var thresholdMinutes: Int
        public init(name: String, tokenRuleKey: String, thresholdMinutes: Int) {
            self.name = name; self.tokenRuleKey = tokenRuleKey; self.thresholdMinutes = thresholdMinutes
        }
    }

    /// `ActivityName.rawValue`.
    public var name: String
    public var interval: Interval
    public var events: [EventSpec]

    public init(name: String, interval: Interval, events: [EventSpec] = []) {
        self.name = name; self.interval = interval; self.events = events
    }
}
