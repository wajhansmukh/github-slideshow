import Foundation

// MARK: - Event (device -> server)

public struct Event: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var deviceId: String
    public var occurredAt: Date
    public var payload: EventPayload

    public var type: String { payload.type }

    public init(id: String = makeUUID(), deviceId: String, occurredAt: Date = Date(), payload: EventPayload) {
        self.id = id; self.deviceId = deviceId; self.occurredAt = occurredAt; self.payload = payload
    }

    enum CodingKeys: String, CodingKey { case id, deviceId, type, occurredAt, data }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        deviceId = try c.decode(String.self, forKey: .deviceId)
        occurredAt = try c.decode(Date.self, forKey: .occurredAt)
        let type = try c.decode(String.self, forKey: .type)
        payload = try EventPayload.decode(type: type, from: c, key: .data)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(deviceId, forKey: .deviceId)
        try c.encode(occurredAt, forKey: .occurredAt)
        try c.encode(payload.type, forKey: .type)
        try payload.encodeData(into: &c, key: .data)
    }
}

public struct HeartbeatData: Codable, Equatable, Sendable {
    /// 0-100; omitted when the OS reports an unknown level (e.g. simulator).
    public var batteryPct: Int?
    public var appliedPolicyVersion: Int
    public init(batteryPct: Int?, appliedPolicyVersion: Int) { self.batteryPct = batteryPct; self.appliedPolicyVersion = appliedPolicyVersion }
}

public struct AppUsageData: Codable, Equatable, Sendable {
    public var appId: String
    public var minutes: Int
    /// "YYYY-MM-DD" device-local date.
    public var date: String
    public init(appId: String, minutes: Int, date: String) { self.appId = appId; self.minutes = minutes; self.date = date }
}

public struct AppInstalledData: Codable, Equatable, Sendable {
    public var appId: String
    public var appName: String
}

public struct WebVisitData: Codable, Equatable, Sendable {
    public var domain: String
    public var category: String?
    public var blocked: Bool
}

public struct LocationData: Codable, Equatable, Sendable {
    public var lat: Double
    public var lng: Double
    public var accuracyMeters: Double
    public init(lat: Double, lng: Double, accuracyMeters: Double) { self.lat = lat; self.lng = lng; self.accuracyMeters = accuracyMeters }
}

public struct GeofenceEventData: Codable, Equatable, Sendable {
    public var geofenceId: String
    public var transition: GeofenceTransition
    public init(geofenceId: String, transition: GeofenceTransition) { self.geofenceId = geofenceId; self.transition = transition }
}

public enum TamperKind: String, Codable, Sendable {
    case uninstallAttempt = "uninstall_attempt"
    case permissionRevoked = "permission_revoked"
    case vpnDetected = "vpn_detected"
    case clockChanged = "clock_changed"
    case safeMode = "safe_mode"
    case adminRemoved = "admin_removed"
    case agentStopped = "agent_stopped"
}

public struct TamperData: Codable, Equatable, Sendable {
    public var kind: TamperKind
    public var detail: String?
    public init(kind: TamperKind, detail: String? = nil) { self.kind = kind; self.detail = detail }
}

public struct PolicyAppliedData: Codable, Equatable, Sendable {
    public var version: Int
    public init(version: Int) { self.version = version }
}

public enum RequestKind: String, Codable, Sendable {
    case moreTime = "more_time"
    case unblockApp = "unblock_app"
    case unblockSite = "unblock_site"
}

public struct RequestData: Codable, Equatable, Sendable {
    public var kind: RequestKind
    public var target: String?
    public var minutes: Int?
    public var message: String?
    public init(kind: RequestKind, target: String? = nil, minutes: Int? = nil, message: String? = nil) {
        self.kind = kind; self.target = target; self.minutes = minutes; self.message = message
    }
}

public enum EventPayload: Equatable, Sendable {
    case heartbeat(HeartbeatData)
    case appUsage(AppUsageData)
    case appInstalled(AppInstalledData)
    case webVisit(WebVisitData)
    case location(LocationData)
    case geofence(GeofenceEventData)
    case tamper(TamperData)
    case policyApplied(PolicyAppliedData)
    case request(RequestData)
    case unknown(type: String, data: JSONValue)

    public var type: String {
        switch self {
        case .heartbeat: return "heartbeat"
        case .appUsage: return "app_usage"
        case .appInstalled: return "app_installed"
        case .webVisit: return "web_visit"
        case .location: return "location"
        case .geofence: return "geofence"
        case .tamper: return "tamper"
        case .policyApplied: return "policy_applied"
        case .request: return "request"
        case .unknown(let t, _): return t
        }
    }

    /// Events that must reach the server at-least-once go through the durable REST spool even
    /// when the WebSocket is connected.
    public var isCritical: Bool {
        switch self {
        case .tamper, .request, .geofence, .policyApplied: return true
        default: return false
        }
    }

    static func decode<K: CodingKey>(type: String, from c: KeyedDecodingContainer<K>, key: K) throws -> EventPayload {
        switch type {
        case "heartbeat": return .heartbeat(try c.decode(HeartbeatData.self, forKey: key))
        case "app_usage": return .appUsage(try c.decode(AppUsageData.self, forKey: key))
        case "app_installed": return .appInstalled(try c.decode(AppInstalledData.self, forKey: key))
        case "web_visit": return .webVisit(try c.decode(WebVisitData.self, forKey: key))
        case "location": return .location(try c.decode(LocationData.self, forKey: key))
        case "geofence": return .geofence(try c.decode(GeofenceEventData.self, forKey: key))
        case "tamper": return .tamper(try c.decode(TamperData.self, forKey: key))
        case "policy_applied": return .policyApplied(try c.decode(PolicyAppliedData.self, forKey: key))
        case "request": return .request(try c.decode(RequestData.self, forKey: key))
        default: return .unknown(type: type, data: try c.decodeIfPresent(JSONValue.self, forKey: key) ?? .null)
        }
    }

