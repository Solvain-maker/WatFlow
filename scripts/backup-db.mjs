import Database from 'better-sqlite3'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { backupKeyFromHex, encryptBackup } from './backup-crypto.mjs'

const databasePath = process.env.DATABASE_PATH || 'dlww.db'
const backupDirectory = process.env.BACKUP_DIRECTORY || './backups'
const key = backupKeyFromHex(process.env.BACKUP_ENCRYPTION_KEY)
await mkdir(backupDirectory, { recursive: true })

const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupPath = path.join(backupDirectory, `watflow-${stamp}.db.enc`)
const tempDirectory = await mkdtemp(path.join(tmpdir(), 'watflow-backup-'))
const plaintextPath = path.join(tempDirectory, 'database.db')
const db = new Database(databasePath, { readonly: true })
try {
  await db.backup(plaintextPath)
  const encrypted = encryptBackup(await readFile(plaintextPath), key)
  await writeFile(backupPath, encrypted, { flag: 'wx', mode: 0o600 })
  console.log(`Encrypted database backup created: ${backupPath}`)
} finally {
  db.close()
  await rm(tempDirectory, { recursive: true, force: true })
}
