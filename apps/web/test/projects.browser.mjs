import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { attachRelay } from '../relay.mjs'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'

for (const driver of ['opfs', 'idb']) {
  test(
    'Real Linux guest, import, edit, reopen and download on ' + driver,
    { timeout: 240000 },
    async (t) => {
      const site = attachRelay(server()).listen(0, '127.0.0.1')
      t.after(() => site.close())
      await once(site, 'listening')
      const folder = mkdtempSync(resolve('trial/web/shop-'))
      t.after(() => rmSync(folder, { recursive: true, force: true }))
      mkdirSync(folder + '/src')
      writeFileSync(folder + '/src/item.txt', 'price')
      writeFileSync(
        folder + '/index.html',
        '<html><head><link rel="stylesheet" href="style.css"></head><body class="shop"><h1>Test</h1><script src="app.js"></script></body></html>',
      )
      writeFileSync(folder + '/style.css', '.shop h1{color:rgb(42, 30, 20)}')
      writeFileSync(folder + '/app.js', 'document.querySelector("h1").textContent="Preview works"')
      writeFileSync(folder + '/.env', 'skip')
      mkdirSync(folder + '/.tasks')
      writeFileSync(folder + '/.tasks/t-001.md', 'Review prices')
      const browser = await chromium.launch({ executablePath: process.env.CHROME })
      t.after(() => browser.close())
      const context = await browser.newContext({
        locale: 'en-US',
        viewport: { width: 1320, height: 900 },
      })
      const page = await context.newPage()
      page.setDefaultTimeout(75000)
      const faults = []
      const packages = []
      page.on('request', (request) => {
        const { pathname } = new URL(request.url())
        if (pathname.endsWith('.tgz')) packages.push(pathname.split('/').at(-1))
        if (pathname === '/rpc' || pathname === '/lock') faults.push('Guest RPC escaped to the website')
      })
      page.on('pageerror', (e) => {
        faults.push(e.message)
        console.log(e.message)
      })
      if (driver === 'idb')
        await page.route('**/probe.js', (route) =>
          route.fulfill({ contentType: 'text/javascript', body: 'postMessage(false)' }),
        )
      const start = performance.now()
      const mark = (msg) => console.log(msg + ' ' + Math.round(performance.now() - start) + ' ms')
      try {
        if (driver === 'idb')
          await page.addInitScript(() => {
            if (window.top === window) localStorage.setItem('ra_theme', 'paper___same')
          })
        await page.goto('http://127.0.0.1:' + site.address().port + '/')
        const boot = page.locator('#webBoot')
        await page.locator('.webFirst').waitFor()
        const skip = async () => {
          await page.getByRole('button', { name: 'Set up OpenCode' }).click()
          await page.locator('.obGet .webOptions').waitFor()
          await page.getByRole('button', { name: 'Continue with files only' }).click()
        }
        await page.getByRole('button', { name: 'Continue with files only' }).click()
        await boot.locator('img').waitFor()
        assert.equal(
          await boot.evaluate((el) => document.documentElement.dataset.scheme),
          driver === 'idb' ? 'light' : 'dark',
        )
        assert.equal(await boot.locator('progress').getAttribute('aria-labelledby'), 'bootLabel')
        assert.ok(await boot.locator('img').evaluate((img) => img.naturalWidth > 0))
        await page.locator('.welcome .btn.primary').click()
        await skip()
        await page.locator('.ob[data-step=folder] .obActs button.primary').waitFor()
        const finish = async () => {
          await page.locator('.obTell button').click({ timeout: 35000 })
          await page
            .locator('.ob:is([data-step=basics],[data-step=look]) .obNext')
            .click({ timeout: 35000 })
          await page.locator('.ob[data-step=alone] .obNext').click({ timeout: 35000 })
          await page
            .locator('.ob[data-step=ready] .obFoot .obLarge:not(.primary)')
            .click({ timeout: 45000 })
          await page.locator('#agentTab-files').click({ timeout: 35000 })
        }
        mark('Project picker')
        const second = await page.context().newPage()
        await second.goto(page.url())
        await second.locator('#webBoot[data-error=diskLocked]').waitFor()
        await second.close()
        assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver')), driver)
        const choose = async () => {
          const picker = page.waitForEvent('filechooser')
          await page.locator('.obActs button.primary').click()
          await (await picker).setFiles(folder)
          await page.getByText('Skipped files', { exact: false }).waitFor()
          await page.locator('.webImport .primary').click()
        }
        // Hold one source read open to make Cancel deterministic on a fast disk.
        await page.evaluate(() => {
          const read = File.prototype.stream
          File.prototype.stream = function () {
            File.prototype.stream = read
            return new ReadableStream({
              start() {
                window.waiting = true
              },
            })
          }
        })
        await choose()
        await page.waitForFunction(() => window.waiting)
        await page.locator('.webImport [role=status] button').click()
        await page.locator('.webImport [role=status]').waitFor({ state: 'detached' })
        await choose()
        await finish()
        mark('Project ready')
        await page.locator('.fileTree [title="index.html"]').click()
        const frame = page.locator('.fileMain iframe')
        const heading = frame.contentFrame().getByText('Preview works')
        await heading.waitFor({ timeout: 20000 })
        assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts')
        assert.equal(await heading.evaluate((el) => getComputedStyle(el).color), 'rgb(42, 30, 20)')
        await page.locator('.fileTree [title="src"]').click()
        await page.locator('.fileTree [title="src/item.txt"]').click()
        const editor = page.locator('.fileMain .cm-content')
        await editor.click()
        mark('Editor open')
        await editor.press('Control+End')
        await page.keyboard.insertText(' updated')
        await page.locator('.fileDirty').waitFor()
        await editor.press('Control+s')
        await page.waitForFunction(() =>
          document.querySelector('.fileMain .cm-content')?.textContent.includes('updated'),
        )
        await page.locator('.fileDirty').waitFor({ state: 'detached' })
        const installed = packages.slice()
        assert.deepEqual(installed, ['engines.tgz', 'python.tgz', 'browser.tgz'])
        mark('Before reload')
        await page.reload()
        mark('Reload')
        await page.locator('.projectHead .iconBtn').first().click()
        mark('Menu')
        const event = page.waitForEvent('download')
        await page.getByRole('menuitem', { name: 'Download ZIP', exact: true }).click()
        const file = await (await event).path()
        const bytes = readFileSync(file)
        assert.ok(bytes.includes(Buffer.from('src/item.txt')))
        assert.ok(bytes.includes(Buffer.from('price updated')))
        assert.ok(!bytes.includes(Buffer.from('.env')))
        assert.ok(!bytes.includes(Buffer.from('.tasks/')))
        const withTasks = page.waitForEvent('download')
        await page.getByRole('menuitem', { name: 'Download ZIP with tasks' }).click()
        assert.ok(readFileSync(await (await withTasks).path()).includes(Buffer.from('.tasks/t-001.md')))
        await page.keyboard.press('Escape')
        await page.locator('.projectAdd').click()
        await skip()
        await choose()
        await finish()
        await page.reload()
        await page.locator('.projectHead .iconBtn').nth(1).waitFor()
        const roots = await page.locator('.projectHead small').allTextContents()
        assert.equal(roots.length, 2)
        assert.equal(new Set(roots).size, 2)
        assert.equal(readFileSync(folder + '/src/item.txt', 'utf8'), 'price')
        assert.deepEqual(packages, installed, 'warm boots must reuse guest tools')
        assert.deepEqual(faults, [])
        mark('Export verified')
        await page.locator('.projectAdd').click()
        await skip()
        await page.locator('.obActs button:last-child').click()
        await page.locator('.obBig').fill('fresh')
        await page.locator('.obCalled .primary').click()
        await finish()
        await page.locator('.sidePanel').getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.locator('.webSettings')
        await settings.getByText(driver === 'opfs' ? /OPFS/ : /IndexedDB/).waitFor({ timeout: 9000 })
        await settings.getByRole('button', { name: 'Browser Fetch' }).click()
        assert.ok(await settings.getByText('Connect OpenCode').isDisabled())
        page.once('dialog', (dialog) => dialog.accept())
        await settings.getByRole('button', { name: 'Clean up', exact: true }).click()
        await settings.locator('[role=status]').waitFor({ timeout: 9000 })
        await settings.getByLabel('Provider base URL').fill('http://remote.invalid/v1')
        await settings.getByLabel('Model ID').fill('tiny')
        await settings.getByText('Connect OpenCode').click()
        await settings.locator('[role=alert]').waitFor({ timeout: 5000 })
        assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.opencode')), 'off')
        // The account path must never require or store a model URL.
        const account = driver === 'idb'
        if (account) {
          await settings.getByRole('button', { name: 'OpenCode account' }).click()
          assert.equal(await settings.getByLabel('Provider base URL').count(), 0)
          await settings.locator('.webOptions summary').click()
          await settings
            .getByLabel('Relay link')
            .fill('ws://127.0.0.1:' + site.address().port + '/wisp/')
        } else {
          await settings.getByLabel('Provider base URL').fill('https://provider.test/v1')
        }
        // A missing client archive must not lock the user out of a saved project.
        await page.route('**/opencode.tgz', (route) => route.fulfill({ status: 503 }))
        page.once('dialog', (dialog) => dialog.accept())
        await settings.getByText(account ? 'Connect and reload' : 'Connect OpenCode').click()
        await page.locator('#webBoot[data-error=client]').waitFor()
        assert.deepEqual(
          await page.evaluate(() => JSON.parse(localStorage.getItem('fledgent-web-v1.opencode'))),
          account
            ? { relay: 'ws://127.0.0.1:' + site.address().port + '/wisp/' }
            : { base: 'https://provider.test/v1', model: 'tiny' },
        )
        await page.getByRole('button', { name: 'Open without OpenCode' }).click()
        await page.locator('.projectHead').nth(2).waitFor()
        assert.equal(packages.filter((path) => path === 'opencode.tgz').length, 1)
        assert.deepEqual(faults, [])
      } catch (error) {
        console.log((await page.locator('body').innerText()).slice(0, 1100))
        throw error
      }
    },
  )
}

test('Missing disks retain the selected driver and offer retry', async (t) => {
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US' })
  await page.addInitScript(() => {
    localStorage.setItem('fledgent-web-v1.opencode', 'off')
    if (!sessionStorage.hasRun) localStorage.setItem('fledgent-web-v1.driver', 'idb')
    sessionStorage.hasRun = 'yes'
  })
  await page.goto('http://127.0.0.1:' + site.address().port + '/')
  const missing = page.locator('#webBoot[data-error=diskMissing]')
  await missing.waitFor()
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.waitForLoadState('load')
  await missing.waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver')), 'idb')
})

test('The sample opens without booting Linux or touching the project disk', async (t) => {
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US' })
  const guest = []
  page.on('request', (request) => {
    if (/\.(tgz|erofs|wasm)$/.test(request.url())) guest.push(request.url())
  })
  await page.goto('http://127.0.0.1:' + site.address().port + '/?sample')
  await page.locator('.sidePanel').waitFor()
  assert.equal(await page.locator('#webBoot').isVisible(), false)
  assert.deepEqual(guest, [])
  assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver')), null)
})
