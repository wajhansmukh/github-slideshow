import SwiftUI
import KinGuardCore

@main
struct KinGuardChildApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var controller = AgentController.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(controller)
        }
        .onChange(of: scenePhase) { phase in
            switch phase {
            case .active: controller.becameActive()
            case .background: controller.enteredBackground()
            default: break
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var controller: AgentController

    var body: some View {
        NavigationStack {
            Group {
                switch controller.stage {
                case .disclosure: DisclosureView()
                case .authorization: AuthorizationView()
                case .pairing: PairingView()
                case .parentPIN: ParentPINSetupView()
                case .parentSetup: ParentSetupView(isOnboarding: true)
                case .running: HomeView()
                }
            }
        }
        .alert(Text("error.title"), isPresented: Binding(get: { controller.errorMessage != nil },
                                                         set: { if !$0 { controller.errorMessage = nil } })) {
            Button("common.ok", role: .cancel) {}
        } message: {
            Text(controller.errorMessage ?? "")
        }
    }
}
