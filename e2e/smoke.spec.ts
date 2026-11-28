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

test('a video moves through the pipeline on the YouTube hub, and an idea becomes a video with its link', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/area/area-youtube')
  const pipeline = page.getByTestId('video-pipeline')
  const stage = (name: string) => pipeline.getByRole('group', { name: `${name} stage` })
  for (const name of ['Idea', 'Script', 'Filming', 'Editing', 'Published']) await expect(stage(name)).toBeVisible()

  // Quick add: the Video type lands in the first stage.
  await pipeline.getByRole('button', { name: '＋ Video' }).click()
  const dialog = page.getByTestId('quick-add')
  await expect(dialog.getByRole('tab', { name: 'Video' })).toHaveAttribute('aria-selected', 'true')
  await dialog.getByLabel('Quick add text').fill('Desk setup tour')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('capture-toast')).toContainText('Saved “Desk setup tour” to Videos')
  await expect(stage('Idea')).toContainText('Desk setup tour')
  await pipeline.getByRole('button', { name: 'Move Desk setup tour to Script' }).click()
  await expect(stage('Script')).toContainText('Desk setup tour')
  await expect(stage('Idea')).not.toContainText('Desk setup tour')

  // An idea with a link becomes a video and keeps the link.
  await page.getByTestId('hub-add').click()
  await dialog.getByRole('tab', { name: 'Idea' }).click()
  await dialog.getByLabel('Quick add text').fill('React to this https://www.youtube.com/watch?v=xyz789')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Make a video from React to this' }).click()
  await expect(stage('Idea')).toContainText('React to this')
  await expect(stage('Idea').getByRole('link', { name: /YouTube video/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=xyz789')

  await settle(page)
  await page.reload()
  await expect(page.getByTestId('video-pipeline').getByRole('group', { name: 'Script stage' })).toContainText('Desk setup tour')
  expect(errors).toEqual([])
})

test('saved chats keep their summary and takeaway and filter by source on the AI Projects hub', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/area/area-ai-projects')
  const chats = page.getByTestId('saved-chats')
  await chats.getByRole('button', { name: '＋ Chat' }).click()
  const dialog = page.getByTestId('quick-add')
  const save = dialog.getByRole('button', { name: /Add chat/ })
  // A chat needs a ChatGPT or Claude link.
  await dialog.getByLabel('Quick add text').fill('Channel relaunch plan')
  await expect(save).toBeDisabled()
  await dialog.getByLabel('Quick add text').fill('Channel relaunch plan https://claude.ai/chat/abc-123')
  await expect(page.getByTestId('quick-add-link')).toContainText('Claude chat')
  await dialog.getByLabel('Chat summary').fill('Mapped out the first four videos')
  await dialog.getByLabel('Chat takeaway').fill('Draft three title options')
  await save.click()
  await expect(page.getByTestId('capture-toast')).toContainText('to Saved chats')

  await chats.getByRole('button', { name: '＋ Chat' }).click()
  await dialog.getByLabel('Quick add text').fill('https://chatgpt.com/c/def-456')
  await page.keyboard.press('Enter')

  await expect(chats).toContainText('Mapped out the first four videos')
  await expect(chats).toContainText('Draft three title options')
  await expect(chats.getByRole('link', { name: /Claude chat/ })).toHaveAttribute('href', 'https://claude.ai/chat/abc-123')
  await chats.getByRole('button', { name: /^ChatGPT · 1/ }).click()
  await expect(chats.getByRole('link', { name: /ChatGPT chat/ })).toHaveCount(1)
  await expect(chats).not.toContainText('Channel relaunch plan')
  await chats.getByRole('button', { name: /^Claude · 1/ }).click()
  await expect(chats).toContainText('Channel relaunch plan')
  await expect(chats.getByRole('link', { name: /ChatGPT chat/ })).toHaveCount(0)

  await settle(page)
  await page.reload()
  await expect(page.getByTestId('saved-chats')).toContainText('Draft three title options')
  expect(errors).toEqual([])
})

test('search opens a single dialog on a board', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('atlas-welcome-shown', 'true'))
  await page.goto('/#/mind')
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog', { name: 'Search' })).toHaveCount(1)
})
