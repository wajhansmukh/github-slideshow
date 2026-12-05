import Foundation
import ManagedSettings
import KinGuardCore

/// Handles the shield buttons. Primary = close. Secondary = "Ask for more time", which sends a
/// contract `request` event (durably spooled, then uploaded) and re-renders the shield with
/// "Request sent". The answer arrives later as a `request_answer` command.
final class KinGuardShieldAction: ShieldActionDelegate {
    private let env = SharedEnvironment.shared

    override func handle(action: ShieldAction, for application: ApplicationToken,
                         completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, ruleKey: TokenStore().ruleKey(containing: application), completionHandler)
    }

    override func handle(action: ShieldAction, for webDomain: WebDomainToken,
                         completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, ruleKey: TokenStore().ruleKey(containing: webDomain), isWeb: true, completionHandler)
    }

    override func handle(action: ShieldAction, for category: ActivityCategoryToken,
                         completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, ruleKey: nil, completionHandler)
    }

    private func respond(_ action: ShieldAction, ruleKey: String?, isWeb: Bool = false,
                         _ completion: @escaping (ShieldActionResponse) -> Void) {
        switch action {
        case .primaryButtonPressed:
            completion(.close)
        case .secondaryButtonPressed:
            sendRequest(ruleKey: ruleKey, isWeb: isWeb)
            completion(.defer) // shield is redrawn and shows "Request sent"
        @unknown default:
            completion(.close)
        }
    }

    private func sendRequest(ruleKey: String?, isWeb: Bool) {
        let now = Date()
        let state = env.stateStore.readState()
        let plan = state.lastPlan
        // If a schedule/budget/pause is the cause, ask for time; if only this app is blocked, ask to unblock it.
        let restricted = plan?.restriction != ShieldPlan.Restriction.none
        let data: RequestData
        if !restricted, let key = ruleKey, let appId = RuleKey.appId(fromRuleKey: key) {
            data = RequestData(kind: .unblockApp, target: appId)
        } else if !restricted, isWeb {
            data = RequestData(kind: .unblockSite) // WebDomainToken cannot be turned into a domain string here
        } else {
            data = RequestData(kind: .moreTime, minutes: CommandProcessor.defaultMoreTimeMinutes)
        }
        let requestRuleKey = data.kind == .unblockApp ? ruleKey : nil
        guard !state.hasRecentRequest(kind: data.kind, ruleKey: requestRuleKey, now: now),
              let event = env.makeEvent(.request(data), at: now) else { return }
        try? env.spool.enqueue(event)
        _ = try? env.stateStore.updateState {
            $0.pendingRequests[event.id] = PendingRequest(eventId: event.id, data: data, ruleKey: requestRuleKey, createdAt: now)
        }
        let sem = DispatchSemaphore(value: 0)
        Task.detached { [env] in
            await EventSender.flush(env: env)
            sem.signal()
        }
        _ = sem.wait(timeout: .now() + 4)
    }
}
