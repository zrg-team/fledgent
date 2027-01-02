// The site as GitHub Pages serves it, from the landing page to a workspace that is ready.
//   node scripts/pages.mjs --app
//   node --test apps/web/test/hosted.browser.mjs
// SITE=https://zrg-team.github.io/fledgent/ checks the one that is online.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { server } from '../serve.mjs'

/** GitHub Pages has the name of the repository in front. */
async function local(t) {
  const files = server('public')
  const site = createServer((req, res) => {
    if (!req.url.startsWith('/fledgent/')) return res.writeHead(404).end()
    req.url = req.url.slice('/fledgent'.length)
    files.emit('request', req, res)
  }).listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  return 'http://127.0.0.1:' + site.address().port + '/fledgent/'
}

test('The landing page opens the web version, and a second visit downloads nothing again', { timeout: 420000 }, async (t) => {
  const home = process.env.SITE || (await local(t))
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1320, height: 900 } })
  page.setDefaultTimeout(180000)
  const faults = []
  const packages = []
  page.on('pageerror', (error) => faults.push(error.message))
  page.on('response', (response) => {
    const { origin, pathname } = new URL(response.url())
    if (origin !== new URL(home).origin) faults.push('Contacted ' + origin)
    if (response.status() >= 400) faults.push(response.status() + ' ' + pathname)
    if (pathname.endsWith('.tgz')) packages.push(pathname.split('/').at(-1))
  })
  await page.goto(home)
  await page.locator('.top').getByRole('link', { name: 'Open in browser' }).click()
  await page.waitForURL(home + 'app/')
  await page.getByRole('button', { name: 'Continue with files only' }).click()
  const ready = page.locator('.welcome')
  const start = performance.now()
  await ready.or(page.locator('#webBoot[data-error]')).first().waitFor()
  assert.equal(await page.locator('#webBoot').getAttribute('data-error'), null)
  console.log('First visit ' + Math.round(performance.now() - start) + ' ms')
  assert.deepEqual(packages, ['engines.tgz', 'python.tgz', 'browser.tgz'])
  await page.reload()
  await ready.waitFor()
  assert.equal(packages.length, 3)
  assert.deepEqual(faults, [])
})
