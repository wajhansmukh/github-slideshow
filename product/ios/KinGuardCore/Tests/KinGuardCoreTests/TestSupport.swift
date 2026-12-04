import Foundation
@testable import KinGuardCore

enum TestSupport {
    /// Gregorian calendar fixed to a zone so tests are deterministic regardless of the Mac's settings.
    static func calendar(_ tz: String = "America/New_York") -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: tz)!
        return c
    }

    /// Local date in the given calendar. 2026-12-07 is a Monday.
    static func date(_ y: Int, _ mo: Int, _ d: Int, _ h: Int = 0, _ mi: Int = 0, calendar: Calendar = calendar()) -> Date {
        calendar.date(from: DateComponents(year: y, month: mo, day: d, hour: h, minute: mi))!
    }

    static func policy(version: Int = 1, updatedAt: Date = Date(timeIntervalSince1970: 0), schedules: [Schedule] = [],
                       appRules: [AppRule] = [], web: WebPolicy = WebPolicy(), budget: Int? = nil, bonus: Int = 0,
                       paused: Bool = false, pausedUntil: Date? = nil) -> Policy {
        Policy(childId: "c1", version: version, updatedAt: updatedAt, paused: paused, pausedUntil: pausedUntil,
               dailyBudgetMinutes: budget, schedules: schedules, appRules: appRules, web: web,
               location: LocationPolicy(), bonusMinutesToday: bonus)
    }

    static func state(_ policy: Policy) -> AgentState {
        var s = AgentState()
        s.policy = policy
        s.appliedPolicyVersion = policy.version
        return s
    }
}
