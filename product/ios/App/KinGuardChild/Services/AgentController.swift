import Foundation
import Combine
import UIKit
import FamilyControls
import UserNotifications
import KinGuardCore

/// Main-app coordinator: onboarding stage, pairing, command handling, real-time channel.
///
/// Real-time model (see README "Real-time"):
/// * Foreground: WebSocket `/v1/devices/ws` delivers commands within the contract's < 3 s target.
/// * Background/terminated: iOS suspends sockets. The server sends an APNs background push; iOS
///   wakes the app briefly (best effort, throttled) and we process the embedded command or fetch
///   `/v1/devices/policy`. BGAppRefresh is a further safety net.
/// * Enforcement never depends on the app running: ManagedSettings persist in the OS and the
///   DeviceActivityMonitor extension handles schedule boundaries and thresholds.
@MainActor
final class AgentController: ObservableObject {
    static let shared = AgentController()

    enum Stage: Equatable { case disclosure, authorization, pairing, parentPIN, parentSetup, running }

    @Published private(set) var stage: Stage = .disclosure
    @Published private(set) var plan: ShieldPlan?
    @Published private(set) var socketState: DeviceWebSocketClient.State = .idle
    @Published private(set) var childName: String?
    @Published var errorMessage: String?
    @Published var isBusy = false

    let env = SharedEnvironment.shared
    private let defaults = AppGroup.defaults
    private var socket: DeviceWebSocketClient?
    private var socketTasks: [Task<Void, Never>] = []
    private var reevaluationTimer: Timer?
    private var cancellables = Set<AnyCancellable>()

    private enum Keys {
        static let disclosureAccepted = "disclosureAccepted"
        static let parentSetupDone = "parentSetupDone"
        static let childName = "childName"
        static let lastAuthApproved = "lastAuthApproved"
    }

    private init() {
        childName = defaults.string(forKey: Keys.childName)
        plan = env.stateStore.readState().lastPlan
        AuthorizationCenter.shared.$authorizationStatus
            .receive(on: RunLoop.main)
            .sink { [weak self] status in self?.authorizationChanged(status) }
            .store(in: &cancellables)
        NotificationCenter.default.publisher(for: .NSSystemClockDidChange)
            .sink { [weak self] _ in self?.clockChanged() }
            .store(in: &cancellables)
        NotificationCenter.default.publisher(for: .NSSystemTimeZoneDidChange)
            .sink { [weak self] _ in self?.reconcile() }
            .store(in: &cancellables)
        recomputeStage()
    }

    var isPaired: Bool { env.credentials != nil }
    var childCalendar: Calendar { ChildTimeZone.calendar(state: env.stateStore.readState()) }

    // MARK: - Onboarding

    func recomputeStage() {
        if !defaults.bool(forKey: Keys.disclosureAccepted) { stage = .disclosure }
        else if AuthorizationCenter.shared.authorizationStatus != .approved { stage = .authorization }
        else if !isPaired { stage = .pairing }
        else if !ParentPIN.isSet { stage = .parentPIN }
        else if !defaults.bool(forKey: Keys.parentSetupDone) { stage = .parentSetup }
        else { stage = .running }
    }

    func acceptDisclosure() {
        defaults.set(true, forKey: Keys.disclosureAccepted)
        recomputeStage()
    }

    /// `.child` authorization requires the device to be signed in with a child Apple ID in a
    /// Family Sharing group; a parent/guardian approves with their Apple ID credentials. Once
    /// approved, the child cannot revoke it or delete the app without the parent.
    func requestAuthorization() async {
        do {
            try await AuthorizationCenter.shared.requestAuthorization(for: .child)
        } catch {
            errorMessage = L10n.string("error.authorization", "Screen Time permission was not granted. A parent must approve it on this device.")
        }
        recomputeStage()
    }

    func pair(code rawCode: String) async {
        let code = rawCode.uppercased().filter { $0.isLetter || $0.isNumber }
        guard code.count == 8 else {
            errorMessage = L10n.string("error.pairing.format", "The pairing code has 8 characters.")
            return
        }
        isBusy = true
        defer { isBusy = false }
        do {
            let response = try await env.api.pair(PairRequest(code: code, model: DeviceInfo.model,
                                                               osVersion: UIDevice.current.systemVersion,
                                                               agentVersion: DeviceInfo.agentVersion))
            try env.saveCredentials(DeviceCredentials(deviceId: response.deviceId, deviceToken: response.deviceToken, childId: response.childId))
            try env.stateStore.updateState { s in
                s = AgentState()
                s.childTimeZone = response.childTimeZone ?? response.policy.childTimeZone
                let processor = CommandProcessor(calendar: ChildTimeZone.calendar(state: s))
                if let applied = processor.applyFetchedPolicy(response.policy, state: s) { s = applied }
            }
            childName = response.childDisplayName
            defaults.set(response.childDisplayName, forKey: Keys.childName)
            reconcile(force: true)
            send(.policyApplied(PolicyAppliedData(version: response.policy.version)))
            UIApplication.shared.registerForRemoteNotifications()
            LocationService.shared.apply(policy: response.policy.location)
            recomputeStage()
        } catch {
            errorMessage = L10n.string("error.pairing.failed", "Pairing failed. Check the code and the internet connection.")
        }
    }

