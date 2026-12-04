import Foundation
import KinGuardCore

struct DeviceCredentials: Codable, Equatable {
    var deviceId: String
    var deviceToken: String
    var childId: String
}

/// Process-wide access to shared stores. Each process (app or extension) gets its own instance,
/// but all of them point at the same App Group files and Keychain access group.
final class SharedEnvironment {
    static let shared = SharedEnvironment()

    let stateStore = AgentStateStore(url: AppGroup.stateURL)
    let spool = EventSpool(directory: AppGroup.spoolURL)
    let keychain = KeychainStore(service: "com.kinguard.device", accessGroup: AppConfig.keychainAccessGroup)
    private static let credentialsAccount = "credentials"

    var calendar: Calendar { Calendar.autoupdatingCurrent }

    var credentials: DeviceCredentials? {
        keychain.read(DeviceCredentials.self, account: Self.credentialsAccount)
    }

    func saveCredentials(_ c: DeviceCredentials) throws {
        try keychain.write(c, account: Self.credentialsAccount)
    }

    func clearCredentials() {
        keychain.delete(account: Self.credentialsAccount)
    }

    lazy var api: KinGuardAPIClient = {
        let keychain = self.keychain
        return KinGuardAPIClient(config: APIConfiguration(baseURL: AppConfig.apiBaseURL)) {
            keychain.read(DeviceCredentials.self, account: SharedEnvironment.credentialsAccount)?.deviceToken
        }
    }()

    func makeEvent(_ payload: EventPayload, at date: Date = Date()) -> Event? {
        guard let c = credentials else { return nil }
        return Event(deviceId: c.deviceId, occurredAt: date, payload: payload)
    }
}

/// Durable event path used by every process: write to the spool, then try to upload.
enum EventSender {
    @discardableResult
    static func enqueue(_ payload: EventPayload, env: SharedEnvironment = .shared) -> Event? {
        guard let event = env.makeEvent(payload) else { return nil }
        try? env.spool.enqueue(event)
        return event
    }

    @discardableResult
    static func flush(env: SharedEnvironment = .shared) async -> FlushResult {
        await env.spool.flush { try await env.api.postEvents($0) }
    }
}
