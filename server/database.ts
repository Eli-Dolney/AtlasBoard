import pg from 'pg'
import { readFile } from 'node:fs/promises'
export interface Database {
  // PostgreSQL row values are driver-decoded; routes validate inputs and select explicit columns.
  query(
    sql: string,
    values?: unknown[]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<{ rows: Record<string, any>[]; rowCount?: number | null }>
  transaction<T>(fn: (db: Database) => Promise<T>): Promise<T>
  close(): Promise<void>
}
export function postgres(url: string): Database {
  const pool = new pg.Pool({ connectionString: url })
  return {
    query: (sql, values) => pool.query(sql, values),
    async transaction(fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await fn({
          query: (s, v) => client.query(s, v),
          transaction: async () => {
            throw new Error('Nested transaction')
          },
          close: async () => {},
        })
        await client.query('COMMIT')
        return result
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}
export async function migrate(db: Database) {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
}
