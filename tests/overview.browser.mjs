// Build the UI first. Like project-tabs.browser.mjs, this uses the standalone sample and Playwright.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

async function open(t, locale = 'en-US', hash = '') {
  const browser = await chromium.launch()
  const page = await browser.newPage({ locale, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(7500)
  await page.goto(preview + hash)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-home[aria-selected=true]').waitFor()
  await page.locator('.summaryProject').waitFor()
  if (await page.locator('.toast .iconBtn').isVisible())
    await page.locator('.toast .iconBtn').click()
  return page
}

test('Overview switches between Summary and Map, keeping the map controls and expanded nodes', async (t) => {
  const page = await open(t)
  const tab = (id) => page.locator('#agentTab-' + id)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const checkMap = async () => {
    await page.locator('.wholeBoard .whHub').waitFor()
    assert.equal(await tab('home').getAttribute('aria-selected'), 'true')
    assert.equal(await button('Map').getAttribute('aria-pressed'), 'true')
    await page
      .locator('.wholeBoard .wires path[data-wire][d]')
      .first()
      .waitFor({ state: 'attached' })
    assert.equal(await page.locator('.projectSummary').count(), 0)
  }
  assert.equal(await page.getByRole('tab', { name: 'Map', exact: true }).count(), 0)
  assert.equal(await button('Summary').getAttribute('aria-pressed'), 'true')
  await button('Map').click()
  await checkMap()
  const zoom = page.locator('.mapPercent')
  const start = await zoom.textContent()
  const hub = page.locator('.wholeBoard .whHub')
  const initial = await hub.boundingBox()
  await button('Zoom in').click()
  await page.waitForFunction((n) => document.querySelector('.mapPercent').textContent !== n, start)
  const enlarged = await zoom.textContent()
  const ratio = parseInt(enlarged) / parseInt(start)
  await page.waitForFunction(
    (width) =>
      Math.abs(document.querySelector('.wholeBoard .whHub').getBoundingClientRect().width - width) <
      2,
    initial.width * ratio,
  )
  await button('Summary').click()
  await page.locator('.summaryProject').waitFor()
  await button('Map').click()
  await checkMap()
  assert.equal(await zoom.textContent(), enlarged)
  assert.ok(Math.abs((await hub.boundingBox()).width - initial.width * ratio) < 2)
  await zoom.click()
  await page.waitForFunction((n) => document.querySelector('.mapPercent').textContent === n, start)
  const docs = page.locator('[data-move=documents] .whTurn').first()
  await button('Details').click()
  assert.equal(await docs.getAttribute('aria-expanded'), 'true')
  await button('Compact').click()
  assert.equal(await docs.getAttribute('aria-expanded'), 'false')
  await docs.click()
  await tab('running').click()
  await page.locator('.wholeBoard').waitFor({ state: 'detached' })
  await tab('home').click()
  await checkMap()
  assert.equal(await docs.getAttribute('aria-expanded'), 'true')
  await button('Summary').click()
  await page.locator('.summaryAttention button').filter({ hasText: 'skills to review' }).click()
  await page.locator('.whSkill[data-open]').first().waitFor()
  await checkMap()
  assert.equal(await docs.getAttribute('aria-expanded'), 'true')
})

test('each project remembers its Overview view after switching projects and reloading', async (t) => {
  const page = await open(t)
  const projects = page.locator('.sideAgents .sideItem')
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await page.locator('.wholeBoard').waitFor()
  await projects.nth(1).click()
  await page.locator('.summaryProject').getByText('payments-api', { exact: true }).waitFor()
  await projects.first().click()
  await page.locator('.wholeBoard').waitFor()
  await page.reload()
  await projects.first().click()
  await page.locator('.wholeBoard').waitFor()
  await page.getByRole('button', { name: 'Summary', exact: true }).click()
  await page.locator('.summaryProject').waitFor()
  await page.locator('#agentTab-running').click()
  await page.locator('.summaryProject').waitFor({ state: 'detached' })
  await page.locator('#agentTab-home').click()
  await page.locator('.summaryProject').waitFor()
})

test('summary links open the requested result and task, and switching projects replaces their data', async (t) => {
  const page = await open(t)
  const summary = page.locator('#agentTab-home')
  const result = page.locator('.summaryRow:has(.whThumb)').nth(1)
  await result.waitFor()
  const path = await result.getAttribute('title')
  await result.click()
  assert.equal(await page.locator('.pvList [aria-current=true]').getAttribute('title'), path)
  await summary.click()
  const title = 'Confirm the work survives switching tabs'
  await page.getByRole('button', { name: 'New task' }).click()
  await page.getByLabel('Task title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Create task' }).click()
  await page.locator('.ftPanel').waitFor()
  await summary.click()
  await page.locator('.summaryRow').filter({ hasText: title }).click()
  await page.locator('.ftPanel').waitFor()
  await summary.click()
  await page.locator('.sideAgents .sideItem').nth(1).click()
  await page.locator('.summaryProject').getByText('payments-api', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'New task' }).waitFor()
  assert.equal(await page.getByText(title).count(), 0)
})

