import { readFile } from 'node:fs/promises'

const requiredFiles = ['package.json', '.env.example', 'DEPLOYMENT.md', 'PROJECT_STATUS.md', 'POLICIES_DRAFT.md', 'OPERATIONS_DRAFT.md', 'server/index.js', 'server/index.test.js', 'playwright.config.ts', 'e2e/application.spec.ts', 'e2e/global-teardown.ts', 'migrations/005_device_telemetry.sql', 'migrations/006_device_events.sql', 'migrations/007_user_password_version.sql', 'hardware/esp32_watflow.ino', 'hardware/device_config.example.h', 'scripts/check-firmware.mjs', 'scripts/backup-crypto.mjs', 'scripts/backup-db.mjs', 'scripts/restore-db.mjs', 'scripts/check-backup.mjs']
let failed = false

for (const file of requiredFiles) {
  try {
    await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
    console.log(`PASS ${file}`)
  } catch {
    console.log(`FAIL missing ${file}`)
    failed = true
  }
}

const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
for (const script of ['test', 'test:e2e', 'lint', 'build', 'check:i18n', 'db:migrate', 'backup:db', 'restore:db', 'check:backup', 'check:firmware']) {
  if (!packageJson.scripts?.[script]) {
    console.log(`FAIL missing npm script ${script}`)
    failed = true
  } else console.log(`PASS npm script ${script}`)
}

if (failed) process.exit(1)
console.log('Prelaunch structure check passed. Operational deployment checks still require a real environment.')