    func encodeData<K: CodingKey>(into c: inout KeyedEncodingContainer<K>, key: K) throws {
        switch self {
        case .heartbeat(let d): try c.encode(d, forKey: key)
        case .appUsage(let d): try c.encode(d, forKey: key)
        case .appInstalled(let d): try c.encode(d, forKey: key)
        case .webVisit(let d): try c.encode(d, forKey: key)
        case .location(let d): try c.encode(d, forKey: key)
        case .geofence(let d): try c.encode(d, forKey: key)
        case .tamper(let d): try c.encode(d, forKey: key)
        case .policyApplied(let d): try c.encode(d, forKey: key)
        case .request(let d): try c.encode(d, forKey: key)
        case .unknown(_, let d): try c.encode(d, forKey: key)
        }
    }
}

// MARK: - Command (server -> device)

public struct Command: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var issuedAt: Date
    public var payload: CommandPayload

    public var type: String { payload.type }

    public init(id: String = makeUUID(), issuedAt: Date = Date(), payload: CommandPayload) {
        self.id = id; self.issuedAt = issuedAt; self.payload = payload
    }

    enum CodingKeys: String, CodingKey { case id, type, issuedAt, data }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        issuedAt = try c.decode(Date.self, forKey: .issuedAt)
        let type = try c.decode(String.self, forKey: .type)
        switch type {
        case "policy_update":
            payload = .policyUpdate(try c.decode(PolicyUpdateData.self, forKey: .data).policy)
        case "lock_now":
            payload = .lockNow(until: try c.decodeIfPresent(LockNowData.self, forKey: .data)?.until)
        case "unlock":
            payload = .unlock
        case "locate_now":
            payload = .locateNow
        case "request_answer":
            payload = .requestAnswer(try c.decode(RequestAnswerData.self, forKey: .data))
        default:
            payload = .unknown(type: type, data: try c.decodeIfPresent(JSONValue.self, forKey: .data) ?? .null)
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(issuedAt, forKey: .issuedAt)
        try c.encode(type, forKey: .type)
        switch payload {
        case .policyUpdate(let p): try c.encode(PolicyUpdateData(policy: p), forKey: .data)
        case .lockNow(let until): try c.encode(LockNowData(until: until), forKey: .data)
        case .unlock, .locateNow: try c.encode([String: String](), forKey: .data)
        case .requestAnswer(let d): try c.encode(d, forKey: .data)
        case .unknown(_, let d): try c.encode(d, forKey: .data)
        }
    }
}

public struct PolicyUpdateData: Codable, Equatable, Sendable { public var policy: Policy }
public struct LockNowData: Codable, Equatable, Sendable { public var until: Date? }

public struct RequestAnswerData: Codable, Equatable, Sendable {
    public var requestId: String
    public var approved: Bool
    public var minutes: Int?
    public init(requestId: String, approved: Bool, minutes: Int? = nil) {
        self.requestId = requestId; self.approved = approved; self.minutes = minutes
    }
}

public enum CommandPayload: Equatable, Sendable {
    case policyUpdate(Policy)
    case lockNow(until: Date?)
    case unlock
    case locateNow
    case requestAnswer(RequestAnswerData)
    case unknown(type: String, data: JSONValue)

    public var type: String {
        switch self {
        case .policyUpdate: return "policy_update"
        case .lockNow: return "lock_now"
        case .unlock: return "unlock"
        case .locateNow: return "locate_now"
        case .requestAnswer: return "request_answer"
        case .unknown(let t, _): return t
        }
    }
}

/// Wire format of a command acknowledgement sent over the device WebSocket.
/// Contract says `ack {commandId}`; we send exactly `{"commandId": "..."}` (see CONTRACT-NOTES.md).
public struct CommandAck: Codable, Equatable, Sendable {
    public var commandId: String
    public init(commandId: String) { self.commandId = commandId }
}

// MARK: - REST payloads

public struct PairRequest: Codable, Equatable, Sendable {
    public var code: String
    public var platform: Platform
    public var model: String
    public var osVersion: String
    public var agentVersion: String
    public init(code: String, platform: Platform = .ios, model: String, osVersion: String, agentVersion: String) {
        self.code = code; self.platform = platform; self.model = model; self.osVersion = osVersion; self.agentVersion = agentVersion
    }
}

public struct PairResponse: Codable, Equatable, Sendable {
    public var deviceId: String
    public var deviceToken: String
    public var childId: String
    public var policy: Policy
    /// v1.1
    public var childDisplayName: String?
    /// PROPOSED (not in contract): `Child.timeZone`, see CONTRACT-NOTES.md.
    public var childTimeZone: String?
}

public struct EventBatch: Codable, Equatable, Sendable {
    public var events: [Event]
}

public struct EventBatchResponse: Codable, Equatable, Sendable {
    public var accepted: Int
}

/// NOT IN CONTRACT (proposed, see CONTRACT-NOTES.md): APNs token registration.
public struct PushTokenRequest: Codable, Equatable, Sendable {
    public var token: String
    public var environment: String // "sandbox" | "production"
    public var platform: Platform
    public init(token: String, environment: String, platform: Platform = .ios) {
        self.token = token; self.environment = environment; self.platform = platform
    }
}
