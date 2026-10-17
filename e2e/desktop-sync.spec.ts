import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Folder sync and desktop backups, exercised with real app instances: two
// copies of the packaged app (release/…/Atlas.app), each on its own throwaway
// profile, both pointed at one shared folder on disk. A plain Chrome tab then
// checks that the browser adapter can read the same folder.
// Needs a packaged build first (`npm run desktop:build`), then:
//   ATLAS_DESKTOP_APP=release/mac-arm64/Atlas.app/Contents/MacOS/Atlas npm run test:smoke -- desktop-sync
// Skipped when ATLAS_DESKTOP_APP is not set, so the ordinary smoke run is unaffected.

const ROOT = process.cwd()
const APP = process.env.ATLAS_DESKTOP_APP ? path.resolve(ROOT, process.env.ATLAS_DESKTOP_APP) : null
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

type Instance = { app: ElectronApplication; page: Page }
type Row = Record<string, unknown> & { id: string }

test.skip(!APP, 'Set ATLAS_DESKTOP_APP to the packaged binary to run the desktop sync checks.')
test.describe.configure({ mode: 'serial' })

const go = (page: Page, route: string) => page.evaluate(r => void (window.location.hash = r), route)

// Reads a whole Dexie table straight from IndexedDB (Blobs reduced to size/type).
const readTable = (page: Page, table: string) =>
  page.evaluate(async table => {
    const open = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas-db')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const request = open.transaction(table).objectStore(table).getAll()
        request.onsuccess = () => resolve(request.result as Record<string, unknown>[])
        request.onerror = () => reject(request.error)
      })
      return rows.map(row => {
        const blob = row.blob
        return blob instanceof Blob ? { ...row, blob: { size: blob.size, type: blob.type } } : row
      }) as Row[]
    } finally {
      open.close()
    }
  }, table)

const titles = async (page: Page) => (await readTable(page, 'tasks')).map(row => String(row.title))

// Starts the packaged app on its own profile (so the person's real data is
// never touched) with backups redirected into the test folder.
async function launch(label: string, profile: string, backupFolder: string): Promise<Instance> {
  await fs.mkdir(profile, { recursive: true })
  await fs.writeFile(path.join(profile, 'atlas-desktop-settings.json'), JSON.stringify({ backupFolder }))
  const app = await electron.launch({ executablePath: APP!, args: [`--user-data-dir=${profile}`] })
  const page = await app.firstWindow()
  page.on('pageerror', error => console.log(`[${label} page error] ${error.message}`))
  page.on('console', message => {
    if (message.type() === 'error') console.log(`[${label} console] ${message.text()}`)
  })
  page.on('requestfailed', request => console.log(`[${label} request failed] ${request.url()} ${request.failure()?.errorText ?? ''}`))
  await expect(page.locator('.sidebar-footer')).toBeVisible({ timeout: 30_000 })
  return { app, page }
}

const openSettings = (page: Page) => page.locator('.sidebar-footer .sidebar-item', { hasText: 'Settings' }).click()
const closeSettings = (page: Page) => page.locator('.modal-close').first().click()

// Points an instance at the shared folder through the real Settings flow; only
// the native folder dialog is replaced, since nothing can click it headlessly.
async function connectFolder({ app, page }: Instance, folder: string) {
  await app.evaluate(({ ipcMain }, folder) => {
    ipcMain.removeHandler('atlas:sync-choose-folder')
    ipcMain.handle('atlas:sync-choose-folder', () => folder)
  }, folder)
  await openSettings(page)
  await page.getByRole('button', { name: /Choose a synced folder/ }).click()
  await expect(page.locator('.backup-status b', { hasText: /Synced|Connected/ }).first()).toBeVisible()
  await expect(page.getByText(folder)).toBeVisible()
  await closeSettings(page)
}

async function addTask(page: Page, title: string) {
  await go(page, '/tasks')
  await page.getByLabel('New task title').fill(title)
  await page.getByRole('button', { name: '＋ Add task', exact: true }).click()
  await expect(page.locator('.task-row-title', { hasText: title })).toBeVisible()
}

async function openTask(page: Page, title: string) {
  await go(page, '/tasks')
  await page.locator('.task-row-title', { hasText: title }).first().click()
  return page.getByLabel('Task title', { exact: true })
}

const closeTask = (page: Page) => page.getByRole('button', { name: 'Close', exact: true }).click()

