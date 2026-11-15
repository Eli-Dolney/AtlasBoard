import { test, expect, type Page } from '@playwright/test'

// Each test gets a fresh browser context, so IndexedDB starts empty and the
// seed workspace is created on first load.

const settle = (page: Page) => page.waitForTimeout(700) // autosave debounces

test('creating a task shows it on the board and survives a reload', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/tasks')
  await page.getByLabel('New task title').fill('Buy oat milk')
  await page.getByRole('button', { name: '＋ Add task', exact: true }).click()
  await expect(page.locator('.task-row-title', { hasText: 'Buy oat milk' })).toBeVisible()
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await expect(page.locator('.stage-column').filter({ has: page.locator('h3', { hasText: 'To do' }) })).toContainText('Buy oat milk')
  await settle(page)
  await page.reload()
  await expect(page.locator('.task-row-title', { hasText: 'Buy oat milk' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a new document keeps its title and text after a reload', async ({ page }) => {
  await page.goto('/#/docs')
  await page.getByRole('button', { name: '+ New', exact: true }).first().click()
  const title = page.locator('.docs-title-input')
  await title.fill('Trip notes')
  const editor = page.locator('.ProseMirror')
  await editor.click()
  await page.keyboard.type('Pack bags and passports')
  await settle(page)
  await page.reload()
  await page.locator('.docs-tree-item, .docs-tree button', { hasText: 'Trip notes' }).first().click()
  await expect(page.locator('.docs-title-input')).toHaveValue('Trip notes')
  await expect(page.locator('.ProseMirror')).toContainText('Pack bags and passports')
})

test('outline edits on a mind map persist across a reload', async ({ page }) => {
  // The first-visit welcome overlay is its own feature; skip it here.
  await page.addInitScript(() => localStorage.setItem('atlas-welcome-shown', 'true'))
  await page.goto('/#/mind')
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  await page.getByRole('button', { name: 'Outline', exact: true }).click()
  const rows = page.locator('.outline-input')
  const before = await rows.count()
  await rows.last().focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Smoke test branch')
  await expect(rows).toHaveCount(before + 1)
  await expect(page.locator('.react-flow__node', { hasText: 'Smoke test branch' })).toBeVisible()
  await settle(page)
  await page.reload()
  await expect(page.locator('.outline-input')).toHaveCount(before + 1)
  await expect(page.locator('.react-flow__node', { hasText: 'Smoke test branch' })).toBeVisible()
})

test('the Today page renders without errors on a fresh workspace', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/dashboard')
  await expect(page.getByText('Your Top 3')).toBeVisible()
  await expect(page.getByRole('button', { name: /Nightly review/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('quick add captures a dated task from anywhere and it lands in the Inbox', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/notes')
  await expect(page.getByTestId('sidebar-quick-add')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+j')
  const dialog = page.getByTestId('quick-add')
  await expect(dialog).toBeVisible()
  // On Notes the dialog starts as a note; switch to a task.
  await dialog.getByRole('tab', { name: 'Task' }).click()
  await dialog.getByLabel('Quick add text').fill('Call dentist tomorrow')
  await expect(dialog.getByRole('button', { name: 'Tomorrow' })).toHaveClass(/active/)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('capture-toast')).toContainText('Saved “Call dentist” to Inbox')
  await page.goto('/#/inbox')
  await page.getByRole('button', { name: /Unsorted tasks/ }).click()
  await expect(page.locator('.idea-card', { hasText: 'Call dentist' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a pasted video link becomes an idea in its category hub', async ({ page }) => {
  await page.goto('/#/dashboard')
  // New default categories are present, and a category opens its hub.
  await expect(page.locator('.sidebar .sidebar-item', { hasText: 'Daughter' })).toBeVisible()
  await expect(page.locator('.sidebar .sidebar-item', { hasText: 'AI Projects' })).toBeVisible()
  await page.locator('.sidebar .sidebar-item', { hasText: 'YouTube' }).click()
  const hub = page.getByTestId('area-hub')
  await expect(hub.getByRole('heading', { level: 1 })).toContainText('YouTube')
  await page.getByTestId('hub-add').click()
  const dialog = page.getByTestId('quick-add')
  await dialog.getByRole('tab', { name: 'Idea' }).click()
  await dialog.getByLabel('Quick add text').fill('https://www.youtube.com/watch?v=abc123')
  await expect(page.getByTestId('quick-add-link')).toContainText('YouTube video')
  await expect(dialog.getByLabel('Category')).toHaveValue('area-youtube')
  await page.keyboard.press('Enter')
  const link = hub.getByRole('link', { name: /YouTube video/ })
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc123')
  await expect(link).toHaveAttribute('target', '_blank')
  await settle(page)
  await page.reload()
  await expect(page.getByTestId('area-hub').getByRole('link', { name: /YouTube video/ })).toBeVisible()
  // The Daughter hub stays empty: the idea belongs to YouTube only.
  await page.locator('.sidebar .sidebar-item', { hasText: 'Daughter' }).click()
  await expect(page.getByTestId('area-hub').getByRole('heading', { level: 1 })).toContainText('Daughter')
  await expect(page.getByTestId('area-hub').getByRole('link', { name: /YouTube video/ })).toHaveCount(0)
})

test('search opens a single dialog on a board', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('atlas-welcome-shown', 'true'))
  await page.goto('/#/mind')
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog', { name: 'Search' })).toHaveCount(1)
})
