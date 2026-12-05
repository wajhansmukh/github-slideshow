import SwiftUI
import DeviceActivity

/// Must be identical in the host app and the DeviceActivityReport extension.
extension DeviceActivityReport.Context {
    static let totalActivity = Self("TotalActivity")
}
