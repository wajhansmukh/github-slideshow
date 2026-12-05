import SwiftUI
import FamilyControls
import ManagedSettings
import KinGuardCore

/// Parent-only screen ON THE CHILD DEVICE to map contract rules to Screen Time tokens.
///
/// Apple's tokens are opaque: neither the server nor this app can look up an app by bundle id.
/// The parent opens `FamilyActivityPicker` here for each rule; tokens are stored locally in the
/// App Group keyed by the rule (`RuleKey`). Rules without a pick show "Needs setup" and the plan
/// reports them in `missingTokenRuleKeys`. App names in the picker and in `Label(token)` are
/// rendered by the OS; KinGuard itself never learns them.
struct ParentSetupView: View {
    @EnvironmentObject private var controller: AgentController
    let isOnboarding: Bool

    @State private var tokenStore = TokenStore()
    @State private var editingKey: String?
    @State private var selection = FamilyActivitySelection()
    @State private var pickerShown = false
    @State private var refresh = 0

    init(isOnboarding: Bool) { self.isOnboarding = isOnboarding }

    private var policy: Policy? { controller.env.stateStore.readState().policy }

    var body: some View {
        List {
            Section {
                Text("setup.explainer").font(.footnote).foregroundStyle(.secondary)
            }

            let iosRules = policy?.appRules.filter { $0.platform == .ios } ?? []
            if !iosRules.isEmpty {
                Section("setup.section.rules") {
                    ForEach(iosRules, id: \.appId) { rule in
                        row(key: RuleKey.app(rule.appId), title: Text(verbatim: displayName(rule.appId)), subtitle: actionText(rule))
                    }
                }
            }

            if policy?.dailyBudgetMinutes != nil {
                Section("setup.section.budget") {
                    row(key: RuleKey.budgetScope, title: Text("setup.budgetScope"), subtitle: Text("setup.budgetScope.hint"))
                }
            }

            Section("setup.section.allowed") {
                row(key: RuleKey.alwaysAllowed, title: Text("setup.alwaysAllowed"), subtitle: Text("setup.alwaysAllowed.hint"))
            }

            let cats = webCategoryKeys
            if !cats.isEmpty {
                Section("setup.section.web") {
                    ForEach(cats, id: \.self) { key in
                        row(key: key, title: Text(LocalizedStringKey("webcat." + key.replacingOccurrences(of: "webcat:", with: ""))),
                            subtitle: Text("setup.webcat.hint"))
                    }
                }
            }

            if isOnboarding {
                Section {
                    Button {
                        controller.finishParentSetup()
                    } label: {
                        Text("setup.done").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
        }
        .id(refresh)
        .navigationTitle(Text("setup.title"))
        .familyActivityPicker(isPresented: $pickerShown, selection: $selection)
        .onChange(of: pickerShown) { shown in
            guard !shown, let key = editingKey else { return }
            try? tokenStore.set(selection, for: key)
            editingKey = nil
            refresh += 1
            controller.reconcile(force: true) // re-register DeviceActivity events with new tokens
        }
    }

    private var webCategoryKeys: [String] {
        guard let web = policy?.web else { return [] }
        var keys = web.knownCategories.filter { $0 != .adult }.map(RuleKey.webCategory)
        if web.blockVpnAndProxyApps { keys.append(RuleKey.webCategory(.proxyVpn)) }
        return Array(Set(keys)).sorted()
    }

    @ViewBuilder
    private func row(key: String, title: Text, subtitle: Text) -> some View {
        let picked = tokenStore.selection(for: key)
        Button {
            editingKey = key
            selection = picked ?? FamilyActivitySelection()
            pickerShown = true
        } label: {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    title.foregroundStyle(.primary)
                    subtitle.font(.caption).foregroundStyle(.secondary)
                    if let picked = picked {
                        HStack(spacing: 6) {
                            ForEach(Array(picked.applicationTokens.prefix(4)), id: \.self) { token in
                                Label(token).labelStyle(.iconOnly)
                            }
                            ForEach(Array(picked.categoryTokens.prefix(4)), id: \.self) { token in
                                Label(token).labelStyle(.iconOnly)
                            }
                        }
                    }
                }
                Spacer()
                if picked == nil {
                    Text("setup.needsSetup").font(.caption).foregroundStyle(.orange)
                } else {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                }
                Image(systemName: "chevron.forward").foregroundStyle(.tertiary) // auto-mirrors in RTL
            }
        }
    }

    private func displayName(_ appId: String) -> String {
        appId.hasPrefix("ios-token:") ? L10n.string("setup.localApp", "App chosen on this iPhone") : appId
    }

    private func actionText(_ rule: AppRule) -> Text {
        switch rule.action {
        case .allow: return Text(rule.requiresApproval == true ? "rule.allow.approval" : "rule.allow")
        case .block: return Text("rule.block")
        case .limit: return Text(String(format: L10n.string("rule.limit", "Limit: %@ min/day"), L10n.number(rule.dailyLimitMinutes ?? 0)))
        case .unknown: return Text("rule.unknown")
        }
    }
}
