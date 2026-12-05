import Foundation

/// Local lock created by a `lock_now` command (independent of `policy.paused`).
public struct LockOverride: Codable, Equatable, Sendable {
    public var until: Date?
    public var commandId: String?
    public init(until: Date?, commandId: String? = nil) { self.until = until; self.commandId = commandId }

    public func isActive(at now: Date) -> Bool { until.map { now < $0 } ?? true }
}

/// Usage thresholds reached today, as reported by DeviceActivity threshold events.
/// iOS never gives the app raw usage numbers; we only learn "threshold N minutes was reached".
public struct UsageMarks: Codable, Equatable, Sendable {
    /// "YYYY-MM-DD" (device-local) the marks belong to. Marks for any other day are ignored.
    public var date: String
    /// Highest total-budget threshold (minutes) reached today.
    public var budgetReachedMinutes: Int?
    /// Highest per-rule threshold (minutes) reached today, keyed by rule key.
    public var ruleReachedMinutes: [String: Int]

    public init(date: String, budgetReachedMinutes: Int? = nil, ruleReachedMinutes: [String: Int] = [:]) {
        self.date = date; self.budgetReachedMinutes = budgetReachedMinutes; self.ruleReachedMinutes = ruleReachedMinutes
    }
}

/// A temporary exception granted by a parent through `request_answer`.
public struct Grant: Codable, Equatable, Sendable, Identifiable {
    public enum Kind: Codable, Equatable, Sendable {
        /// Lifts schedule and budget restrictions (not pause/lock) until `expiresAt`.
        case moreTime
        /// Exempts one rule key (e.g. "app:com.example") from shielding until `expiresAt`.
        case unblockRule(ruleKey: String)
        /// Allows one web domain until `expiresAt`.
        case unblockDomain(domain: String)
    }

    public var id: String
    public var kind: Kind
    public var grantedAt: Date
    public var expiresAt: Date

    public init(id: String, kind: Kind, grantedAt: Date, expiresAt: Date) {
        self.id = id; self.kind = kind; self.grantedAt = grantedAt; self.expiresAt = expiresAt
    }

    public func isActive(at now: Date) -> Bool { grantedAt <= now && now < expiresAt }
}

/// A request the child sent and that is waiting for a parent answer. Keyed by the request Event id,
/// which we assume the server uses as `requestId` in `request_answer` (see CONTRACT-NOTES.md).
public struct PendingRequest: Codable, Equatable, Sendable {
    public var eventId: String
    public var data: RequestData
    /// Rule key the request targets, when known (unblock_app).
    public var ruleKey: String?
    public var createdAt: Date

    public init(eventId: String, data: RequestData, ruleKey: String?, createdAt: Date) {
        self.eventId = eventId; self.data = data; self.ruleKey = ruleKey; self.createdAt = createdAt
    }
}

/// Everything the agent persists in the App Group container. Shared by the app and all extensions.
public struct AgentState: Codable, Equatable, Sendable {
    public var policy: Policy?
    public var appliedPolicyVersion: Int?
    public var lock: LockOverride?
    /// When set, `policy.paused` is ignored for this policy version (an `unlock` command arrived
    /// after the pause; a newer policy version clears the override).
    public var pauseOverriddenForVersion: Int?
    public var usage: UsageMarks?
    public var grants: [Grant]
    public var pendingRequests: [String: PendingRequest]
    /// Last computed plan; extensions use it for shield text and threshold lookups.
    public var lastPlan: ShieldPlan?
    /// Activities as last successfully registered with DeviceActivityCenter.
    public var registeredActivities: [ActivitySpec]
    /// `Child.timeZone` (v1.1) learned from pairing or policy. See `ChildTimeZone`.
    public var childTimeZone: String?

    public init() {
        childTimeZone = nil
        policy = nil; appliedPolicyVersion = nil; lock = nil; pauseOverriddenForVersion = nil
        usage = nil; grants = []; pendingRequests = [:]; lastPlan = nil; registeredActivities = []
    }

    /// Drops expired grants and stale requests. Call before persisting.
    public mutating func prune(now: Date, requestTTL: TimeInterval = 24 * 3600) {
        grants.removeAll { $0.expiresAt <= now }
        pendingRequests = pendingRequests.filter { now.timeIntervalSince($0.value.createdAt) < requestTTL }
        if let l = lock, !l.isActive(at: now) { lock = nil }
    }

    /// Records a DeviceActivity threshold. Keeps the max per day.
    public mutating func recordThreshold(_ target: ThresholdTarget, minutes: Int, dayKey: String) {
        var marks = (usage?.date == dayKey) ? usage! : UsageMarks(date: dayKey)
        switch target {
        case .budget:
            marks.budgetReachedMinutes = max(marks.budgetReachedMinutes ?? 0, minutes)
        case .rule(let key):
            marks.ruleReachedMinutes[key] = max(marks.ruleReachedMinutes[key] ?? 0, minutes)
        }
        usage = marks
    }

    /// Whether a new request for the same kind/target was sent recently (anti-spam).
    public func hasRecentRequest(kind: RequestKind, ruleKey: String?, now: Date, within: TimeInterval = 5 * 60) -> Bool {
        pendingRequests.values.contains {
            $0.data.kind == kind && $0.ruleKey == ruleKey && now.timeIntervalSince($0.createdAt) < within
        }
    }
}

public enum ThresholdTarget: Codable, Equatable, Sendable {
    case budget
    case rule(String)
}
