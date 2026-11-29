import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url))

export const runMigrations = db => {
  db.exec(`CREATE TABLE IF NOT EXISTS migrations (version TEXT PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`)
  return readdir(migrationsDir).then(async files => {
    const sqlFiles = files.filter(file => /^\d+_.+\.sql$/.test(file)).sort()
    for (const file of sqlFiles) {
      const version = file.match(/^\d+/)?.[0]
      if (!version || db.prepare('SELECT version FROM migrations WHERE version=?').get(version)) continue
      const sql = await readFile(path.join(migrationsDir, file), 'utf8')
      db.transaction(() => {
        db.exec(sql)
        db.prepare('INSERT INTO migrations (version,name,applied_at) VALUES (?,?,?)')
          .run(version, file, new Date().toISOString())
      })()
    }
    return sqlFiles.length
  })
}
