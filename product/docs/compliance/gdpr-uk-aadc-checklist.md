# GDPR / UK GDPR + UK Age Appropriate Design Code checklist

_Draft for counsel review. Not legal advice._

## Roles
- **Parent**: data controller for their own household use? Household exemption likely applies to the parent's own processing; **KinGuard is controller** for the service data it determines purposes/means for (account, security, telemetry, sync). **[VERIFY controller/processor split with counsel]** — plan as controller.
- Establishment: if not established in EU/UK, appoint an **Art. 27 representative** in EU and UK.

## GDPR / UK GDPR checklist

| # | Item | Implementation | Done |
|---|---|---|---|
| G1 | Lawful basis per purpose | Contract with parent (service delivery); legitimate interests (security, fraud) with LIA; consent only where required (e.g. optional analytics) | ☐ |
| G2 | Children's data: Art. 8 digital consent age (13–16 depending on member state; 13 in UK) | Parent is the account holder; child agent onboarding shows child notice; document that we do not rely on child consent | ☐ |
| G3 | Transparency (Arts. 12–14) — parent and **child** notices | `privacy-policy-draft.md`, `child-notice.md` | ☐ |
| G4 | Data minimisation & storage limitation | Domains only; location off by default; `data-retention.md` | ☐ |
| G5 | Data subject rights (access, erasure, rectification, objection, portability) for parents **and children** | Child can request access/erasure via parent or support; teen-facing route in child app ("Questions about your data?") | ☐ |
| G6 | **DPIA** before processing (systematic monitoring + children + location = high risk) | Outline below; complete before beta | ☐ |
| G7 | Security (Art. 32) | See `../threat-model.md`; encryption at rest/in transit; MFA | ☐ |
| G8 | Processors: Art. 28 DPAs; record of processing (Art. 30) | Vendor register | ☐ |
| G9 | International transfers | EU/UK data residency region; SCCs / UK IDTA / DPF for any US processing | ☐ |
| G10 | Breach notification ≤ 72 h | Incident runbook | ☐ |
| G11 | No solely automated decisions with legal/similar effect | Not applicable to MVP; re-check for Phase 2 AI alerts | ☐ |
| G12 | DPO appointment | Likely required (large-scale systematic monitoring of children) **[VERIFY]** | ☐ |
| G13 | EU DSA (if an online platform) | Parental control is unlikely to be an "online platform"; still apply Art. 28 minors guidance principles **[VERIFY]** | ☐ |

## UK Age Appropriate Design Code (Children's Code) — 15 standards

The Code applies UK GDPR to services likely to be accessed by children; our child agents clearly are. Data (Use and Access) Act 2025 amendments are in force and ICO guidance is being updated **[VERIFY latest ICO text]**. Source: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/ ; parental controls toolkit https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/age-appropriate-design/parental-controls

| Std | Standard | KinGuard approach |
|---|---|---|
| 1 | Best interests of the child | Best-interests assessment in DPIA; teen-respect features (requests, transparency) |
| 2 | DPIA | Required — outline below |
| 3 | Age-appropriate application | Age bands under8 / 8to12 / 13to17 drive defaults and notice wording |
| 4 | Transparency | Child notices per age band, shown at pairing and accessible any time |
| 5 | Detrimental use of data | No engagement nudges, no streaks |
| 6 | Policies and community standards | Do what we say; published retention |
| 7 | Default settings | High privacy defaults: location history off, reports aggregated, teen defaults lighter |
| 8 | Data minimisation | Collect only for features the parent enables |
| 9 | Data sharing | None beyond processors |
| 10 | Geolocation | Off by default; **obvious sign to child when location is on**; revert to off after each session for on-demand locate unless parent enables geofences |
| 11 | **Parental controls** | **Give the child age-appropriate information and an obvious sign that monitoring is active**: persistent notification/tray icon; child app "What's shared" screen; reminder at sign-up and each time the child opens the child app; ICO suggests a visible indicator (e.g. icon) |
| 12 | Profiling | Off by default; no profiling in MVP |
| 13 | Nudge techniques | No dark patterns toward lower privacy (applies to parent UX too, e.g. not nudging parents to enable full location history) |
| 14 | Connected toys/devices | N/A |
| 15 | Online tools | Child can raise data concerns from child app; route to support |

**Teens (13–17):** The Code's guidance asks services to consider the child's evolving capacity; our 13to17 defaults: weekly summary instead of per-domain feed by default, geofence-only location, visible change log. Parent can opt into more detail; teen sees what was enabled.

## DPIA outline

1. **Description of processing**: data inventory (CONTRACT entities/events), flows (device → API → parent app), retention, processors, regions.
2. **Necessity & proportionality**: purpose per data item; why domains not URLs; why location off by default; alternatives considered (e.g. DNS-only filter, aggregate reports).
3. **Consultation**: parents, teens (user research with consent/assent), DPO, security.
4. **Children's rights assessment** (UNCRC: privacy, freedom of expression, access to information, protection from harm) — best-interests balancing.
5. **Risks** (likelihood × severity): excessive surveillance harming parent–child trust; misuse against adults/partners (stalkerware); breach of location data; over-blocking restricting access to health/LGBTQ+/support resources (**mitigation: never-block allow-list of child helplines, e.g. Childline, 988 Lifeline — parent can see but not block** [product decision to confirm]); account takeover; data in transit/rest.
6. **Mitigations** — mapped to `../threat-model.md` IDs.
7. **Residual risk & sign-off**; ICO prior consultation if high residual risk.
8. **Review cadence**: before each new data type (Phase 2 AI alerts, screenshots) and annually.
