import XCTest
@testable import KinGuardCore

final class ScheduleEvaluatorTests: XCTestCase {
    let cal = TestSupport.calendar()
    lazy var evaluator = ScheduleEvaluator(calendar: cal)

    // 2026-12-06 Sun, 07 Mon, 08 Tue, 09 Wed, 10 Thu, 11 Fri, 12 Sat
    func d(_ day: Int, _ h: Int, _ m: Int = 0) -> Date { TestSupport.date(2026, 12, day, h, m, calendar: cal) }

    func testLocalTimeParsing() {
        XCTAssertEqual(LocalTime("07:30")?.minutesSinceMidnight, 450)
        XCTAssertEqual(LocalTime("7:05")?.minutesSinceMidnight, 425)
        XCTAssertEqual(LocalTime("24:00")?.minutesSinceMidnight, 0)
        XCTAssertNil(LocalTime("25:00"))
        XCTAssertNil(LocalTime("12:60"))
        XCTAssertNil(LocalTime("1230"))
        XCTAssertNil(LocalTime("12:5"))
        XCTAssertEqual(LocalTime("09:05")?.description, "09:05")
    }

    func testWeekdayMapping() {
        XCTAssertEqual(evaluator.contractWeekday(of: d(6, 12)), 0) // Sunday
        XCTAssertEqual(evaluator.contractWeekday(of: d(7, 12)), 1) // Monday
        XCTAssertEqual(evaluator.contractWeekday(of: d(12, 12)), 6) // Saturday
    }

    func testSameDayWindow() {
        let school = Schedule(id: "s", name: "School", days: [1, 2, 3, 4, 5], start: "08:00", end: "15:00", mode: .allowListOnly)
        XCTAssertFalse(evaluator.isActive(school, at: d(7, 7, 59)))
        XCTAssertTrue(evaluator.isActive(school, at: d(7, 8, 0)))   // inclusive start
        XCTAssertTrue(evaluator.isActive(school, at: d(7, 14, 59)))
        XCTAssertFalse(evaluator.isActive(school, at: d(7, 15, 0))) // exclusive end
        XCTAssertFalse(evaluator.isActive(school, at: d(6, 10)))    // Sunday not listed
        XCTAssertFalse(evaluator.isActive(school, at: d(12, 10)))   // Saturday not listed
    }

    func testOvernightWindowBelongsToStartDay() {
        // Monday night only: Mon 21:00 -> Tue 07:00
        let bedtime = Schedule(id: "b", name: "Bedtime", days: [1], start: "21:00", end: "07:00", mode: .blockAll)
        XCTAssertFalse(evaluator.isActive(bedtime, at: d(7, 20, 59)))
        XCTAssertTrue(evaluator.isActive(bedtime, at: d(7, 21, 0)))
        XCTAssertTrue(evaluator.isActive(bedtime, at: d(7, 23, 59)))
        XCTAssertTrue(evaluator.isActive(bedtime, at: d(8, 0, 0)))   // Tuesday early morning, still Monday's window
        XCTAssertTrue(evaluator.isActive(bedtime, at: d(8, 6, 59)))
        XCTAssertFalse(evaluator.isActive(bedtime, at: d(8, 7, 0)))
        XCTAssertFalse(evaluator.isActive(bedtime, at: d(8, 21, 30))) // Tuesday night not listed
        XCTAssertFalse(evaluator.isActive(bedtime, at: d(7, 3, 0)))   // Monday early morning belongs to Sunday (not listed)
    }

    func testOvernightWrapsSaturdayToSunday() {
        let sat = Schedule(id: "b", name: "Bedtime", days: [6], start: "22:00", end: "08:00", mode: .blockAll)
        XCTAssertTrue(evaluator.isActive(sat, at: d(12, 23)))
        XCTAssertTrue(evaluator.isActive(sat, at: d(13, 7, 59))) // Sunday morning
        XCTAssertFalse(evaluator.isActive(sat, at: d(13, 8)))
    }

    func testSundayOvernightCoversMondayMorning() {
        let sun = Schedule(id: "b", name: "Bedtime", days: [0], start: "21:00", end: "06:30", mode: .blockAll)
        XCTAssertTrue(evaluator.isActive(sun, at: d(7, 6, 0)))
        XCTAssertFalse(evaluator.isActive(sun, at: d(7, 6, 30)))
    }

