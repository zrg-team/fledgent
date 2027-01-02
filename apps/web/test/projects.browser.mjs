import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'

for (const driver of ['opfs', 'idb']) {
  test(
    'Real Linux guest, import, edit, reopen and download on ' + driver,
    { timeout: 240000 },
    async (t) => {
      const site = server().listen(0, '127.0.0.1')
      t.after(() => site.close())
      await once(site, 'listening')
      const folder = mkdtempSync(resolve('trial/web/shop-'))
      t.after(() => rmSync(folder, { recursive: true, force: true }))
      mkdirSync(folder + '/src')
      writeFileSync(folder + '/src/item.txt', 'price')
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
        if (pathname.endsWith('.tgz')) packages.push(pathname)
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
        await page.goto('http://127.0.0.1:' + site.address().port + '/')
        await page.locator('.projectAdd').click()
        mark('Project picker')
        const second = await page.context().newPage()
        await second.goto(page.url())
        await second.locator('#webBoot[data-error=diskLocked]').waitFor()
        await second.close()
        assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver')), driver)
        const choose = async () => {
          await page.locator('.webImport input').setInputFiles(folder)
          await page.getByText('Skipped files', { exact: false }).waitFor()
          await page.getByRole('button', { name: 'Open project', exact: true }).click()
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
        await page.getByRole('button', { name: 'Cancel', exact: true }).click()
        await page.locator('.webImport .primary').waitFor()
        await choose()
        await page.locator('#agentTab-files').waitFor()
        mark('Project ready')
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
        assert.ok(installed.includes('/engines.tgz') && installed.includes('/python.tgz'))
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
        await choose()
        await page.locator('.fileTree [title="src"]').waitFor()
        await page.reload()
        await page.locator('.projectHead .iconBtn').nth(1).waitFor()
        const roots = await page.locator('.projectHead small').allTextContents()
        assert.equal(roots.length, 2)
        assert.equal(new Set(roots).size, 2)
        assert.equal(readFileSync(folder + '/src/item.txt', 'utf8'), 'price')
        assert.deepEqual(packages, installed, 'warm boots must reuse guest tools')
        assert.deepEqual(faults, [])
        mark('Export verified')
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
