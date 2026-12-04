import Foundation

public struct Coordinate: Equatable, Sendable {
    public var lat: Double
    public var lng: Double
    public init(lat: Double, lng: Double) { self.lat = lat; self.lng = lng }

    /// Great-circle distance in meters (haversine).
    public func distance(to other: Coordinate) -> Double {
        let r = 6_371_000.0
        let dLat = (other.lat - lat) * .pi / 180
        let dLng = (other.lng - lng) * .pi / 180
        let a = sin(dLat / 2) * sin(dLat / 2)
            + cos(lat * .pi / 180) * cos(other.lat * .pi / 180) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }
}

public struct MonitoredRegion: Equatable, Sendable {
    public var identifier: String
    public var center: Coordinate
    public var radiusMeters: Double
    public var notifyOnEntry: Bool
    public var notifyOnExit: Bool
}

/// Chooses which geofences to hand to Core Location. iOS monitors at most 20 regions per app,
/// so with more geofences we keep the 20 nearest and refresh on significant location changes.
public enum GeofencePlanner {
    public static let maxRegions = 20
    public static let minimumRadius = 100.0 // below this, region monitoring is unreliable
    public static let regionPrefix = "kg.geo."

    public static func regions(for policy: LocationPolicy, near location: Coordinate?, maxRadius: Double,
                               limit: Int = maxRegions) -> [MonitoredRegion] {
        guard policy.enabled else { return [] }
        var fences = policy.geofences.filter { !$0.notifyOn.isEmpty && $0.radiusMeters > 0 }
        if let loc = location {
            fences.sort { loc.distance(to: Coordinate(lat: $0.lat, lng: $0.lng)) < loc.distance(to: Coordinate(lat: $1.lat, lng: $1.lng)) }
        }
        return fences.prefix(limit).map { f in
            MonitoredRegion(identifier: regionPrefix + f.id,
                            center: Coordinate(lat: f.lat, lng: f.lng),
                            radiusMeters: min(max(f.radiusMeters, minimumRadius), maxRadius),
                            notifyOnEntry: f.notifyOn.contains(.enter),
                            notifyOnExit: f.notifyOn.contains(.exit))
        }
    }

    public static func geofenceId(fromRegionIdentifier id: String) -> String? {
        id.hasPrefix(regionPrefix) ? String(id.dropFirst(regionPrefix.count)) : nil
    }
}
