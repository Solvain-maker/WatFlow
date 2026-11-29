import Database from 'better-sqlite3'
import { createInterface } from 'node:readline/promises'

const email = process.argv[2]?.trim().toLowerCase()
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: npm run admin:promote -- existing-client@example.ma')
  process.exitCode = 2
} else {
  const db = new Database(process.env.DATABASE_PATH || 'dlww.db')
  try {
    const user = db.prepare('SELECT id,name,email,role FROM users WHERE email=?').get(email)
    if (!user) {
      console.error('No account found. Create a client account first, then run this command again.')
      process.exitCode = 1
    } else if (user.role === 'worker') {
      console.error('Worker accounts cannot be promoted. Use a separate client account for administration.')
      process.exitCode = 1
    } else if (user.role === 'admin') {
      console.log(`${user.email} already has administrator access.`)
    } else {
      const prompt = createInterface({ input: process.stdin, output: process.stdout })
      try {
        const answer = await prompt.question(`Promote ${user.name} <${user.email}> to WatFlow administrator? Type PROMOTE to confirm: `)
        if (answer.trim() !== 'PROMOTE') {
          console.log('No changes made.')
        } else {
          db.prepare("UPDATE users SET role='admin' WHERE id=? AND role='owner'").run(user.id)
          console.log(`${user.email} is now an administrator. Sign out and sign in again for the new role to take effect.`)
        }
      } finally {
        prompt.close()
      }
    }
  } catch (error) {
    console.error('Could not update the account role:', error instanceof Error ? error.message : 'unknown error')
    process.exitCode = 1
  } finally {
    db.close()
  }
}
