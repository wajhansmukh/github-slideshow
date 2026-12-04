# Compliance pack — index

_Status: drafts, 2026-12-04. **Not legal advice.** Prepared by the product team from public sources; every document must be reviewed by qualified privacy counsel (US + UK/EU) before beta. Items marked **[VERIFY]** are uncertain or fast-moving._

| File | Covers |
|---|---|
| `coppa-checklist.md` | US COPPA (amended Rule, compliance date 22 Apr 2026), verifiable parental consent |
| `gdpr-uk-aadc-checklist.md` | GDPR / UK GDPR, UK Age Appropriate Design Code, DPIA outline, monitoring signal to child |
| `us-state-laws.md` | CCPA/CPRA, state AADCs, app-store accountability / age-signal laws (status Dec 2026) |
| `google-play-declarations.md` | Monitoring-app/stalkerware rules, Accessibility, VpnService, background location, Families; draft declaration texts |
| `apple-family-controls.md` | Family Controls (Distribution) entitlement request draft + App Review notes |
| `amazon-appstore.md` | Amazon Appstore / Fire OS notes |
| `privacy-policy-draft.md` | Draft privacy policy (parent-facing) |
| `child-notice.md` | Child-facing plain-language notices (under 8, 8–12, 13–17) |
| `data-retention.md` | Retention schedule |

Cross-cutting rules these documents assume:
1. Monitoring is always visible; no covert features (CONTRACT principle).
2. Only children under 18 can be monitored; adults cannot be enrolled (see `../threat-model.md`).
3. Web history stored as **domains only**. No message content.
4. No sale/sharing of personal data, no advertising SDKs, no third-party analytics that receive child data.
5. Short default retention.