    func finishParentSetup() {
        defaults.set(true, forKey: Keys.parentSetupDone)
        reconcile(force: true)
        recomputeStage()
        becameActive()
    }

    /// Parent-only (PIN gated in UI). Removes all restrictions and local data.
    func unpair() {
        stopSocket()
        _ = try? env.stateStore.updateState { $0 = AgentState() }
        Reconciler.run(forceReregister: true) // empty plan: clears shields and monitors
        ShieldApplier().clearAll()
        env.clearCredentials()
        defaults.set(false, forKey: Keys.parentSetupDone)
        recomputeStage()
    }

    // MARK: - Lifecycle

    func becameActive() {
        recomputeStage()
        guard isPaired else { return }
        reconcile()
        startSocket()
        Task {
            await refreshPolicy()
            await EventSender.flush(env: env)
            sendHeartbeat()
        }
    }

    func enteredBackground() {
        stopSocket()
        reevaluationTimer?.invalidate()
        BackgroundRefresh.schedule()
    }

    func backgroundRefresh() async {
        guard isPaired else { return }
        await refreshPolicy()
        reconcile()
        sendHeartbeat()
        await EventSender.flush(env: env)
    }

    // MARK: - Enforcement

    func reconcile(force: Bool = false) {
        let p = Reconciler.run(forceReregister: force, env: env)
        plan = p
        scheduleReevaluation(at: p.nextReevaluation)
    }

