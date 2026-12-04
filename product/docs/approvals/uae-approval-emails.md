# Approval Emails: UAE Launch (drafts)

_Drafted 2026-12-04. Replace everything in [square brackets] before sending. Legal statements are drafts: have UAE counsel check them before they go to any authority._

Order to send:
1. **Email 1 (internal go-ahead):** send first, today.
2. **Email 2 (UAE counsel):** send the same day. Counsel should review emails 3 and 4 before they go out.
3. **Email 3 (TDRA)**, **Email 4 (school regulators / pilot schools)** and **Email 5 (ISP partnership):** after counsel's review.
4. **Apple Family Controls entitlement:** not an email. It's a web form, submitted once the Apple Developer account exists. Draft text: `product/docs/compliance/apple-family-controls.md`.

---

## Email 1: Internal approval request (leadership / investors / partners)

**To:** [Approver names]
**Subject:** Approval requested: KinGuard parental control platform, UAE launch, budget and first actions

Dear [Name],

I am requesting approval to proceed with **KinGuard** (working name), a parental control platform for children's devices, launching first in the **United Arab Emirates**.

**Why the UAE, and why now**
- Parents and schools here are raising the same concerns: children spend unsupervised time on computers and phones and reach inappropriate websites, and current tools are easy for children to get around.
- **Federal Decree-Law No. 26 of 2025 on Child Digital Safety** took effect on 1 January 2026. It requires caregivers to monitor children's digital activity using parental control tools, and requires platforms and internet providers to offer age controls and parental controls. The transition period for businesses ends on **31 December 2026**. Demand from parents, schools and internet providers is therefore rising.
- Existing products (Bark, Qustodio, Norton Family, Google Family Link and others) score 3.2–4.3 on the app stores. Users mainly complain that children bypass them, that iPhone support is weak, that they are buggy and drain batteries, and that billing is unclear. None of them is built for the UAE: Arabic, the Saturday–Sunday weekend, local data hosting, or the new law.

**What we will build**
- One parent app (Arabic and English) to control **Windows PCs, Android phones and tablets, iPhones and iPads, and Amazon Fire tablets**.
- Real-time control: pause all devices, block an app or website, or extend time, with changes reaching the child's device within about 3 seconds.
- Web filtering by category, enforced SafeSearch and YouTube Restricted Mode, and blocking of VPN and proxy apps.
- Screen-time budgets plus school-day and bedtime schedules.
- Location and geofence alerts.
- Instant alerts when a child tries to uninstall the app, use a VPN, change the device clock, or boot into Safe Mode.
- **Loophole closing:** on Android, a "managed device" mode prevents factory reset, Safe Mode, new user accounts and VPN set-up. On Windows the child uses a standard account; we block other browsers and secure-DNS bypasses and alert on any attempt to get admin rights.
- Monitoring is always visible to the child. The app stores, UAE law and good practice all require this.
- A school edition will follow for school-owned laptops and tablets.

**Progress to date**
- Market research and competitor analysis complete.
- Working backend server built and tested.
- Product specification, compliance drafts, threat model and 9-month roadmap complete.
- Android, iPhone, Windows and parent-app development under way.

**Approvals requested**
1. Go-ahead to build and launch in the UAE, with a target public launch in [Month 2027] and a school pilot in [Month 2027].
2. Budget of **[AED amount]** for the first [9] months. This covers:
   - the team, about 8–10 people: [in-house / agency]
   - legal: UAE counsel, plus US/UK counsel for the later app-store launch
   - cloud hosting in a UAE region
   - test devices and competitor subscriptions
   - developer accounts and a Windows code-signing certificate
3. Authority to start these actions this week:
   - Company set-up: [free zone, e.g. Dubai Internet City / DMCC / ADGM / Hub71], trade licence and D-U-N-S number.
   - Hire UAE technology and data-protection counsel.
   - Open Apple Developer, Google Play and Microsoft developer accounts.
   - Submit Apple's Family Controls entitlement request. Apple publishes no timeline, so this is our critical path.
   - Buy an EV code-signing certificate for Windows.
   - Contact TDRA for regulatory guidance.
   - Contact school regulators (KHDA, ADEK, MOE) and [3–5] private schools about a pilot.
   - Explore a partnership with e& and du. Under the new law, internet providers are expected to offer parental control tools.

**Main risks and how we handle them**
- **Apple approval timing:** we apply on day one and build Android and Windows in parallel.
- **App-store policy:** monitoring is fully disclosed and declared, so we are not classed as spyware.
- **Regulation:** counsel reviews before beta. Children's data is hosted in the UAE with short retention, web history is kept as domain names only, and there is no advertising to children.

Please reply with **"Approved"** (or your comments) by **[date]**. A 30-minute walkthrough of the plan and demo is available on [date/time].

Kind regards,
[Your name]
[Title], [Company]
[Phone]

---

## Email 2: Engaging UAE counsel

**To:** [Law firm contact]
**Subject:** Engagement request: Child Digital Safety Law and PDPL compliance for a parental control app

Dear [Name],

We are launching a parental control software platform in the UAE and would like to engage your firm. We need advice on:

1. **Federal Decree-Law No. 26 of 2025 (Child Digital Safety):**
   - Our obligations as a provider of parental control tools.
   - Verifiable parental consent for children under 13.
   - Age-verification expectations.
   - Status of the Cabinet and TDRA implementing rules.
   - Compliance before 31 December 2026.
