import Foundation
import FamilyControls
import ManagedSettings
import KinGuardCore

/// Stores one `FamilyActivitySelection` per rule key (see `RuleKey` in KinGuardCore).
///
/// Why: Apple's Screen Time tokens are opaque and device-specific. The app can never turn a
/// contract bundle id like "com.google.ios.youtube" into an `ApplicationToken`. A parent therefore
/// picks the matching app on the child's device with `FamilyActivityPicker`, and we remember the
/// resulting tokens under the rule's key. Contract rules without a pick are reported back as
/// "needs setup on iPhone" (ShieldPlan.missingTokenRuleKeys) instead of silently failing.
final class TokenStore {
    private let url: URL
    private var selections: [String: FamilyActivitySelection]

    init(url: URL = AppGroup.tokensURL) {
        self.url = url
        if let data = try? Data(contentsOf: url),
           let decoded = try? JSONDecoder().decode([String: FamilyActivitySelection].self, from: data) {
            selections = decoded
        } else {
            selections = [:]
        }
    }

    var availableKeys: Set<String> {
        Set(selections.filter { !Self.isEmpty($0.value) }.keys)
    }

    func selection(for key: String) -> FamilyActivitySelection? { selections[key] }

    func set(_ selection: FamilyActivitySelection?, for key: String) throws {
        if let s = selection, !Self.isEmpty(s) { selections[key] = s } else { selections.removeValue(forKey: key) }
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(selections).write(to: url, options: [.atomic])
    }

    /// Union of all tokens for the given keys.
    func tokens(for keys: [String]) -> (apps: Set<ApplicationToken>, categories: Set<ActivityCategoryToken>, domains: Set<WebDomainToken>) {
        var apps = Set<ApplicationToken>(), cats = Set<ActivityCategoryToken>(), domains = Set<WebDomainToken>()
        for key in keys {
            guard let s = selections[key] else { continue }
            apps.formUnion(s.applicationTokens)
            cats.formUnion(s.categoryTokens)
            domains.formUnion(s.webDomainTokens)
        }
        return (apps, cats, domains)
    }

    /// Reverse lookup used by the ShieldAction extension to name the rule behind a shielded app.
    func ruleKey(containing token: ApplicationToken) -> String? {
        selections.first { $0.key.hasPrefix("app:") && $0.value.applicationTokens.contains(token) }?.key
    }

    func ruleKey(containing token: WebDomainToken) -> String? {
        selections.first { $0.value.webDomainTokens.contains(token) }?.key
    }

    private static func isEmpty(_ s: FamilyActivitySelection) -> Bool {
        s.applicationTokens.isEmpty && s.categoryTokens.isEmpty && s.webDomainTokens.isEmpty
    }
}
