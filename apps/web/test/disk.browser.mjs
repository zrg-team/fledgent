import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'

test(
  'A single tab recovers when a previous worker still holds the saved OPFS disk',
  { timeout: 120000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US' })
    page.setDefaultTimeout(45000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('http://127.0.0.1:' + site.address().port + '/')
    const start = () =>
      page.locator('.webFirst').getByRole('button', { name: 'Continue with files only' }).click()
    // A previous document may also still own the app-level Web Lock.
    await page.evaluate(
      () =>
        new Promise((held) => {
          void navigator.locks.request(
            'fledgent-web-v1',
            () =>
              new Promise((release) => {
                window.releaseLock = release
                held()
              }),
          )
        }),
    )
    await start()
    await page.locator('#webBoot[data-stage=waitingDisk]').waitFor()
    await page.evaluate(() => window.releaseLock())
    const ready = page.locator('.welcome')
    await ready.waitFor()
    const driver = () => page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver'))
    assert.equal(await driver(), 'opfs')
    // Pause at the connection choice so we can hold the disk before the next boot.
    await page.evaluate(() => localStorage.removeItem('fledgent-web-v1.opencode'))
    await page.reload()
    await page.locator('.webFirst').waitFor()
    await holdDisk(page)
    assert.equal(page.context().pages().length, 1)
    await start()
    const panel = page.locator('#webBoot')
    await page.locator('#webBoot:is([data-stage=waitingDisk],[data-error])').waitFor()
    assert.equal(await panel.getAttribute('data-error'), null)
    await page.evaluate(() => window.releaseDisk())
    await ready.waitFor()
    assert.equal(await driver(), 'opfs')
    assert.deepEqual(errors, [])
  },
)

async function holdDisk(page) {
  await page.evaluate(async () => {
    async function hold() {
      const root = await navigator.storage.getDirectory()
      const disks = await root.getDirectoryHandle('kwdisk', { create: true })
      const disk = await disks.getDirectoryHandle('fledgent-web-v1-v1', { create: true })
      const file = await disk.getFileHandle('meta', { create: true })
      const handle = await file.createSyncAccessHandle()
      self.onmessage = () => {
        handle.close()
        self.close()
      }
      self.postMessage('held')
    }
    const script = new Blob(['(' + hold.toString() + ')()'], { type: 'text/javascript' })
    const worker = new Worker(URL.createObjectURL(script))
    window.releaseDisk = () => worker.postMessage('release')
    await new Promise((resolve, reject) => {
      worker.onmessage = resolve
      worker.onerror = reject
    })
  })
}

test(
  'A new installation uses persistent IndexedDB if the real OPFS disk is busy after the probe',
  { timeout: 120000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US' })
    page.setDefaultTimeout(55000)
    let held = false
    const downloads = []
    page.on('request', (r) => {
      if (r.url().endsWith('.tgz')) downloads.push(r.url())
    })
    await page.route('**/unkernel.wasm', async (route) => {
      if (!held) {
        held = true
        await holdDisk(page)
      }
      await route.continue()
    })
    await page.goto('http://127.0.0.1:' + site.address().port + '/')
    await page.getByRole('button', { name: 'Continue with files only' }).click()
    const ready = page.locator('.welcome')
    await ready.or(page.locator('#webBoot[data-error]')).first().waitFor()
    assert.ok(held)
    assert.equal(await page.locator('#webBoot').getAttribute('data-error'), null)
    const driver = () => page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver'))
    assert.equal(await driver(), 'idb')
    const initial = downloads.slice()
    assert.ok(initial.length > 0)
    await page.reload()
    await ready.waitFor()
    assert.equal(await driver(), 'idb')
    assert.deepEqual(downloads, initial)
  },
)

test(
  'IndexedDB recovery opens and reloads alongside a continuously locked saved OPFS disk',
  { timeout: 150000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()
    page.setDefaultTimeout(60000)
    const url = 'http://127.0.0.1:' + site.address().port + '/'
    await page.goto(url)
    await page.getByRole('button', { name: 'Continue with files only' }).click()
    const ready = page.locator('.welcome')
    await ready.waitFor()
    await page.goto('about:blank')
    const holder = await context.newPage()
    await holder.goto(url + '?sample')
    await holdDisk(holder)
    await page.goto(url)
    await page.locator('#webBoot[data-error=diskLocked]').waitFor()
    await page.getByRole('link', { name: 'Open in IndexedDB' }).click()
    await ready.waitFor()
    assert.equal(page.url(), url + '?storage=idb')
    assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.driver')), 'opfs')
    assert.equal(await page.evaluate(() => localStorage.getItem('fledgent-web-v1.alternate')), 'idb')
    await page.reload()
    await ready.waitFor()
    await page.locator('.sidePanel').getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByText('Site storage · IndexedDB').waitFor()
    await holder.close()
    page.on('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Open original workspace' }).click()
    await ready.waitFor()
    assert.equal(page.url(), url)
    await page.locator('.sidePanel').getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByText('Site storage · OPFS').waitFor()
  },
)