    private func scheduleReevaluation(at date: Date?) {
        reevaluationTimer?.invalidate()
        guard let date = date, UIApplication.shared.applicationState == .active else { return }
        let t = Timer(fire: date.addingTimeInterval(1), interval: 0, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.reconcile() }
        }
        RunLoop.main.add(t, forMode: .common)
        reevaluationTimer = t
    }

    // MARK: - Commands

    func handle(_ command: Command, viaSocket: Bool) async {
        var outcome: CommandOutcome?
        _ = try? env.stateStore.updateState { s in
            let o = CommandProcessor(calendar: ChildTimeZone.calendar(state: s)).handle(command, state: s, now: Date())
            s = o.state
            outcome = o
        }
        guard let outcome = outcome else { return }
        perform(outcome.effects)
        for e in outcome.events { send(e) }
        if outcome.sendAck, viaSocket { try? await socket?.sendAck(commandId: command.id) }
    }

    private func perform(_ effects: Set<AgentEffect>) {
        for effect in effects {
            switch effect {
            case .reconcileShields: reconcile()
            case .updateLocationMonitoring: LocationService.shared.apply(policy: env.stateStore.readState().policy?.location)
            case .locateNow: LocationService.shared.locateNow()
            case .notifyChild(let n): Self.postLocalNotification(n)
            }
        }
    }

    func refreshPolicy() async {
        do {
            let policy = try await env.api.fetchPolicy()
            var applied = false
            _ = try? env.stateStore.updateState { s in
                if let next = CommandProcessor(calendar: ChildTimeZone.calendar(state: s)).applyFetchedPolicy(policy, state: s) {
                    s = next; applied = true
                }
            }
            if applied {
                perform([.reconcileShields, .updateLocationMonitoring])
                send(.policyApplied(PolicyAppliedData(version: policy.version)))
            }
        } catch APIError.unauthorized {
            handleUnauthorized()
        } catch {
            // Offline: keep enforcing the last applied policy.
        }
    }

    /// Background push. Proposed payload (CONTRACT-NOTES.md):
    /// `{"aps":{"content-available":1},"kg":{"command":<Command JSON>}}` (command optional; <4 KB).
    func handleSilentPush(_ userInfo: [AnyHashable: Any]) async -> Bool {
        guard isPaired else { return false }
        if let kg = userInfo["kg"] as? [String: Any], let raw = kg["command"],
           JSONSerialization.isValidJSONObject(raw),
           let data = try? JSONSerialization.data(withJSONObject: raw),
           let command = try? KGJSON.makeDecoder().decode(Command.self, from: data) {
            await handle(command, viaSocket: false)
        }
        await refreshPolicy()
        await EventSender.flush(env: env)
        return true
    }

    func registerPushToken(_ token: Data) async {
        let hex = token.map { String(format: "%02x", $0) }.joined()
        #if DEBUG
        let environment = "sandbox"
        #else
        let environment = "production"
        #endif
        try? await env.api.registerPushToken(PushTokenRequest(token: hex, environment: environment))
    }

    // MARK: - Events

    func send(_ payload: EventPayload) {
        guard let event = env.makeEvent(payload) else { return }
        Task {
            if !payload.isCritical, let socket = socket, await socket.isConnected {
                do { try await socket.send(event); return } catch { /* fall back to spool */ }
            }
            try? env.spool.enqueue(event)
            await EventSender.flush(env: env)
        }
    }

    func sendHeartbeat() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        let level = UIDevice.current.batteryLevel
        let pct: Int? = level < 0 ? nil : Int((level * 100).rounded())
        let version = env.stateStore.readState().appliedPolicyVersion ?? 0
        send(.heartbeat(HeartbeatData(batteryPct: pct, appliedPolicyVersion: version)))
    }

    /// "Ask for more time" from inside the app (same as the shield button).
    func requestMoreTime(minutes: Int, message: String?) {
        let now = Date()
        let state = env.stateStore.readState()
        guard !state.hasRecentRequest(kind: .moreTime, ruleKey: nil, now: now) else {
            errorMessage = L10n.string("error.request.recent", "You already asked. Please wait for your parent.")
            return
        }
        let data = RequestData(kind: .moreTime, minutes: minutes, message: message?.isEmpty == true ? nil : message)
        guard let event = env.makeEvent(.request(data), at: now) else { return }
        _ = try? env.stateStore.updateState {
            $0.pendingRequests[event.id] = PendingRequest(eventId: event.id, data: data, ruleKey: nil, createdAt: now)
        }
        try? env.spool.enqueue(event)
        Task { await EventSender.flush(env: env) }
    }

    // MARK: - WebSocket

    private func startSocket() {
        guard socket == nil else { Task { await socket?.wake() }; return }
        let keychain = env.keychain
        let client = DeviceWebSocketClient(config: APIConfiguration(baseURL: AppConfig.apiBaseURL)) {
            keychain.read(DeviceCredentials.self, account: "credentials")?.deviceToken
        }
        socket = client
        socketTasks = [
            Task { [weak self] in
                for await command in client.commands { await self?.handle(command, viaSocket: true) }
            },
            Task { [weak self] in
                for await state in client.states {
                    self?.socketState = state
                    if state == .unauthorized { self?.handleUnauthorized() }
                    if state == .connected { await EventSender.flush(env: SharedEnvironment.shared) }
                }
            },
        ]
        Task { await client.start() }
    }

    private func stopSocket() {
        let s = socket
        socket = nil
        socketTasks.forEach { $0.cancel() }
        socketTasks = []
        socketState = .idle
        Task { await s?.stop() }
    }

    private func handleUnauthorized() {
        // Device was removed by the parent. Keep enforcing the last policy (fail closed) until a
        // parent unpairs with the PIN or re-pairs; show the pairing screen.
        errorMessage = L10n.string("error.unauthorized", "This device was disconnected from the family. Ask a parent to pair it again.")
        stopSocket()
    }

    // MARK: - Tamper signals

    private func authorizationChanged(_ status: AuthorizationStatus) {
        let wasApproved = defaults.bool(forKey: Keys.lastAuthApproved)
        let approved = status == .approved
        defaults.set(approved, forKey: Keys.lastAuthApproved)
        if wasApproved && !approved && isPaired {
            EventSender.enqueue(.tamper(TamperData(kind: .permissionRevoked, detail: "familycontrols")), env: env)
            Task { await EventSender.flush(env: env) }
        }
        recomputeStage()
    }

    private func clockChanged() {
        guard isPaired else { return }
        // With requireAutomaticDateAndTime this should not happen; report if it does.
        EventSender.enqueue(.tamper(TamperData(kind: .clockChanged)), env: env)
        reconcile()
        Task { await EventSender.flush(env: env) }
    }

    // MARK: - Notifications

    static func postLocalNotification(_ n: ChildNotification) {
        let text = L10n.notification(n)
        let content = UNMutableNotificationContent()
        content.title = text.title
        content.body = text.body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
}
