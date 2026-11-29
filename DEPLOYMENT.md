# WatFlow deployment guide

## Production layout

Run the Express API as a private Node service and serve the built `dist/` frontend through a static web server or hosting provider. Configure the web server to forward `/api/*` to the Node service and send all other application routes back to `index.html`. Do not expose the Node port directly to the public internet.

Use Node.js 24 for this project. Install dependencies and build the frontend in the project directory:

```sh
npm ci
npm run build
```

## Environment and secrets

Create a production `.env` file for the API service. Never commit it or copy `.env.example` unchanged. Set:

```dotenv
NODE_ENV=production
PORT=3001
JWT_SECRET=<unique-random-secret-at-least-32-characters>
CORS_ORIGINS=https://your-watflow-domain.example
DATABASE_PATH=/var/lib/watflow/dlww.db
SEED_DEMO_DATA=false
TRUST_PROXY=1
ADMIN_EMAIL=admin@your-watflow-domain.example
ADMIN_PASSWORD=<strong-admin-password-at-least-8-chars>
```

Set `TRUST_PROXY=1` when running behind a single reverse proxy (such as Nginx or Caddy) so login rate limiting uses the real client IP rather than `127.0.0.1`. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` on initial startup to bootstrap a production admin account (since `demo@dlww.ma` is disabled in production); remove `ADMIN_PASSWORD` after the account is created if desired.

Generate a secret with a secure random generator (for example, `openssl rand -hex 32`) and store it in the hosting provider’s secret manager when available. Keep it stable between restarts; rotating it invalidates existing login tokens. Set `CORS_ORIGINS` to the exact public frontend origin, without a trailing slash. Add further origins as comma-separated values only when needed.

Create the database directory before starting the service and grant write access only to the API service account. Start the API from the project directory with `npm run server`. The API uses the absolute path in `DATABASE_PATH`, so its database location does not depend on the service working directory.

## HTTPS, backups, and updates

Terminate TLS at a managed HTTPS load balancer or web server, and forward `/api` traffic to the private Node port. Redirect HTTP to HTTPS. Keep the SQLite database on persistent local storage; do not put it in an ephemeral deployment directory or a shared network filesystem.

Serve the frontend and `/api` through the same public origin so the API's `HttpOnly; Secure; SameSite=Strict` login cookie is sent automatically. Add these headers to the HTTPS virtual host or equivalent static-host configuration. Keep `script-src` free of `unsafe-inline` and `unsafe-eval`; `unsafe-inline` is allowed for styles because the interface uses React style properties.

```nginx
add_header Content-Security-Policy "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; upgrade-insecure-requests" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

The API also applies JSON-only security headers. Its `TRUST_PROXY` setting accepts only a numeric hop count from 1 to 5; use the actual number of trusted proxies and leave it unset when clients connect directly.

Back up the database regularly using SQLite’s backup command, which is safe while the application is running:

```sh
sqlite3 /var/lib/watflow/dlww.db ".backup '/var/backups/watflow-$(date +%F-%H%M).db'"
```

Encrypt backups, restrict access, and periodically verify that a backup can be restored. Before deployment, run `npm test`, `npm run lint`, and `npm run build`. Deploy the API and matching `dist/` frontend together. Numbered database migrations run at API startup, and `npm run backup:db` creates a consistent SQLite backup when invoked. Schedule that command in the hosting environment and verify restoration; this repository does not configure a recurring backup schedule or prove a production restore.

## Automated SQLite backup

Run the built-in backup command with the production database path, encryption key, and destination directory. Generate the key with `openssl rand -hex 32`, keep it in a secret manager separate from the backups, and retain old keys for as long as matching backups are kept.

```sh
DATABASE_PATH=/var/lib/watflow/dlww.db BACKUP_ENCRYPTION_KEY=<64-hex-character-secret> BACKUP_DIRECTORY=/var/backups/watflow npm run backup:db
```

The command writes an AES-256-GCM encrypted `.db.enc` file and removes its temporary plaintext copy. Test restoration into a new, empty destination before scheduling backups. For example, set `BACKUP_FILE`, `RESTORE_DATABASE_PATH`, and the same `BACKUP_ENCRYPTION_KEY`, then run `npm run restore:db`. Restoration verifies SQLite integrity and refuses to overwrite an existing file. Schedule `backup:db` through the hosting platform's task scheduler; this repository cannot configure that external schedule.

Before each release, run `npm run check:prelaunch`. It verifies required project artifacts and scripts; it does not replace deployment, HTTPS, backup restoration, or field acceptance testing.

## Administrator access

Public registration cannot create administrator accounts. First create or identify a client account, then run the following command from the project directory on the host with authorized access to the production database:

```sh
npm run admin:promote -- admin@example.ma
```

The command reads `DATABASE_PATH` from `.env`, asks for the exact confirmation word `PROMOTE`, and refuses worker accounts. The administrator must sign out and back in for the new role to appear. Protect the host, database, and `.env` file; this command grants broad access to the service and worker-review tools.

## Service requests

Customers browse worker profiles, specialties, cities, average ratings, and reviews left after completed requests. They choose a worker before sending a request. Only that worker sees the request, and the customer's exact address and phone number are returned only after the selected worker accepts. The selected worker can accept or decline; after a decline, the client can choose another worker. Workers submit completion evidence and the customer confirms completion before leaving one rating and review. Customers may cancel requests that are awaiting a worker or open for reassignment. Cancelling an accepted request opens a dispute; either party may also raise a dispute, and an administrator can close it as completed or cancelled. This workflow records a platform status only; it cannot order or process a refund. The proposed pilot service and cancellation terms are in [POLICIES_DRAFT.md](POLICIES_DRAFT.md) and require operator/legal approval before publication.

This is an in-app request board. Admins can manually mark worker profiles as verified or unverified; each change is audited, and clients see the status. WatFlow does not perform automatic identity checks or collect identity documents. The proposed pilot meaning of verification and the manual evidence log are in [POLICIES_DRAFT.md](POLICIES_DRAFT.md); obtain approval before showing the badge publicly. The app does not process payments, send SMS/email notifications, or guarantee that a worker will accept a request. The policy and operational defaults in [POLICIES_DRAFT.md](POLICIES_DRAFT.md) and [OPERATIONS_DRAFT.md](OPERATIONS_DRAFT.md) are not yet adopted or published.
