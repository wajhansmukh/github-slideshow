import SwiftUI
import DeviceActivity

/// On-device usage report (ExtensionKit). PRIVACY LIMITS (by Apple design):
/// * This extension runs in a sandbox with NO network access and cannot write to the App Group,
///   so per-app usage it displays can never leave the device or be read by the host app.
/// * The host app only embeds the rendered view (`DeviceActivityReport`); it cannot read pixels
///   or data back. Therefore KinGuard sends no per-app usage minutes to the server from iOS,
///   only the parent-configured limit/budget milestones from the monitor extension.
/// * Parents see detailed iOS usage either on the child device (this view) or via Apple's own
///   Screen Time in Family Sharing on their own iPhone.
@main
struct KinGuardReportExtension: DeviceActivityReportExtension {
    var body: some DeviceActivityReportScene {
        TotalActivityReport { summary in
            TotalActivityView(summary: summary)
        }
    }
}

struct ActivitySummary {
    struct AppLine: Identifiable {
        let id: String
        let name: String
        let duration: TimeInterval
    }
    var total: TimeInterval = 0
    var apps: [AppLine] = []
}

struct TotalActivityReport: DeviceActivityReportScene {
    let context: DeviceActivityReport.Context = .totalActivity
    let content: (ActivitySummary) -> TotalActivityView

    func makeConfiguration(representing data: DeviceActivityResults<DeviceActivityData>) async -> ActivitySummary {
        var summary = ActivitySummary()
        var perApp: [String: (String, TimeInterval)] = [:]
        for await device in data {
            for await segment in device.activitySegments {
                summary.total += segment.totalActivityDuration
                for await category in segment.categories {
                    for await app in category.applications {
                        let name = app.application.localizedDisplayName ?? app.application.bundleIdentifier ?? "App"
                        let key = app.application.bundleIdentifier ?? name
                        perApp[key, default: (name, 0)].1 += app.totalActivityDuration
                    }
                }
            }
        }
        summary.apps = perApp.map { ActivitySummary.AppLine(id: $0.key, name: $0.value.0, duration: $0.value.1) }
            .sorted { $0.duration > $1.duration }
        return summary
    }
}

struct TotalActivityView: View {
    let summary: ActivitySummary

    private func format(_ t: TimeInterval) -> String {
        let f = DateComponentsFormatter()
        f.allowedUnits = [.hour, .minute]
        f.unitsStyle = .abbreviated // localized (Arabic units/digits when the device is in Arabic)
        return f.string(from: t) ?? ""
    }

    var body: some View {
        List {
            Section {
                HStack {
                    Text("report.total")
                    Spacer()
                    Text(format(summary.total)).bold()
                }
            }
            Section("report.apps") {
                ForEach(summary.apps.prefix(20)) { app in
                    HStack {
                        Text(app.name).lineLimit(1)
                        Spacer()
                        Text(format(app.duration)).foregroundStyle(.secondary)
                    }
                }
            }
        }
        // Layout uses leading/trailing (HStack + Spacer), so it mirrors automatically in Arabic (RTL).
    }
}
