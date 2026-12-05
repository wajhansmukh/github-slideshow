import Foundation

/// Hints passed by DeviceActivity callbacks. Callbacks can fire a little before the wall-clock
/// boundary, so a schedule that is "ending" is excluded, and one that is "starting" is evaluated
/// slightly in the future.
public struct PlanHints: Equatable, Sendable {
    public var startingScheduleIds: Set<String>
    public var endingScheduleIds: Set<String>

    public init(startingScheduleIds: Set<String> = [], endingScheduleIds: Set<String> = []) {
        self.startingScheduleIds = startingScheduleIds; self.endingScheduleIds = endingScheduleIds
    }

    public static let none = PlanHints()
}

/// Maps a contract `Policy` + local agent state to a `ShieldPlan`.
///
/// Precedence (documented in CONTRACT-NOTES.md):
/// 1. `lock_now` or active `paused`  -> block all, no exceptions.
/// 2. active `block_all` schedule      -> block all, except parent-approved unblock grants.
/// 3. active `allow_list_only` schedule or exhausted daily budget
///                                    -> block all except `allow` rules, always-allowed and grants.
/// 4. otherwise                        -> only individually blocked rules.
/// An active `more_time` grant suspends 2 and 3 (never 1).
/// Individual block / limit / approval rules apply in every mode.
public struct ShieldPlanner: Sendable {
    public static let maxActivities = 20          // DeviceActivityCenter monitor limit
    public static let maxWebDomains = 50          // WebContentSettings domain set limit
    public static let minimumIntervalMinutes = 15 // DeviceActivitySchedule minimum
    public static let budgetWarningMinutes = 5
    public static let earlyFireTolerance: TimeInterval = 60

    public let calendar: Calendar
    public let evaluator: ScheduleEvaluator

    public let antiBypass: AntiBypassSettings

    public init(calendar: Calendar, antiBypass: AntiBypassSettings = .strong) {
        self.calendar = calendar
        self.evaluator = ScheduleEvaluator(calendar: calendar)
        self.antiBypass = antiBypass
    }

    // MARK: - Public helpers

    public func isPaused(policy: Policy, state: AgentState, now: Date) -> Bool {
        guard policy.paused, state.pauseOverriddenForVersion != policy.version else { return false }
        return policy.pausedUntil.map { now < $0 } ?? true
    }

    /// Daily budget plus today's bonus. The bonus only counts if the policy was updated today
    /// (device-local), because "today" is otherwise ambiguous across time zones.
    public func effectiveBudgetMinutes(policy: Policy, now: Date) -> Int? {
        guard let daily = policy.dailyBudgetMinutes else { return nil }
        let bonus = evaluator.dayKey(for: policy.updatedAt) == evaluator.dayKey(for: now) ? max(0, policy.bonusMinutesToday) : 0
        return max(0, daily) + bonus
    }

