import XCTest
@testable import KinGuardCore

final class ShieldPlannerTests: XCTestCase {
    let cal = TestSupport.calendar()
    lazy var planner = ShieldPlanner(calendar: cal)

    // Monday 2026-12-07
    func d(_ day: Int, _ h: Int, _ m: Int = 0, _ s: Int = 0) -> Date {
        TestSupport.date(2026, 12, day, h, m, calendar: cal).addingTimeInterval(TimeInterval(s))
    }

    let bedtime = Schedule(id: "bed", name: "Bedtime", days: [0, 1, 2, 3, 4], start: "21:00", end: "07:00", mode: .blockAll)
    let school = Schedule(id: "school", name: "School", days: [1, 2, 3, 4, 5], start: "08:00", end: "15:00", mode: .allowListOnly)
    let eduRule = AppRule(appId: "com.edu", platform: .ios, action: .allow)
    let gameRule = AppRule(appId: "com.game", platform: .ios, action: .block)
    let allTokens: Set<String> = ["app:com.edu", "app:com.game", "app:com.video", RuleKey.alwaysAllowed, RuleKey.budgetScope]

    // MARK: Basics

    func testNoPolicyGivesEmptyPlan() {
        XCTAssertEqual(planner.plan(state: AgentState(), now: d(7, 12), availableTokenKeys: []), .empty)
    }

