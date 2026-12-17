import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './app.js'
import { testDatabase } from './testing.js'
import { collaboration, personalDocument, personalOwner } from './collaboration.js'
import type { Database } from './database.js'
import type { Server } from 'node:http'
let db: Database, http: Server, base: string
const setupToken = 'integration-test-setup-key-123456789'
before(async () => {
  db = await testDatabase()
  const api = createApp(db, { setupToken })
  http = api.app.listen(0, '127.0.0.1')
  await new Promise<void>(r => http.once('listening', r))
  base = `http://127.0.0.1:${(http.address() as { port: number }).port}`
})
after(async () => {
  http.closeAllConnections()
  await new Promise<void>(r => http.close(() => r()))
  await db.close()
})
async function request(path: string, body?: unknown, cookie = '', method = body ? 'POST' : 'GET') {
  const r = await fetch(base + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  return {
    status: r.status,
    body: await r.json(),
    cookie: r.headers.get('set-cookie')?.split(';')[0] || '',
  }
}
test('accounts, single-use invitations, private projects, revisions, revocation and server errors', async () => {
  assert.equal(
    (
      await request('/setup', {
        setupToken: 'wrong',
        username: 'alice',
        password: 'long-password-123',
      })
    ).status,
    403
  )
  const owner = await request('/setup', {
    setupToken,
    username: 'alice',
    password: 'long-password-123',
  })
  assert.equal(owner.status, 201)
  assert.equal(
    (await request('/setup', { setupToken, username: 'other', password: 'long-password-123' }))
      .status,
    409
  )
  assert.equal(
    (await request('/login', { username: 'alice', password: 'wrong-password-123' })).status,
    401
  )
  const project = (await request('/projects', { name: 'Friends' }, owner.cookie)).body
  const secret = (await request('/projects', { name: 'Private' }, owner.cookie)).body
  const invitation = (await request(`/projects/${project.id}/invites`, {}, owner.cookie)).body
  const guest = await request('/join', {
    token: invitation.token,
    username: 'bob',
    password: 'another-password-123',
  })
  assert.equal(guest.status, 200)
  assert.equal(
    (
      await request('/join', {
        token: invitation.token,
        username: 'eve',
        password: 'another-password-123',
      })
    ).status,
    410
  )
  assert.equal(
    (await request(`/projects/${secret.id}/records`, undefined, guest.cookie)).status,
    403
  )
  assert.equal((await request(`/projects/${project.id}/invites`, {}, guest.cookie)).status, 403)
  const task = (
    await request(
      `/projects/${project.id}/records`,
      { kind: 'task', data: { title: 'Plan dinner' } },
      guest.cookie
    )
  ).body
  assert.equal(
    (
      await request(
        `/projects/${project.id}/records/${task.id}`,
        { revision: 1, data: { title: 'Updated' } },
        owner.cookie,
        'PATCH'
      )
    ).status,
    200
  )
  assert.equal(
    (
      await request(
        `/projects/${project.id}/records/${task.id}`,
        { revision: 1, data: { title: 'Stale' } },
        guest.cookie,
        'PATCH'
      )
    ).status,
    409
  )
  assert.equal(
    (
      await request(
        `/projects/${secret.id}/records/${task.id}`,
        { revision: 2, data: { title: 'Wrong project' } },
        owner.cookie,
        'PATCH'
      )
    ).status,
    404
  )
  assert.equal(
    (
      await request(
        `/projects/${project.id}/records`,
        {
          kind: 'event',
          data: {
            title: 'Bad dates',
            startAt: '2026-09-16T10:00:00.000Z',
            endAt: '2026-09-15T10:00:00.000Z',
          },
        },
        owner.cookie
      )
    ).status,
    400
  )
  const member = (await request('/me', undefined, guest.cookie)).body
  assert.equal(
    (await request(`/projects/${project.id}/members/${member.id}`, {}, owner.cookie, 'DELETE'))
      .status,
    200
  )
  assert.equal(
    (await request(`/projects/${project.id}/records`, undefined, guest.cookie)).status,
    403
  )
  assert.equal((await request('/logout', {}, owner.cookie)).status, 200)
  assert.equal((await request('/projects', undefined, owner.cookie)).status, 401)
})
test('reject cross-origin writes', async () => {
  const r = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://untrusted.example' },
    body: '{}',
  })
  assert.equal(r.status, 403)
})
// Export import compilation covers the runtime hook types as part of server checks.
void collaboration
test('named lists are project-scoped, preserved on older updates, and cannot orphan tasks', async () => {
  const owner = await request('/login', { username: 'alice', password: 'long-password-123' })
  const a = (await request('/projects', { name: 'Video planning' }, owner.cookie)).body
  const b = (await request('/projects', { name: 'Other planning' }, owner.cookie)).body
  const list = await request(
    `/projects/${a.id}/records`,
    { kind: 'list', data: { title: 'First video' } },
    owner.cookie
  )
  assert.equal(list.status, 201)
  assert.equal(
    (
      await request(
        `/projects/${b.id}/records`,
        { kind: 'task', data: { title: 'Wrong list', listId: list.body.id } },
        owner.cookie
      )
    ).status,
    400
  )
  const task = (
    await request(
      `/projects/${a.id}/records`,
      { kind: 'task', data: { title: 'Edit video', listId: list.body.id } },
      owner.cookie
    )
  ).body
  assert.equal(
    (
      await request(
        `/projects/${a.id}/records/${list.body.id}`,
        { revision: 1 },
        owner.cookie,
        'DELETE'
      )
    ).status,
    409
  )
  const updated = await request(
    `/projects/${a.id}/records/${task.id}`,
    { revision: 1, data: { title: 'New title' } },
    owner.cookie,
    'PATCH'
  )
  assert.equal(updated.status, 200)
  assert.equal(updated.body.data.listId, list.body.id)
  const moved = await request(
    `/projects/${a.id}/records/${task.id}`,
    { revision: 2, data: { listId: '' } },
    owner.cookie,
    'PATCH'
  )
  assert.equal(moved.status, 200)
  assert.equal(
    (
      await request(
        `/projects/${a.id}/records/${list.body.id}`,
        { revision: 1 },
        owner.cookie,
        'DELETE'
      )
    ).status,
    200
  )
  const event = await request(
    `/projects/${a.id}/records`,
    {
      kind: 'event',
      data: {
        title: 'Interview',
        category: 'interview',
        assignee: 'alice',
        location: 'Office',
        startAt: '2026-10-01T10:00:00Z',
        endAt: '2026-10-01T11:00:00Z',
      },
    },
    owner.cookie
  )
  assert.equal(event.status, 201)
  assert.equal(event.body.data.category, 'interview')
})
test('normal setup/status reads do not consume the sign-in allowance', async () => {
  for (let i = 0; i < 40; i++) assert.equal((await request('/setup')).status, 200)
  assert.equal(
    (await request('/login', { username: 'alice', password: 'long-password-123' })).status,
    200
  )
})
test('personal sync files belong to one account, and a personal document only to its owner', async () => {
  const alice = await request('/login', { username: 'alice', password: 'long-password-123' })
  const bob = await request('/login', { username: 'bob', password: 'another-password-123' })
  const me = (await request('/me', undefined, alice.cookie)).body
  assert.deepEqual((await request('/personal', undefined, alice.cookie)).body, {
    hasData: false,
    updatedAt: null,
  })
  assert.equal((await request('/personal', undefined)).status, 401)
  const file = (cookie: string, id: string, method = 'GET', body?: Uint8Array) =>
    fetch(`${base}/api/personal/attachments/${id}`, {
      method,
      headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/octet-stream' } : {}) },
      body,
    })
  const bytes = new Uint8Array([1, 2, 3, 250])
  assert.equal((await file(alice.cookie, 'att-1', 'PUT', bytes)).status, 200)
  assert.equal((await file('', 'att-1', 'PUT', bytes)).status, 401)
  assert.equal((await file(alice.cookie, 'bad id!', 'PUT', bytes)).status, 400)
  assert.equal((await file(alice.cookie, 'att-empty', 'PUT', new Uint8Array())).status, 400)
  const stored = await file(alice.cookie, 'att-1')
  assert.equal(stored.headers.get('content-type'), 'application/octet-stream')
  assert.equal(stored.headers.get('content-disposition'), 'attachment')
  assert.deepEqual(new Uint8Array(await stored.arrayBuffer()), bytes)
  // Another account sees neither the file nor its name.
  assert.equal((await file(bob.cookie, 'att-1')).status, 404)
  assert.deepEqual((await request('/personal/attachments', undefined, bob.cookie)).body, {
    ids: [],
  })
  assert.deepEqual((await request('/personal/attachments', undefined, alice.cookie)).body, {
    ids: ['att-1'],
  })
  assert.equal((await file(bob.cookie, 'att-1', 'DELETE')).status, 200)
  assert.equal((await file(alice.cookie, 'att-1')).status, 200)
  assert.equal((await file(alice.cookie, 'att-1', 'DELETE')).status, 200)
  assert.equal((await file(alice.cookie, 'att-1')).status, 404)
  assert.equal(personalOwner(personalDocument(me.id)), me.id)
  assert.equal(personalOwner('2f1c0e9e-6f0b-4d0e-9d55-0d5a0d6f3a11'), null)
  assert.throws(() => personalOwner('personal:not-a-user'))
})
test('a session lasts 30 days and is renewed by use, at most once a day', async () => {
  const login = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice', password: 'long-password-123' }),
  })
  const issued = login.headers.get('set-cookie') || ''
  assert.match(issued, /Max-Age=2592000/)
  const cookie = issued.split(';')[0]
  const daysLeft = async () =>
    Number(
      (
        await db.query(
          'SELECT extract(epoch FROM max(expires_at)-now())/86400 AS days FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.username=$1',
          ['alice']
        )
      ).rows[0].days
    )
  assert.ok(Math.abs((await daysLeft()) - 30) < 0.01)
  // A fresh session is not rewritten on every visit.
  const fresh = await fetch(base + '/api/me', { headers: { Cookie: cookie } })
  assert.equal(fresh.status, 200)
  assert.equal(fresh.headers.get('set-cookie'), null)
  // A week later, a visit pushes the expiry back out to 30 days and re-issues the cookie.
  await db.query("UPDATE sessions SET expires_at=now()+interval '23 days'")
  const later = await fetch(base + '/api/me', { headers: { Cookie: cookie } })
  assert.match(later.headers.get('set-cookie') || '', new RegExp(`^${cookie};.*Max-Age=2592000`))
  assert.ok(Math.abs((await daysLeft()) - 30) < 0.01)
  // An expired session is not revived.
  await db.query("UPDATE sessions SET expires_at=now()-interval '1 minute'")
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: cookie } })).status, 401)
})
