import { Server, type Document } from '@hocuspocus/server'
import * as Y from 'yjs'
import type { Database } from './database.js'
import { type createApp, type Identity } from './app.js'
import { stateStamp } from '../src/features/shared/boardModel.js'
import { uuid } from './validation.js'

type Context = { user: Identity; project: string }
export function collaboration(
  db: Database,
  api: ReturnType<typeof createApp>,
  port: number,
  address = '0.0.0.0'
) {
  const writes = new Map<string, Promise<void>>()
  async function allowed(context: Context, name: string) {
    const r = await db.query(
      'SELECT s.user_id FROM sessions s WHERE s.token_hash=$1 AND s.expires_at>now()',
      [context.user.session]
    )
    if (!r.rows.length) throw new Error('Session expired')
    await api.member(context.user, context.project)
    const record = await db.query(
      "SELECT id FROM records WHERE id=$1 AND project_id=$2 AND kind='board'",
      [uuid.parse(name), context.project]
    )
    if (!record.rows.length) throw new Error('Board unavailable')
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
    websocketOptions: { maxPayload: 2 * 1024 * 1024 },
    async onAuthenticate({ requestHeaders, documentName }) {
      if (
        !api.originAllowed(
          requestHeaders.get('origin') || undefined,
          requestHeaders.get('host') || undefined
        )
      )
        throw new Error('Untrusted origin')
      const user = await api.identity(requestHeaders.get('cookie') || '')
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
      const r = await db.query('SELECT state FROM board_documents WHERE board_id=$1', [
        documentName,
      ])
      if (!r.rows[0]) throw new Error('Board unavailable')
      return new Uint8Array(r.rows[0].state)
    },
    async onChange({ document }) {
      await persist(document)
    },
    async onStateless({ document, connection, payload }) {
      if (payload === 'save-status') {
        await allowed(connection.context, document.name)
        await persist(document)
      }
    },
    async beforeUnloadDocument({ documentName }) {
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
      await Promise.allSettled([...writes.values()])
      await server.destroy()
    },
  }
}