    public static func normalizeDomain(_ raw: String) -> String? {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if let r = s.range(of: "://") { s = String(s[r.upperBound...]) }
        if let i = s.firstIndex(where: { "/?#".contains($0) }) { s = String(s[..<i]) }
        if let i = s.lastIndex(of: "@") { s = String(s[s.index(after: i)...]) }
        if let i = s.lastIndex(of: ":") { s = String(s[..<i]) }
        if s.hasPrefix("*.") { s.removeFirst(2) }
        while s.hasPrefix(".") { s.removeFirst() }
        while s.hasSuffix(".") { s.removeLast() }
        guard !s.isEmpty, s.contains("."),
              s.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == ".") }) else { return nil }
        return s
    }

    // MARK: - Planning

    public func plan(state: AgentState, now: Date, availableTokenKeys: Set<String>, hints: PlanHints = .none) -> ShieldPlan {
        guard let policy = state.policy else { return .empty }

        var reasons: [ShieldReason] = []
        var warnings: [String] = []
        var missing: [String] = []
        let today = evaluator.dayKey(for: now)
        let marks = state.usage?.date == today ? state.usage : nil

        // Grants
        let activeGrants = state.grants.filter { $0.isActive(at: now) }
        let moreTimeActive = activeGrants.contains { $0.kind == .moreTime }
        var grantedRules: [String] = []
        var grantedDomains: [String] = []
        for g in activeGrants {
            switch g.kind {
            case .moreTime: break
            case .unblockRule(let key): grantedRules.append(key)
            case .unblockDomain(let d): if let n = Self.normalizeDomain(d) { grantedDomains.append(n) }
            }
        }

        // 1. Lock / pause
        let locked = state.lock?.isActive(at: now) == true
        if locked { reasons.append(.locked(until: state.lock?.until)) }
        let paused = isPaused(policy: policy, state: state, now: now)
        if paused { reasons.append(.paused(until: policy.pausedUntil)) }

        // 2. Schedules
        var validSchedules: [Schedule] = []
        for s in policy.schedules {
            if let issue = evaluator.validate(s) { warnings.append("Ignoring invalid schedule \(s.id): \(issue)") }
            else { validSchedules.append(s) }
        }
        var activeWindows = evaluator.activeWindows(validSchedules.filter { !hints.endingScheduleIds.contains($0.id) }, at: now)
        for s in validSchedules where hints.startingScheduleIds.contains(s.id)
            && !hints.endingScheduleIds.contains(s.id)
            && !activeWindows.contains(where: { $0.schedule.id == s.id }) {
            if let w = evaluator.activeWindows([s], at: now.addingTimeInterval(Self.earlyFireTolerance)).first {
                activeWindows.append(w)
            }
        }
        if moreTimeActive { activeWindows = [] }
        for w in activeWindows {
            reasons.append(.schedule(id: w.schedule.id, name: w.schedule.name, mode: w.schedule.mode, endsAt: w.end))
        }

        // 3. Budget
        let budget = effectiveBudgetMinutes(policy: policy, now: now)
        var budgetExhausted = false
        if let b = budget, !moreTimeActive {
            if b == 0 || (marks?.budgetReachedMinutes ?? -1) >= b {
                budgetExhausted = true
                reasons.append(.budgetExhausted(minutes: b))
            }
        }

        // 4. Per-app rules (iOS only; other platforms' rules are ignored on this device)
        let iosRules = policy.appRules.filter { $0.platform == .ios }
        var allowKeys: [String] = []
        var blockedKeys: [String] = []
        for rule in iosRules {
            let key = RuleKey.app(rule.appId)
            let needsApproval = rule.requiresApproval == true
            if grantedRules.contains(key) { continue }
            switch rule.action {
            case .allow:
                if needsApproval { blockedKeys.append(key); reasons.append(.approvalRequired(ruleKey: key)) }
                else { allowKeys.append(key) }
            case .block:
                blockedKeys.append(key); reasons.append(.appBlocked(ruleKey: key))
            case .limit:
                if let limit = rule.dailyLimitMinutes, (marks?.ruleReachedMinutes[key] ?? -1) >= limit || limit == 0 {
                    blockedKeys.append(key); reasons.append(.appLimitReached(ruleKey: key, minutes: limit))
                } else if needsApproval {
                    blockedKeys.append(key); reasons.append(.approvalRequired(ruleKey: key))
                }
            case .unknown:
                warnings.append("Ignoring app rule \(rule.appId) with unknown action")
            }
        }

        // Web categories other than `adult` can only be enforced through on-device category/app picks.
        var webCategoryKeys: [String] = policy.web.knownCategories.filter { $0 != .adult }.map(RuleKey.webCategory)
        if policy.web.blockVpnAndProxyApps { webCategoryKeys.append(RuleKey.webCategory(.proxyVpn)) }
        for key in unique(webCategoryKeys) {
            if availableTokenKeys.contains(key) { blockedKeys.append(key) } else { missing.append(key) }
        }

        // 5. Restriction
        let restriction: ShieldPlan.Restriction
        var exceptions: [String]
        if locked || paused {
            restriction = .blockAll; exceptions = []
        } else if activeWindows.contains(where: { $0.schedule.mode == .blockAll }) {
            restriction = .blockAll; exceptions = grantedRules
        } else if budgetExhausted || activeWindows.contains(where: { $0.schedule.mode == .allowListOnly }) {
            restriction = .allowListOnly; exceptions = allowKeys + [RuleKey.alwaysAllowed] + grantedRules
        } else {
            restriction = .none; exceptions = []
        }

        // Token availability
        let blockedResolved = unique(blockedKeys).filter { key in
            if availableTokenKeys.contains(key) { return true }
            if !key.hasPrefix("webcat:") { missing.append(key) }
            return false
        }
        let exceptionsResolved = unique(exceptions).filter { key in
            if availableTokenKeys.contains(key) { return true }
            if key != RuleKey.alwaysAllowed { missing.append(key) }
            return false
        }
        // Allow rules without tokens are worth surfacing even when no restriction is active.
        for key in allowKeys where !availableTokenKeys.contains(key) { missing.append(key) }

        // 6. Web filter
        let allowDomains = unique((policy.web.allowDomains.compactMap(Self.normalizeDomain)) + grantedDomains)
        let allowSet = Set(allowDomains)
        let blockDomains = unique(policy.web.blockDomains.compactMap(Self.normalizeDomain)).filter { !allowSet.contains($0) }
        let wantsAdultFilter = policy.web.knownCategories.contains(.adult) || policy.web.safeSearch
        var web: WebFilterPlan
        switch restriction {
        case .blockAll:
            web = .allowListOnly(allowed: (locked || paused) ? [] : unique(grantedDomains))
        case .allowListOnly:
            web = .allowListOnly(allowed: allowDomains)
        case .none:
            if wantsAdultFilter { web = .auto(blocked: blockDomains, allowed: allowDomains) }
            else if !blockDomains.isEmpty { web = .specific(blocked: blockDomains) }
            else { web = .none }
        }
        web = capped(web, warnings: &warnings)
        if policy.web.safeSearch { warnings.append("safeSearch is approximated with Apple's adult-content filter on iOS") }
        if policy.web.youtubeRestricted { warnings.append("youtubeRestricted cannot be enforced through the Screen Time API") }

        // 7. DeviceActivity monitors
        var activities: [ActivitySpec] = []
        var dailyEvents: [ActivitySpec.EventSpec] = []
        if let b = budget, b > 0 {
            if availableTokenKeys.contains(RuleKey.budgetScope) {
                dailyEvents.append(.init(name: ActivityEventName.budget.rawValue, tokenRuleKey: RuleKey.budgetScope, thresholdMinutes: min(b, 1439)))
                if b > Self.budgetWarningMinutes {
                    dailyEvents.append(.init(name: ActivityEventName.budgetWarning.rawValue, tokenRuleKey: RuleKey.budgetScope,
                                             thresholdMinutes: min(b, 1439) - Self.budgetWarningMinutes))
                }
            } else {
                missing.append(RuleKey.budgetScope)
            }
        }
        for rule in iosRules where rule.action == .limit {
            let key = RuleKey.app(rule.appId)
            guard let limit = rule.dailyLimitMinutes, limit > 0, availableTokenKeys.contains(key) else { continue }
            dailyEvents.append(.init(name: ActivityEventName.limit(ruleKey: key).rawValue, tokenRuleKey: key, thresholdMinutes: min(limit, 1439)))
        }
        let midnight = LocalTime(hour: 0, minute: 0)!
        let lastMinute = LocalTime(hour: 23, minute: 59)!
        activities.append(ActivitySpec(name: ActivityName.daily.rawValue, interval: .repeatingDaily(start: midnight, end: lastMinute), events: dailyEvents))

        // Wake-up for the nearest expiry (lock, pause, grant). Only the nearest is needed because
        // every callback re-plans and re-registers.
        var expiries: [Date] = []
        if locked, let u = state.lock?.until { expiries.append(u) }
        if paused, let u = policy.pausedUntil { expiries.append(u) }
        expiries += activeGrants.map(\.expiresAt)
        // Schedules too short for their own monitor still need a wake-up.
        var shortSchedules: [Schedule] = []

        let scheduleSlots = Self.maxActivities - 2 // reserve daily + wake
        var registered = 0
        for s in validSchedules.sorted(by: { $0.id < $1.id }) {
            guard let start = LocalTime(s.start), let duration = evaluator.durationMinutes(of: s) else { continue }
            if duration < Self.minimumIntervalMinutes {
                warnings.append("Schedule \(s.id) is shorter than \(Self.minimumIntervalMinutes) min; it is enforced only via wake-ups")
                shortSchedules.append(s)
                continue
            }
            guard registered < scheduleSlots else {
                warnings.append("Schedule \(s.id) exceeds the DeviceActivity monitor limit; enforced only via wake-ups")
                shortSchedules.append(s)
                continue
            }
            let end: LocalTime
            if duration >= 24 * 60 {
                // Full-day block: DeviceActivity cannot express start == end, end one minute early.
                let m = (start.minutesSinceMidnight + 24 * 60 - 1) % (24 * 60)
                end = LocalTime(hour: m / 60, minute: m % 60)!
            } else {
                end = LocalTime(s.end)!
            }
            activities.append(ActivitySpec(name: ActivityName.schedule(id: s.id).rawValue, interval: .repeatingDaily(start: start, end: end)))
            registered += 1
        }
        if let t = evaluator.nextTransition(after: now, schedules: shortSchedules) { expiries.append(t) }

        if let target = expiries.filter({ $0 > now }).min() {
            let start = calendar.date(byAdding: .minute, value: -Self.minimumIntervalMinutes, to: target)!
            let end = calendar.date(byAdding: .minute, value: Self.minimumIntervalMinutes, to: target)!
            activities.append(ActivitySpec(name: ActivityName.wake.rawValue,
                                           interval: .oneShot(start: start, end: end, warningMinutes: Self.minimumIntervalMinutes)))
        }

        // 8. Next foreground re-evaluation
        var candidates = expiries.filter { $0 > now }
        if let t = evaluator.nextTransition(after: now, schedules: validSchedules) { candidates.append(t) }
        if let midnightNext = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) { candidates.append(midnightNext) }

        return ShieldPlan(restriction: restriction,
                          reasons: reasons,
                          exceptionRuleKeys: exceptionsResolved,
                          blockedRuleKeys: blockedResolved,
                          web: web,
                          antiBypass: antiBypass,
                          activities: activities,
                          missingTokenRuleKeys: unique(missing),
                          warnings: warnings,
                          nextReevaluation: candidates.min())
    }

    // MARK: - Private

    private func capped(_ plan: WebFilterPlan, warnings: inout [String]) -> WebFilterPlan {
        func cap(_ list: [String], _ label: String) -> [String] {
            guard list.count > Self.maxWebDomains else { return list }
            warnings.append("\(label) has \(list.count) domains; only the first \(Self.maxWebDomains) are enforced on iOS")
            return Array(list.prefix(Self.maxWebDomains))
        }
        switch plan {
        case .none: return .none
        case .auto(let b, let a): return .auto(blocked: cap(b, "blockDomains"), allowed: cap(a, "allowDomains"))
        case .specific(let b): return .specific(blocked: cap(b, "blockDomains"))
        case .allowListOnly(let a): return .allowListOnly(allowed: cap(a, "allowDomains"))
        }
    }

    private func unique(_ list: [String]) -> [String] {
        var seen = Set<String>()
        return list.filter { seen.insert($0).inserted }
    }
}
