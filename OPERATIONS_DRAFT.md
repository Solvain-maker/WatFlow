# WatFlow pilot operations — draft

**Owner must assign a named accountable operator and replace contact placeholders before any public pilot.** These are operating defaults, not evidence that a production process exists.

## Support and incident handling

- Support channel: **[add monitored email/phone and business hours]**. A human owner checks it every business day and gives a case number within two business days.
- Urgent privacy/security incident: the on-call owner disables compromised accounts/device tokens, preserves relevant audit evidence, limits access, records a UTC timeline, and contacts the hosting/security provider. The controller determines required CNDP and affected-person notices with counsel.
- Lost device token: revoke/rotate it immediately in Equipment; record device, time and reporter. Do not send the replacement secret in a public channel.
- Privacy request: verify identity proportionately, log request/scope/deadline, restrict export to the requester, fulfill or document the legal reason for refusal, and securely delete approved records. Escalate disputes to the privacy owner.
- Worker complaint/dispute: preserve the request, evidence and relevant notices; restrict sensitive evidence to assigned staff; record a reasoned decision and notify both parties. Do not promise a money transfer or legal determination.
- Backups: encrypt with a key stored separately, restrict restore access, run encrypted backup daily once a persistent production database exists, retain 30 daily and 12 monthly copies as a proposed pilot baseline, and perform a quarterly isolated restore drill. Set a measured recovery point objective of 24 hours and recovery time objective of one business day; review after actual capacity testing.

## Proposed technology thresholds

- Keep SQLite for a single API instance on persistent local disk. Reassess PostgreSQL before multiple API writers/instances, sustained write contention, database size over 10 GB, or a need for managed high availability/point-in-time recovery. These are engineering triggers, not hard product limits.
- Keep raw telemetry for 24 months after account/record closure per `POLICIES_DRAFT.md`, subject to legal review and implementation. Do not claim deletion is automated until a scheduled, audited purge and restore/hold behavior are tested.
- Alert logic should be advisory: only create a water-anomaly alert after at least 3 consecutive valid samples exceed the configured threshold; clear only after 3 consecutive samples return below threshold. Device-offline is a connectivity condition, not a leak. Invalid readings should be rejected and logged as data-quality events, never classified as leaks. Validate these candidate thresholds against real meter traces before customer use.

## Release checklist

Deploy matching API and frontend over HTTPS; set exact CORS origin and trusted proxy hop count; provision secrets out of band; create a least-privilege admin; confirm persistent disk and encrypted backup schedule; run a restore drill; confirm monitoring and support contacts; review policies and CNDP formalities; run server tests/build; browser-check Arabic/French at mobile and desktop sizes; and do not claim field-validated detection until reference-meter trials are complete.