test('narrow Vietnamese summary keeps the project and map controls in reach', async (t) => {
  const page = await open(t, 'vi-VN')
  for (const width of [1024, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    const fits = await page
      .locator('.summaryPage')
      .evaluate((el) => el.scrollWidth <= el.clientWidth)
    assert.ok(fits, String(width))
    const map = page.getByRole('button', { name: 'Sơ đồ', exact: true })
    const box = await map.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= width)
  }
  await page.getByRole('button', { name: 'Sơ đồ', exact: true }).click()
  await page.locator('.wholeBoard .whHub').waitFor()
  assert.ok(await page.locator('.barRest').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.getByRole('button', { name: 'Tóm tắt', exact: true }).click()
  await page.locator('.summaryProject').waitFor()
})

test('Client health agrees across Summary, the existing map rows and Running nodes', async (t) => {
  const page = await open(t)
  const section = page.locator('.clientHealth')
  const add = section.getByRole('button', { name: 'Add a client' })
  await section.getByText('$16.80 left').waitFor()
  assert.match(await section.locator('[data-client=codex]').innerText(), /29\.0% left/)
  await add.click()
  const available = page.getByRole('menuitem', { name: /OpenCode/ })
  await available.waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#agentTab-running').click()
  const nodes = page.locator('.rnBoard .rnClient')
  const project = page.locator('.rnPlace')
  await nodes.getByText('$16.80 left').waitFor()
  assert.equal(await section.count(), 0)
  const wire = (c) =>
    page
      .locator('.rnBoard path[data-wire="folder-client:' + c + '"][d]')
      .first()
      .waitFor({ state: 'attached' })
  await wire('codex')
  const toggle = project.locator('.rnClientTools > button').first()
  await toggle.click()
  assert.equal(await nodes.count(), 0)
  await project.getByRole('button', { name: 'Add a client' }).click()
  await available.click()
  await page.locator('.rnClient[data-client=opencode]').getByText('Credit unavailable').waitFor()
  await wire('opencode')
  await page.locator('#agentTab-home').click()
  await page.locator('.summaryPage .clientHealth [data-client=opencode]').waitFor()
  await section.locator('[data-client=claude] .clientIdentity button').click()
  const clients = page.locator('[data-move=clients]')
  await clients.locator('[data-port=dest-claude] .whFacts').waitFor()
  assert.equal(await clients.count(), 1)
  assert.equal(await page.locator('.clientHealth').count(), 0)
  for (const mode of ['Compact', 'Details']) {
    await page.getByRole('button', { name: mode, exact: true }).click()
    await clients.locator('[data-port=dest-claude]').getByText('$16.80 left').waitFor()
    await clients.locator('[data-port=dest-opencode]').getByText('Credit unavailable').waitFor()
    await clients.locator('[data-port=dest-codex] .clientWork').waitFor()
    assert.match(await clients.locator('[data-port=dest-codex]').innerText(), /29\.0% left/)
  }
  await clients.getByText('29.0% left').click()
  await page.locator('.limits').waitFor()
})

test('add a missing client to this project using the sample installer', async (t) => {
  const page = await open(t, 'en-US', '#only=codex')
  await page.getByRole('button', { name: 'Add a client' }).click()
  await page.getByRole('menuitem', { name: 'Install OpenCode' }).click()
  const setup = page.getByRole('dialog', { name: 'Install OpenCode' })
  await setup.getByRole('button', { name: 'Set up OpenCode' }).click()
  await setup.getByRole('button', { name: 'Sign in later' }).click()
  await page.locator('.clientHealth [data-client=opencode]').getByText('Installed').waitFor()
  await page.getByRole('button', { name: 'Add a client' }).click()
  await page.getByRole('menuitem', { name: 'Install Claude Code' }).waitFor()
  assert.equal(await page.getByRole('menuitem', { name: /OpenCode/ }).count(), 0)
})
