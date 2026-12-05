import SwiftUI
import DeviceActivity
import KinGuardCore

struct HomeView: View {
    @EnvironmentObject private var controller: AgentController
    @State private var askShown = false
    @State private var askMinutes = 15
    @State private var askMessage = ""

    private var reportFilter: DeviceActivityFilter {
        let cal = controller.childCalendar
        let today = cal.dateInterval(of: .day, for: Date()) ?? DateInterval(start: Date(), duration: 86_400)
        return DeviceActivityFilter(segment: .daily(during: today), users: .all, devices: .init([.iPhone, .iPad]))
    }

    var body: some View {
        List {
            Section {
                statusRow
                if controller.plan?.restriction != ShieldPlan.Restriction.none {
                    Button("home.askMoreTime") { askShown = true }
                }
            } header: {
                Text(controller.childName.map { String(format: L10n.string("home.greeting", "Hi %@"), $0) } ?? L10n.string("home.title", "KinGuard"))
            }

            if let missing = controller.plan?.missingTokenRuleKeys, !missing.isEmpty {
                Section {
                    Label(String(format: L10n.string("home.needsSetup", "%@ rules need a parent to finish setup on this iPhone."),
                                 L10n.number(missing.count)), systemImage: "exclamationmark.triangle")
                        .foregroundStyle(.orange)
                }
            }

            Section("home.usageToday") {
                // Rendered by the DeviceActivityReport extension; data never leaves the device.
                DeviceActivityReport(.totalActivity, filter: reportFilter)
                    .frame(minHeight: 320)
            }

            Section("home.whatIsShared") {
                DisclosureList()
            }

            Section {
                NavigationLink("home.parentSettings") {
                    ParentGate { ParentSettingsView() }
                }
            }
        }
        .navigationTitle(Text("home.title"))
        .sheet(isPresented: $askShown) { askSheet }
    }

    @ViewBuilder
    private var statusRow: some View {
        let copy = ShieldMessaging.copy(for: controller.plan, appName: nil, requestPending: false,
                                        timeZone: controller.childCalendar.timeZone,
                                        locale: Locale.current, localize: L10n.localizer)
        if controller.plan?.restriction == ShieldPlan.Restriction.none || controller.plan == nil {
            Label("home.status.free", systemImage: "checkmark.seal")
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Label(copy.title, systemImage: "moon.zzz")
                Text(copy.subtitle).font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private var askSheet: some View {
        NavigationStack {
            Form {
                Stepper(value: $askMinutes, in: 5...120, step: 5) {
                    Text(String(format: L10n.string("ask.minutes", "%@ minutes"), L10n.number(askMinutes)))
                }
                TextField("ask.message", text: $askMessage, axis: .vertical)
                Button("ask.send") {
                    controller.requestMoreTime(minutes: askMinutes, message: askMessage)
                    askShown = false
                }
            }
            .navigationTitle(Text("home.askMoreTime"))
        }
    }
}

struct ParentSettingsView: View {
    @EnvironmentObject private var controller: AgentController
    @State private var confirmUnpair = false

    var body: some View {
        List {
            NavigationLink("settings.appSelection") { ParentSetupView(isOnboarding: false) }
            Button("settings.locationPermission") { LocationService.shared.requestPermission() }
            Section {
                Button("settings.unpair", role: .destructive) { confirmUnpair = true }
            } footer: {
                Text("settings.unpair.footer")
            }
        }
        .navigationTitle(Text("home.parentSettings"))
        .confirmationDialog(Text("settings.unpair"), isPresented: $confirmUnpair) {
            Button("settings.unpair", role: .destructive) { controller.unpair() }
        }
    }
}