    func testStartEqualsEndIsFullDay() {
        let full = Schedule(id: "f", name: "Grounded", days: [3], start: "00:00", end: "00:00", mode: .blockAll)
        XCTAssertTrue(evaluator.isActive(full, at: d(9, 0)))
        XCTAssertTrue(evaluator.isActive(full, at: d(9, 23, 59)))
        XCTAssertFalse(evaluator.isActive(full, at: d(10, 0)))
        XCTAssertFalse(evaluator.isActive(full, at: d(8, 23, 59)))
        XCTAssertEqual(evaluator.durationMinutes(of: full), 1440)
    }

    func testEndOfDayAlias() {
        let evening = Schedule(id: "e", name: "Evening", days: [1], start: "22:00", end: "24:00", mode: .blockAll)
        XCTAssertTrue(evaluator.isActive(evening, at: d(7, 23, 59)))
        XCTAssertFalse(evaluator.isActive(evening, at: d(8, 0, 0)))
    }

    func testInvalidSchedulesAreIgnored() {
        let bad = Schedule(id: "x", name: "Bad", days: [1], start: "25:00", end: "07:00", mode: .blockAll)
        let noDays = Schedule(id: "y", name: "None", days: [9], start: "10:00", end: "11:00", mode: .blockAll)
        XCTAssertEqual(evaluator.validate(bad), .invalidTime(scheduleId: "x"))
        XCTAssertEqual(evaluator.validate(noDays), .noValidDays(scheduleId: "y"))
        XCTAssertTrue(evaluator.activeWindows([bad, noDays], at: d(7, 10, 30)).isEmpty)
    }

    func testDSTSpringForwardOvernight() {
        // US DST starts Sun 2026-03-08 02:00. Saturday-night bedtime 22:00-07:00 must still end at 07:00 local.
        let sat = Schedule(id: "b", name: "Bedtime", days: [6], start: "22:00", end: "07:00", mode: .blockAll)
        let w = evaluator.window(for: sat, startingOnDayOf: TestSupport.date(2026, 3, 7, 12, calendar: cal))!
        XCTAssertEqual(cal.component(.hour, from: w.end), 7)
        XCTAssertEqual(w.end.timeIntervalSince(w.start), 8 * 3600) // one hour shorter in absolute time
    }

    func testDSTFallBackOvernight() {
        // US DST ends Sun 2026-11-01 02:00.
        let sat = Schedule(id: "b", name: "Bedtime", days: [6], start: "22:00", end: "07:00", mode: .blockAll)
        let w = evaluator.window(for: sat, startingOnDayOf: TestSupport.date(2026, 10, 31, 12, calendar: cal))!
        XCTAssertEqual(cal.component(.hour, from: w.end), 7)
        XCTAssertEqual(w.end.timeIntervalSince(w.start), 10 * 3600)
    }

    func testNextTransition() {
        let bedtime = Schedule(id: "b", name: "Bedtime", days: [1, 2], start: "21:00", end: "07:00", mode: .blockAll)
        XCTAssertEqual(evaluator.nextTransition(after: d(7, 12), schedules: [bedtime]), d(7, 21))
        XCTAssertEqual(evaluator.nextTransition(after: d(7, 22), schedules: [bedtime]), d(8, 7))
        // After Tuesday's window ends on Wednesday 07:00, next start is the following Monday.
        XCTAssertEqual(evaluator.nextTransition(after: d(9, 7), schedules: [bedtime]), d(14, 21))
        XCTAssertNil(evaluator.nextTransition(after: d(7, 12), schedules: []))
    }

    func testTimeZoneMatters() {
        let tokyo = ScheduleEvaluator(calendar: TestSupport.calendar("Asia/Tokyo"))
        let s = Schedule(id: "s", name: "S", days: [1], start: "09:00", end: "10:00", mode: .blockAll)
        let instant = TestSupport.date(2026, 12, 7, 9, 30, calendar: TestSupport.calendar("Asia/Tokyo"))
        XCTAssertTrue(tokyo.isActive(s, at: instant))
        XCTAssertFalse(evaluator.isActive(s, at: instant)) // same instant is Sunday evening in New York
    }

    func testDayKey() {
        XCTAssertEqual(evaluator.dayKey(for: d(7, 23, 59)), "2026-12-07")
    }
}
