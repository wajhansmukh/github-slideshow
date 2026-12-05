import Foundation
import DeviceActivity
import FamilyControls
import KinGuardCore

/// Registers the plan's DeviceActivity monitors. The OS then wakes the DeviceActivityMonitor
/// extension at interval boundaries and usage thresholds, even when the app is not running.
struct ActivityRegistrar {
    let center = DeviceActivityCenter()

    struct Result {
        var registered: [ActivitySpec]
        var errors: [String]
    }

    /// Only (re)starts monitors whose spec changed: restarting a running daily monitor can reset
    /// its threshold counting on some iOS versions.
    func sync(_ specs: [ActivitySpec], previous: [ActivitySpec], tokens: TokenStore, calendar: Calendar) -> Result {
        let desired = Set(specs.map(\.name))
        let current = Set(center.activities.map(\.rawValue))
        let stale = current.filter { $0.hasPrefix(ActivityName.prefix) && !desired.contains($0) }
        if !stale.isEmpty { center.stopMonitoring(stale.map { DeviceActivityName($0) }) }

        var registered: [ActivitySpec] = []
        var errors: [String] = []
        for spec in specs {
            if previous.contains(spec), current.contains(spec.name) { registered.append(spec); continue }
            let name = DeviceActivityName(spec.name)
            center.stopMonitoring([name])
            let events = makeEvents(spec.events, tokens: tokens)
            do {
                try center.startMonitoring(name, during: makeSchedule(spec.interval, calendar: calendar, startNow: false), events: events)
                registered.append(spec)
            } catch {
                // One-shot wake-ups start 15 min before the target; if the OS rejects a start in the
                // past, retry starting now (the warning still fires at the target).
                if case .oneShot = spec.interval,
                   (try? center.startMonitoring(name, during: makeSchedule(spec.interval, calendar: calendar, startNow: true), events: events)) != nil {
                    registered.append(spec)
                } else {
                    errors.append("\(spec.name): \(error)")
                }
            }
        }
        return Result(registered: registered, errors: errors)
    }

    private func makeSchedule(_ interval: ActivitySpec.Interval, calendar: Calendar, startNow: Bool) -> DeviceActivitySchedule {
        switch interval {
        case .repeatingDaily(let start, let end):
            // Wall-clock times belong to the CHILD's zone (contract v1.1). We attach the child
            // calendar/zone to the components; if DeviceActivity ignores it (unverified), callbacks
            // fire at device-local times, but every callback re-plans in the child zone, and with
            // automatic date & time (enforced, see AntiBypass) the device zone equals the child's
            // zone for a child at home.
            return DeviceActivitySchedule(intervalStart: DateComponents(calendar: calendar, timeZone: calendar.timeZone,
                                                                        hour: start.hour, minute: start.minute),
                                          intervalEnd: DateComponents(calendar: calendar, timeZone: calendar.timeZone,
                                                                      hour: end.hour, minute: end.minute),
                                          repeats: true)
        case .oneShot(let start, let end, let warning):
            let comps: Set<Calendar.Component> = [.calendar, .timeZone, .year, .month, .day, .hour, .minute]
            return DeviceActivitySchedule(intervalStart: calendar.dateComponents(comps, from: startNow ? Date() : start),
                                          intervalEnd: calendar.dateComponents(comps, from: end),
                                          repeats: false,
                                          warningTime: DateComponents(minute: warning))
        }
    }

    private func makeEvents(_ specs: [ActivitySpec.EventSpec], tokens: TokenStore) -> [DeviceActivityEvent.Name: DeviceActivityEvent] {
        var result: [DeviceActivityEvent.Name: DeviceActivityEvent] = [:]
        for e in specs {
            guard let s = tokens.selection(for: e.tokenRuleKey) else { continue }
            result[DeviceActivityEvent.Name(e.name)] = DeviceActivityEvent(
                applications: s.applicationTokens,
                categories: s.categoryTokens,
                webDomains: s.webDomainTokens,
                threshold: DateComponents(hour: e.thresholdMinutes / 60, minute: e.thresholdMinutes % 60))
        }
        return result
    }
}
