// Run after a build with Playwright and Chromium available.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { home } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')

test('gallery and individual results share mouse and keyboard zoom', async (t) => {
  const w = await home(t)
  const id = w.init('shop')
  for (const name of ['one', 'two'])
    w.put(
      'shop/art/' + name + '.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"/>',
    )
  w.start()
  const open = (path) => w.ask({ op: 'previewOpen', id, path, locale: 'en' })
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
    await page.goto(await open('art'))
    const tiles = page.locator('.many button')
    assert.equal(await tiles.count(), 2)
    await tiles.first().click()
    const room = page.locator('.picture-room')
    await page.waitForFunction(() => document.querySelector('output').textContent === '40%')
    await page.keyboard.press('1')
    assert.equal(await page.locator('output').textContent(), '100%')
    await page.keyboard.press('Control+=')
    assert.equal(await page.locator('output').textContent(), '150%')
    await room.hover()
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -100)
    await page.keyboard.up('Control')
    await page.waitForFunction(() => parseInt(document.querySelector('output').textContent) > 150)
    const scroll = () => room.evaluate((el) => el.scrollLeft)
    const before = await scroll()
    await page.mouse.move(300, 200)
    await page.mouse.down()
    await page.mouse.move(230, 200, { steps: 4 })
    await page.mouse.up()
    assert.ok((await scroll()) > before)
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.locator('.picture-name').textContent(), 'two.svg')
    await page.keyboard.press('Escape')
    assert.equal(await tiles.nth(1).evaluate((el) => el === document.activeElement), true)
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Previous' }).click()
    assert.equal(await page.locator('.picture-name').textContent(), 'one.svg')
    await page.goto(await open('art/one.svg'))
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.keyboard.press('Control+0')
    assert.equal(await page.locator('#fit').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('#back').isVisible(), false)
  } finally {
    await browser.close()
  }
})
