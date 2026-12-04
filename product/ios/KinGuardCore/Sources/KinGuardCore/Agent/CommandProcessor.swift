import Foundation

/// Side effects the platform layer must perform after a command was processed.
public enum AgentEffect: Hashable, Sendable {
    /// Re-plan and apply shields + DeviceActivity monitors.
    case reconcileShields
    /// Re-register geofences / location monitoring.
    case updateLocationMonitoring
    /// Get a one-off location fix and send a `location` event.
    case locateNow
    /// Tell the child their request was answered.
    case notifyChild(title: String, body: String)
}

public struct CommandOutcome: Equatable, Sendable {
    public var state: AgentState
    /// Events to send AFTER the effects have been performed (e.g. `policy_applied`).
    public var events: [EventPayload]
    /// Whether to send `{"commandId"}` ack. `policy_update` replies with `policy_applied` instead.
    public var sendAck: Bool
    public var effects: Set<AgentEffect>
}

/// Pure command handling: (state, command) -> (state', events, effects).
public struct CommandProcessor: Sendable {
    public static let defaultMoreTimeMinutes = 15

    public let calendar: Calendar

    public init(calendar: Calendar) { self.calendar = calendar }

    public func handle(_ command: Command, state: AgentState, now: Date) -> CommandOutcome {
        var s = state
        var events: [EventPayload] = []
        var effects: Set<AgentEffect> = []
        var ack = true

        switch command.payload {
        case .policyUpdate(let policy):
            ack = false
            if let current = s.appliedPolicyVersion, policy.version <= current {
                // Stale or duplicate (e.g. delivered by both push and WebSocket): re-confirm current version.
                events.append(.policyApplied(PolicyAppliedData(version: current)))
            } else {
                s = applyPolicy(policy, to: s)
                effects.formUnion([.reconcileShields, .updateLocationMonitoring])
                events.append(.policyApplied(PolicyAppliedData(version: policy.version)))
            }

        case .lockNow(let until):
            s.lock = LockOverride(until: until, commandId: command.id)
            effects.insert(.reconcileShields)

        case .unlock:
            s.lock = nil
            if let p = s.policy, p.paused { s.pauseOverriddenForVersion = p.version }
            effects.insert(.reconcileShields)

        case .locateNow:
            effects.insert(.locateNow)

        case .requestAnswer(let answer):
            let pending = s.pendingRequests.removeValue(forKey: answer.requestId)
            if answer.approved {
                let grant = makeGrant(for: answer, pending: pending, now: now)
                s.grants.append(grant)
                effects.insert(.reconcileShields)
                effects.insert(.notifyChild(title: "Request approved", body: approvalText(grant: grant, now: now)))
            } else {
                effects.insert(.notifyChild(title: "Request declined", body: "Your parent said no this time."))
            }

        case .unknown:
            break // ack so the server stops retrying
        }

        s.prune(now: now)
        return CommandOutcome(state: s, events: events, sendAck: ack, effects: effects)
    }

    /// Applies a policy fetched over REST (pairing, silent push, background refresh).
    /// Returns nil when the policy is not newer than what is applied.
    public func applyFetchedPolicy(_ policy: Policy, state: AgentState) -> AgentState? {
        if let current = state.appliedPolicyVersion, policy.version <= current { return nil }
        return applyPolicy(policy, to: state)
    }

    private func applyPolicy(_ policy: Policy, to state: AgentState) -> AgentState {
        var s = state
        s.policy = policy
        s.appliedPolicyVersion = policy.version
        if s.pauseOverriddenForVersion != policy.version { s.pauseOverriddenForVersion = nil }
        return s
    }

    private func makeGrant(for answer: RequestAnswerData, pending: PendingRequest?, now: Date) -> Grant {
        let minutes = answer.minutes ?? pending?.data.minutes
        let endOfDay = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))!
        func expiry(_ m: Int?) -> Date { m.map { now.addingTimeInterval(TimeInterval(max(1, $0) * 60)) } ?? endOfDay }

        switch pending?.data.kind {
        case .unblockApp?:
            if let key = pending?.ruleKey ?? pending?.data.target.map(RuleKey.app) {
                return Grant(id: answer.requestId, kind: .unblockRule(ruleKey: key), grantedAt: now, expiresAt: expiry(minutes))
            }
            // Target unknown on this device: fall back to a time window.
            return Grant(id: answer.requestId, kind: .moreTime, grantedAt: now, expiresAt: expiry(minutes ?? Self.defaultMoreTimeMinutes))
        case .unblockSite?:
            if let d = pending?.data.target {
                return Grant(id: answer.requestId, kind: .unblockDomain(domain: d), grantedAt: now, expiresAt: expiry(minutes))
            }
            return Grant(id: answer.requestId, kind: .moreTime, grantedAt: now, expiresAt: expiry(minutes ?? Self.defaultMoreTimeMinutes))
        case .moreTime?, nil:
            return Grant(id: answer.requestId, kind: .moreTime, grantedAt: now, expiresAt: expiry(minutes ?? Self.defaultMoreTimeMinutes))
        }
    }

    private func approvalText(grant: Grant, now: Date) -> String {
        let minutes = Int((grant.expiresAt.timeIntervalSince(now) / 60).rounded())
        switch grant.kind {
        case .moreTime: return "You have \(minutes) more minutes."
        case .unblockRule: return "The app is unlocked for \(minutes) minutes."
        case .unblockDomain(let d): return "\(d) is unlocked for \(minutes) minutes."
        }
    }
}
