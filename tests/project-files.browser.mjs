// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { home } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')

/** The page with the real app behind it, and all that it has asked for. */
async function app(t, w, old = false) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 860 } })
  page.setDefaultTimeout(15000)
  const errors = [],
    asked = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const request = route.request(),
      { host, pathname } = new URL(request.url())
    if (host !== 'localhost') return route.abort()
    if (pathname === '/rpc') {
      const message = request.postDataJSON()
      if (message.op === 'list') asked.push(message.open)
      // A service from before the files counted does not know this field.
      if (old && message.open)
        return route.fulfill({
          json: { ok: false, error: 'invalidInput', message: { code: 'invalidInput' } },
        })
      return route.fulfill({ json: await w.reply(message) })
    }
    const file = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|html|css)$/.test(file)) return route.abort()
    return route.fulfill({ path: join(resolve('dist/ui'), file) })
  })
  await page.goto('http://localhost/')
  return { page, errors, asked }
}

test('what somebody edits is on the page without a click', async (t) => {
  const w = await home(t)
  const id = w.init('shop')
  w.start()
  const { page, errors, asked } = await app(t, w)
  // The list of all projects names none of them, so the files of none are looked at.
  await page.locator('.projectOpen').first().waitFor()
  await page.waitForTimeout(9000)
  assert.ok(asked.length > 1 && asked.every((open) => !open))
  await page.locator('.projectOpen').first().click()
  await page.locator('#agentTab-grown').click()
  const files = join(w.env.FLEDGENT_HOME, 'projects', id, 'files')
  fs.writeFileSync(join(files, 'rules.md'), '- Never edit dist by hand\n')
  await page.getByText('Never edit dist by hand').first().waitFor({ timeout: 20000 })
  assert.equal(asked.at(-1), id)
  assert.deepEqual(errors, [])
})

test('a page that is newer than its service goes on without it', async (t) => {
  const w = await home(t)
  w.init('shop')
  w.start()
  const { page, errors, asked } = await app(t, w, true)
  await page.locator('.projectOpen').first().click()
  await page.waitForTimeout(18000)
  assert.equal(asked.filter(Boolean).length, 1, 'it asks once')
  assert.ok(asked.length > 3)
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})
