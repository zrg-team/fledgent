// Optional browser test. Build the UI first and make Playwright's Chromium available.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const app = new URL('../dist/preview.html', import.meta.url).href

test('gallery previews are windowed, pause in place and play only on deliberate hover', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1480, height: 940 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(6000)
  await page.goto(app)
  await page.getByText('Apps', { exact: true }).first().click()
  const card = (id) => page.locator('[data-app="' + id + '"]')
  const active = page.locator('.appCard > .cover[data-playing="true"]')
  const mounted = page.locator('.appCard > .cover:not(:empty)')
  const first = card('sprite-stack')
  await first.locator('canvas').waitFor()
  const scroll = page.locator('main:has(.appParts)')
  const height = await scroll.evaluate((el) => el.scrollHeight)
  const total = await page.locator('.appCard').count()
  assert.ok((await mounted.count()) < total / 2)
  assert.equal(await active.count(), 0)
  await first.focus()
  assert.equal(await active.count(), 0)
  // A hover changes only playback. A fresh scene would flash and lose its playhead.
  for (const [id, selector] of [
    ['sprite-stack', 'canvas'],
    ['browser-game', 'svg.scene'],
  ]) {
    const item = card(id)
    const node = await item.locator(selector).elementHandle()
    await item.hover()
    await active.waitFor()
    assert.equal(await active.getAttribute('data-scene'), id)
    assert.equal(await node.evaluate((el) => el.isConnected), true)
    await page.mouse.move(10, 10)
    await active.waitFor({ state: 'detached' })
    assert.equal(
      await node.evaluate((el) => el.isConnected && getComputedStyle(el).opacity === '1'),
      true,
    )
    const snapshot = () =>
      node.evaluate((el) =>
        el instanceof HTMLCanvasElement
          ? el.toDataURL()
          : el.getAnimations({ subtree: true }).map((a) => a.currentTime),
      )
    await page.waitForTimeout(80)
    const paused = await snapshot()
    await page.waitForTimeout(120)
    assert.deepEqual(await snapshot(), paused)
    await item.hover()
    await active.waitFor()
    await page.waitForTimeout(120)
    assert.notDeepEqual(await snapshot(), paused)
  }
  // The pointer stays above the card while its contents scroll a few pixels.
  await scroll.evaluate((el) => el.scrollBy(0, 20))
  await active.waitFor({ state: 'detached' })
  await scroll.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await card('shop-launch').locator('.setupCover').waitFor()
  await first.locator('canvas').waitFor({ state: 'detached' })
  assert.ok((await mounted.count()) < total / 2)
  assert.equal(await scroll.evaluate((el) => el.scrollHeight), height)
  assert.equal(await active.count(), 0)
  await card('shop-launch').hover()
  await active.waitFor()
  assert.equal(await page.locator('.setupCover > [data-playing=true]').count(), 1)
  await page.mouse.move(10, 10)
  await scroll.evaluate((el) => el.scrollTo(0, 0))
  await first.locator('canvas').waitFor()
  const toggle = page.getByRole('button', { name: 'Play previews on hover' })
  await toggle.click()
  await first.hover()
  await page.waitForTimeout(180)
  assert.equal(await active.count(), 0)
  assert.deepEqual(errors, [])
})
