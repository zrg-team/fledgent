// Build the project first, then run with Playwright and Chromium available.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { home } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')

test('Results keeps the opened version through unrelated edits and compares a relevant update', async (t) => {
  const w = await home(t)
  const id = w.init('shop')
  const put = (name, text) => w.put('shop/' + name, text)
  const html = (text) =>
    '<html><head><link rel="stylesheet" href="/sheet.css"></head><body><h1>' +
    text +
    '</h1></body></html>'
  put('sheet.css', 'h1 { color: green }')
  put('index.html', html('Original page'))
  const svg = (width) => '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="180"/>'
  for (let n = 0; n < 8; n++) put('art/' + n + '.svg', svg(320))
  put('diagram.svg', svg(220))
  w.start()
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
    page.setDefaultTimeout(10000)
    const server = createServer(async (req, res) => {
      const path = req.url.split('?')[0]
      if (path === '/rpc') {
        let body = ''
        for await (const chunk of req) body += chunk
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify(await w.reply(JSON.parse(body))))
      }
      const file = path === '/' ? 'index.html' : path.slice(1)
      if (!/^(parts\/)?[\w.-]+\.(js|html|css)$/.test(file)) {
        res.writeHead(404)
        return res.end()
      }
      res.setHeader(
        'Content-Type',
        file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
      )
      res.end(await readFile(resolve('dist/ui', file)))
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    await page.goto('http://127.0.0.1:' + server.address().port)
    await page.locator('.projectOpen').first().click()
    await page.locator('#agentTab-results').click()
    const old = page.frameLocator('.pvVersion:first-child iframe')
    const fresh = page.frameLocator('.pvVersion:nth-child(2) iframe')
    const warning = page.locator('.pvChange')
    const compare = page.getByRole('button', { name: 'Compare versions' })
    const latest = page.getByRole('button', { name: 'Show latest' })
    await old.getByText('Original page').waitFor()
    // Watch another result on the same server and promote it to the top of the list.
    put('new.html', html('Another page'))
    const other = await w.ask({ op: 'previewOpen', id, path: 'new.html' })
    await page.request.get(other)
    put('new.html', html('Another edit'))
    const refresh = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await refresh()
    await page.locator('.pvList [title="new.html"]').waitFor()
    await old.getByText('Original page').waitFor()
    assert.equal(await warning.count(), 0)
    // A stylesheet used by the current page is part of the visible result.
    put('sheet.css', 'h1 { color: blue }')
    // A second reader can fetch the new bytes before the next filesystem check.
    await page.request.get(new URL('/sheet.css', other).href)
    await compare.click()
    const color = (frame) => frame.locator('h1').evaluate((el) => getComputedStyle(el).color)
    assert.equal(await color(old), 'rgb(0, 128, 0)')
    assert.equal(await color(fresh), 'rgb(0, 0, 255)')
    put('index.html', html('Updated page'))
    await fresh.getByText('Updated page').waitFor()
    await old.getByText('Original page').waitFor()
    await latest.click()
    await old.getByText('Updated page').waitFor()
    assert.equal(await warning.count(), 0)

    await page.locator('.pvList [title="art"]').click()
    await old.locator('.many button').first().click()
    await old.locator('.dimensions').getByText('320 × 180 px').waitFor()
    await old.getByRole('button', { name: 'Zoom in' }).click()
    const zoom = await old.locator('output').textContent()
    put('art/1.svg', svg(410))
    await refresh()
    // Let the preview server observe the sibling's write before updating the selected image.
    await page.waitForTimeout(1400)
    assert.equal(await warning.count(), 0)
    assert.equal(await old.locator('output').textContent(), zoom)
    put('art/0.svg', svg(640))
    await compare.click()
    await fresh.locator('.dimensions').getByText('640 × 180 px').waitFor()
    assert.equal(await old.locator('.dimensions').textContent(), '320 × 180 px')
    assert.equal(await old.locator('output').textContent(), zoom)
    await latest.click()
    await old.locator('.dimensions').getByText('640 × 180 px').waitFor()
    assert.equal(await warning.count(), 0)

    await page.locator('.pvList [title="diagram.svg"]').click()
    await page.getByRole('button', { name: 'Source', exact: true }).click()
    const firstCode = page.locator('.pvVersion').first().locator('.pvCode')
    await firstCode.waitFor()
    assert.match(await firstCode.innerText(), /width="220"/)
    put('diagram.svg', svg(440))
    await refresh()
    await compare.click()
    const secondCode = page.locator('.pvVersion').nth(1).locator('.pvCode')
    await secondCode.waitFor()
    assert.match(await firstCode.innerText(), /width="220"/)
    assert.match(await secondCode.innerText(), /width="440"/)
    await latest.click()
    await firstCode.getByText(/440/).first().waitFor()
    assert.equal(await warning.count(), 0)
  } finally {
    await browser.close()
  }
})
