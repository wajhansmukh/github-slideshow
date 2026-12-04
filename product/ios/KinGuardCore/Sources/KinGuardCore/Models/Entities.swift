import Foundation

// Models mirror product/CONTRACT.md "Core entities". Enums decode unknown raw values to a
// safe fallback instead of failing the whole payload, so a newer server cannot brick a device.

public enum Platform: String, Codable, Sendable, CaseIterable {
    case android, fire, ios, windows, unknown

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Platform(rawValue: raw) ?? .unknown
    }
}

public enum AgeBand: String, Codable, Sendable {
    case under8
    case from8to12 = "8to12"
    case from13to17 = "13to17"
}

public enum TamperState: String, Codable, Sendable {
    case ok, warning, compromised
}

public struct Family: Codable, Equatable, Sendable {
    public var id: String
    public var name: String
    public var createdAt: Date
}

public struct Parent: Codable, Equatable, Sendable {
    public var id: String
    public var familyId: String
    public var email: String
    public var displayName: String
}

public struct Child: Codable, Equatable, Sendable {
    public var id: String
    public var familyId: String
    public var displayName: String
    public var birthYear: Int
    public var ageBand: AgeBand
    /// v1.1: IANA zone in which "today" (budgets, bonus, schedules) is evaluated.
    public var timeZone: String?
}

public struct Device: Codable, Equatable, Sendable {
    public var id: String
    public var childId: String
    public var platform: Platform
    public var model: String
    public var osVersion: String
    public var agentVersion: String
    public var lastSeenAt: Date?
    public var online: Bool
    public var appliedPolicyVersion: Int?
    public var tamperState: TamperState
}

// MARK: - Policy

public struct Policy: Codable, Equatable, Sendable {
    public var childId: String
    public var version: Int
    public var updatedAt: Date
    public var paused: Bool
    public var pausedUntil: Date?
    public var dailyBudgetMinutes: Int?
    public var schedules: [Schedule]
    public var appRules: [AppRule]
    public var web: WebPolicy
    public var location: LocationPolicy
    public var bonusMinutesToday: Int
    /// PROPOSED (not in contract): the child's `Child.timeZone` echoed in the policy so devices can
    /// learn it without a parent-only endpoint. Optional; see CONTRACT-NOTES.md.
    public var childTimeZone: String?

    public init(childId: String, version: Int, updatedAt: Date, paused: Bool = false, pausedUntil: Date? = nil,
                dailyBudgetMinutes: Int? = nil, schedules: [Schedule] = [], appRules: [AppRule] = [],
                web: WebPolicy = WebPolicy(), location: LocationPolicy = LocationPolicy(),
                bonusMinutesToday: Int = 0, childTimeZone: String? = nil) {
        self.childId = childId
        self.version = version
        self.updatedAt = updatedAt
        self.paused = paused
        self.pausedUntil = pausedUntil
        self.dailyBudgetMinutes = dailyBudgetMinutes
        self.schedules = schedules
        self.appRules = appRules
        self.web = web
        self.location = location
        self.bonusMinutesToday = bonusMinutesToday
        self.childTimeZone = childTimeZone
    }

    enum CodingKeys: String, CodingKey {
        case childId, version, updatedAt, paused, pausedUntil, dailyBudgetMinutes, schedules, appRules, web, location, bonusMinutesToday, childTimeZone
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        childId = try c.decode(String.self, forKey: .childId)
        version = try c.decode(Int.self, forKey: .version)
        updatedAt = try c.decode(Date.self, forKey: .updatedAt)
        paused = try c.decodeIfPresent(Bool.self, forKey: .paused) ?? false
        pausedUntil = try c.decodeIfPresent(Date.self, forKey: .pausedUntil)
        dailyBudgetMinutes = try c.decodeIfPresent(Int.self, forKey: .dailyBudgetMinutes)
        schedules = try c.decodeIfPresent([Schedule].self, forKey: .schedules) ?? []
        appRules = try c.decodeIfPresent([AppRule].self, forKey: .appRules) ?? []
        web = try c.decodeIfPresent(WebPolicy.self, forKey: .web) ?? WebPolicy()
        location = try c.decodeIfPresent(LocationPolicy.self, forKey: .location) ?? LocationPolicy()
        bonusMinutesToday = try c.decodeIfPresent(Int.self, forKey: .bonusMinutesToday) ?? 0
        childTimeZone = try c.decodeIfPresent(String.self, forKey: .childTimeZone)
    }
}

