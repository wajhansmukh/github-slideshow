import Foundation

/// Resolves the zone in which "today", schedules, budgets and bonus minutes are evaluated
/// (contract v1.1: `Child.timeZone`).
///
/// Order: explicit child zone (state / policy / pair response) -> build default.
/// The build default is "Asia/Dubai" for the UAE launch (coordinator decision). NOTE: contract
/// v1.1 says a missing zone means UTC; see CONTRACT-NOTES.md for this deliberate deviation.
/// The device's own clock zone is NOT used: a child travelling or changing the phone's zone must
/// not be able to shift bedtime.
public enum ChildTimeZone {
    public static let launchDefaultIdentifier = "Asia/Dubai"

    public static func resolve(_ identifiers: String?..., fallback: String = launchDefaultIdentifier) -> TimeZone {
        for id in identifiers {
            if let id = id, !id.isEmpty, let tz = TimeZone(identifier: id) { return tz }
        }
        return TimeZone(identifier: fallback) ?? TimeZone(identifier: "UTC")!
    }

    /// Gregorian calendar (never the device's Hijri/Buddhist calendar) in the child's zone, so
    /// weekday numbers and "HH:MM" match the contract regardless of the phone's region settings.
    public static func calendar(for timeZone: TimeZone) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = timeZone
        c.locale = Locale(identifier: "en_US_POSIX")
        return c
    }

    public static func calendar(state: AgentState, fallback: String = launchDefaultIdentifier) -> Calendar {
        calendar(for: resolve(state.childTimeZone, state.policy?.childTimeZone, fallback: fallback))
    }
}
