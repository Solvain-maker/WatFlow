# Daily Leak & Waste Watch

An Arabic-first prototype for monitoring water and electricity use in a small Moroccan business. The included ESP32 firmware reads water flow only. Electricity screens and sample values are illustrative/simulated unless explicitly marked as readings from a separately integrated source; selecting and calibrating an electricity sensor and field-testing it remain planned work. Alerts flag configured-threshold anomalies for review; they do not confirm a leak, prove waste, guarantee savings, or replace inspection.

## Run locally

Copy `.env.example` to `.env` before starting the server. Replace `JWT_SECRET` with a random secret of at least 32 characters. Open two terminals in the project folder:

```sh
npm run server
```

```sh
npm run dev
```

Vite forwards `/api` requests to the Express server on port 3001. SQLite initializes the demo business, equipment, tariff settings, and seven days of sample consumption on the first server start.

## Demo access

Local development seeds a demo account by default:

- Email: `demo@dlww.ma`
- Password: `Demo123!`

Demo seeding is disabled when `NODE_ENV=production`, and production login rejects the demo account even if it remains in an existing database. Production must define a persistent `JWT_SECRET` and the allowed frontend URL(s) in `CORS_ORIGINS`.

The current prototype persists equipment, settings, simulation readings, alert status, hardware installation orders, connected device tokens, and plumbing/electrical service requests through the API. Demo data is seeded in development; physical ESP32/sensor devices can send live readings using the device ingestion API below. The API accepts water and electricity energy readings, but the included ESP32 sketch only implements water-flow measurement; live electricity ingestion requires a separately integrated and field-calibrated source.

## Hardware Orders & Device Ingestion API

Each reading is the **amount consumed during its stated sample interval**: water is a volume (`m3`, or input `L`, normalized to `m3`); electricity is energy (`kWh`). Readings are not instantaneous flow/power values or cumulative meter totals. `interval_seconds` is required for live readings; the server compares normalized rates per minute against resource-specific equipment limits, falling back to the matching organization limit when an equipment limit is `0`. `L/min` is rejected because a flow rate cannot be compared or costed as a sample volume without an interval. Electricity ingestion is an API capability only; no electricity sensor firmware is included or field-validated yet.

For alert cost estimates, the excess rate is `max(observed rate - normal baseline, 25% of observed rate)`. The server multiplies that rate by the sample duration to get excess volume/energy, then applies the business tariff (DH/m³ for water and DH/kWh for electricity). The 25% floor gives a nonzero estimate when no equipment baseline has been configured; these are estimates, not measured financial losses.

Daily, rolling 7-day, month-to-date, and custom reports use calendar-day boundaries in `Africa/Casablanca`. Report totals include readings whose timestamps fall in that date range and page through all matching API rows.

- **Public Hardware Orders**: Visitors and clients can submit installation requests from the landing page via `POST /api/hardware-orders` and manage/filter them in `/app/hardware-orders` (`GET /api/hardware-orders`, `PATCH /api/hardware-orders/:id`).
- **Device Registration**: Authenticated clients register a sensor for an equipment item in `/app/equipment` (`POST /api/devices`) to receive a one-time `wf_...` device token. The equipment page can rotate a lost or exposed token; rotation invalidates the previous token and returns its replacement once.
- **Live Reading Ingestion**: Devices send readings to `POST /api/devices/readings` with header `x-device-token: wf_...`:

```json
{
  "reading_id": "device-serial-20261128-120500-001",
  "interval_seconds": 60,
  "resource_type": "water",
  "consumption_value": 12.4,
  "measurement_unit": "m3",
  "timestamp": "2026-11-26T12:05:00.000Z",
  "firmware_version": "0.2.0",
  "signal_rssi": -67,
  "last_send_error": ""
}
```

The backend creates a threshold/off-hours alert only after three consecutive valid samples meet the condition; adjacent timestamps must be no more than twice the larger sample interval plus five seconds apart. The alert description records the three observed rates. A single spike is stored as a reading but does not create an alert. These pilot thresholds reduce single-sample noise but still require field calibration and are not proof of a leak or waste. Triggered alerts are stored in `alerts`, recommendations in `recommendations`, and equipment status is updated. See [hardware/esp32_watflow.ino](hardware/esp32_watflow.ino) for a starter ESP32 sketch.

Simulation repair actions use `POST /api/simulation/interventions`. The API stores simulation-only sample readings and the intervention record, resolves the associated simulation alert, and writes an audit event in one SQLite transaction. It never changes the real equipment status. Administrators can inspect API/database health, database and disk capacity, and offline-device counts through authenticated `GET /api/admin/health`.

Device readings may include `firmware_version`, `signal_rssi` (dBm), and a bounded `last_send_error` category such as `wifi_disconnected`, `clock_unsynced`, or `http_5xx`. Owners see the latest reported values with each registered device. The log is updated when a reading is accepted; it cannot report an offline failure until a later request reaches the API. The admin health endpoint counts received readings and readings reporting a prior send error in the last 24 hours; this is not a delivery-attempt failure rate because offline attempts cannot reach the server. Never send credentials, headers, or free-form diagnostic dumps in this field.

Owners can retrieve a device's bounded connection/reading history with `GET /api/devices/:id/events?limit=50&offset=0`. Events are scoped to the requesting owner's business and contain the reading ID, firmware version, RSSI, bounded error category, and server receive time.

Before compiling the ESP32 sketch, copy `hardware/device_config.example.h` to `hardware/device_config.h` and set Wi-Fi, endpoint, one-time device token, and the production CA certificate. The real header is git-ignored. Firmware secrets can be extracted from hardware, so use a dedicated revocable device token and rotate it if the device is lost. Do not use a production token in screenshots or source control.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for production configuration, HTTPS, persistent SQLite storage, backups, and the service-request workflow.

Pilot policy and operations proposals are documented in [POLICIES_DRAFT.md](POLICIES_DRAFT.md) and [OPERATIONS_DRAFT.md](OPERATIONS_DRAFT.md). They contain unresolved operator and legal-review placeholders and must not be treated as published terms.

Run `npm run check:i18n` to check translation keys, `npm run check:backup` to verify encrypted backup/restore round-trip behavior on a temporary database, and `npm run check:prelaunch` for a structural release check.

Run `npx playwright install chromium` once, then `npm run test:e2e` for the desktop and mobile browser checks. Playwright starts the API and Vite on isolated local ports and seeds a disposable demo database in the system temporary directory; the teardown removes that database. The E2E suite does not use production accounts or data. The first run downloads the browser binary.
