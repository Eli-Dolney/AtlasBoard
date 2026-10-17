import { PGlite } from '@electric-sql/pglite'
import type { Database } from './database.js'
export async function testDatabase(): Promise<Database> {
  const pg = new PGlite()
  const wrap = (client: Pick<PGlite, 'query'>): Database => ({
    async query(sql, values) {
      const result = await client.query<Record<string, unknown>>(sql, values)
      return { rows: result.rows, rowCount: result.affectedRows }
    },
    transaction: fn => pg.transaction(tx => fn(wrap(tx))),
    close: () => pg.close(),
  })
  const db = wrap(pg)
  // PGlite's prepared query API accepts one statement at a time.
  const { readFile } = await import('node:fs/promises')
  await pg.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  return db
}
