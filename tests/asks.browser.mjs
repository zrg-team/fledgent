// What a session asks, on the map of the sample. Run after building the UI.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

let browser
before(async () => {
  browser = await chromium.launch()
})
after(async () => browser?.close())

async function open(t, options = {}) {
  const errors = []
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1366, height: 820 },
    ...options,
  })
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))
  await page.goto(preview)
  page.setDefaultTimeout(7500)
  const side = page.locator('.sideAgents .sideItem').first()
  if (await side.isVisible()) await side.click()
  await page.locator('#agentTab-running').click()
  const pop = page.locator('.rnAskPop')
  // In a small window the session is further down, and only the user moves the map.
  if (page.viewportSize().width < 500) {
    assert.equal(await pop.count(), 0)
    await page.locator('.rnAsk').first().click()
  }
  await pop.waitFor()
  return { page, pop, card: page.locator('.rnCard', { has: page.locator('.rnAsked') }).first() }
}
const within = (outer, inner) =>
  inner.x >= outer.x - 1 &&
  inner.y >= outer.y - 1 &&
  inner.x + inner.width <= outer.x + outer.width + 1 &&
  inner.y + inner.height <= outer.y + outer.height + 1

test('A question opens at its session, and an answer leads to what comes next', async (t) => {
  const { page, pop, card } = await open(t)
  const answer = pop.locator('button.primary')
  assert.ok(within(await page.locator('.mapRoom').boundingBox(), await pop.boundingBox()))
  assert.equal(await pop.locator('fieldset').count(), 2)
  // It opened by itself, so it does not take the keyboard.
  assert.equal(await pop.evaluate((el) => el.contains(document.activeElement)), false)
  assert.equal(await answer.isDisabled(), true)

  const [one, many] = [pop.locator('fieldset').nth(0), pop.locator('fieldset').nth(1)]
  await one.locator('input[type=radio]').first().check()
  assert.equal(await answer.isDisabled(), true)
  // Own words take the place of the option there. In a list for several they come on top.
  await one.locator('textarea').fill('Something of my own')
  assert.equal(await one.locator('.askPick:not(.askOwn) input:checked').count(), 0)
  await many.locator('input[type=checkbox]').first().check()
  await many.locator('textarea').fill('And this')
  assert.equal(await many.locator('input:checked').count(), 2)
  assert.equal(await answer.isDisabled(), false)
  await answer.click()

  // Then the client wants a permission, and shows the whole command.
  await pop.locator('.askText').waitFor()
  assert.equal(await pop.locator('fieldset').count(), 1)
  assert.equal(await answer.isDisabled(), true)
  await pop.locator('input[type=radio]').first().check()
  await answer.click()
  await pop.waitFor({ state: 'detached' })
  await card.waitFor({ state: 'detached' })
})

test('The session terminal opens beside the map with the same answer below it', async (t) => {
  const { page, pop } = await open(t)
  await pop.locator('fieldset').nth(0).locator('textarea').fill('Half an answer')
  await pop.locator('footer .link').click()
  const panel = page.locator('.rnAskPart')
  await panel.waitFor()
  await page.locator('.rnPane button[aria-pressed=true]', { hasText: 'Session' }).waitFor()
  await page.locator('.rnPane .terminalBox[data-ready=true]').waitFor()
  // One question is never open at two places.
  await pop.waitFor({ state: 'detached' })
  assert.equal(await panel.locator('textarea').first().inputValue(), 'Half an answer')
  await panel.locator('fieldset').nth(1).locator('input[type=checkbox]').first().check()
  await panel.locator('button.primary').click()
  await panel.locator('.askText').waitFor()
})

test('Escape puts a question away, and its session brings it back as it was', async (t) => {
  const { page, pop, card } = await open(t)
  await pop.locator('fieldset').nth(0).locator('textarea').fill('Not yet')
  await page.keyboard.press('Escape')
  await pop.waitFor({ state: 'detached' })
  const line = card.locator('.rnAsked')
  assert.equal(await line.evaluate((el) => el === document.activeElement), true)
  await page.keyboard.press('Enter')
  await pop.waitFor()
  assert.equal(await pop.locator('textarea').first().inputValue(), 'Not yet')

  // It also goes when the focus is somewhere else, and only it. The panel stays until the next one.
  const lead = page.locator('.rnCard').first()
  await lead.click({ position: { x: 90, y: 20 } })
  const panel = page.locator('button[aria-pressed=true]', { hasText: 'Details' })
  await panel.waitFor()
  await pop.waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await pop.waitFor({ state: 'detached' })
  await panel.waitFor({ state: 'detached' })
  assert.equal(await page.locator('#agentTab-running[aria-selected=true]').count(), 1)
})

