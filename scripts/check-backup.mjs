import { spawnSync } from 'node:child_process'
import Database from 'better-sqlite3'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = await mkdtemp(path.join(tmpdir(), 'watflow-backup-check-'))
const databasePath = path.join(root, 'source.db')
const backupDirectory = path.join(root, 'backups')
const restorePath = path.join(root, 'restored.db')
const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const run = (script, env) => {
  const result = spawnSync(process.execPath, [script], { cwd: process.cwd(), env: { ...process.env, ...env }, encoding: 'utf8' })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status !== 0) throw new Error(`${script} failed with exit code ${result.status}`)
}

try {
  const fixture = new Database(databasePath)
  fixture.exec("CREATE TABLE backup_fixture (value TEXT NOT NULL); INSERT INTO backup_fixture VALUES ('round-trip-ok')")
  fixture.close()

  const env = { DATABASE_PATH: databasePath, BACKUP_DIRECTORY: backupDirectory, BACKUP_ENCRYPTION_KEY: key }
  run('scripts/backup-db.mjs', env)
  const files = (await readdir(backupDirectory)).filter(name => name.endsWith('.db.enc'))
  if (files.length !== 1) throw new Error('Expected exactly one encrypted database backup.')
  run('scripts/restore-db.mjs', { BACKUP_FILE: path.join(backupDirectory, files[0]), RESTORE_DATABASE_PATH: restorePath, BACKUP_ENCRYPTION_KEY: key })

  const restored = new Database(restorePath, { readonly: true, fileMustExist: true })
  try {
    if (restored.prepare('SELECT value FROM backup_fixture').get()?.value !== 'round-trip-ok') throw new Error('Restored database content does not match the source.')
  } finally {
    restored.close()
  }
  console.log('Encrypted backup and restore round-trip passed.')
} finally {
  await rm(root, { recursive: true, force: true })
}
