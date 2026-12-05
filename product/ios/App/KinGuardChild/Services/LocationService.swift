import Foundation
import CoreLocation
import KinGuardCore

/// Location sharing with visible disclosure, only when the parent enabled it in the policy.
///
/// * Significant-change monitoring (~500 m, cell/Wi-Fi based, low battery) relaunches the app in
///   the background even after it was terminated. No continuous GPS.
/// * Geofences use region monitoring (max 20 per app; we keep the 20 nearest and refresh on each
///   significant change). iOS 17 adds `CLMonitor`; region monitoring still works and keeps iOS 16.
/// * Requires "Always" permission. iOS shows its own periodic reminders that KinGuard uses
///   location in the background, and a status-bar indicator; we never hide either.
final class LocationService: NSObject, CLLocationManagerDelegate {
    static let shared = LocationService()

    private let manager = CLLocationManager()
    private let env = SharedEnvironment.shared
    private var locateRequested = false
    private var lastSentAt: Date?
    private static let minInterval: TimeInterval = 5 * 60
    private var wasAlways = UserDefaults.standard.bool(forKey: "kg.location.wasAlways")

    private override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.pausesLocationUpdatesAutomatically = true
    }

    var authorizationStatus: CLAuthorizationStatus { manager.authorizationStatus }

    /// Two-step request recommended by Apple: When In Use first, then upgrade to Always.
    func requestPermission() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse: manager.requestAlwaysAuthorization()
        default: break
        }
    }

    func apply(policy: LocationPolicy?) {
        guard let policy = policy, policy.enabled else {
            manager.stopMonitoringSignificantLocationChanges()
            stopAllRegions()
            return
        }
        if CLLocationManager.significantLocationChangeMonitoringAvailable() {
            manager.startMonitoringSignificantLocationChanges()
        }
        updateRegions(policy, near: manager.location?.coordinate)
    }

    func locateNow() {
        locateRequested = true
        manager.requestLocation()
    }

    // MARK: - Regions

    private func updateRegions(_ policy: LocationPolicy, near coordinate: CLLocationCoordinate2D?) {
        guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        let desired = GeofencePlanner.regions(for: policy,
                                              near: coordinate.map { Coordinate(lat: $0.latitude, lng: $0.longitude) },
                                              maxRadius: manager.maximumRegionMonitoringDistance)
        let desiredIds = Set(desired.map(\.identifier))
        for region in manager.monitoredRegions where region.identifier.hasPrefix(GeofencePlanner.regionPrefix)
            && !desiredIds.contains(region.identifier) {
            manager.stopMonitoring(for: region)
        }
        for r in desired {
            let region = CLCircularRegion(center: CLLocationCoordinate2D(latitude: r.center.lat, longitude: r.center.lng),
                                          radius: r.radiusMeters, identifier: r.identifier)
            region.notifyOnEntry = r.notifyOnEntry
            region.notifyOnExit = r.notifyOnExit
            manager.startMonitoring(for: region) // replaces an existing region with the same identifier
        }
    }

    private func stopAllRegions() {
        for region in manager.monitoredRegions where region.identifier.hasPrefix(GeofencePlanner.regionPrefix) {
            manager.stopMonitoring(for: region)
        }
    }

    private var currentPolicy: LocationPolicy? { env.stateStore.readState().policy?.location }

    // MARK: - CLLocationManagerDelegate

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last, let policy = currentPolicy, policy.enabled else { return }
        let due = lastSentAt.map { Date().timeIntervalSince($0) >= Self.minInterval } ?? true
        if locateRequested || due {
            locateRequested = false
            lastSentAt = Date()
            EventSender.enqueue(.location(LocationData(lat: loc.coordinate.latitude, lng: loc.coordinate.longitude,
                                                       accuracyMeters: loc.horizontalAccuracy)), env: env)
            Task { await EventSender.flush(env: env) }
        }
        updateRegions(policy, near: loc.coordinate)
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        sendGeofence(region, .enter)
    }

    func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        sendGeofence(region, .exit)
    }

    private func sendGeofence(_ region: CLRegion, _ transition: GeofenceTransition) {
        guard let id = GeofencePlanner.geofenceId(fromRegionIdentifier: region.identifier),
              let fence = currentPolicy?.geofences.first(where: { $0.id == id }),
              fence.notifyOn.contains(transition) else { return }
        EventSender.enqueue(.geofence(GeofenceEventData(geofenceId: id, transition: transition)), env: env)
        Task { await EventSender.flush(env: env) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let isAlways = manager.authorizationStatus == .authorizedAlways
        if wasAlways && !isAlways, currentPolicy?.enabled == true, env.credentials != nil {
            EventSender.enqueue(.tamper(TamperData(kind: .permissionRevoked, detail: "location")), env: env)
            Task { await EventSender.flush(env: env) }
        }
        wasAlways = isAlways
        UserDefaults.standard.set(isAlways, forKey: "kg.location.wasAlways")
        if manager.authorizationStatus == .authorizedWhenInUse { manager.requestAlwaysAuthorization() }
        apply(policy: currentPolicy)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        locateRequested = false
    }
}
