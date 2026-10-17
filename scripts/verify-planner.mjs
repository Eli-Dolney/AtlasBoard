import { chromium, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const baseURL = process.env.ATLAS_PLANNER_URL || 'http://127.0.0.1:5173'
const output = '/tmp/atlas-planner-qa'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 1050 },
  colorScheme: 'light',
  reducedMotion: 'reduce',
})
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
const navigate = async route => {
  await page.goto(`${baseURL}/#/${route}`)
  await page.getByRole('main').waitFor()
}
try {
  await navigate('dashboard')
  await expect(
    page.getByRole('heading', { name: 'A little intention. A little progress.' })
  ).toBeVisible()
  await page.getByLabel('Quick capture', { exact: true }).fill('Plan a LEGO build with Everly')
  await page.getByRole('button', { name: 'Capture ＋', exact: true }).click()
  await expect(page.getByLabel('Add priority')).toContainText('Plan a LEGO build with Everly')
  await page.getByLabel('Add priority').selectOption({ label: 'Plan a LEGO build with Everly' })
  await expect(
    page.getByRole('button', { name: 'Plan a LEGO build with Everly', exact: true })
  ).toBeVisible()
  await page.getByLabel('Capture type').selectOption('idea')
  await page.getByLabel('Quick capture', { exact: true }).fill('A Minecraft weather mod video')
  await page.getByRole('button', { name: 'Capture ＋', exact: true }).click()
  await page.screenshot({ path: `${output}/today-light.png`, fullPage: true })
  await navigate('inbox')
  await page.getByRole('button', { name: /A POSSIBILITY A Minecraft weather mod video/ }).click()
  await page
    .getByLabel('Idea notes')
    .fill('Build a weather system, film the process, then share the mod.')
  await page.getByLabel('Idea title').click()
  await page.getByRole('button', { name: 'Make a project', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'A Minecraft weather mod video', exact: true })
  ).toBeVisible()
  await expect(page.getByLabel('Project description')).toHaveValue(
    'Build a weather system, film the process, then share the mod.'
  )
  const taskSection = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Task lists', exact: true }) })
  await taskSection.getByRole('button', { name: '＋ New', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Make room for progress' })).toBeVisible()
  await page.getByLabel('New task title').fill('Prototype the rain effect')
  await page.getByRole('button', { name: '＋ Add task', exact: true }).click()
  await page.getByText('List settings', { exact: true }).click()
  await page.getByRole('button', { name: 'Customize stages', exact: true }).click()
  await page.getByLabel('New stage name').fill('Building')
  await page.getByLabel('New stage status').selectOption('in-progress')
  await page.getByRole('button', { name: 'Add stage', exact: true }).click()
  await page
    .getByLabel('Stage for Prototype the rain effect', { exact: true })
    .selectOption({ label: 'Building' })
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await page.screenshot({ path: `${output}/tasks-board.png`, fullPage: true })
  await page.getByRole('button', { name: 'Prototype the rain effect', exact: true }).click()
  await page.getByLabel('New subtask').fill('Test particles')
  await page.getByRole('button', { name: 'Add subtask', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Test particles', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await navigate('journal')
  await expect(page.getByRole('button', { name: 'Dream journal', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Random & whatever', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '＋ New entry', exact: true }).click()
  await page.getByLabel('Entry title', { exact: true }).fill('A quieter mind tonight')
  await page
    .locator('.journal-prose')
    .fill('A good day. Tomorrow I want to build something with Everly.')
  await page.getByLabel('Thought to capture').fill('Pack Everly’s school bag')
  await page.getByRole('button', { name: '＋ Task', exact: true }).click()
  await expect(page.getByLabel('Add priority')).toContainText('Pack Everly’s school bag')
  await page.getByLabel('Add priority').selectOption({ label: 'Pack Everly’s school bag' })
  const plannedDate = await page.getByLabel('Priority date').inputValue()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.screenshot({ path: `${output}/journal-light.png`, fullPage: true })
  await page.reload()
  await page.getByRole('button', { name: /A quieter mind tonight/ }).click()
  await expect(page.locator('.journal-prose')).toContainText(
    'Tomorrow I want to build something with Everly.'
  )
  await navigate('dashboard')
  await page.getByLabel('Priority date').fill(plannedDate)
  await expect(
    page.getByRole('button', { name: 'Pack Everly’s school bag', exact: true })
  ).toBeVisible()
  await page.getByLabel('Complete Pack Everly’s school bag', { exact: true }).click()
  await expect(page.getByLabel('Complete Pack Everly’s school bag', { exact: true })).toBeChecked()
  await navigate('tasks')
  await page.getByRole('button', { name: /^All tasks/ }).click()
  await expect(page.getByLabel('Complete Pack Everly’s school bag', { exact: true })).toBeChecked()
  await navigate('projects')
  await page.getByRole('button', { name: /A Minecraft weather mod video/ }).click()
  const boardSection = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Visual boards', exact: true }) })
  await boardSection.getByRole('button', { name: '＋ New', exact: true }).click()
  await expect(page.getByLabel('Board project')).not.toHaveValue('')
  await page.getByRole('button', { name: 'Continue to my workspace →', exact: true }).click()
  await page.locator('.title-input').fill('Weather mod mind map')
  await page.locator('.react-flow__node').first().click()
  page.on('dialog', dialog =>
    dialog.accept(dialog.type() === 'prompt' ? 'Prototype the rain effect' : undefined)
  )
  await page.getByRole('button', { name: 'Link task', exact: true }).click()
  await page.getByRole('button', { name: '✓ Task', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Task details' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Weather mod mind map/ })).toBeVisible()
  await page.getByRole('dialog').locator('input[type="date"]').fill(plannedDate)
  await page
    .getByRole('dialog')
    .locator('input[type="datetime-local"]')
    .first()
    .fill(`${plannedDate}T14:00`)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await navigate('calendar')
  await page.getByRole('button', { name: 'Agenda', exact: true }).click()
  await expect(
    page.getByText('Deadline · Prototype the rain effect', { exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('Work block · Prototype the rain effect', { exact: true })
  ).toBeVisible()
  await navigate('mind')
  await expect(page.getByLabel('Board project')).not.toHaveValue('')
  await expect(page.locator('.title-input')).toHaveValue('Weather mod mind map')
  await page.screenshot({ path: `${output}/board-light.png`, fullPage: true })
  await navigate('focus')
  await page.getByLabel('Focus task').selectOption({ label: 'Prototype the rain effect' })
  await page.getByRole('button', { name: 'Begin focus', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await navigate('dashboard')
  await expect(page.locator('.focus-mini')).toContainText('Focusing')
  await navigate('focus')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.screenshot({ path: `${output}/focus-light.png`, fullPage: true })
  await expect(page.getByRole('timer')).not.toHaveText('25:00')
  await page.getByRole('button', { name: 'End & save time', exact: true }).click()
  await expect(page.getByText('Ended early', { exact: false })).toBeVisible()
  await page.evaluate(() => {
    localStorage.setItem('theme', 'dark')
    document.documentElement.classList.add('dark')
  })
  await page.screenshot({ path: `${output}/focus-dark.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await navigate('dashboard')
  await expect(page.getByLabel('Quick capture', { exact: true })).toBeVisible()
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth > innerWidth ||
      document.querySelector('.main-body').scrollWidth >
        document.querySelector('.main-body').clientWidth
  )
  if (overflow) throw new Error('Mobile page overflows the viewport.')
  await expect(page.locator('.sidebar')).toHaveAttribute('aria-hidden', 'true')
  await page.screenshot({ path: `${output}/today-mobile.png`, fullPage: true })
  await page.getByTitle('Toggle Sidebar (⌘B)').click()
  await expect(page.getByRole('button', { name: 'Close navigation' })).toBeVisible()
  await page.getByRole('button', { name: 'Close navigation' }).click()
  await page.keyboard.press('Tab')
  if (await page.evaluate(() => document.activeElement.tagName === 'BODY'))
    throw new Error('Keyboard navigation lost focus')
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`)
  console.log(
    'PASS: capture → project → custom task stages → subtasks → journal → next-day priorities → completion → persistent focus timer; desktop and mobile screenshots saved to ' +
      output
  )
} catch (error) {
  console.error('Page errors:', errors)
  console.error((await page.locator('body').innerText()).slice(0, 3000))
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true })
  throw error
} finally {
  await browser.close()
}
