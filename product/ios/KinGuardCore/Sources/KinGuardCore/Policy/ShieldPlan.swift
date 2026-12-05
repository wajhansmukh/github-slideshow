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
    public var antiBypass: AntiBypassSettings
    /// DeviceActivity monitors that should be registered.
    public var activities: [ActivitySpec]
    /// Rules that cannot be enforced yet because no on-device token selection exists for them.
    public var missingTokenRuleKeys: [String]
    public var warnings: [String]
    /// When the foreground app should recompute the plan next.
    public var nextReevaluation: Date?

    public static let empty = ShieldPlan(restriction: .none, reasons: [], exceptionRuleKeys: [], blockedRuleKeys: [],
                                         web: .none, antiBypass: .off, activities: [], missingTokenRuleKeys: [],
                                         warnings: [], nextReevaluation: nil)

    public init(restriction: Restriction, reasons: [ShieldReason], exceptionRuleKeys: [String], blockedRuleKeys: [String],
                web: WebFilterPlan, antiBypass: AntiBypassSettings, activities: [ActivitySpec], missingTokenRuleKeys: [String],
                warnings: [String], nextReevaluation: Date?) {
        self.restriction = restriction; self.reasons = reasons; self.exceptionRuleKeys = exceptionRuleKeys
        self.blockedRuleKeys = blockedRuleKeys; self.web = web; self.antiBypass = antiBypass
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

/// Device-wide anti-bypass restrictions available through ManagedSettings (no MDM needed).
/// The contract Policy has no fields for these yet, so the device applies the local `strong`
/// profile while paired (see README "Anti-bypass" and CONTRACT-NOTES.md).
public struct AntiBypassSettings: Codable, Equatable, Sendable {
    /// `store.application.denyAppRemoval`: no app (including KinGuard) can be deleted.
    public var denyAppRemoval: Bool
    /// `store.application.denyAppInstallation`: App Store installs blocked entirely.
    public var denyAppInstallation: Bool
    /// `store.account.lockAccounts`: cannot add/remove accounts (e.g. a second Apple ID).
    public var lockAccounts: Bool
    /// `store.passcode.lockPasscode`: device passcode cannot be changed or removed.
    public var lockPasscode: Bool
    /// `store.dateAndTime.requireAutomaticDateAndTime`: blocks clock-change bypass of schedules.
    public var requireAutomaticDateAndTime: Bool
    /// `store.cellular.lockESIM` / `lockCellularPlan`.
    public var lockCellular: Bool

    public init(denyAppRemoval: Bool, denyAppInstallation: Bool, lockAccounts: Bool, lockPasscode: Bool,
                requireAutomaticDateAndTime: Bool, lockCellular: Bool) {
        self.denyAppRemoval = denyAppRemoval; self.denyAppInstallation = denyAppInstallation
        self.lockAccounts = lockAccounts; self.lockPasscode = lockPasscode
        self.requireAutomaticDateAndTime = requireAutomaticDateAndTime; self.lockCellular = lockCellular
    }

    public static let off = AntiBypassSettings(denyAppRemoval: false, denyAppInstallation: false, lockAccounts: false,
                                               lockPasscode: false, requireAutomaticDateAndTime: false, lockCellular: false)
    /// Strongest profile that still lets the child install apps (installs are better handled by
    /// `requiresApproval` rules / Apple's Ask to Buy).
    public static let strong = AntiBypassSettings(denyAppRemoval: true, denyAppInstallation: false, lockAccounts: true,
                                                  lockPasscode: true, requireAutomaticDateAndTime: true, lockCellular: true)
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
