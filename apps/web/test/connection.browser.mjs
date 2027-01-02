import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { server } from '../serve.mjs'

test(
  'First visit offers a downloadable relay, validates the pasted link and remembers consent',
  { timeout: 45000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 380, height: 720 } })
    const sockets = []
    page.on('websocket', (socket) => sockets.push(socket.url()))
    await page.goto(origin)
    const dialog = page.getByRole('dialog')
    await dialog.locator('summary').click()
    assert.equal(await dialog.locator('code').textContent(), 'node fledgent-relay.cjs ' + origin)
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.deepEqual(sockets, [])
    const link = dialog.getByLabel('Relay link')
    const connect = dialog.getByRole('button', { name: 'Connect and reload' })
    await link.fill('ws://remote.invalid/wisp/')
    await connect.click()
    await dialog.getByRole('alert').waitFor()
    assert.deepEqual(sockets, [])
    const download = page.waitForEvent('download')
    await dialog.getByText('Download the relay').click()
    const file = await download
    assert.equal(file.suggestedFilename(), 'fledgent-relay.cjs')
    const relay = spawn(process.execPath, [await file.path(), origin], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(() => relay.kill())
    let output = '',
      address
    for await (const chunk of relay.stdout) {
      output += chunk
      address = output.match(/ws:\/\/127\.0\.0\.1:\d+\/wisp\//)?.[0]
      if (address) break
    }
    assert.ok(address)
    await link.fill(address)
    await connect.click()
    await dialog.waitFor({ state: 'detached' })
    assert.deepEqual(sockets, [address])
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem('fledgent-web-v1.opencode'))),
      { relay: address },
    )
  },
)

test(
  'Public relay checks are opt-in, report failures independently and never switch providers',
  { timeout: 45000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 375, height: 690 } })
    page.setDefaultTimeout(12000)
    const checked = []
    let online = false
    const target = 'wss://anura.pro/'
    const saved = () => page.evaluate(() => localStorage.getItem('fledgent-web-v1.opencode'))
    // Every WebSocket is intercepted. No CI checks go to community operators.
    await page.routeWebSocket(/.*/, (socket) => {
      checked.push(socket.url())
      if (socket.url() === target && !online) {
        socket.send(Buffer.from([3, 1, 0, 0, 0, 128, 0, 0, 0]))
      } else {
        socket.send(Buffer.from([3, 0, 0, 0, 0, 128, 0, 0, 0]))
      }
    })
    await page.goto('http://127.0.0.1:' + site.address().port + '/')
    const dialog = page.getByRole('dialog')
    const rows = dialog.locator('.webRelays li')
    await rows.first().waitFor()
    const count = await rows.count()
    assert.ok(count >= 5)
    assert.deepEqual(checked, [])
    const check = dialog.getByRole('button', { name: 'Check Anura', exact: true })
    const choose = dialog.getByRole('button', { name: 'Use Anura', exact: true })
    await dialog.getByRole('button', { name: 'Check all' }).click()
    await dialog
      .locator('.webCheck[data-state=up]')
      .nth(count - 2)
      .waitFor()
    await check.getByText('Unreachable').waitFor()
    assert.equal(new Set(checked).size, count)
    assert.equal(await saved(), null)
    await choose.click()
    await dialog.getByRole('alert').waitFor()
    assert.equal(await saved(), null)
    online = true
    await check.click()
    await check.getByText(/Online · \d+ ms/).waitFor()
    assert.equal(await saved(), null)
    assert.equal(checked.length, count + 2)
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await choose.click()
    await dialog.waitFor({ state: 'detached' })
    assert.deepEqual(JSON.parse(await saved()), { relay: target })
    assert.equal(checked.at(-1), target)
    assert.equal(checked.length, count + 3)
  },
)