async function expectTitlesToInclude(page: Page, expected: string[]) {
  await expect.poll(() => titles(page), { timeout: 45_000 }).toEqual(expect.arrayContaining(expected))
}

test('packaged app launches as Atlas with the expected version and profile folder', async () => {
  test.setTimeout(60_000)
  const { version } = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }
  const app = await electron.launch({ executablePath: APP! })
  try {
    const info = await app.evaluate(({ app }) => ({ name: app.getName(), userData: app.getPath('userData'), appData: app.getPath('appData') }))
    expect(info.name).toBe('Atlas')
    const legacy = path.join(info.appData, 'Atlas Home')
    const current = path.join(info.appData, 'Atlas')
    expect(info.userData).toBe(existsSync(legacy) && !existsSync(current) ? legacy : current)
    const page = await app.firstWindow()
    await expect(page.locator('.sidebar-footer')).toBeVisible()
    await expect(page).toHaveTitle('Atlas')
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('Atlas')
    await openSettings(page)
    await page.getByRole('button', { name: /About/ }).click()
    await expect(page.getByText(`Version ${version}`)).toBeVisible()
  } finally {
    await app.close()
  }
})

test('two instances converge through a shared folder and the desktop writes a backup', async ({ baseURL }) => {
  test.setTimeout(300_000)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-sync-'))
  const shared = path.join(dir, 'shared')
  const backupA = path.join(dir, 'backups-a')
  await fs.mkdir(shared, { recursive: true })
  const closers: (() => Promise<void>)[] = []
  try {
    // A: the packaged app on a fresh profile.
    const a = await launch('A', path.join(dir, 'profile-a'), backupA)
    closers.push(() => a.app.close())
    const launchedAt = Date.now()
    await connectFolder(a, shared)
    await addTask(a.page, 'Made on A')
    await expect.poll(() => fs.readdir(path.join(shared, 'devices')).catch(() => [] as string[]), { timeout: 30_000 }).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.ysnap$/), expect.stringMatching(/\.json$/)])
    )

    // B: a second copy of the app joins the same folder and sees A's task.
    const b = await launch('B', path.join(dir, 'profile-b'), path.join(dir, 'backups-b'))
    closers.push(() => b.app.close())
    await connectFolder(b, shared)
    await expectTitlesToInclude(b.page, ['Made on A'])
    await go(b.page, '/tasks')
    await expect(b.page.locator('.task-row-title', { hasText: 'Made on A' })).toBeVisible()

    // A task created on B reaches A; both lists hold both tasks.
    await addTask(b.page, 'Made on B')
    await expectTitlesToInclude(a.page, ['Made on A', 'Made on B'])
    await openSettings(a.page)
    await expect(a.page.getByText(/with Mac/)).toBeVisible() // B shows up as a peer
    await closeSettings(a.page)

    // Same field edited on both sides inside the push debounce: both converge on
    // one of the two values and no row is lost.
    const inputA = await openTask(a.page, 'Made on A')
    const inputB = await openTask(b.page, 'Made on A')
    await inputA.fill('Edited on A')
    await inputB.fill('Edited on B')
    await closeTask(a.page)
    await closeTask(b.page)
    await expect
      .poll(
        async () => {
          const [ta, tb] = await Promise.all([titles(a.page), titles(b.page)])
          const edited = ta.find(t => t.startsWith('Edited on'))
          return edited && ta.includes('Made on B') && tb.includes('Made on B') && tb.includes(edited) && ta.length === tb.length ? edited : null
        },
        { timeout: 45_000 }
      )
      .toMatch(/^Edited on [AB]$/)

    // A later edit on B is the last writer and wins on A.
    const again = (await titles(b.page)).find(t => t.startsWith('Edited on'))!
    const inputB2 = await openTask(b.page, again)
    await inputB2.fill('Final from B')
    await closeTask(b.page)
    await expectTitlesToInclude(a.page, ['Final from B', 'Made on B'])
    expect(await titles(a.page)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^Edited on/)]))

    // An image dropped into a doc on A arrives on B with its bytes.
    const png = path.join(dir, 'dot.png')
    await fs.writeFile(png, PNG)
    await go(a.page, '/docs')
    await a.page.getByRole('button', { name: '+ New', exact: true }).first().click()
    await a.page.locator('.docs-title-input').fill('Picture doc')
    await a.page.locator('.ProseMirror').click()
    const chooser = a.page.waitForEvent('filechooser')
    await a.page.locator('button[title="Image from this device"]').click()
    await (await chooser).setFiles(png)
    await expect(a.page.locator('figure.editor-image img')).toHaveAttribute('src', /^blob:/)
    const [attachment] = await readTable(a.page, 'attachments')
    expect(attachment).toMatchObject({ type: 'image/png', size: PNG.length })
    await expect.poll(() => fs.readdir(path.join(shared, 'attachments')).catch(() => [] as string[]), { timeout: 30_000 }).toContain(`${attachment.id}.png`)
    await expect
      .poll(async () => (await readTable(b.page, 'attachments')).find(row => row.id === attachment.id), { timeout: 45_000 })
      .toMatchObject({ type: 'image/png', blob: { size: PNG.length, type: 'image/png' } })
    await expect.poll(async () => (await readTable(b.page, 'docs')).map(row => String(row.content)).join('\n'), { timeout: 45_000 }).toContain(`atlas-attachment:${attachment.id}`)
    await go(b.page, '/docs')
    await b.page.locator('.docs-tree-item, .docs-tree button', { hasText: 'Picture doc' }).first().click()
    await expect(b.page.locator('figure.editor-image img')).toHaveAttribute('src', /^blob:/)

    // The scheduled backup fires 20s after launch on a profile that has none.
    const backups = () => fs.readdir(backupA).then(names => names.filter(name => /^atlas-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(name))).catch(() => [] as string[])
    await expect.poll(backups, { timeout: Math.max(5_000, 40_000 - (Date.now() - launchedAt)) }).not.toHaveLength(0)
    const [first] = await backups()
    const backup = JSON.parse(await fs.readFile(path.join(backupA, first), 'utf8')) as { formatName: string; data: { data: { tableName: string; rows: { title?: string }[] }[] } }
    expect(backup.formatName).toBe('dexie')
    expect(backup.data.data.find(t => t.tableName === 'tasks')?.rows.map(r => r.title)).toEqual(expect.arrayContaining(['Final from B', 'Made on B']))
    await openSettings(a.page)
    await expect(a.page.getByText(/Last backup/)).toBeVisible()
    await expect(a.page.getByText(`kept in ${backupA}`)).toBeVisible()
    await a.page.getByRole('button', { name: 'Back up now' }).click()
    await expect(a.page.getByRole('button', { name: 'Back up now' })).toBeEnabled()
    await expect(a.page.getByText(/Last backup/)).toBeVisible()
    await closeSettings(a.page)

    // Browser adapter: a Chrome tab handed the same folder (a dropped directory
    // handle, which the File System Access API can only read) imports A's and
    // B's rows. Writes need the real permission prompt, so they are not covered.
    const browser = await chromium.launch({ channel: 'chrome' })
    closers.push(() => browser.close())
    const tab = await browser.newPage()
    await tab.addInitScript(() => {
      const dropped = new Promise<FileSystemHandle>(resolve => {
        document.addEventListener('dragover', event => event.preventDefault(), true)
        document.addEventListener(
          'drop',
          event => {
            event.preventDefault()
            for (const item of Array.from(event.dataTransfer?.items ?? [])) {
              void (item as DataTransferItem & { getAsFileSystemHandle: () => Promise<FileSystemHandle | null> }).getAsFileSystemHandle().then(handle => handle && resolve(handle))
            }
          },
          true
        )
      })
      ;(window as Window & { showDirectoryPicker?: () => Promise<FileSystemHandle> }).showDirectoryPicker = () => dropped
    })
    await tab.goto(`${baseURL}/#/dashboard`)
    await expect(tab.locator('.sidebar-footer')).toBeVisible()
    const cdp = await tab.context().newCDPSession(tab)
    const data = { items: [{ mimeType: 'text/uri-list', data: `file://${shared}` }], files: [shared], dragOperationsMask: 1 }
    await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x: 400, y: 300, data })
    await cdp.send('Input.dispatchDragEvent', { type: 'drop', x: 400, y: 300, data })
    await openSettings(tab)
    await tab.getByRole('button', { name: /Choose a synced folder/ }).click()
    await expect(tab.locator('.backup-status', { hasText: path.basename(shared) })).toBeVisible()
    await expectTitlesToInclude(tab, ['Final from B', 'Made on B'])
  } finally {
    for (const close of closers.reverse()) await close().catch(() => undefined)
    await fs.rm(dir, { recursive: true, force: true })
  }
})
