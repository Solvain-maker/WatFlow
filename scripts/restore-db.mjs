import Database from 'better-sqlite3'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { backupKeyFromHex, decryptBackup } from './backup-crypto.mjs'

const backupFile = process.env.BACKUP_FILE
const restorePath = process.env.RESTORE_DATABASE_PATH
if (!backupFile || !restorePath) throw new Error('Set BACKUP_FILE and RESTORE_DATABASE_PATH. Restore always writes to a new database file.')
if (path.resolve(backupFile) === path.resolve(restorePath)) throw new Error('Backup and restore paths must be different.')
try {
  await stat(restorePath)
  throw new Error(`Refusing to overwrite an existing database: ${restorePath}`)
} catch (error) {
  if (error?.code !== 'ENOENT') throw error
}

const key = backupKeyFromHex(process.env.BACKUP_ENCRYPTION_KEY)
const plaintext = decryptBackup(await readFile(backupFile), key)
const directory = path.dirname(restorePath)
await mkdir(directory, { recursive: true })
const temporaryPath = path.join(directory, `.${path.basename(restorePath)}.${process.pid}.restore-tmp`)
try {
  await writeFile(temporaryPath, plaintext, { flag: 'wx', mode: 0o600 })
  const restoredDb = new Database(temporaryPath, { readonly: true, fileMustExist: true })
  try {
    const result = restoredDb.pragma('integrity_check', { simple: true })
    if (result !== 'ok') throw new Error(`Restored database integrity check failed: ${result}`)
  } finally {
    restoredDb.close()
  }
  await rename(temporaryPath, restorePath)
  console.log(`Database backup decrypted and verified at: ${restorePath}`)
} finally {
  await rm(temporaryPath, { force: true })
}
