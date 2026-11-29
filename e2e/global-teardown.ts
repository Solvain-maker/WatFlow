import { rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'

export default async function globalTeardown() {
  const databasePath = path.join(tmpdir(), 'watflow-playwright-e2e.db')
  await Promise.all(['', '-wal', '-shm'].map(suffix => rm(databasePath + suffix, { force: true })))
}
