import Foundation
import FamilyControls
import ManagedSettings
import KinGuardCore

/// Translates a `ShieldPlan` into ManagedSettings. Settings written to a `ManagedSettingsStore`
/// persist in the OS and keep being enforced when the app is not running, after reboot and
/// offline. Only the app/extensions with the Family Controls entitlement can change them.
struct ShieldApplier {
    static let storeName = ManagedSettingsStore.Name("kinguard")
    let store = ManagedSettingsStore(named: ShieldApplier.storeName)

    /// Apple limits token sets (shield.applications, `.all(except:)`) to 50 tokens.
    static let maxTokens = 50

    func apply(_ plan: ShieldPlan, tokens: TokenStore) {
        let blocked = tokens.tokens(for: plan.blockedRuleKeys)
        let allowed = tokens.tokens(for: plan.exceptionRuleKeys)

        let blockedApps = Set(blocked.apps.subtracting(allowed.apps).prefix(Self.maxTokens))
        store.shield.applications = blockedApps.isEmpty ? nil : blockedApps
        store.shield.webDomains = blocked.domains.isEmpty ? nil : Set(blocked.domains.prefix(Self.maxTokens))

        switch plan.restriction {
        case .none:
            store.shield.applicationCategories = blocked.categories.isEmpty ? nil : .specific(blocked.categories, except: allowed.apps)
            store.shield.webDomainCategories = blocked.categories.isEmpty ? nil : .specific(blocked.categories, except: allowed.domains)
        case .allowListOnly, .blockAll:
            store.shield.applicationCategories = .all(except: Set(allowed.apps.prefix(Self.maxTokens)))
            store.shield.webDomainCategories = .all(except: Set(allowed.domains.prefix(Self.maxTokens)))
        }

        switch plan.web {
        case .none:
            store.webContent.blockedByFilter = nil
        case .auto(let blockedDomains, let allowedDomains):
            store.webContent.blockedByFilter = .auto(Set(blockedDomains.map { WebDomain(domain: $0) }),
                                                     except: Set(allowedDomains.map { WebDomain(domain: $0) }))
        case .specific(let blockedDomains):
            store.webContent.blockedByFilter = .specific(Set(blockedDomains.map { WebDomain(domain: $0) }))
        case .allowListOnly(let allowedDomains):
            store.webContent.blockedByFilter = .all(except: Set(allowedDomains.map { WebDomain(domain: $0) }))
        }

        applyAntiBypass(plan.antiBypass)
    }

    /// Strongest device-level restrictions the Screen Time API offers (see README "Anti-bypass").
    /// `nil` means "not restricted by us".
    private func applyAntiBypass(_ s: AntiBypassSettings) {
        store.application.denyAppRemoval = s.denyAppRemoval ? true : nil
        store.application.denyAppInstallation = s.denyAppInstallation ? true : nil
        store.account.lockAccounts = s.lockAccounts ? true : nil
        store.passcode.lockPasscode = s.lockPasscode ? true : nil
        store.dateAndTime.requireAutomaticDateAndTime = s.requireAutomaticDateAndTime ? true : nil
        store.cellular.lockESIM = s.lockCellular ? true : nil
        store.cellular.lockCellularPlan = s.lockCellular ? true : nil
    }

    /// Used on unpair (requires the parent PIN in the UI).
    func clearAll() { store.clearAllSettings() }
}