test('The question stays at its session while the map moves', async (t) => {
  const { page, pop, card } = await open(t)
  const gap = async () => {
    const [a, b] = [await card.boundingBox(), await pop.boundingBox()]
    return { x: b.x - a.x, y: b.y - a.y }
  }
  const before = await gap()
  const room = await page.locator('.mapRoom').boundingBox()
  await page.mouse.move(room.x + 12, room.y + room.height - 90)
  await page.mouse.wheel(0, -40)
  await page.waitForTimeout(700)
  const now = await gap()
  assert.ok(
    Math.abs(now.x - before.x) < 3 && Math.abs(now.y - before.y) < 3,
    JSON.stringify({ before, now }),
  )
})

test('In a small Vietnamese window the question fits, and nothing of it is cut', async (t) => {
  const { page, pop } = await open(t, {
    locale: 'vi-VN',
    viewport: { width: 400, height: 640 },
    reducedMotion: 'reduce',
  })
  const box = await pop.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 400, JSON.stringify(box))
  assert.ok(box.y >= 0 && box.y + box.height <= 640, JSON.stringify(box))
  assert.equal(await pop.locator('.askBody').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await pop.locator('button.primary').scrollIntoViewIfNeeded()
  assert.equal(await pop.locator('button.primary').textContent(), 'Trả lời')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
})

test('Sessions shares the draft with Running and sends answers from the selected terminal', async (t) => {
  const { page, pop } = await open(t, { viewport: { width: 1600, height: 860 } })
  await pop.locator('textarea').first().fill('Only new projects')
  await page.locator('#agentTab-agentTerminals').click()
  const ask = page.locator('.tmAsk')
  const terminal = page.locator('.tmPane .terminalBox')
  await terminal.locator('.xterm-helper-textarea:focus').waitFor({ state: 'attached' })
  assert.equal(await ask.locator('textarea').first().inputValue(), 'Only new projects')
  const term = await terminal.boundingBox()
  assert.ok((await ask.boundingBox()).x >= term.x + term.width - 1)
  const toggle = ask.locator('.tmAskToggle')
  await toggle.click()
  assert.equal(await ask.locator('form').count(), 0)
  assert.ok((await terminal.boundingBox()).width > term.width)
  await toggle.click()
  assert.equal(await ask.locator('textarea').first().inputValue(), 'Only new projects')
  const send = ask.locator('button.primary')
  assert.equal(await send.isDisabled(), true)
  await ask.getByRole('checkbox', { name: 'Owner' }).check()
  await ask.getByRole('radio', { name: /Yes, as active/ }).check()
  await send.click()
  await ask.waitFor({ state: 'detached' })
  await ask.locator('.askText').waitFor({ timeout: 12000 })
  assert.equal(await ask.locator('input:checked').count(), 0)
  assert.equal(await send.isDisabled(), true)
  await ask.getByRole('radio').last().check()
  await ask.locator('textarea').fill('Please wait')
  await send.click()
  await ask.waitFor({ state: 'detached' })
})

test('Global Sessions shows the first question below the terminal in a small window', async (t) => {
  const { page } = await open(t)
  await page.locator('.sideItem').filter({ hasText: 'Sessions' }).first().click()
  await page.getByRole('button', { name: 'Side by side', exact: true }).click()
  const row = page.locator('.tmGrid .tmAskToggle')
  assert.match(await row.innerText(), /May existing projects start as active/)
  await row.click()
  await page.locator('.tmSplit .tmAsk').waitFor()
  await page.setViewportSize({ width: 420, height: 680 })
  const ask = page.locator('.tmAsk')
  await page.locator('.tmPane .terminalBox[data-ready="true"]').waitFor()
  const term = await page.locator('.tmPane .terminalBox').boundingBox()
  assert.ok(term.height > 0 && (await ask.boundingBox()).y >= term.y + term.height - 1)
  assert.equal(await ask.locator('.askBody').evaluate((el) => el.scrollTop), 0)
  assert.equal(await ask.locator('fieldset').count(), 2)
  assert.ok(within(await ask.boundingBox(), await ask.locator('button.primary').boundingBox()))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
})
