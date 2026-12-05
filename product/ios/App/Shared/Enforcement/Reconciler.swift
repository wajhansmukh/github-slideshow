import Foundation
import KinGuardCore

/// The single enforcement entry point used by the app and the DeviceActivityMonitor extension:
/// load shared state -> plan (in the child's time zone) -> apply ManagedSettings -> sync monitors
/// -> persist. Idempotent, so every trigger (command, push, callback, foreground) just calls it.
enum Reconciler {
    @discardableResult
    static func run(hints: PlanHints = .none, forceReregister: Bool = false,
                    env: SharedEnvironment = .shared, now: Date = Date()) -> ShieldPlan {
        let tokens = TokenStore()
        var result = ShieldPlan.empty
        // The update closure runs under NSFileCoordinator, which also serializes concurrent
        // reconciles from different processes.
        _ = try? env.stateStore.updateState { state in
            state.prune(now: now)
            let calendar = ChildTimeZone.calendar(state: state)
            let plan = ShieldPlanner(calendar: calendar)
                .plan(state: state, now: now, availableTokenKeys: tokens.availableKeys, hints: hints)
            ShieldApplier().apply(plan, tokens: tokens)
            let sync = ActivityRegistrar().sync(plan.activities,
                                                previous: forceReregister ? [] : state.registeredActivities,
                                                tokens: tokens, calendar: calendar)
            state.registeredActivities = sync.registered
            var stored = plan
            stored.warnings += sync.errors
            state.lastPlan = stored
            result = stored
        }
        return result
    }
}
