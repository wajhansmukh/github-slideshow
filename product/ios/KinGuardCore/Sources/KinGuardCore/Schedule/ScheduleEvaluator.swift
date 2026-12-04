import Foundation

/// A wall-clock time of day parsed from the contract's "HH:MM" strings.
public struct LocalTime: Codable, Hashable, Comparable, Sendable, CustomStringConvertible {
    public let hour: Int
    public let minute: Int

    public init?(hour: Int, minute: Int) {
        guard (0...23).contains(hour), (0...59).contains(minute) else { return nil }
        self.hour = hour; self.minute = minute
    }

    /// Accepts "H:MM" and "HH:MM". "24:00" is accepted as an alias for end-of-day and maps to 00:00.
    public init?(_ string: String) {
        let parts = string.trimmingCharacters(in: .whitespaces).split(separator: ":")
        guard parts.count == 2, parts[1].count == 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return nil }
        if h == 24 && m == 0 { self.hour = 0; self.minute = 0; return }
        guard (0...23).contains(h), (0...59).contains(m) else { return nil }
        self.hour = h; self.minute = m
    }

    public var minutesSinceMidnight: Int { hour * 60 + minute }

    public var description: String { String(format: "%02d:%02d", hour, minute) }

    public static func < (lhs: LocalTime, rhs: LocalTime) -> Bool { lhs.minutesSinceMidnight < rhs.minutesSinceMidnight }
}

/// A concrete occurrence of a schedule: [start, end).
public struct ScheduleWindow: Equatable, Sendable {
    public let schedule: Schedule
    public let start: Date
    public let end: Date

    public func contains(_ date: Date) -> Bool { start <= date && date < end }
}

public enum ScheduleValidationIssue: Equatable, Sendable {
    case invalidTime(scheduleId: String)
    case noValidDays(scheduleId: String)
}

/// Pure schedule evaluation.
///
/// Semantics (documented in CONTRACT-NOTES.md):
/// * Times are device-local wall clock (the calendar's time zone).
/// * `days` is the weekday on which a window STARTS (0 = Sunday).
/// * If `end <= start` the window crosses midnight and ends on the following day
///   (e.g. Fri 21:00-07:00 blocks Friday night until Saturday 07:00).
/// * `start == end` means a full 24-hour block starting at `start`.
/// * Windows are half-open: active at `start`, inactive at `end`.
public struct ScheduleEvaluator: Sendable {
    public let calendar: Calendar

    public init(calendar: Calendar) {
        self.calendar = calendar
    }

    public func validate(_ schedule: Schedule) -> ScheduleValidationIssue? {
        guard LocalTime(schedule.start) != nil, LocalTime(schedule.end) != nil else { return .invalidTime(scheduleId: schedule.id) }
        guard schedule.days.contains(where: { (0...6).contains($0) }) else { return .noValidDays(scheduleId: schedule.id) }
        return nil
    }

    /// Contract weekday (0 = Sunday) of a date in the evaluator's calendar.
    public func contractWeekday(of date: Date) -> Int {
        calendar.component(.weekday, from: date) - 1 // Foundation: 1 = Sunday
    }

    /// Duration of the window in minutes (1...1440), or nil for invalid schedules.
    public func durationMinutes(of schedule: Schedule) -> Int? {
        guard let s = LocalTime(schedule.start), let e = LocalTime(schedule.end) else { return nil }
        let diff = e.minutesSinceMidnight - s.minutesSinceMidnight
        return diff > 0 ? diff : diff + 24 * 60
    }

    /// The window of `schedule` that starts on the calendar day containing `day`, if that weekday is enabled.
    public func window(for schedule: Schedule, startingOnDayOf day: Date) -> ScheduleWindow? {
        guard validate(schedule) == nil,
              let s = LocalTime(schedule.start),
              let duration = durationMinutes(of: schedule) else { return nil }
        let dayStart = calendar.startOfDay(for: day)
        guard schedule.days.contains(contractWeekday(of: dayStart)) else { return nil }
        guard let start = calendar.date(bySettingHour: s.hour, minute: s.minute, second: 0, of: dayStart) else { return nil }
        // Compute the end as a wall-clock time so DST changes keep "07:00" meaning 07:00.
        let e = LocalTime(schedule.end)!
        let endDayOffset = (s.minutesSinceMidnight + duration) >= 24 * 60 ? 1 : 0
        guard let endDay = calendar.date(byAdding: .day, value: endDayOffset, to: dayStart),
              let end = calendar.date(bySettingHour: e.hour, minute: e.minute, second: 0, of: endDay),
              end > start else { return nil }
        return ScheduleWindow(schedule: schedule, start: start, end: end)
    }

    /// All windows active at `date`. Checks windows that started today and yesterday (overnight).
    public func activeWindows(_ schedules: [Schedule], at date: Date) -> [ScheduleWindow] {
        var result: [ScheduleWindow] = []
        for schedule in schedules {
            for offset in [-1, 0] {
                guard let day = calendar.date(byAdding: .day, value: offset, to: date),
                      let w = window(for: schedule, startingOnDayOf: day), w.contains(date) else { continue }
                result.append(w)
                break
            }
        }
        return result
    }

    public func isActive(_ schedule: Schedule, at date: Date) -> Bool {
        !activeWindows([schedule], at: date).isEmpty
    }

    /// The next instant strictly after `date` at which any schedule starts or ends.
    public func nextTransition(after date: Date, schedules: [Schedule]) -> Date? {
        var best: Date?
        for schedule in schedules {
            for offset in -1...8 {
                guard let day = calendar.date(byAdding: .day, value: offset, to: date),
                      let w = window(for: schedule, startingOnDayOf: day) else { continue }
                for t in [w.start, w.end] where t > date {
                    if best == nil || t < best! { best = t }
                }
            }
        }
        return best
    }

    /// "YYYY-MM-DD" in the evaluator's calendar/time zone.
    public func dayKey(for date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
