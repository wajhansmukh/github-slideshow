import Foundation
import DeviceActivity
import UserNotifications
import KinGuardCore

/// Woken by the OS (app may be terminated) at schedule boundaries, usage thresholds and wake-ups.
/// Every callback simply re-plans and re-applies; the plan is derived from shared state, so the
/// extension never has to "remember" what it applied. Memory limit is ~6 MB: keep it lean.
final class KinGuardMonitorExtension: DeviceActivityMonitor {
    private let env = SharedEnvironment.shared

    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        switch ActivityName(rawValue: activity.rawValue) {
        case .schedule(let id)?:
            Reconciler.run(hints: PlanHints(startingScheduleIds: [id]))
        case .daily?, .wake?, nil:
            // .daily starts at midnight: yesterday's usage marks stop counting automatically
            // because they are keyed by the child's local date.
            Reconciler.run()
        }
    }

    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        if case .schedule(let id)? = ActivityName(rawValue: activity.rawValue) {
            Reconciler.run(hints: PlanHints(endingScheduleIds: [id]))
        } else {
            Reconciler.run()
        }
    }

    /// One-shot wake-ups fire this at the actual target time (end - warningTime).
    override func intervalWillEndWarning(for activity: DeviceActivityName) {
        super.intervalWillEndWarning(for: activity)
        Reconciler.run()
    }

    override func eventDidReachThreshold(_ event: DeviceActivityEvent.Name, activity: DeviceActivityName) {
        super.eventDidReachThreshold(event, activity: activity)
        guard let name = ActivityEventName(rawValue: event.rawValue) else { return }
        let state = env.stateStore.readState()
        let calendar = ChildTimeZone.calendar(state: state)
        let dayKey = ScheduleEvaluator(calendar: calendar).dayKey(for: Date())
        let threshold = state.lastPlan?.activities
            .flatMap(\.events)
            .first { $0.name == event.rawValue }?.thresholdMinutes ?? 0

        switch name {
        case .budgetWarning:
            notify(.budgetWarning(minutesLeft: ShieldPlanner.budgetWarningMinutes))
            return
        case .budget:
            _ = try? env.stateStore.updateState { $0.recordThreshold(.budget, minutes: threshold, dayKey: dayKey) }
            // Coarse, parent-configured milestone only: "total budget reached". See CONTRACT-NOTES.md.
            EventSender.enqueue(.appUsage(AppUsageData(appId: "*", minutes: threshold, date: dayKey)), env: env)
        case .limit(let ruleKey):
            _ = try? env.stateStore.updateState { $0.recordThreshold(.rule(ruleKey), minutes: threshold, dayKey: dayKey) }
            if let appId = RuleKey.appId(fromRuleKey: ruleKey) {
                EventSender.enqueue(.appUsage(AppUsageData(appId: appId, minutes: threshold, date: dayKey)), env: env)
            }
        }
        Reconciler.run()
        flushBriefly()
    }

    // MARK: - Helpers

    private func notify(_ n: ChildNotification) {
        let text = L10n.notification(n)
        let content = UNMutableNotificationContent()
        content.title = text.title
        content.body = text.body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: n.localizationKey, content: content, trigger: nil))
    }

    /// Best effort upload; events stay in the spool if the extension is suspended first.
    private func flushBriefly() {
        let sem = DispatchSemaphore(value: 0)
        Task.detached { [env] in
            await EventSender.flush(env: env)
            sem.signal()
        }
        _ = sem.wait(timeout: .now() + 5)
    }
}
