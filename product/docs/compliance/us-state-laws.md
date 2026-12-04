# US state laws to watch (status as researched 2026-12-04)

_Draft for counsel review. This area changes monthly; every row is **[VERIFY]** before launch. Not legal advice._

## Comprehensive privacy

| Law | Status | Relevance | Action |
|---|---|---|---|
| **California CCPA/CPRA** | In force. New CPPA regulations effective **1 Jan 2026** (risk assessments; cybersecurity audits phased 2028–2030 by revenue; ADMT obligations from 1 Jan 2027). Sources: https://www.cppa.ca.gov/announcements/2025/20250923.html , https://www.skadden.com/insights/publications/2025/10/california-finalizes-cppa-regulations | Applies once thresholds met (revenue > ~$26.6M adjusted **[VERIFY]**, or 100k+ consumers, or 50%+ revenue from selling/sharing). Precise geolocation = sensitive PI; minors < 16 opt-in for sale/share | Design to comply from day 1: notice at collection, rights requests, "we do not sell or share", risk assessment template, limit sensitive-PI use to service delivery |
| Other state comprehensive laws (VA, CO, CT, TX, OR, MT, etc.) | Many in force; several treat children's data (< 13) as sensitive requiring COPPA-style consent; some (CT, CO, OR, MD) add teen protections | Threshold-based | Map once user counts are known; Maryland MODPA strict data minimisation **[VERIFY]** |

## State Age-Appropriate Design Codes (AADC)

| State | Status | Note |
|---|---|---|
| California AADC | Ninth Circuit (12 Mar 2026) partially vacated / partially affirmed the injunction — age-estimation provisions no longer enjoined, dark-pattern and data-use provisions still enjoined (per Mayer Brown) | https://mayerbrown.com/en/insights/publications/2026/08/childrens-privacy-mid-year-update-key-legislative-developments-and-emerging-trends-for-businesses |
| Maryland Kids Code | In force since Oct 2024; NetChoice challenge pending (sources differ on status) | DPIA-style assessments required |
| Nebraska AADC | Effective 1 Jan 2026; AG penalties from 1 Jul 2026 | https://fpf.org/blog/vermont-and-nebraska-diverging-experiments-in-state-age-appropriate-design-codes/ |
| Vermont AADC | Effective 1 Jan 2027; NetChoice suit filed (EPIC update Nov 2026) | Applies broadly even with small minor audience **[VERIFY]** |

Practical stance: our UK Children's Code compliance (see `gdpr-uk-aadc-checklist.md`) covers most AADC duties (DPIA, high-privacy defaults, no dark patterns, signal of monitoring).

## App-store accountability / age-signal laws

These mostly put duties on app stores, but **developers** must: consume store age signals, assign accurate age ratings, and obtain parental consent through store mechanisms for minors (and on "significant changes").

| Law | Status | Developer duties (summary) |
|---|---|---|
| **Texas SB 2420** (App Store Accountability Act) | District court enjoined Dec 2025; **Fifth Circuit stayed the injunction 28 May 2026; Supreme Court declined to block (Jul 2026) → in effect**; Apple implemented 4 Jun 2026 | Use Apple **Declared Age Range** + **Significant Change** (PermissionKit) APIs and Play **Age Signals API**; honour parental consent revocation notifications. Sources: https://developer.apple.com/news/?id=8jzbigf4 , https://www.tpr.org/text/government-politics/2026-07-06/u-s-supreme-court-declines-request-to-block-texas-app-age-verification-law , https://developer.android.com/google/play/age-signals/use-age-signals-api |
| **Utah** SB 142 (2025), amended HB 498 (2026) | App-store obligations moved to **6 May 2027** (developer section date **[VERIFY]**) | Similar to Texas | 
| **Louisiana** HB 570, amended HB 977 | Moved to **1 Jul 2027** **[VERIFY]** | Similar |
| **Alabama** | Effective 1 Jan 2027 **[VERIFY]** | Similar |
| **California AB 1043** (Digital Age Assurance Act) | Effective **1 Jan 2027**; OS providers collect age and send age signals; developers must request and act on the signal | Read OS age signal on install/launch; treat as actual knowledge |

Comparison: https://fpf.org/blog/comparing-enacted-app-store-accountability-acts/ ; Loeb 2026 overview https://www.loeb.com/en/insights/publications/2026/06/childrens-online-privacy-2026-state-app-store-design-code-and-social-media-laws

### What this means for KinGuard
1. **Parent app**: if store age signal says user < 18 → block parent onboarding (parents must be adults). 
2. **Child agent apps**: expect minors as users; integrate Declared Age Range (iOS) and Play Age Signals (Android). Use the signal also as an **anti-stalkerware check**: if a device reports 18+, refuse to pair as a child device (see threat model).
3. Define in writing which future releases are "significant changes" (new data type, e.g. AI alerts) → trigger store parental-consent flow in Texas (and other states as they go live).
4. Age rating: rate child agents accurately (likely 4+/Everyone); parent app 17+/Mature is not needed — choose rating per store questionnaire honestly.

## Other state laws to monitor
- State **social media minors** laws (FL, GA, TN, etc.) — likely not applicable (we are not social media) **[VERIFY]**.
- State **stalkerware / electronic tracking** criminal laws — reinforce our adult-monitoring ban.
- **New York Child Data Protection Act** (in force June 2025) — limits processing of minors' data to strictly necessary; review **[VERIFY]**.
