import SwiftUI
import FamilyControls
import KinGuardCore

// All strings are Localizable.strings keys (en + ar). Layout uses leading/trailing only, so it
// mirrors correctly in Arabic (RTL). Codes and PINs are forced LTR because they are Latin/digits.

/// Shown to the child first. Monitoring is always disclosed (CONTRACT principles).
struct DisclosureView: View {
    @EnvironmentObject private var controller: AgentController

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image(systemName: "shield.lefthalf.filled")
                    .font(.system(size: 48))
                    .foregroundStyle(.tint)
                    .accessibilityHidden(true)
                Text("disclosure.title").font(.largeTitle.bold())
                Text("disclosure.intro")
                DisclosureList()
                Text("disclosure.parentNote").font(.footnote).foregroundStyle(.secondary)
                Button {
                    controller.acceptDisclosure()
                } label: {
                    Text("disclosure.continue").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
            }
            .padding()
        }
    }
}

/// Reused on the home screen ("What your parent can see").
struct DisclosureList: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("disclosure.item.rules", systemImage: "hourglass")
            Label("disclosure.item.limits", systemImage: "chart.bar")
            Label("disclosure.item.location", systemImage: "location")
            Label("disclosure.item.requests", systemImage: "hand.raised")
            Label("disclosure.item.never", systemImage: "eye.slash")
        }
        .labelStyle(.titleAndIcon)
    }
}

struct AuthorizationView: View {
    @EnvironmentObject private var controller: AgentController

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("auth.title").font(.title.bold())
            Text("auth.body")
            Text("auth.familySharing").font(.footnote).foregroundStyle(.secondary)
            Spacer()
            Button {
                Task { await controller.requestAuthorization() }
            } label: {
                Text("auth.button").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
        }
        .padding()
    }
}

struct PairingView: View {
    @EnvironmentObject private var controller: AgentController
    @State private var code = ""

    var body: some View {
        Form {
            Section {
                Text("pairing.body")
                TextField("pairing.placeholder", text: $code)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .keyboardType(.asciiCapable)
                    .font(.system(.title2, design: .monospaced))
                    .environment(\.layoutDirection, .leftToRight)
            } header: {
                Text("pairing.title")
            }
            Section {
                Button {
                    Task { await controller.pair(code: code) }
                } label: {
                    HStack {
                        Text("pairing.button")
                        Spacer()
                        if controller.isBusy { ProgressView() }
                    }
                }
                .disabled(controller.isBusy || code.filter { $0.isLetter || $0.isNumber }.count != 8)
            }
        }
        .navigationTitle(Text("pairing.title"))
    }
}

struct ParentPINSetupView: View {
    @EnvironmentObject private var controller: AgentController
    @State private var pin = ""
    @State private var confirm = ""

    var body: some View {
        Form {
            Section {
                Text("pin.setup.body")
                SecureField("pin.placeholder", text: $pin)
                    .keyboardType(.numberPad)
                    .environment(\.layoutDirection, .leftToRight)
                SecureField("pin.confirm", text: $confirm)
                    .keyboardType(.numberPad)
                    .environment(\.layoutDirection, .leftToRight)
            } header: {
                Text("pin.setup.title")
            }
            Button("pin.save") {
                do {
                    try ParentPIN.set(pin)
                    controller.recomputeStage()
                } catch {
                    controller.errorMessage = L10n.string("error.pin", "Could not save the PIN.")
                }
            }
            .disabled(pin.count < 4 || pin != confirm || !pin.allSatisfy(\.isNumber))
        }
        .navigationTitle(Text("pin.setup.title"))
    }
}

/// PIN gate used before any parent-only screen.
struct ParentGate<Content: View>: View {
    @State private var pin = ""
    @State private var unlocked = false
    @State private var failed = false
    let content: () -> Content

    init(@ViewBuilder content: @escaping () -> Content) { self.content = content }

    var body: some View {
        if unlocked {
            content()
        } else {
            Form {
                Section {
                    SecureField("pin.placeholder", text: $pin)
                        .keyboardType(.numberPad)
                        .environment(\.layoutDirection, .leftToRight)
                    if failed { Text("pin.wrong").foregroundStyle(.red) }
                    if ParentPIN.lockedUntil != nil { Text("pin.locked").foregroundStyle(.red) }
                } header: {
                    Text("pin.gate.title")
                }
                Button("pin.unlock") {
                    unlocked = ParentPIN.verify(pin)
                    failed = !unlocked
                    pin = ""
                }
            }
        }
    }
}