    func testIdleOnlyBlocksIndividualRulesAndIgnoresOtherPlatforms() {
        let android = AppRule(appId: "com.android.game", platform: .android, action: .block)
        let p = TestSupport.policy(schedules: [bedtime], appRules: [eduRule, gameRule, android])
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 12), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .none)
        XCTAssertEqual(plan.blockedRuleKeys, ["app:com.game"])
        XCTAssertEqual(plan.exceptionRuleKeys, [])
        XCTAssertTrue(plan.reasons.contains(.appBlocked(ruleKey: "app:com.game")))
        XCTAssertFalse(plan.missingTokenRuleKeys.contains("app:com.android.game"))
        XCTAssertEqual(plan.web, .none)
    }

    // MARK: Schedules

    func testBlockAllScheduleIgnoresAllowRules() {
        let p = TestSupport.policy(schedules: [bedtime], appRules: [eduRule, gameRule])
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 22), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .blockAll)
        XCTAssertEqual(plan.exceptionRuleKeys, [])
        XCTAssertTrue(plan.reasons.contains(.schedule(id: "bed", name: "Bedtime", mode: .blockAll, endsAt: d(8, 7))))
        XCTAssertEqual(plan.web, .allowListOnly(allowed: []))
        XCTAssertEqual(plan.blockedRuleKeys, ["app:com.game"])
    }

    func testOvernightScheduleStillActiveNextMorning() {
        let p = TestSupport.policy(schedules: [bedtime])
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: d(8, 6, 59), availableTokenKeys: allTokens).restriction, .blockAll)
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: d(8, 7, 0), availableTokenKeys: allTokens).restriction, .none)
        // Friday night is not in days [0-4]; Saturday 01:00 is free.
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: d(12, 1), availableTokenKeys: allTokens).restriction, .none)
    }

    func testAllowListOnlyScheduleKeepsAllowRulesAndAllowDomains() {
        let web = WebPolicy(blockedCategories: ["adult"], allowDomains: ["https://Khanacademy.org/math", "wikipedia.org"], blockDomains: ["games.com"])
        let p = TestSupport.policy(schedules: [school], appRules: [eduRule, gameRule], web: web)
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 10), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .allowListOnly)
        XCTAssertEqual(Set(plan.exceptionRuleKeys), ["app:com.edu", RuleKey.alwaysAllowed])
        XCTAssertEqual(plan.web, .allowListOnly(allowed: ["khanacademy.org", "wikipedia.org"]))
    }

    func testBlockAllWinsOverAllowListOnlyWhenOverlapping() {
        let lateSchool = Schedule(id: "late", name: "Study", days: [1], start: "20:00", end: "23:00", mode: .allowListOnly)
        let p = TestSupport.policy(schedules: [bedtime, lateSchool], appRules: [eduRule])
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 22), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .blockAll)
        XCTAssertEqual(plan.reasons.filter { if case .schedule = $0 { return true }; return false }.count, 2)
    }

    func testStartingHintToleratesEarlyCallback() {
        let p = TestSupport.policy(schedules: [bedtime])
        let early = d(7, 20, 59, 30)
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: early, availableTokenKeys: allTokens).restriction, .none)
        let hinted = planner.plan(state: TestSupport.state(p), now: early, availableTokenKeys: allTokens,
                                  hints: PlanHints(startingScheduleIds: ["bed"]))
        XCTAssertEqual(hinted.restriction, .blockAll)
    }

    func testEndingHintToleratesEarlyCallback() {
        let p = TestSupport.policy(schedules: [bedtime])
        let early = d(8, 6, 59, 30)
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: early, availableTokenKeys: allTokens).restriction, .blockAll)
        let hinted = planner.plan(state: TestSupport.state(p), now: early, availableTokenKeys: allTokens,
                                  hints: PlanHints(endingScheduleIds: ["bed"]))
        XCTAssertEqual(hinted.restriction, .none)
    }

    // MARK: Pause / lock

    func testPausedBlocksEverythingWithoutExceptions() {
        let p = TestSupport.policy(appRules: [eduRule], paused: true)
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 12), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .blockAll)
        XCTAssertEqual(plan.exceptionRuleKeys, [])
        XCTAssertTrue(plan.reasons.contains(.paused(until: nil)))
    }

    func testPausedUntilInThePastIsIgnored() {
        let p = TestSupport.policy(paused: true, pausedUntil: d(7, 11))
        XCTAssertEqual(planner.plan(state: TestSupport.state(p), now: d(7, 12), availableTokenKeys: allTokens).restriction, .none)
    }

    func testPausedUntilSchedulesWakeUp() {
        let p = TestSupport.policy(paused: true, pausedUntil: d(7, 12, 5))
        let plan = planner.plan(state: TestSupport.state(p), now: d(7, 12), availableTokenKeys: allTokens)
        let wake = plan.activities.first { $0.name == ActivityName.wake.rawValue }
        XCTAssertEqual(wake?.interval, .oneShot(start: d(7, 11, 50), end: d(7, 12, 20), warningMinutes: 15))
        XCTAssertEqual(plan.nextReevaluation, d(7, 12, 5))
    }

    func testUnlockOverrideIgnoresPauseForThatVersionOnly() {
        let p = TestSupport.policy(version: 4, paused: true)
        var s = TestSupport.state(p)
        s.pauseOverriddenForVersion = 4
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens).restriction, .none)
        s.policy?.version = 5
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens).restriction, .blockAll)
    }

    func testLockOverridesMoreTimeGrant() {
        var s = TestSupport.state(TestSupport.policy(schedules: [bedtime]))
        s.lock = LockOverride(until: nil)
        s.grants = [Grant(id: "g", kind: .moreTime, grantedAt: d(7, 21, 30), expiresAt: d(7, 22, 30))]
        let plan = planner.plan(state: s, now: d(7, 22), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .blockAll)
        XCTAssertTrue(plan.reasons.contains(.locked(until: nil)))
    }

    // MARK: Budget

    func testBudgetExhaustedUsesAllowList() {
        var s = TestSupport.state(TestSupport.policy(appRules: [eduRule], budget: 60))
        s.recordThreshold(.budget, minutes: 60, dayKey: "2026-12-07")
        let plan = planner.plan(state: s, now: d(7, 18), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .allowListOnly)
        XCTAssertTrue(plan.reasons.contains(.budgetExhausted(minutes: 60)))
        XCTAssertTrue(plan.exceptionRuleKeys.contains("app:com.edu"))
    }

    func testYesterdaysUsageDoesNotCount() {
        var s = TestSupport.state(TestSupport.policy(budget: 60))
        s.recordThreshold(.budget, minutes: 60, dayKey: "2026-12-06")
        XCTAssertEqual(planner.plan(state: s, now: d(7, 18), availableTokenKeys: allTokens).restriction, .none)
    }

    func testBonusMinutesOnlyCountWhenUpdatedToday() {
        var s = TestSupport.state(TestSupport.policy(updatedAt: d(7, 17), budget: 60, bonus: 30))
        s.recordThreshold(.budget, minutes: 60, dayKey: "2026-12-07")
        XCTAssertEqual(planner.plan(state: s, now: d(7, 18), availableTokenKeys: allTokens).restriction, .none)
        XCTAssertEqual(planner.effectiveBudgetMinutes(policy: s.policy!, now: d(7, 18)), 90)

        s.policy?.updatedAt = d(6, 17) // stale bonus from yesterday
        XCTAssertEqual(planner.plan(state: s, now: d(7, 18), availableTokenKeys: allTokens).restriction, .allowListOnly)
    }

    func testZeroBudgetBlocksImmediately() {
        let s = TestSupport.state(TestSupport.policy(budget: 0))
        XCTAssertEqual(planner.plan(state: s, now: d(7, 9), availableTokenKeys: allTokens).restriction, .allowListOnly)
    }

    func testBudgetEventsRegisteredWhenScopePicked() {
        let s = TestSupport.state(TestSupport.policy(budget: 120))
        let plan = planner.plan(state: s, now: d(7, 9), availableTokenKeys: allTokens)
        let daily = plan.activities.first { $0.name == ActivityName.daily.rawValue }!
        XCTAssertEqual(daily.events, [
            .init(name: "kg.budget", tokenRuleKey: RuleKey.budgetScope, thresholdMinutes: 120),
            .init(name: "kg.budget.warn", tokenRuleKey: RuleKey.budgetScope, thresholdMinutes: 115),
        ])
        let noScope = planner.plan(state: s, now: d(7, 9), availableTokenKeys: [])
        XCTAssertTrue(noScope.missingTokenRuleKeys.contains(RuleKey.budgetScope))
        XCTAssertEqual(noScope.activities.first { $0.name == "kg.daily" }?.events, [])
    }

    // MARK: Grants

    func testMoreTimeGrantSuspendsScheduleAndBudget() {
        var s = TestSupport.state(TestSupport.policy(schedules: [bedtime], budget: 30))
        s.recordThreshold(.budget, minutes: 30, dayKey: "2026-12-07")
        s.grants = [Grant(id: "g", kind: .moreTime, grantedAt: d(7, 21, 50), expiresAt: d(7, 22, 5))]
        let plan = planner.plan(state: s, now: d(7, 22), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .none)
        // Wake-up at grant expiry so shields return even if the app is not running.
        XCTAssertEqual(plan.activities.first { $0.name == "kg.wake" }?.interval,
                       .oneShot(start: d(7, 21, 50), end: d(7, 22, 20), warningMinutes: 15))
        // After expiry the schedule applies again.
        XCTAssertEqual(planner.plan(state: s, now: d(7, 22, 5), availableTokenKeys: allTokens).restriction, .blockAll)
    }

    func testUnblockGrantExemptsRuleEvenDuringBlockAllSchedule() {
        var s = TestSupport.state(TestSupport.policy(schedules: [bedtime], appRules: [gameRule]))
        s.grants = [Grant(id: "g", kind: .unblockRule(ruleKey: "app:com.game"), grantedAt: d(7, 21), expiresAt: d(7, 23))]
        let plan = planner.plan(state: s, now: d(7, 22), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.restriction, .blockAll)
        XCTAssertEqual(plan.blockedRuleKeys, [])
        XCTAssertEqual(plan.exceptionRuleKeys, ["app:com.game"])
    }

    func testUnblockDomainGrant() {
        var s = TestSupport.state(TestSupport.policy(web: WebPolicy(blockedCategories: ["adult"], blockDomains: ["games.com", "tiktok.com"])))
        s.grants = [Grant(id: "g", kind: .unblockDomain(domain: "games.com"), grantedAt: d(7, 11), expiresAt: d(7, 13))]
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.web, .auto(blocked: ["tiktok.com"], allowed: ["games.com"]))
    }

    // MARK: Per-app rules

    func testLimitRuleBlocksOnlyAfterThreshold() {
        let video = AppRule(appId: "com.video", platform: .ios, action: .limit, dailyLimitMinutes: 45)
        var s = TestSupport.state(TestSupport.policy(appRules: [video]))
        var plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.blockedRuleKeys, [])
        XCTAssertTrue(plan.activities.first { $0.name == "kg.daily" }!.events
            .contains(.init(name: "kg.limit.app:com.video", tokenRuleKey: "app:com.video", thresholdMinutes: 45)))

        s.recordThreshold(.rule("app:com.video"), minutes: 45, dayKey: "2026-12-07")
        plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens)
        XCTAssertEqual(plan.blockedRuleKeys, ["app:com.video"])
        XCTAssertTrue(plan.reasons.contains(.appLimitReached(ruleKey: "app:com.video", minutes: 45)))
    }

    func testRaisedLimitUnblocksAgain() {
        let video = AppRule(appId: "com.video", platform: .ios, action: .limit, dailyLimitMinutes: 60)
        var s = TestSupport.state(TestSupport.policy(appRules: [video]))
        s.recordThreshold(.rule("app:com.video"), minutes: 45, dayKey: "2026-12-07") // old, lower limit
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens).blockedRuleKeys, [])
    }

    func testRequiresApprovalBlocksUntilGranted() {
        let rule = AppRule(appId: "com.video", platform: .ios, action: .allow, requiresApproval: true)
        var s = TestSupport.state(TestSupport.policy(appRules: [rule]))
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens).blockedRuleKeys, ["app:com.video"])
        s.grants = [Grant(id: "g", kind: .unblockRule(ruleKey: "app:com.video"), grantedAt: d(7, 11), expiresAt: d(7, 13))]
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: allTokens).blockedRuleKeys, [])
    }

    func testMissingTokensAreReportedNotEnforced() {
        let s = TestSupport.state(TestSupport.policy(appRules: [gameRule, eduRule]))
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: [])
        XCTAssertEqual(plan.blockedRuleKeys, [])
        XCTAssertEqual(Set(plan.missingTokenRuleKeys), ["app:com.game", "app:com.edu"])
    }

    // MARK: Web

    func testWebSpecificWithoutAdultCategory() {
        let s = TestSupport.state(TestSupport.policy(web: WebPolicy(blockDomains: ["http://Games.com:8080/x", "*.casino.net", "not a domain"])))
        XCTAssertEqual(planner.plan(state: s, now: d(7, 12), availableTokenKeys: []).web, .specific(blocked: ["games.com", "casino.net"]))
    }

    func testSafeSearchApproximatedByAdultFilter() {
        let s = TestSupport.state(TestSupport.policy(web: WebPolicy(safeSearch: true, youtubeRestricted: true)))
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: [])
        XCTAssertEqual(plan.web, .auto(blocked: [], allowed: []))
        XCTAssertEqual(plan.warnings.count, 2)
    }

    func testWebDomainCap() {
        let domains = (0..<60).map { "site\($0).com" }
        let s = TestSupport.state(TestSupport.policy(web: WebPolicy(blockDomains: domains)))
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: [])
        guard case .specific(let blocked) = plan.web else { return XCTFail("expected specific") }
        XCTAssertEqual(blocked.count, ShieldPlanner.maxWebDomains)
        XCTAssertTrue(plan.warnings.contains { $0.contains("60 domains") })
    }

    func testWebCategoriesMapToOnDeviceSelections() {
        let web = WebPolicy(blockedCategories: ["adult", "social_media", "gaming", "made_up"], blockVpnAndProxyApps: true)
        let s = TestSupport.state(TestSupport.policy(web: web))
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: ["webcat:social_media"])
        XCTAssertEqual(plan.blockedRuleKeys, ["webcat:social_media"])
        XCTAssertEqual(Set(plan.missingTokenRuleKeys), ["webcat:gaming", "webcat:proxy_vpn"])
        XCTAssertEqual(plan.web, .auto(blocked: [], allowed: []))
    }

    func testNormalizeDomain() {
        XCTAssertEqual(ShieldPlanner.normalizeDomain(" HTTPS://www.Example.COM/a?b#c "), "www.example.com")
        XCTAssertEqual(ShieldPlanner.normalizeDomain("user@example.org:443"), "example.org")
        XCTAssertEqual(ShieldPlanner.normalizeDomain("example.com."), "example.com")
        XCTAssertNil(ShieldPlanner.normalizeDomain("localhost"))
        XCTAssertNil(ShieldPlanner.normalizeDomain("exa mple.com"))
    }

    // MARK: Activities

    func testScheduleActivities() {
        let full = Schedule(id: "full", name: "Grounded", days: [6], start: "09:00", end: "09:00", mode: .blockAll)
        let tiny = Schedule(id: "tiny", name: "Dinner", days: [1], start: "18:00", end: "18:10", mode: .blockAll)
        let s = TestSupport.state(TestSupport.policy(schedules: [bedtime, full, tiny]))
        let plan = planner.plan(state: s, now: d(7, 12), availableTokenKeys: [])
        let byName = Dictionary(uniqueKeysWithValues: plan.activities.map { ($0.name, $0) })
        XCTAssertEqual(byName["kg.schedule.bed"]?.interval, .repeatingDaily(start: LocalTime("21:00")!, end: LocalTime("07:00")!))
        XCTAssertEqual(byName["kg.schedule.full"]?.interval, .repeatingDaily(start: LocalTime("09:00")!, end: LocalTime("08:59")!))
        XCTAssertNil(byName["kg.schedule.tiny"])
        XCTAssertNotNil(byName["kg.daily"])
        // The short schedule is covered by a wake-up at its next start (18:00).
        XCTAssertEqual(byName["kg.wake"]?.interval, .oneShot(start: d(7, 17, 45), end: d(7, 18, 15), warningMinutes: 15))
        XCTAssertTrue(plan.warnings.contains { $0.contains("tiny") })
    }

    func testActivityLimit() {
        let many = (0..<25).map { Schedule(id: String(format: "s%02d", $0), name: "S", days: [1], start: "10:00", end: "11:00", mode: .blockAll) }
        let s = TestSupport.state(TestSupport.policy(schedules: many))
        let plan = planner.plan(state: s, now: d(7, 9), availableTokenKeys: [])
        XCTAssertLessThanOrEqual(plan.activities.count, ShieldPlanner.maxActivities)
        XCTAssertEqual(plan.activities.filter { $0.name.hasPrefix("kg.schedule.") }.count, ShieldPlanner.maxActivities - 2)
    }

    func testNextReevaluationIsNextScheduleBoundary() {
        let s = TestSupport.state(TestSupport.policy(schedules: [school, bedtime]))
        XCTAssertEqual(planner.plan(state: s, now: d(7, 7), availableTokenKeys: []).nextReevaluation, d(7, 8))
        XCTAssertEqual(planner.plan(state: s, now: d(7, 16), availableTokenKeys: []).nextReevaluation, d(7, 21))
    }
}
