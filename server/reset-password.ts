import { postgres } from './database.js'
import { hashPassword } from './security.js'
import { credentials } from './validation.js'
// Read from stdin rather than exposing a password in process arguments or shell history.
let input = ''
for await (const part of process.stdin) input += part
const c = credentials.parse({ username: process.argv[2], password: input.trim() })
const db = postgres(process.env.DATABASE_URL!)
try {
  const hash = await hashPassword(c.password)
  await db.transaction(async tx => {
    const r = await tx.query('UPDATE users SET password_hash=$1 WHERE username=$2 RETURNING id', [
      hash,
      c.username,
    ])
    if (!r.rows.length) throw new Error('Username not found')
    await tx.query('DELETE FROM sessions WHERE user_id=$1', [r.rows[0].id])
  })
  console.log('Password reset. Existing sessions revoked.')
} finally {
  await db.close()
}
