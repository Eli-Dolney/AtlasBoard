import { Server, type Document } from '@hocuspocus/server'
import * as Y from 'yjs'
import type { Database } from './database.js'
import { type createApp, type Identity } from './app.js'
import { stateStamp } from '../src/features/shared/boardModel.js'
import { uuid } from './validation.js'

type Context = { user: Identity; project: string }
// A personal document belongs to exactly one account and is named after it.
const PERSONAL = 'personal:'
const PERSONAL_SAVE_DELAY_MS = 1500
export const personalDocument = (userId: string) => PERSONAL + userId
// The account a personal document belongs to, or null for a board.
export function personalOwner(name: string) {
  return name.startsWith(PERSONAL) ? uuid.parse(name.slice(PERSONAL.length)) : null
}
export function collaboration(
  db: Database,
  api: ReturnType<typeof createApp>,
  port: number,
  address = '0.0.0.0'
) {
  const writes = new Map<string, Promise<void>>()
  const personalTimers = new Map<string, NodeJS.Timeout>()
  async function allowed(context: Context, name: string) {
    const r = await db.query(
      'SELECT s.user_id FROM sessions s WHERE s.token_hash=$1 AND s.expires_at>now()',
      [context.user.session]
    )
    if (!r.rows.length) throw new Error('Session expired')
    const owner = personalOwner(name)
    if (owner) {
      if (owner !== context.user.id) throw new Error('Not your data')
      return
    }
    await api.member(context.user, context.project)
    const record = await db.query(
      "SELECT id FROM records WHERE id=$1 AND project_id=$2 AND kind='board'",
      [uuid.parse(name), context.project]
    )
    if (!record.rows.length) throw new Error('Board unavailable')
  }
  // Personal documents hold a whole planner and change on every keystroke, so
  // they are written a moment after the last change instead of on each one.
  function persistPersonal(document: Document, owner: string) {
    const name = document.name
    const write = (writes.get(name) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await db.query(
          'INSERT INTO personal_documents(user_id,state) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET state=EXCLUDED.state,updated_at=now()',
          [owner, Buffer.from(Y.encodeStateAsUpdate(document))]
        )
        document.broadcastStateless(JSON.stringify({ type: 'saved', at: Date.now() }))
      })
      .catch(error => {
        document.broadcastStateless(JSON.stringify({ type: 'save-error' }))
        console.error('Personal sync could not be saved:', error.message)
        throw error
      })
    writes.set(name, write)
    void write
      .finally(() => {
        if (writes.get(name) === write) writes.delete(name)
      })
      .catch(() => {})
    return write
  }
  function schedulePersonal(document: Document, owner: string) {
    clearTimeout(personalTimers.get(document.name))
    personalTimers.set(
      document.name,
      setTimeout(() => {
        personalTimers.delete(document.name)
        void persistPersonal(document, owner).catch(() => {})
      }, PERSONAL_SAVE_DELAY_MS)
    )
  }
  async function flushPersonal(document: Document | undefined, name: string) {
    const owner = personalOwner(name)
    if (!owner || !document || !personalTimers.has(name)) return
    clearTimeout(personalTimers.get(name))
    personalTimers.delete(name)
    await persistPersonal(document, owner).catch(() => {})
  }
  function persist(document: Document) {
    const state = Buffer.from(Y.encodeStateAsUpdate(document)),
      stamp = stateStamp(document),
      name = document.name
    const write = (writes.get(name) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const result = await db.query(
          'UPDATE board_documents SET state=$1,updated_at=now() WHERE board_id=$2 RETURNING board_id',
          [state, name]
        )
        if (!result.rows.length) throw new Error('Board no longer exists')
        document.broadcastStateless(JSON.stringify({ type: 'saved', stamp }))
      })
      .catch(error => {
        document.broadcastStateless(JSON.stringify({ type: 'save-error' }))
        console.error('Board persistence failed:', error.message)
        throw error
      })
    writes.set(name, write)
    void write
      .finally(() => {
        if (writes.get(name) === write) writes.delete(name)
      })
      .catch(() => {})
    return write
  }
  const server = new Server<Context>({
    port,
    address,
    quiet: true,
    stopOnSignals: false,
    debounce: 0,
    maxDebounce: 0,
    yDocOptions: { gc: false, gcFilter: () => false },
    // A device's first personal sync sends its whole planner in one message.
    websocketOptions: { maxPayload: 64 * 1024 * 1024 },
    async onAuthenticate({ requestHeaders, documentName }) {
      if (
        !api.originAllowed(
          requestHeaders.get('origin') || undefined,
          requestHeaders.get('host') || undefined
        )
      )
        throw new Error('Untrusted origin')
      const user = await api.identity(requestHeaders.get('cookie') || '')
      const owner = personalOwner(documentName)
      if (owner) {
        if (owner !== user.id) throw new Error('Not your data')
        return { user, project: '' }
      }
      const r = await db.query("SELECT project_id FROM records WHERE id=$1 AND kind='board'", [
        uuid.parse(documentName),
      ])
      if (!r.rows[0]) throw new Error('Board unavailable')
      await api.member(user, r.rows[0].project_id)
      return { user, project: r.rows[0].project_id }
    },
    async beforeHandleMessage({ context, documentName }) {
      await allowed(context, documentName)
    },
    async onLoadDocument({ documentName }) {
      const owner = personalOwner(documentName)
      if (owner) {
        const saved = await db.query('SELECT state FROM personal_documents WHERE user_id=$1', [
          owner,
        ])
        // Nothing saved yet: the first device to connect fills it.
        return saved.rows[0] ? new Uint8Array(saved.rows[0].state) : undefined
      }
      const r = await db.query('SELECT state FROM board_documents WHERE board_id=$1', [
        documentName,
      ])
      if (!r.rows[0]) throw new Error('Board unavailable')
      return new Uint8Array(r.rows[0].state)
    },
    async onChange({ document }) {
      const owner = personalOwner(document.name)
      if (owner) schedulePersonal(document, owner)
      else await persist(document)
    },
    async onStateless({ document, connection, payload }) {
      if (payload === 'save-status') {
        await allowed(connection.context, document.name)
        if (personalOwner(document.name)) await flushPersonal(document, document.name)
        else await persist(document)
      }
    },
    async beforeUnloadDocument({ documentName, document }) {
      await flushPersonal(document, documentName)
      await writes.get(documentName)
    },
  })
  server.httpServer.removeAllListeners('request')
  server.httpServer.on('request', api.app)
  api.setRevokeLive((user, project) => {
    for (const doc of server.hocuspocus.documents.values())
      for (const connection of doc.getConnections()) {
        const context = connection.context as Context
        if ((!user || context.user.id === user) && (!project || context.project === project))
          connection.close()
      }
  })
  const expiry = setInterval(() => {
    for (const doc of server.hocuspocus.documents.values())
      for (const connection of doc.getConnections())
        void allowed(connection.context, doc.name).catch(() => connection.close())
  }, 5000)
  expiry.unref()
  return {
    server,
    async close() {
      clearInterval(expiry)
      api.close()
      for (const [name, document] of server.hocuspocus.documents) await flushPersonal(document, name)
      await Promise.allSettled([...writes.values()])
      await server.destroy()
    },
  }
}
