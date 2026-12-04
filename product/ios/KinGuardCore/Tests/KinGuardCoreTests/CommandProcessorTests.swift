import XCTest
@testable import KinGuardCore

final class CommandProcessorTests: XCTestCase {
    let cal = TestSupport.calendar()
    lazy var processor = CommandProcessor(calendar: cal)
    lazy var now = TestSupport.date(2026, 12, 7, 18, 0, calendar: cal)

    func testPolicyUpdateAppliesNewerVersion() {
        let s = TestSupport.state(TestSupport.policy(version: 3))
        let cmd = Command(id: "c1", payload: .policyUpdate(TestSupport.policy(version: 4, budget: 90)))
        let out = processor.handle(cmd, state: s, now: now)
        XCTAssertEqual(out.state.appliedPolicyVersion, 4)
        XCTAssertEqual(out.state.policy?.dailyBudgetMinutes, 90)
        XCTAssertEqual(out.events, [.policyApplied(PolicyAppliedData(version: 4))])
        XCTAssertFalse(out.sendAck)
        XCTAssertTrue(out.effects.contains(.reconcileShields))
    }

    func testStalePolicyUpdateIsIgnoredButConfirmed() {
        let s = TestSupport.state(TestSupport.policy(version: 5))
        let out = processor.handle(Command(payload: .policyUpdate(TestSupport.policy(version: 4, budget: 1))), state: s, now: now)
        XCTAssertEqual(out.state.policy?.version, 5)
        XCTAssertNil(out.state.policy?.dailyBudgetMinutes)
        XCTAssertEqual(out.events, [.policyApplied(PolicyAppliedData(version: 5))])
        XCTAssertTrue(out.effects.isEmpty)
    }

    func testLockAndUnlock() {
        let s = TestSupport.state(TestSupport.policy(version: 2, paused: true))
        let locked = processor.handle(Command(id: "L", payload: .lockNow(until: now.addingTimeInterval(3600))), state: s, now: now)
        XCTAssertEqual(locked.state.lock?.commandId, "L")
        XCTAssertTrue(locked.sendAck)

        let unlocked = processor.handle(Command(payload: .unlock), state: locked.state, now: now)
        XCTAssertNil(unlocked.state.lock)
        XCTAssertEqual(unlocked.state.pauseOverriddenForVersion, 2)

        // A newer policy clears the override.
        let newer = processor.handle(Command(payload: .policyUpdate(TestSupport.policy(version: 3, paused: true))), state: unlocked.state, now: now)
        XCTAssertNil(newer.state.pauseOverriddenForVersion)
    }

    func testApprovedMoreTimeCreatesGrant() {
        var s = TestSupport.state(TestSupport.policy())
        s.pendingRequests["r1"] = PendingRequest(eventId: "r1", data: RequestData(kind: .moreTime, minutes: 30), ruleKey: nil, createdAt: now)
        let out = processor.handle(Command(payload: .requestAnswer(RequestAnswerData(requestId: "r1", approved: true))), state: s, now: now)
        XCTAssertEqual(out.state.grants, [Grant(id: "r1", kind: .moreTime, grantedAt: now, expiresAt: now.addingTimeInterval(1800))])
        XCTAssertTrue(out.state.pendingRequests.isEmpty)
        XCTAssertTrue(out.sendAck)
    }

    func testApprovedUnblockAppUsesParentMinutes() {
        var s = TestSupport.state(TestSupport.policy())
        s.pendingRequests["r2"] = PendingRequest(eventId: "r2", data: RequestData(kind: .unblockApp, target: "com.game"), ruleKey: "app:com.game", createdAt: now)
        let out = processor.handle(Command(payload: .requestAnswer(RequestAnswerData(requestId: "r2", approved: true, minutes: 20))), state: s, now: now)
        XCTAssertEqual(out.state.grants.first?.kind, .unblockRule(ruleKey: "app:com.game"))
        XCTAssertEqual(out.state.grants.first?.expiresAt, now.addingTimeInterval(1200))
    }

    func testApprovedUnblockAppWithoutMinutesLastsUntilMidnight() {
        var s = TestSupport.state(TestSupport.policy())
        s.pendingRequests["r3"] = PendingRequest(eventId: "r3", data: RequestData(kind: .unblockApp), ruleKey: "app:x", createdAt: now)
        let out = processor.handle(Command(payload: .requestAnswer(RequestAnswerData(requestId: "r3", approved: true))), state: s, now: now)
        XCTAssertEqual(out.state.grants.first?.expiresAt, TestSupport.date(2026, 12, 8, 0, 0, calendar: cal))
    }

    func testUnknownRequestIdFallsBackToMoreTime() {
        let out = processor.handle(Command(payload: .requestAnswer(RequestAnswerData(requestId: "zzz", approved: true))),
                                   state: TestSupport.state(TestSupport.policy()), now: now)
        XCTAssertEqual(out.state.grants.first?.kind, .moreTime)
        XCTAssertEqual(out.state.grants.first?.expiresAt, now.addingTimeInterval(TimeInterval(CommandProcessor.defaultMoreTimeMinutes * 60)))
    }

    func testDeniedRequestCreatesNoGrant() {
        var s = TestSupport.state(TestSupport.policy())
        s.pendingRequests["r4"] = PendingRequest(eventId: "r4", data: RequestData(kind: .moreTime), ruleKey: nil, createdAt: now)
        let out = processor.handle(Command(payload: .requestAnswer(RequestAnswerData(requestId: "r4", approved: false))), state: s, now: now)
        XCTAssertTrue(out.state.grants.isEmpty)
        XCTAssertTrue(out.state.pendingRequests.isEmpty)
        XCTAssertFalse(out.effects.contains(.reconcileShields))
    }

    func testExpiredGrantsArePruned() {
        var s = TestSupport.state(TestSupport.policy())
        s.grants = [Grant(id: "old", kind: .moreTime, grantedAt: now.addingTimeInterval(-7200), expiresAt: now.addingTimeInterval(-3600))]
        let out = processor.handle(Command(payload: .locateNow), state: s, now: now)
        XCTAssertTrue(out.state.grants.isEmpty)
        XCTAssertEqual(out.effects, [.locateNow])
    }

    func testRecentRequestThrottle() {
        var s = AgentState()
        s.pendingRequests["a"] = PendingRequest(eventId: "a", data: RequestData(kind: .moreTime), ruleKey: nil, createdAt: now)
        XCTAssertTrue(s.hasRecentRequest(kind: .moreTime, ruleKey: nil, now: now.addingTimeInterval(60)))
        XCTAssertFalse(s.hasRecentRequest(kind: .moreTime, ruleKey: nil, now: now.addingTimeInterval(600)))
        XCTAssertFalse(s.hasRecentRequest(kind: .unblockApp, ruleKey: "app:x", now: now))
    }
}