public enum ScheduleMode: String, Codable, Sendable {
    case blockAll = "block_all"
    case allowListOnly = "allow_list_only"

    /// Unknown modes fail safe to `block_all`.
    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = ScheduleMode(rawValue: raw) ?? .blockAll
    }
}

public struct Schedule: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    /// 0 = Sunday ... 6 = Saturday. Refers to the day the window STARTS (see CONTRACT-NOTES.md).
    public var days: [Int]
    /// "HH:MM", device-local wall-clock time.
    public var start: String
    public var end: String
    public var mode: ScheduleMode

    public init(id: String, name: String, days: [Int], start: String, end: String, mode: ScheduleMode) {
        self.id = id; self.name = name; self.days = days; self.start = start; self.end = end; self.mode = mode
    }
}

public enum AppRuleAction: String, Codable, Sendable {
    case allow, block, limit, unknown

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = AppRuleAction(rawValue: raw) ?? .unknown
    }
}

public struct AppRule: Codable, Equatable, Sendable {
    /// Package name, bundle id, or exe name. On iOS this is a bundle id (best effort, see README).
    public var appId: String
    public var platform: Platform
    public var action: AppRuleAction
    public var dailyLimitMinutes: Int?
    public var requiresApproval: Bool?

    public init(appId: String, platform: Platform, action: AppRuleAction, dailyLimitMinutes: Int? = nil, requiresApproval: Bool? = nil) {
        self.appId = appId; self.platform = platform; self.action = action
        self.dailyLimitMinutes = dailyLimitMinutes; self.requiresApproval = requiresApproval
    }
}

/// Fixed web category list from the contract.
public enum WebCategory: String, Codable, Sendable, CaseIterable {
    case adult, gambling, violence, drugs, weapons
    case socialMedia = "social_media"
    case gaming, streaming, dating
    case proxyVpn = "proxy_vpn"
    case malware, chat
}

public struct WebPolicy: Codable, Equatable, Sendable {
    /// Raw strings so unknown categories survive a round trip; use `knownCategories` for logic.
    public var blockedCategories: [String]
    public var allowDomains: [String]
    public var blockDomains: [String]
    public var safeSearch: Bool
    public var youtubeRestricted: Bool
    public var blockVpnAndProxyApps: Bool

    public init(blockedCategories: [String] = [], allowDomains: [String] = [], blockDomains: [String] = [],
                safeSearch: Bool = false, youtubeRestricted: Bool = false, blockVpnAndProxyApps: Bool = false) {
        self.blockedCategories = blockedCategories; self.allowDomains = allowDomains; self.blockDomains = blockDomains
        self.safeSearch = safeSearch; self.youtubeRestricted = youtubeRestricted; self.blockVpnAndProxyApps = blockVpnAndProxyApps
    }

    public var knownCategories: [WebCategory] { blockedCategories.compactMap(WebCategory.init(rawValue:)) }

    enum CodingKeys: String, CodingKey {
        case blockedCategories, allowDomains, blockDomains, safeSearch, youtubeRestricted, blockVpnAndProxyApps
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        blockedCategories = try c.decodeIfPresent([String].self, forKey: .blockedCategories) ?? []
        allowDomains = try c.decodeIfPresent([String].self, forKey: .allowDomains) ?? []
        blockDomains = try c.decodeIfPresent([String].self, forKey: .blockDomains) ?? []
        safeSearch = try c.decodeIfPresent(Bool.self, forKey: .safeSearch) ?? false
        youtubeRestricted = try c.decodeIfPresent(Bool.self, forKey: .youtubeRestricted) ?? false
        blockVpnAndProxyApps = try c.decodeIfPresent(Bool.self, forKey: .blockVpnAndProxyApps) ?? false
    }
}

public struct LocationPolicy: Codable, Equatable, Sendable {
    public var enabled: Bool
    public var geofences: [Geofence]

    public init(enabled: Bool = false, geofences: [Geofence] = []) {
        self.enabled = enabled; self.geofences = geofences
    }
}

public enum GeofenceTransition: String, Codable, Sendable {
    case enter, exit
}

public struct Geofence: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var lat: Double
    public var lng: Double
    public var radiusMeters: Double
    public var notifyOn: [GeofenceTransition]

    public init(id: String, name: String, lat: Double, lng: Double, radiusMeters: Double, notifyOn: [GeofenceTransition]) {
        self.id = id; self.name = name; self.lat = lat; self.lng = lng; self.radiusMeters = radiusMeters; self.notifyOn = notifyOn
    }
}
