import { test, expect, type BrowserContext, type Page } from '@playwright/test'

// Two browser contexts stand in for two devices signed in to one account.
// Each has its own local database; the server is the only thing they share.
const password = 'atlas-browser-test-password'
const setupToken = 'atlas-integration-setup-key-123456789'

async function signIn(context: BrowserContext, baseURL: string, username: string) {
  const setup = await (await context.request.get(baseURL + '/api/setup')).json()
  const response = setup.needed
    ? await context.request.post(baseURL + '/api/setup', { data: { setupToken, username, password } })
    : await context.request.post(baseURL + '/api/login', { data: { username, password } })
  expect([200, 201]).toContain(response.status())
}

const openSettings = (page: Page) => page.locator('.sidebar-footer .sidebar-item', { hasText: 'Settings' }).click()
const closeSettings = (page: Page) => page.locator('.modal-close').first().click()
const openPersonal = async (page: Page, hash: string) => {
  await page.goto('/' + hash)
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
  await page.goto('/' + hash)
}

async function turnOnSync(page: Page) {
  await openSettings(page)
  const row = page.locator('.backup-status', { hasText: 'Through this Atlas server' })
  await expect(row).toContainText('Signed in as')
  await row.getByRole('button', { name: 'Turn on' }).click()
  await expect(page.getByRole('button', { name: 'Stop syncing' })).toBeVisible()
  await closeSettings(page)
}

const addTask = async (page: Page, title: string) => {
  await page.getByLabel('New task title').fill(title)
  await page.getByRole('button', { name: '＋ Add task', exact: true }).click()
  await expect(page.locator('.task-row-title', { hasText: title })).toBeVisible()
}

test('one account syncs its personal planner between two devices, live and after being offline', async ({ browser, baseURL }) => {
  const errors: string[] = []
  const run = ` #${Date.now()}`
  const pc = await browser.newContext()
  const phone = await browser.newContext()
  await signIn(pc, baseURL!, 'testowner')
  await signIn(phone, baseURL!, 'testowner')
  const a = await pc.newPage()
  const b = await phone.newPage()
  for (const page of [a, b]) {
    page.on('pageerror', e => errors.push(e.message))
    // The sync engine reports its own failures as warnings rather than throwing.
    page.on('console', m => m.type() === 'warning' && m.text().startsWith('Sync') && errors.push(m.text()))
  }

  // The first device has data before sync exists; it becomes the starting copy.
  await openPersonal(a, '#/tasks')
  await addTask(a, 'Made on the PC before syncing' + run)
  await turnOnSync(a)

  // The second device has something of its own, then joins.
  await openPersonal(b, '#/tasks')
  await addTask(b, 'Made on the phone before syncing' + run)
  await turnOnSync(b)
  await expect(b.locator('.task-row-title', { hasText: 'Made on the PC before syncing' + run })).toBeVisible()
  await expect(a.locator('.task-row-title', { hasText: 'Made on the phone before syncing' + run })).toBeVisible()

  // Live edits travel both ways without a reload.
  await addTask(a, 'Added live on the PC' + run)
  await expect(b.locator('.task-row-title', { hasText: 'Added live on the PC' + run })).toBeVisible()
  await addTask(b, 'Added live on the phone' + run)
  await expect(a.locator('.task-row-title', { hasText: 'Added live on the PC' + run })).toBeVisible()
  await expect(a.locator('.task-row-title', { hasText: 'Added live on the phone' + run })).toBeVisible()

  // Offline edits are kept locally and merge once the device is back.
  await phone.setOffline(true)
  await addTask(b, 'Written offline on the phone' + run)
  await addTask(a, 'Written while the phone was away' + run)
  await phone.setOffline(false)
  await expect(a.locator('.task-row-title', { hasText: 'Written offline on the phone' + run })).toBeVisible({ timeout: 30_000 })
  await expect(b.locator('.task-row-title', { hasText: 'Written while the phone was away' + run })).toBeVisible({ timeout: 30_000 })

  // A restart resumes syncing by itself and keeps everything.
  await b.reload()
  for (const title of ['Made on the PC before syncing' + run, 'Made on the phone before syncing' + run, 'Written offline on the phone' + run])
    await expect(b.locator('.task-row-title', { hasText: title })).toBeVisible()
  await addTask(a, 'After the phone restarted' + run)
  await expect(b.locator('.task-row-title', { hasText: 'After the phone restarted' + run })).toBeVisible()

  // The server holds the planner, so a third device can pick it up.
  const status = await (await pc.request.get(baseURL + '/api/personal')).json()
  expect(status.hasData).toBe(true)
  expect(errors).toEqual([])
  await pc.close()
  await phone.close()
})

test('another account cannot read or open someone else’s personal planner', async ({ browser, baseURL }) => {
  const owner = await browser.newContext()
  await signIn(owner, baseURL!, 'testowner')
  const me = await (await owner.request.get(baseURL + '/api/me')).json()
  const project = await (await owner.request.post(baseURL + '/api/projects', { data: { name: 'Sync privacy ' + Date.now() } })).json()
  const invite = await (await owner.request.post(`${baseURL}/api/projects/${project.id}/invites`, { data: {} })).json()
  const guest = await browser.newContext()
  const username = 'guest' + Date.now()
  expect((await guest.request.post(baseURL + '/api/join', { data: { token: invite.token, username, password } })).status()).toBe(200)
  expect((await (await guest.request.get(baseURL + '/api/personal')).json()).hasData).toBe(false)

  // Each signed-in page asks for the owner's document by name. The owner is
  // let in; the guest, sending the very same request, is refused.
  const ask = (page: Page) =>
    page.evaluate(
      ownerId =>
        new Promise<string>(resolve => {
          const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collaboration`)
          socket.binaryType = 'arraybuffer'
          const name = new TextEncoder().encode(`personal:${ownerId}`)
          const token = new TextEncoder().encode('cookie')
          // Hocuspocus auth frame: document name, message type 2 (auth), auth type 0 (token), token.
          socket.onopen = () => socket.send(new Uint8Array([name.length, ...name, 2, 0, token.length, ...token]))
          socket.onmessage = event => {
            const text = new TextDecoder().decode(new Uint8Array(event.data as ArrayBuffer))
            resolve(text.includes('permission-denied') ? 'denied' : 'allowed')
          }
          socket.onclose = () => resolve('closed')
          setTimeout(() => resolve('silent'), 8000)
        }),
      me.id as string
    )
  const ownerPage = await owner.newPage()
  await ownerPage.goto('/')
  expect(await ask(ownerPage)).toBe('allowed')
  const guestPage = await guest.newPage()
  await guestPage.goto('/')
  expect(await ask(guestPage)).toBe('denied')
  await owner.close()
  await guest.close()
})
