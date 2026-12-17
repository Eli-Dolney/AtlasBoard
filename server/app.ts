import express, { type Request, type Response, type NextFunction } from 'express'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { z, ZodError } from 'zod'
import * as Y from 'yjs'
import type { Database } from './database.js'
import { credentials, uuid, parseData, graphSchema, attachmentId } from './validation.js'
import { digest, token, hashPassword, verifyPassword, sessionCookie } from './security.js'
import { prepareCopy, seedGraph } from '../src/features/shared/boardModel.js'

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}
export type Identity = { id: string; username: string; session: string }
export function createApp(
  db: Database,
  config: { setupToken: string; secureCookies?: boolean; publicOrigin?: string; dist?: string }
) {
  const app = express()
  const streams = new Set<{ user: Identity; project: string; res: Response }>()
  let revokeLive: (user: string, project?: string) => void = () => {}
  const sendChange = (project: string) => {
    for (const s of streams) if (s.project === project) s.res.write('event: change\ndata: {}\n\n')
  }
  const revoke = (user: string, project?: string) => {
    for (const s of streams)
      if (s.user.id === user && (!project || s.project === project)) {
        s.res.write('event: revoked\ndata: {}\n\n')
        s.res.end()
        streams.delete(s)
      }
    revokeLive(user, project)
  }
  app.disable('x-powered-by')
  app.use(express.json({ limit: '2mb' }))
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  function originAllowed(origin: string | undefined, host: string | undefined) {
    return !origin || origin === (config.publicOrigin || `http://${host}`)
  }
  app.use('/api', (req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      (!originAllowed(req.get('origin'), req.get('host')) ||
        req.get('sec-fetch-site') === 'cross-site')
    )
      return next(new HttpError(403, 'Untrusted request origin'))
    next()
  })
  async function identity(cookie: string | undefined): Promise<Identity> {
    const session = digest(sessionCookie(cookie))
    const { rows } = await db.query(
      'SELECT u.id,u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',
      [session]
    )
    if (!rows[0]) throw new HttpError(401, 'Please sign in')
    return { id: rows[0].id, username: rows[0].username, session }
  }
  async function member(user: Identity, project: string, owner = false) {
    uuid.parse(project)
    const { rows } = await db.query('SELECT role FROM members WHERE user_id=$1 AND project_id=$2', [
      user.id,
      project,
    ])
    if (!rows[0] || (owner && rows[0].role !== 'owner'))
      throw new HttpError(403, 'Project access denied')
    return rows[0].role as 'owner' | 'member'
  }
  // A device stays signed in for 30 days from its last visit: opening Atlas
  // renews the session, so only a device left unused for a month signs out.
  const SESSION_DAYS = 30
  const setSessionCookie = (res: Response, value: string) =>
    res.cookie('atlas_session', value, {
      httpOnly: true,
      sameSite: 'strict',
      secure: !!config.secureCookies,
      maxAge: SESSION_DAYS * 86400000,
      path: '/',
    })
  async function login(res: Response, userId: string) {
    const value = token()
    await db.query(
      `INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '${SESSION_DAYS} days')`,
      [digest(value), userId]
    )
    setSessionCookie(res, value)
  }
  // Renews at most once a day, so ordinary page loads do not write to the database.
  async function renew(res: Response, user: Identity, cookie: string | undefined) {
    const renewed = await db.query(
      `UPDATE sessions SET expires_at=now()+interval '${SESSION_DAYS} days' WHERE token_hash=$1 AND expires_at<now()+interval '${SESSION_DAYS - 1} days' RETURNING token_hash`,
      [user.session]
    )
    if (renewed.rows.length) setSessionCookie(res, sessionCookie(cookie))
  }
  const attempts = new Map<string, { count: number; until: number }>()
  app.use(['/api/login', '/api/setup', '/api/join'], (req, _res, next) => {
    if (req.method !== 'POST') return next()
    const now = Date.now(),
      key = req.ip || 'local'
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k)
    const a = attempts.get(key) || { count: 0, until: now + 15 * 60000 }
    a.count++
    attempts.set(key, a)
    if (a.count > 30) return next(new HttpError(429, 'Too many attempts. Try again in 15 minutes.'))
    next()
  })
  async function validateList(
    tx: Database,
    project: string,
    kind: string,
    data: Record<string, unknown>
  ) {
    if (kind !== 'task' || !data.listId) return
    const existing = await tx.query(
      "SELECT id FROM records WHERE id=$1 AND project_id=$2 AND kind='list'",
      [data.listId, project]
    )
    if (!existing.rows.length) throw new HttpError(400, 'Choose a list in this project')
  }
  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1')
    res.json({ ok: true })
  })
  app.get('/api/setup', async (_req, res) => {
    const r = await db.query('SELECT id FROM users LIMIT 1')
    res.json({
      needed: !r.rows.length,
      sharedDefault: config.publicOrigin?.startsWith('https://') || false,
    })
  })
  app.post('/api/setup', async (req, res) => {
    if (
      typeof req.body.setupToken !== 'string' ||
      digest(req.body.setupToken) !== digest(config.setupToken)
    )
      throw new HttpError(403, 'Incorrect setup key')
    const c = credentials.parse(req.body),
      password = await hashPassword(c.password),
      id = randomUUID()
    await db.transaction(async tx => {
      await tx.query('LOCK TABLE users IN EXCLUSIVE MODE')
      if ((await tx.query('SELECT id FROM users LIMIT 1')).rows.length)
        throw new HttpError(409, 'Owner is already set up')
      await tx.query('INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)', [
        id,
        c.username,
        password,
      ])
    })
    await login(res, id)
    res.status(201).json({ ok: true })
  })
  app.post('/api/login', async (req, res) => {
    const c = credentials.parse(req.body),
      r = await db.query('SELECT * FROM users WHERE username=$1', [c.username])
    // Always run the password derivation, including for unknown usernames.
    const stored = r.rows[0]?.password_hash || '00000000000000000000000000000000:' + '00'.repeat(64)
    if (!(await verifyPassword(c.password, stored)) || !r.rows[0])
      throw new HttpError(401, 'Incorrect username or password')
    await login(res, r.rows[0].id)
    res.json({ ok: true })
  })
  app.post('/api/logout', async (req, res) => {
    const user = await identity(req.headers.cookie)
    await db.query('DELETE FROM sessions WHERE token_hash=$1', [user.session])
    revoke(user.id)
    res.clearCookie('atlas_session', { path: '/' })
    res.json({ ok: true })
  })
  app.get('/api/me', async (req, res) => {
    const user = await identity(req.headers.cookie)
    await renew(res, user, req.headers.cookie)
    res.json({ id: user.id, username: user.username })
  })
  app.get('/api/projects', async (req, res) => {
    const user = await identity(req.headers.cookie)
    res.json(
      (
        await db.query(
          'SELECT p.id,p.name,m.role FROM projects p JOIN members m ON m.project_id=p.id WHERE m.user_id=$1 ORDER BY p.created_at',
          [user.id]
        )
      ).rows
    )
  })
  app.post('/api/projects', async (req, res) => {
    const user = await identity(req.headers.cookie),
      name = z.string().trim().min(1).max(100).parse(req.body.name),
      id = randomUUID()
    await db.transaction(async tx => {
      await tx.query('INSERT INTO projects(id,name) VALUES($1,$2)', [id, name])
      await tx.query("INSERT INTO members VALUES($1,$2,'owner')", [id, user.id])
    })
    res.status(201).json({ id, name, role: 'owner' })
  })
  app.post('/api/projects/:project/invites', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project, true)
    const value = token()
    await db.query("INSERT INTO invitations VALUES($1,$2,now()+interval '7 days',NULL)", [
      digest(value),
      project,
    ])
    res.status(201).json({ token: value })
  })
  app.get('/api/projects/:project/invites', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project, true)
    res.json(
      (
        await db.query(
          'SELECT token_hash AS id,expires_at FROM invitations WHERE project_id=$1 AND used_at IS NULL AND expires_at>now()',
          [project]
        )
      ).rows
    )
  })
  app.delete('/api/projects/:project/invites/:id', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project, true)
    await db.query('DELETE FROM invitations WHERE project_id=$1 AND token_hash=$2', [
      project,
      req.params.id,
    ])
    res.json({ ok: true })
  })
  app.post('/api/join', async (req, res) => {
    const invite = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.body.token)
    let user: Identity | undefined
    try {
      user = await identity(req.headers.cookie)
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 401)) throw e
    }
    const c = user ? undefined : credentials.parse(req.body)
    const newHash = c ? await hashPassword(c.password) : undefined
    const userId = user?.id || randomUUID()
    const project = await db.transaction(async tx => {
      const r = await tx.query(
        'SELECT * FROM invitations WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE',
        [digest(invite)]
      )
      if (!r.rows[0]) throw new HttpError(410, 'Invitation expired, revoked, or already used')
      if (!user)
        await tx.query('INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)', [
          userId,
          c!.username,
          newHash,
        ])
      await tx.query("INSERT INTO members VALUES($1,$2,'member') ON CONFLICT DO NOTHING", [
        r.rows[0].project_id,
        userId,
      ])
      await tx.query('UPDATE invitations SET used_at=now() WHERE token_hash=$1', [digest(invite)])
      return r.rows[0].project_id
    })
    if (!user) await login(res, userId)
    sendChange(project)
    res.json({ project })
  })
  app.get('/api/projects/:project/members', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    res.json(
      (
        await db.query(
          'SELECT u.id,u.username,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.project_id=$1 ORDER BY u.username',
          [project]
        )
      ).rows
    )
  })
  app.delete('/api/projects/:project/members/:user', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project),
      target = uuid.parse(req.params.user)
    await member(user, project, true)
    await db.query("DELETE FROM members WHERE project_id=$1 AND user_id=$2 AND role='member'", [
      project,
      target,
    ])
    revoke(target, project)
    sendChange(project)
    res.json({ ok: true })
  })
  app.get('/api/projects/:project/records', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    res.json(
      (
        await db.query(
          'SELECT id,kind,data,revision FROM records WHERE project_id=$1 ORDER BY updated_at',
          [project]
        )
      ).rows
    )
  })
  app.post('/api/projects/:project/records', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    const kind = z.enum(['board', 'task', 'event', 'list']).parse(req.body.kind),
      data = parseData(kind, req.body.data),
      id = randomUUID()
    const graph =
      kind === 'board'
        ? prepareCopy(graphSchema.parse(req.body.graph || { nodes: [], edges: [] })).graph
        : undefined
    await db.transaction(async tx => {
      await tx.query('SELECT id FROM projects WHERE id=$1 FOR UPDATE', [project])
      await validateList(tx, project, kind, data)
      await tx.query('INSERT INTO records(id,project_id,kind,data) VALUES($1,$2,$3,$4)', [
        id,
        project,
        kind,
        JSON.stringify(data),
      ])
      if (graph) {
        const doc = new Y.Doc()
        seedGraph(doc, graph)
        await tx.query('INSERT INTO board_documents(board_id,state) VALUES($1,$2)', [
          id,
          Buffer.from(Y.encodeStateAsUpdate(doc)),
        ])
        doc.destroy()
      }
    })
    sendChange(project)
    res.status(201).json({ id, kind, data, revision: 1 })
  })
  app.patch('/api/projects/:project/records/:id', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    const id = uuid.parse(req.params.id),
      revision = z.number().int().positive().parse(req.body.revision)
    const result = await db.transaction(async tx => {
      await tx.query('SELECT id FROM projects WHERE id=$1 FOR UPDATE', [project])
      const r = await tx.query('SELECT kind,data FROM records WHERE id=$1 AND project_id=$2', [
        id,
        project,
      ])
      if (!r.rows[0]) throw new HttpError(404, 'Item no longer exists')
      const data = parseData(r.rows[0].kind, { ...r.rows[0].data, ...req.body.data })
      await validateList(tx, project, r.rows[0].kind, data)
      const updated = await tx.query(
        'UPDATE records SET data=$1,revision=revision+1,updated_at=now() WHERE id=$2 AND project_id=$3 AND revision=$4 RETURNING id,kind,data,revision',
        [JSON.stringify(data), id, project, revision]
      )
      if (!updated.rows.length)
        throw new HttpError(
          409,
          'Someone else changed this item. Your draft is kept; reload the latest version before saving.'
        )
      return updated
    })
    sendChange(project)
    res.json(result.rows[0])
  })
  app.delete('/api/projects/:project/records/:id', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    const id = uuid.parse(req.params.id),
      revision = z.number().int().positive().parse(req.body.revision)
    const result = await db.transaction(async tx => {
      await tx.query('SELECT id FROM projects WHERE id=$1 FOR UPDATE', [project])
      const assigned = await tx.query(
        "SELECT id FROM records WHERE project_id=$1 AND kind='task' AND data->>'listId'=$2 LIMIT 1",
        [project, id]
      )
      if (assigned.rows.length)
        throw new HttpError(409, 'Move the tasks out of this list before deleting it.')
      const deleted = await tx.query(
        'DELETE FROM records WHERE id=$1 AND project_id=$2 AND revision=$3 RETURNING id,kind',
        [id, project, revision]
      )
      if (!deleted.rows.length)
        throw new HttpError(409, 'Item changed or was deleted; refresh first')
      return deleted
    })
    if (result.rows[0].kind === 'board') revokeLive('', project)
    sendChange(project)
    res.json({ ok: true })
  })
  app.get('/api/projects/:project/stream', async (req, res) => {
    const user = await identity(req.headers.cookie),
      project = String(req.params.project)
    await member(user, project)
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders()
    const entry = { user, project, res }
    streams.add(entry)
    res.write('event: change\ndata: {}\n\n')
    const timer = setInterval(async () => {
      try {
        await identity(req.headers.cookie)
        await member(user, project)
        res.write('event: heartbeat\ndata: {}\n\n')
      } catch {
        res.write('event: revoked\ndata: {}\n\n')
        res.end()
      }
    }, 5000)
    req.on('close', () => {
      clearInterval(timer)
      streams.delete(entry)
    })
  })
  // ----- Personal sync: the files (images, uploads) a person's own planner refers to.
  // The planner itself travels over the live connection as `personal:<user id>`.
  const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
  app.get('/api/personal', async (req, res) => {
    const user = await identity(req.headers.cookie)
    const r = await db.query('SELECT updated_at FROM personal_documents WHERE user_id=$1', [
      user.id,
    ])
    res.json({ hasData: !!r.rows[0], updatedAt: r.rows[0]?.updated_at ?? null })
  })
  app.get('/api/personal/attachments', async (req, res) => {
    const user = await identity(req.headers.cookie)
    const r = await db.query('SELECT id FROM personal_attachments WHERE user_id=$1', [user.id])
    res.json({ ids: r.rows.map(row => row.id) })
  })
  app.get('/api/personal/attachments/:id', async (req, res) => {
    const user = await identity(req.headers.cookie)
    const r = await db.query('SELECT bytes FROM personal_attachments WHERE user_id=$1 AND id=$2', [
      user.id,
      attachmentId.parse(req.params.id),
    ])
    if (!r.rows[0]) throw new HttpError(404, 'File not found')
    // Always a download, never a page: uploaded bytes are not trusted as HTML.
    res
      .set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' })
      .send(Buffer.from(r.rows[0].bytes))
  })
  app.put(
    '/api/personal/attachments/:id',
    express.raw({ type: 'application/octet-stream', limit: MAX_ATTACHMENT_BYTES }),
    async (req, res) => {
      const user = await identity(req.headers.cookie)
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Empty file')
      await db.query(
        'INSERT INTO personal_attachments(user_id,id,bytes) VALUES($1,$2,$3) ON CONFLICT (user_id,id) DO UPDATE SET bytes=EXCLUDED.bytes',
        [user.id, attachmentId.parse(req.params.id), req.body]
      )
      res.json({ ok: true })
    }
  )
  app.delete('/api/personal/attachments/:id', async (req, res) => {
    const user = await identity(req.headers.cookie)
    await db.query('DELETE FROM personal_attachments WHERE user_id=$1 AND id=$2', [
      user.id,
      attachmentId.parse(req.params.id),
    ])
    res.json({ ok: true })
  })
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API endpoint')))
  if (config.dist) app.use(express.static(resolve(config.dist), { index: 'index.html' }))
  app.use(
    (
      error: Error & { code?: string; status?: number },
      _req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      void _next // Express recognizes error middleware by its four parameters.
      const status =
        error instanceof ZodError
          ? 400
          : error.code === '23505'
            ? 409
            : error instanceof HttpError
              ? error.status
              : error.status === 413
                ? 413
                : 500
      if (status === 500) console.error(error)
      res.status(status).json({
        error:
          status === 500
            ? 'Server error; please retry'
            : error.code === '23505'
              ? 'Username already exists. Sign in first.'
              : error instanceof ZodError
                ? 'Please check the entered values'
                : error.message,
      })
    }
  )
  return {
    app,
    identity,
    member,
    originAllowed,
    setRevokeLive(fn: typeof revokeLive) {
      revokeLive = fn
    },
    close() {
      for (const s of streams) s.res.end()
      streams.clear()
    },
  }
}