2. **Federal Decree-Law No. 45 of 2021 (PDPL), and DIFC/ADGM rules if we set up in a financial free zone:**
   - Lawful basis.
   - Data processing agreements.
   - Cross-border transfer.
   - Whether children's data must be hosted in the UAE.
3. **Telecommunications rules:** whether our on-device DNS filtering (Android uses a local VPN interface that never routes traffic off the device) and our blocking of VPN apps raise any TDRA issues.
4. **Company set-up:** choosing between [free zone options] and the licence activity code for software and IT services.
5. **School contracts:** data processing terms for a school pilot, and any KHDA/ADEK requirements.
6. **Review of our drafts:** privacy policy, child-facing notice, terms of service, data retention schedule, and outreach letters to TDRA and school regulators.

We would appreciate a fee proposal and availability for an initial call this week or next.

Kind regards,
[Your name] · [Company] · [Phone]

---

## Email 3: TDRA regulatory guidance request

**To:** [TDRA contact / general enquiries channel]
**Subject:** Request for guidance: parental control software under Federal Decree-Law No. 26 of 2025

Dear Sir/Madam,

[Company], [licence number / in formation], is developing a parental control application for families in the UAE. Caregivers can use it to monitor and manage their children's use of computers, phones and tablets. This includes blocking harmful websites and apps, setting screen-time limits, and receiving alerts.

Ahead of launch, we would be grateful for guidance on:

1. Any technical standards, certifications or registration that TDRA expects of parental control tools under Federal Decree-Law No. 26 of 2025 and its implementing policies.
2. Alignment of our web-filtering categories with TDRA's prohibited-content categories, and whether a reference list is available to technology providers.
3. Confirmation that on-device filtering, done through a local network interface that keeps traffic on the device, together with blocking of VPN and proxy apps on the child's device, is acceptable.
4. Any framework for internet providers to offer third-party parental control tools to their customers.

The child is always informed that the device is supervised. We do not sell children's data or use it for advertising, and we plan to host data within the UAE.

We would welcome a meeting at your convenience.

Yours faithfully,
[Your name], [Title]
[Company] · [Phone]

---

## Email 4: School regulator / pilot school request

**To:** [KHDA / ADEK / MOE / SPEA contact, or school principal / IT head]
**Subject:** Pilot proposal: parental and school device-safety platform for UAE students

Dear [Name],

Parents and schools across the UAE have told us they are concerned about students' unsupervised device use and exposure to inappropriate websites. Federal Decree-Law No. 26 of 2025 now asks caregivers to use parental control tools.

[Company] is building **KinGuard**, an Arabic and English platform that lets parents, and schools on school-owned devices:
- Block inappropriate websites and apps by category, and enforce SafeSearch.
- Set school-hour and bedtime schedules, and pause devices instantly.
- Get alerts when a student tries to bypass the controls, for example with a VPN, another browser, or by uninstalling the app.
- Run on Windows laptops, Android and iPad/iPhone devices.

The student always sees that the device is supervised. Data is minimised, hosted in the UAE, and never used for advertising.

**We propose a free pilot** in [term / dates]:
- [50–200] student devices across [grades].
- Parent information sessions in Arabic and English.
- A short report on outcomes: blocked-content attempts, screen-time trends, and parent satisfaction.

We will follow all [KHDA/ADEK/MOE] requirements for third-party providers and sign a data processing agreement with the school.

Could we arrange a 30-minute meeting in the coming weeks?

Kind regards,
[Your name], [Title]
[Company] · [Phone]

---

## Email 5: ISP partnership (e& / du)

**To:** [Partnerships / Consumer products contact]
**Subject:** Partnership proposal: parental control tools for your customers under the Child Digital Safety Law

Dear [Name],

Federal Decree-Law No. 26 of 2025 and TDRA's expected policies require internet providers to offer parental control tools and child-safe measures.

[Company] offers a device-level parental control platform that complements network filtering:
- It covers Windows, Android and iOS devices, including away from home Wi-Fi.
- It is in Arabic and English.
- It gives real-time control and tamper alerts.
- It can be white-labelled or bundled into your home and mobile plans.

We would welcome a call to explore a pilot with your customer base.

Kind regards,
[Your name], [Title]
[Company] · [Phone]

---

## Sources
- UAE Legislation portal, Federal Decree-Law on Child Digital Safety: https://uaelegislation.gov.ae/en/legislations/3912
- Clyde & Co, UAE Child Digital Safety Law (Jan 2026): https://www.clydeco.com/en/insights/2026/01/uae-issues-landmark-child-digital-safety-law
- Latham & Watkins: https://www.lw.com/en/insights/uaes-child-digital-safety-law-what-every-digital-platform-and-isp-should-know
- BSA Law: https://bsalaw.com/insight/uae-federal-decree-law-no-26-of-2025-on-child-digital-safety-liability-for-digital-platforms-and-internet-service-providers/
- Chambers Data Protection & Privacy 2026 (UAE): https://practiceguides.chambers.com/practice-guides/data-protection-privacy-2026/uae/trends-and-developments
- IAPP: https://iapp.org/news/a/uae-introduces-comprehensive-child-digital-safety-framework
