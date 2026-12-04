# COPPA checklist (US, children under 13)

_Draft for counsel review. Not legal advice._

## Applicability (our reading)
KinGuard's child agents collect personal information (device identifiers, app usage, domains visited, precise location) **from children under 13** on their devices. Even though the parent installs and configures it, we should treat the child agents as an online service with actual knowledge of collecting from under-13s, and comply with COPPA in full. **[VERIFY with counsel]** whether the parent-installed context changes any obligation; we plan for full compliance regardless.

Rule status: FTC amended COPPA Rule published 22 Apr 2025 (90 FR 16918), effective June 2025; **compliance date for most provisions was 22 Apr 2026** — i.e. already mandatory at our launch. Source: https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule ; summary https://www.hunton.com/privacy-and-cybersecurity-law-blog/ftc-publishes-final-coppa-rule-amendments

## Checklist

| # | Requirement | KinGuard implementation | Owner | Done |
|---|---|---|---|---|
| C1 | **Direct notice to parent** before collection, describing what is collected, how used, disclosures, rights | Shown in parent app during "Add child" flow + emailed; links to privacy policy | Product/Parent app | ☐ |
| C2 | **Online privacy notice** (clear, complete; includes data-retention policy and categories of third parties) | `privacy-policy-draft.md` §Children; publish retention schedule | Legal | ☐ |
| C3 | **Verifiable parental consent (VPC)** before collecting from child (see methods below) | Required before first device pairing completes | Backend | ☐ |
| C4 | **Separate VPC for disclosure to third parties** (new in amended Rule) unless integral to the service | We do not disclose to third parties except processors (hosting, push). No ads. Record "no third-party disclosure" design decision | Legal | ☐ |
| C5 | Parent rights: review child's data, delete it, revoke consent / stop further collection | Parent dashboard: export (JSON), delete child, unpair device; deletion completes ≤ 30 days (target 7) | Backend | ☐ |
| C6 | **Data minimisation**: don't condition participation on more data than reasonably necessary | Location off by default; domains only; no contacts/SMS/photos | Product | ☐ |
| C7 | **Written data-retention policy**; retain only as long as reasonably necessary; no indefinite retention | `data-retention.md`, published in notice | Legal | ☐ |
| C8 | **Written information security program** (amended Rule): designated coordinator, annual risk assessment, safeguards, testing, vendor oversight | Security lead named; annual assessment; pen test pre-launch | Security | ☐ |
| C9 | Service providers/processors: written assurances of confidentiality and security | DPAs with cloud, push (APNs/FCM/ADM), email, payment | Legal | ☐ |
| C10 | No behavioural advertising, no persistent identifiers used for ads; support-for-internal-operations exception only | No ad/attribution SDKs in child agents; SDK review in CI | Eng | ☐ |
| C11 | Push notifications to child that encourage use — avoid | Child notifications limited to limits/requests | Product | ☐ |
| C12 | Safe-harbour program (optional) | Consider kidSAFE / PRIVO / CARU membership | Legal | ☐ |
| C13 | Age signal handling: if app store age APIs say a user is under 13 on a parent app install, block parent onboarding | Parent app requires 18+ self-declaration and payment | Product | ☐ |

## Verifiable parental consent methods (choose ≥ 1 primary + 1 fallback)

FTC-recognised methods (16 CFR 312.5(b)) include: signed consent form; **credit/debit card or online payment system used in connection with a monetary transaction** that notifies the account holder; toll-free call / video call with trained staff; government ID checked against databases (then deleted); knowledge-based authentication; **facial match of a parent photo to government ID** (then deleted); and, newly in the amended Rule, a **"text plus"** method (text message to parent's mobile number plus additional confirmation step) for operators who do **not disclose** children's data — source: Federal Register text above and https://www.lw.com/en/insights/2025/05/ftc-publishes-updates-to-coppa-rule **[VERIFY exact conditions for text-plus]**.

**Recommended for KinGuard**
1. **Primary — payment-based VPC**: subscription purchase (or $0.50 verification charge refunded **[VERIFY whether a refunded charge counts as a "monetary transaction"]**) through card/Apple/Google billing, with an email notice to the account holder. Note: app-store in-app purchase does not give us card-holder data; counsel to confirm whether IAP satisfies VPC or whether we need our own step.
2. **Fallback — text plus** (SMS code + confirmation email/second step) for families on free trial, available only while we make no third-party disclosures.
3. **Fallback 2 — government ID + selfie match** via a vendor, with immediate deletion of images after verification (vendor DPA required).
- Log: consent method, timestamp, parent id, notice version. Re-consent when the notice materially changes.

## Open questions for counsel
- Do 13–17 year olds trigger anything beyond COPPA (state laws — see `us-state-laws.md`)?
- Does the FTC Feb 2026 policy statement on age-verification data affect us? (cited by https://www.davispolk.com/index%2Ephp/insights/client-update/ftc-prioritizes-coppa-enforcement-new-compliance-obligations-take-effect) **[VERIFY]**
