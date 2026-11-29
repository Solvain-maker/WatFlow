import Database from 'better-sqlite3'
import { runMigrations } from './migrations.js'

const databasePath = process.env.DATABASE_PATH || 'dlww.db'
const db = new Database(databasePath)
try {
  await runMigrations(db)
  const migrations = db.prepare('SELECT version,name,applied_at FROM migrations ORDER BY version').all()
  console.log(`Migrations applied: ${migrations.length}`)
  for (const migration of migrations) console.log(`${migration.version} ${migration.name} ${migration.applied_at}`)
} finally {
  db.close()
}
