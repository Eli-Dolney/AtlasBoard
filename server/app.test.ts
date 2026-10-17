import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './app.js'
import { testDatabase } from './testing.js'
import { collaboration } from './collaboration.js'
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
