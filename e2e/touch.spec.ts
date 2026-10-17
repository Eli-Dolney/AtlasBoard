import { test, expect, type Page } from '@playwright/test'

// Phone-sized touch emulation. Chrome's CDP touch events go through the real
// input pipeline, so a quick swipe scrolls and a press-and-hold starts a drag,
// exactly as a finger would.
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

type Pt = { x: number; y: number }

async function touch(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Pt[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(p => ({ x: p.x, y: p.y })) })
  const move = async (from: Pt, to: Pt, steps: number, stepDelay: number) => {
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }])
      await page.waitForTimeout(stepDelay)
    }
  }
  return {
    // Press and hold past the sensor delay without moving.
    async press(at: Pt) {
      await send('touchStart', [at])
      await page.waitForTimeout(400)
    },
    moveTo: (from: Pt, to: Pt) => move(from, to, 12, 30),
    release: () => send('touchEnd', []),
    // Start moving right away, as a scroll swipe does.
    async swipe(from: Pt, to: Pt) {
      await send('touchStart', [from])
      await move(from, to, 8, 16)
      await send('touchEnd', [])
    },
    async tap(p: Pt) {
      await send('touchStart', [p])
      await page.waitForTimeout(50)
      await send('touchEnd', [])
    },
  }
}

const center = async (page: Page, selector: string, nth = 0): Promise<Pt> => {
  const el = page.locator(selector).nth(nth)
  await el.scrollIntoViewIfNeeded()
  const box = await el.boundingBox()
  if (!box) throw new Error(`${selector} has no box`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function openBoardWithTask(page: Page, title: string) {
  await page.goto('/#/tasks')
  await page.getByLabel('New task title').fill(title)
  await page.getByRole('button', { name: '＋ Add task', exact: true }).click()
  await expect(page.locator('.task-row-title', { hasText: title })).toBeVisible()
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await expect(page.locator('.stage-column').first()).toContainText(title)
}

test('a long press on the grip carries a card into the next column', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await openBoardWithTask(page, 'Call the plumber')
  const board = page.locator('.stage-board')
  const columns = page.locator('.stage-column')
  const grip = await center(page, '.task-board-card:has-text("Call the plumber") .task-grip')
  const finger = await touch(page)

  // Press and hold, then carry the card to the right edge: the board autoscrolls
  // the next column into view. Pull back to the middle and let go there.
  const edge = { x: 362, y: grip.y }
  await finger.press(grip)
  await expect(page.locator('.task-row.is-dragging')).toBeVisible()
  await finger.moveTo(grip, edge)
  await expect.poll(() => board.evaluate(el => el.scrollLeft)).toBeGreaterThan(150)
  const drop = { x: 150, y: grip.y }
  await finger.moveTo(edge, drop)
  await page.waitForTimeout(400)
  // The fixed drag overlay sits under the finger; look through it to the column beneath.
  const landing = await page.evaluate(
    ([x, y]) =>
      document
        .elementsFromPoint(x, y)
        .map(el => el.closest('.stage-column'))
        .find(Boolean)
        ?.querySelector('h3')?.textContent ?? '',
    [drop.x, drop.y]
  )
  await finger.release()

  expect(landing).not.toBe('')
  expect(landing.startsWith('To do')).toBe(false)
  const landed = columns.filter({ has: page.locator('h3', { hasText: landing.replace(/\d+$/, '') }) })
  await expect(landed).toContainText('Call the plumber')
  await expect(columns.nth(0)).not.toContainText('Call the plumber')
  await expect(page.locator('.drag-overlay-card')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a quick swipe on a card scrolls the board instead of dragging', async ({ page }) => {
  await openBoardWithTask(page, 'Water the plants')
  const board = page.locator('.stage-board')
  const columns = page.locator('.stage-column')
  const title = await center(page, '.task-board-card:has-text("Water the plants") .task-row-title')
  let dragged = false
  page.locator('.task-row.is-dragging').waitFor({ state: 'attached', timeout: 1500 }).then(() => (dragged = true)).catch(() => undefined)

  const finger = await touch(page)
  await finger.swipe(title, { x: title.x - 180, y: title.y })
  await page.waitForTimeout(600)

  expect(dragged).toBe(false)
  expect(await board.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await expect(columns.nth(0)).toContainText('Water the plants')
})

test('the mind map pans, selects, and the outline takes typing under touch', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('atlas-welcome-shown', 'true'))
  await page.goto('/#/mind')
  const node = page.locator('.react-flow__node').first()
  await expect(node).toBeVisible()
  const viewport = page.locator('.react-flow__viewport')
  const before = await viewport.evaluate(el => el.style.transform)

  // One-finger drag on empty canvas pans.
  const pane = await page.locator('.react-flow__pane').boundingBox()
  if (!pane) throw new Error('pane has no box')
  const finger = await touch(page)
  // Find a spot of bare canvas: the top bar, bottom strip, minimap, and nodes all float over the pane.
  const start = await page.evaluate(([px, py, pw, ph]) => {
    for (let y = py + 20; y < py + ph - 20; y += 30)
      for (let x = px + 20; x < px + pw - 20; x += 30)
        if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y }
    return null
  }, [pane.x, pane.y, pane.width, pane.height])
  if (!start) throw new Error('no bare canvas to pan from')
  // Pan upward so the nodes stay clear of the inspector sheet docked at the bottom.
  await finger.swipe(start, { x: start.x + 60, y: start.y - 70 })
  await expect.poll(() => viewport.evaluate(el => el.style.transform)).not.toBe(before)

  // Tap a node to select it. Aim at the label rather than dead centre: at the
  // zoomed-out fit, Chrome's touch adjustment snaps a centre tap onto the 6px
  // bottom handle 8px away, which starts a connection instead of selecting.
  const nodeBox = await node.boundingBox()
  if (!nodeBox) throw new Error('node has no box')
  const spot = { x: nodeBox.x + 18, y: nodeBox.y + nodeBox.height / 2 }
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.react-flow__node'), [spot.x, spot.y])).toBe(true)
  await finger.tap(spot)
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1)

  // Outline panel: tap a row and type.
  await page.getByRole('button', { name: 'Outline', exact: true }).tap()
  const rows = page.locator('.outline-input')
  await expect(rows.first()).toBeVisible()
  const count = await rows.count()
  await rows.last().tap()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Touch branch')
  await expect(rows).toHaveCount(count + 1)
  await expect(page.locator('.react-flow__node', { hasText: 'Touch branch' })).toHaveCount(1)
})
