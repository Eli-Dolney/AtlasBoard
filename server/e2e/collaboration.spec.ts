import { test, expect } from '@playwright/test'
const password = 'atlas-browser-test-password'
test('two people collaborate, recover offline edits, keep projects private, and revoke access', async ({
  browser,
  baseURL,
}) => {
  const errors: string[] = []
  const owner = await browser.newContext(),
    friend = await browser.newContext()
  const a = await owner.newPage(),
    b = await friend.newPage()
  a.on('pageerror', e => errors.push(e.message))
  b.on('pageerror', e => errors.push(e.message))
  const setup = await (await owner.request.get(baseURL + '/api/setup')).json()
  if (setup.needed)
    expect(
      (
        await owner.request.post(baseURL + '/api/setup', {
          data: {
            setupToken: 'atlas-integration-setup-key-123456789',
            username: 'testowner',
            password,
          },
        })
      ).status()
    ).toBe(201)
  else
    expect(
      (
        await owner.request.post(baseURL + '/api/login', {
          data: { username: 'testowner', password },
        })
      ).status()
    ).toBe(200)
  const project = await (
    await owner.request.post(baseURL + '/api/projects', {
      data: { name: 'Browser test ' + Date.now() },
    })
  ).json()
  const secret = await (
    await owner.request.post(baseURL + '/api/projects', { data: { name: 'Private test' } })
  ).json()
  const invite = await (
    await owner.request.post(baseURL + `/api/projects/${project.id}/invites`, { data: {} })
  ).json()
  await b.goto(baseURL + `/#join=${invite.token}`)
  await b.getByLabel('Username', { exact: true }).fill('friend' + Date.now())
  await b.locator('input[autocomplete="new-password"]').fill(password)
  await b.getByRole('button', { name: 'Create account and join' }).click()
  await expect(b.getByRole('heading', { name: 'Your shared projects' })).toBeVisible()
  await b.getByLabel('Shared project', { exact: true }).selectOption(project.id)
  const board = await (
    await owner.request.post(baseURL + `/api/projects/${project.id}/records`, {
      data: {
        kind: 'board',
        data: { title: 'Together' },
        graph: {
          nodes: [
            { id: 'idea', type: 'editable', position: { x: 0, y: 0 }, data: { label: 'Hello' } },
          ],
          edges: [],
        },
      },
    })
  ).json()
  await a.goto(baseURL!)
  await a.getByRole('button', { name: 'Shared projects', exact: true }).click()
  await a.getByLabel('Shared project', { exact: true }).selectOption(project.id)
  await a.getByRole('button', { name: 'Together', exact: true }).click()
  await b.getByRole('button', { name: 'Together', exact: true }).click()
  const ta = a.getByRole('textbox', { name: 'Text', exact: true }),
    tb = b.getByRole('textbox', { name: 'Text', exact: true })
  await expect(ta).toHaveValue('Hello')
  await expect(tb).toHaveValue('Hello')
  await expect(a.getByText('Saved to server', { exact: true })).toBeVisible()
  await ta.fill('Hello from owner')
  await expect(tb).toHaveValue('Hello from owner')
  await expect(a.getByText('Saved to server', { exact: true })).toBeVisible()
  // Both peers branch while offline, then merge their changes.
  await owner.setOffline(true)
  await friend.setOffline(true)
  await ta.fill('Hello from owner Alice')
  await tb.fill('Hello from owner Bob')
  await owner.setOffline(false)
  await friend.setOffline(false)
  await expect(ta).toHaveValue(/Alice/)
  await expect(ta).toHaveValue(/Bob/)
  await expect.poll(async () => await ta.inputValue()).toBe(await tb.inputValue())
  await expect(a.getByText('Saved to server', { exact: true })).toBeVisible()
  await a.reload()
  await a.getByRole('button', { name: 'Shared projects', exact: true }).click()
  await a.getByLabel('Shared project', { exact: true }).selectOption(project.id)
  await a.getByRole('button', { name: 'Together', exact: true }).click()
  await expect(a.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(/Bob/)
  expect((await friend.request.get(baseURL + `/api/projects/${secret.id}/records`)).status()).toBe(
    403
  )
  // Direct live-connection attempts to a private board must fail, too.
  const privateBoard = await (
    await owner.request.post(baseURL + `/api/projects/${secret.id}/records`, {
      data: { kind: 'board', data: { title: 'Private board' } },
    })
  ).json()
  const rejection = await b.evaluate(
    (id: string) =>
      new Promise<string>((resolve, reject) => {
        const socket = new WebSocket(
          `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collaboration`
        )
        socket.binaryType = 'arraybuffer'
        const timer = setTimeout(() => {
          socket.close()
          reject(new Error('No authorization reply'))
        }, 10000)
        socket.onopen = () => {
          const name = new TextEncoder().encode(id),
            token = new TextEncoder().encode('cookie')
          socket.send(new Uint8Array([name.length, ...name, 2, 0, token.length, ...token]))
        }
        socket.onmessage = e => {
          const bytes = new Uint8Array(e.data)
          let i = 0
          const number = () => {
            let n = 0,
              shift = 0,
              b
            do {
              b = bytes[i++]
              n |= (b & 127) << shift
              shift += 7
            } while (b & 128)
            return n
          }
          const length = number()
          i += length
          const type = number()
          if (type !== 2) return
          const auth = number()
          clearTimeout(timer)
          socket.close()
          resolve(auth === 1 ? 'denied' : 'unexpected-auth')
        }
        socket.onerror = () => {
          clearTimeout(timer)
          reject(new Error('WebSocket failed before authorization'))
        }
      }),
    privateBoard.id
  )
  expect(rejection).toBe('denied')
  await a.getByRole('button', { name: '+ Note', exact: true }).click()
  await expect(b.locator('.react-flow__node')).toHaveCount(2)
  const note = a.locator('.react-flow__node').filter({ hasText: 'Drag to move · note' })
  const source = a.locator('[data-id="idea"] .react-flow__handle.source')
  await source.dragTo(note.locator('.react-flow__handle.target'))
  await expect(b.locator('.react-flow__edge')).toHaveCount(1)
  await note.locator('.shared-node-grip').click()
  await a.getByRole('button', { name: 'Delete selected', exact: true }).click()
  await expect(b.locator('.react-flow__node')).toHaveCount(1)
  await expect(b.locator('.react-flow__edge')).toHaveCount(0)
  await a.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(b.locator('.react-flow__node')).toHaveCount(2)
  await a.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(b.locator('.react-flow__node')).toHaveCount(1)
  await a.screenshot({ path: 'test-results/shared-board.png', fullPage: true })
  // Updates to tasks/calendar arrive without a reload.
  await a.getByRole('button', { name: 'Tasks', exact: true }).click()
  await b.getByRole('button', { name: 'Tasks', exact: true }).click()
  await a.getByLabel('New list name', { exact: true }).fill('Video one')
  await a.getByRole('button', { name: '+ List', exact: true }).click()
  await expect(b.getByRole('button', { name: /Video one/ })).toBeVisible()
  await a.getByRole('button', { name: /Video one/ }).click()
  await a.getByRole('button', { name: '+ Task', exact: true }).click()
  await a.getByLabel('Title', { exact: true }).fill('Shared task')
  await expect(a.getByRole('combobox', { name: 'List', exact: true })).not.toHaveValue('')
  await a.getByRole('button', { name: 'Save task', exact: true }).click()
  await expect(b.getByText('Shared task', { exact: true })).toBeVisible()
  await a.getByRole('button', { name: 'Edit', exact: true }).click()
  await b.getByRole('button', { name: 'Edit', exact: true }).click()
  await a.getByLabel('Title', { exact: true }).fill('Owner task change')
  await b.getByLabel('Title', { exact: true }).fill('Friend draft')
  await a.getByRole('button', { name: 'Save task', exact: true }).click()
  await expect(b.getByText('Owner task change', { exact: true })).toBeVisible()
  await b.getByRole('button', { name: 'Save task', exact: true }).click()
  await expect(b.getByRole('alert')).toContainText('Someone else changed')
  await expect(b.getByLabel('Title', { exact: true })).toHaveValue('Friend draft')
  await b.getByRole('button', { name: 'Cancel', exact: true }).click()
  await a.screenshot({ path: 'test-results/shared-tasks-light.png', fullPage: true })
  await a.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(a.getByRole('button', { name: 'Personal', exact: true })).toHaveCSS(
    'background-color',
    'rgb(15, 23, 42)'
  )
  await a.screenshot({
    path: 'test-results/shared-tasks-dark.png',
    fullPage: true,
    animations: 'disabled',
  })
  await a.evaluate(() => document.documentElement.classList.remove('dark'))
  await a.getByRole('button', { name: 'Calendar', exact: true }).click()
  await b.getByRole('button', { name: 'Calendar', exact: true }).click()
  await a.getByRole('button', { name: '+ Event', exact: true }).click()
  await a.getByLabel('Title', { exact: true }).fill('Planning session')
  await a.getByRole('combobox', { name: 'Event type', exact: true }).selectOption('upload')
  const today = new Date(),
    date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  await a.getByLabel('Starts', { exact: true }).fill(date + 'T12:00')
  await a.getByLabel('Ends', { exact: true }).fill(date + 'T13:00')
  await a.getByRole('button', { name: 'Save event', exact: true }).click()
  await expect(b.getByRole('button', { name: /Planning session/ })).toBeVisible()
  await b.getByRole('button', { name: 'Agenda', exact: true }).click()
  await expect(b.getByRole('button', { name: /Planning session/ })).toBeVisible()
  await a.screenshot({ path: 'test-results/shared-calendar.png', fullPage: true })
  await friend.setOffline(true)
  await expect(b.getByRole('button', { name: '+ Event', exact: true })).toBeDisabled()
  await friend.setOffline(false)
  await b.getByRole('button', { name: 'Boards', exact: true }).click()
  await b.getByRole('button', { name: 'Together', exact: true }).click()
  await expect(tb).toBeVisible()
  const guest = await (await friend.request.get(baseURL + '/api/me')).json()
  expect(
    (
      await owner.request.delete(baseURL + `/api/projects/${project.id}/members/${guest.id}`)
    ).status()
  ).toBe(200)
  await expect(b.getByRole('heading', { name: 'Your shared projects' })).toBeVisible()
  expect((await friend.request.get(baseURL + `/api/projects/${project.id}/records`)).status()).toBe(
    403
  )
  // Cookie sessions are inaccessible to browser JavaScript.
  expect(await a.evaluate(() => document.cookie)).not.toContain('atlas_session')
  const personalId = 'personal-' + Date.now()
  const original = JSON.stringify({
    nodes: [
      {
        id: 'local',
        type: 'editable',
        position: { x: 0, y: 0 },
        data: { label: 'Local idea', linkedTaskId: 'private-task-id' },
      },
    ],
    edges: [],
  })
  await a.evaluate(
    ({ id, data }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('atlas-db')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('boards', 'readwrite')
          tx.objectStore('boards').put({
            id,
            workspaceId: 'default-ws',
            title: 'Personal copy test',
            data,
            updatedAt: Date.now(),
          })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    { id: personalId, data: original }
  )
  await a.getByRole('button', { name: 'Boards', exact: true }).click()
  await a.getByRole('button', { name: 'Copy a personal board', exact: true }).click()
  await a.getByRole('combobox', { name: 'Personal board', exact: true }).selectOption(personalId)
  await expect(a.getByText(/Remove 1 private link/)).toBeVisible()
  await a.getByRole('button', { name: 'Copy to shared project', exact: true }).click()
  await a.getByRole('button', { name: 'Personal copy test', exact: true }).click()
  await expect(a.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('Local idea')
  await expect(a.getByText('Saved to server', { exact: true })).toBeVisible()
  await expect(a.getByText('private-task-id', { exact: true })).toHaveCount(0)
  a.on('dialog', dialog => dialog.accept())
  await a.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(a.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await expect
    .poll(() =>
      a.evaluate(
        async () =>
          (await indexedDB.databases()).filter(d => d.name?.startsWith('atlas-shared-')).length
      )
    )
    .toBe(0)
  const retained = await a.evaluate(
    id =>
      new Promise<string>((resolve, reject) => {
        const request = indexedDB.open('atlas-db')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const result = db.transaction('boards').objectStore('boards').get(id)
          result.onsuccess = () => {
            db.close()
            resolve(result.result.data)
          }
          result.onerror = () => reject(result.error)
        }
      }),
    personalId
  )
  expect(retained).toBe(original)
  expect(errors).toEqual([])
  void board
  await owner.close()
  await friend.close()
})
