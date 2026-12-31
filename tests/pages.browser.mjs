// Optional end-to-end coverage. With Playwright and Chromium available, run
// node scripts/pages.mjs and then node --test tests/pages.browser.mjs.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = new URL('../public/', import.meta.url)
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.mp4': 'video/mp4',
}

test('GitHub Pages project path, simulated handoffs and playable results', async (t) => {
  const errors = []
  const server = createServer(async (req, res) => {
    const file =
      req.url === '/fledgent/'
        ? 'index.html'
        : req.url.match(/^\/fledgent\/((?:media\/)?[\w-]+\.[a-z0-9]+)$/)?.[1]
    if (req.url === '/favicon.ico') {
      res.writeHead(204).end()
      return
    }
    if (file && types[extname(file)]) {
      try {
        const data = await readFile(new URL(file, root))
        res
          .writeHead(200, { 'Content-Type': types[extname(file)], 'Content-Length': data.length })
          .end(data)
        return
      } catch {}
    }
    errors.push(req.url)
    res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4500)
  page.on('pageerror', (err) => errors.push(err.message))
  const url = 'http://127.0.0.1:' + server.address().port + '/fledgent/'
  const el = (s) => page.locator(s).first()
  const click = (s) => el(s).click()
  const content = (s) => el(s).textContent()
  const build = async () => {
    await click('#skip')
    await click('#show')
  }
  await page.goto(url)
  assert.equal(await el('#world').getAttribute('data-bits'), '216')
  assert.equal(await page.locator('#world input,dialog input').count(), 0)
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(
      () =>
        document.querySelector('#actors').width === innerWidth &&
        document.querySelector('.agent').getBoundingClientRect().right < innerWidth,
    )
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    const buttons = await page
      .locator('.agent')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
    assert.ok(buttons[0].left >= -1 && buttons[2].right <= width + 1, JSON.stringify(buttons))
    assert.ok(
      buttons[0].right < buttons[1].left && buttons[1].right < buttons[2].left,
      JSON.stringify(buttons),
    )
  }
  const view = () => el('#world').getAttribute('data-yaw')
  const initial = await view()
  await page.mouse.move(665, 387)
  await page.mouse.down()
  await page.mouse.move(787, 393, { steps: 5 })
  await page.mouse.up()
  assert.notEqual(await view(), initial)
  await click('#in')
  assert.equal(await el('#world').getAttribute('data-zoom'), '1.20')
  await click('#reset')
  assert.equal(await view(), initial)
  await click('#roster')
  assert.equal(await page.locator('#members button').count(), 216)
  await click('#members button:nth-child(65)')
  assert.ok((await content('#bio')).length > 0)
  await click('#find')
  assert.equal(await el('#world').getAttribute('data-zoom'), '1.45')
  await click('#reset')
  await el('.agent:nth-child(3)').press('Enter')
  assert.match(await content('#role'), /OpenCode/)
  await click('#assign')
  assert.match(await content('#step'), /OpenCode/)
  await click('#cancel')
  await click('#intro [data-add]')
  assert.equal(await content('#project-title'), 'Harbor Bakery')
  assert.match(await content('#step'), /Claude Code/)
  await click('#rule')
  assert.match(await content('#rule'), /Saturdays/)
  await click('#motion')
  const paused = await content('.meter span')
  await page.waitForTimeout(180)
  assert.equal(await content('.meter span'), paused)
  await click('#motion')
  await click('#next')
  assert.equal(await content('#place'), 'Ember Hills')
  await click('#intro [data-add]')
  await build()
  await click('.arcade button')
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('.score span:last-child').textContent !== '20s')
  await click('#back')
  await click('#next')
  await click('#intro [data-add]')
  await click('#rule')
  await build()
  assert.match(await content('.keys'), /E♭4/)
  await click('.transport button')
  await el('.beat').waitFor()
  await click('.transport button')
  await click('.transport button:nth-child(2)')
  assert.equal(await page.locator('.keys [aria-pressed=true]').count(), 0)
  await click('.keys button')
  assert.equal(await page.locator('.keys [aria-pressed=true]').count(), 1)
  await click('#back')
  await click('#next')
  assert.equal(await content('#project-title'), 'Harbor Bakery')
  await el('#show').waitFor({ timeout: 18000 })
  await click('#show')
  assert.equal(await page.locator('.loaves button').count(), 2)
  await click('.dates button:last-child')
  assert.equal(await page.locator('.loaves button').count(), 3)
  await click('.loaves button:last-child')
  assert.match(await content('.bakery p'), /1 loaf/)
  await click('#remember')
  await click('#result [data-pick]')
  await click('#samples button')
  assert.match(await content('#rule'), /Saturdays/)
  await click('#roster')
  await click('#members button:nth-child(115)')
  const assistant = await content('#bitname')
  await click('#assign')
  assert.ok((await content('#step')).includes(assistant))
  await click('#cancel')
  assert.equal(await content('#project-title'), 'Harbor Bakery')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('#menu-btn')
  await click('nav a')
  for (const tab of await page.locator('#chapters button').all()) {
    await tab.click()
    await page.waitForFunction(() => document.querySelector('#feature').naturalWidth === 1000)
  }
  await click('.screen [data-film]')
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('video').paused)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await el('#still').waitFor()
  assert.deepEqual(errors, [])
})
