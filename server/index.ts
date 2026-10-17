import { postgres, migrate } from './database.js'
import { createApp } from './app.js'
import { collaboration } from './collaboration.js'
import { publicSettings } from './public-settings.js'
const url = process.env.DATABASE_URL,
  setupToken = process.env.SETUP_TOKEN
if (!url || !setupToken || setupToken.length < 24)
  throw new Error(
    'DATABASE_URL and a SETUP_TOKEN of at least 24 characters are required. Use scripts/shared/start.command.'
  )
const db = postgres(url)
await migrate(db)
const api = createApp(db, {
  setupToken,
  ...publicSettings(process.env.PUBLIC_ORIGIN),
  dist: 'dist',
})
const runtime = collaboration(db, api, Number(process.env.PORT || 8080))
await runtime.server.listen()
console.log('Atlas is ready on port ' + (process.env.PORT || 8080))
let stopping = false
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, async () => {
    if (stopping) return
    stopping = true
    await runtime.close()
    await db.close()
    process.exit(0)
  })
