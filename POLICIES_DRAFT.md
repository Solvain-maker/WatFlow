# WatFlow policies — decision draft

**Status: proposed project defaults, not yet adopted or published.** Prepared 28 November 2026 for the Moroccan pilot. Before collection from real users, the operator must fill in the named legal entity, postal address, privacy contact, support contact, hosting countries/processors, and effective date; confirm the CNDP formalities and obtain Moroccan legal review. This document is not a legal opinion.

## Privacy notice (Arabic-first source)

WatFlow is operated by **[legal entity and address to be supplied]**. Privacy requests and complaints: **[privacy email and postal address to be supplied]**.

### Data and purposes

WatFlow processes account name, email, role, business name and city to provide accounts and organization workspaces; equipment details and water/electricity measurements to show usage and produce alerts; and service-request descriptions, city, contact phone and address to arrange work requested by a customer. A selected worker receives the request details needed to respond. The exact phone and address are disclosed only after that worker accepts. They are removed from the worker's view if the worker declines or the assignment changes. Public worker profiles contain the worker's chosen display name, city, specialties, bio, verification status and customer reviews. Security records include login and reset events, device identifiers, administrative actions, and technical request data.

We use this information to operate the requested service, secure accounts and devices, resolve complaints, provide support, and meet applicable legal duties. WatFlow does not sell personal information, make automated identity checks, guarantee a worker, or currently process service payments. Water and electricity readings can reveal business routines; customers should connect only equipment and premises they are authorized to monitor.

### Sharing and hosting

Information is visible to the account holder and authorized administrators as needed for operations. Service details are shared with the worker chosen by the customer only as described above. Hosting, email/reset delivery, and backup vendors may process data for WatFlow under documented instructions. **The operator must name vendors and hosting/backup countries here before launch.** No advertising sale or unrelated marketing use is proposed. Any transfer outside Morocco must be reviewed and completed only through the procedure required by applicable law.

### Retention proposal

The proposed schedule is: security/request logs and device connection/error telemetry 90 days; password-reset tokens until use/expiry and no longer than 30 days; abandoned hardware-order enquiries 12 months; raw sensor readings, alerts, and closed service requests 24 months after account closure or record closure; account/profile data while the account is active and up to 12 months after closure; moderation and audit records 24 months after closure of the case. A documented complaint, legal hold, or mandatory retention duty pauses deletion only for the relevant records. After expiry, delete or irreversibly aggregate data. These periods are **proposals** and must be aligned with the stated purpose, CNDP filing/authorization, and any applicable statutory duties before use. The current application does not yet enforce this schedule automatically.

### Rights and security

Subject to applicable law, a person may request access, correction, deletion or objection through the contact above and may complain to the Moroccan CNDP. WatFlow will verify the requester, record the request, and respond within the applicable legal period. The operator must implement and test a request-handling process before launch. Safeguards include password hashing, role and organization checks, restricted contact disclosure, device-token hashing/rotation, HTTPS requirements for production, audit records and encrypted backups. No internet service can promise zero risk.

## Service terms — pilot default

WatFlow is an introduction and request-management tool. It does not employ workers, supervise work, certify qualifications, guarantee availability, guarantee a result, or insure either party. A “verified” badge means only that a WatFlow administrator recorded a manual review; it is not a government check, credential guarantee, or safety endorsement. The operator must record what evidence was reviewed and when, without collecting identity documents unless the legal basis, safeguards, and retention are approved.

The customer and worker agree the scope, price, materials, appointment and payment directly before work. WatFlow charges neither party and processes no payment in this pilot. No fee is owed to WatFlow. Do not send card or bank credentials through WatFlow messages or notes.

Customers may cancel an open or not-yet-accepted request without a platform charge. After acceptance, either party may ask to cancel; the parties should agree any documented, reasonable costs already incurred directly. WatFlow does not set or collect a cancellation penalty. If they disagree, either may open an in-app dispute; an administrator may close it as completed or cancelled based on submitted information. The app's status decision is not a court ruling and cannot compel a refund or payment.

Both parties must provide truthful information, use contact details only for the requested work, protect account/device credentials, and avoid harassment, discrimination, fraud, unsafe instructions, and unlawful use. Reviews must reflect a completed service and must not include private contact details or allegations presented as established fact. WatFlow may hide reported content after review and restrict accounts for abuse, with a route to contact support.

## User choices fixed for the pilot

- **Notifications:** in-app notices only; no SMS/email marketing. Service-critical email delivery is not enabled until a provider and privacy terms are recorded.
- **Location/contact disclosure:** exact address and phone only to the chosen worker after acceptance; no public listing of them.
- **Payment:** entirely between customer and worker; no platform charge or escrow.
- **Cancellation:** free platform cancellation before acceptance; after acceptance, direct agreement on documented costs; unresolved issues use the dispute route.
- **Worker verification:** manual review only, with evidence type and review date recorded; never advertise it as identity or qualification certification.
- **Alerts:** advisory anomalies, not confirmed leaks, safety alarms, or guaranteed savings. Users must verify readings and inspect the site.

## Launch blockers

Before publishing/adopting: name the data controller and support owner; fill in vendors and data locations; confirm CNDP declaration/authorization and any international-transfer approval; obtain local counsel review of the notice, terms, retention schedule, cancellation language and worker verification; implement account/data access and deletion requests; implement and verify scheduled deletion; have the operator formally approve and publish dated Arabic and French versions. Do not represent these drafts as currently binding terms.

## Moroccan references checked 28 November 2026

- [Moroccan Law 09-08 (Ministry of Justice legislation portal)](https://adala.justice.gov.ma/api/uploads/2024/04/30/Protection%20des%20personnes%20physiques-1714464099884.pdf)
- [CNDP: processing of personal data in Morocco](https://www.cndp.ma/traitement-des-donnees-personnelles-au-maroc/)
- [CNDP: notification and authorization procedures](https://www.cndp.ma/notifier-un-traitement/)
- [CNDP: conditions, retention and controller/subcontractor responsibilities](https://www.cndp.ma/conditions/)
