// Exercise the real UI against a larger registry without changing the project's clients or its build.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const { chromium } = createRequire(import.meta.url)('playwright')

async function sample() {
  const { outputFiles } = await build({
    absWorkingDir: resolve(import.meta.dirname, '..'),
    entryPoints: ['apps/ui/src/main.tsx'],
    define: { 'process.env.NODE_ENV': '"production"' },
    platform: 'browser',
    target: 'chrome110',
    minify: true,
    bundle: true,
    write: false,
    outdir: 'sample',
    plugins: [
      {
        name: 'large-registry',
        setup({ onLoad }) {
          onLoad({ filter: /[\\/]contracts[\\/]clients[\\/]index\.ts$/ }, ({ path }) => {
            const contents = readFileSync(path, 'utf8').replace(
              /const files = \[([^\]]+)\]/,
              (_, list) => {
                const first = list.split(',')[0]
                const extra = Array.from(
                  { length: 10 },
                  (_, i) => `{...${first}, id:'sample${i}', name:'SampleClientWithALongName${i}'}`,
                )
                return 'const files = [' + [list, ...extra].join(',') + ']'
              },
            )
            return { contents, loader: 'ts' }
          })
        },
      },
    ],
  })
  const part = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text
  return (
    '<!doctype html><html lang="en" data-demo="yes"><meta charset="utf-8"><style>' +
    part('.css') +
    '</style><body><div id="root"></div><script>' +
    part('.js').replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>'
  )
}

test('one and ten clients fit both Overview views and connect to the Running project', async (t) => {
  const body = await sample()
  const browser = await chromium.launch()
  const errors = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1366, height: 820 },
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(9000)
  await page.route('http://sample.test/**', (r) => r.fulfill({ contentType: 'text/html', body }))
  await page.goto('http://sample.test/')
  await page.locator('.sideAgents .sideItem').nth(1).click()
  const summary = page.locator('.clientList [data-client]')
  const nodes = page.locator('.rnClient')
  const tab = (id) => page.locator('#agentTab-' + id).click()
  const fits = async (locator) =>
    assert.deepEqual(
      await locator.evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.outerHTML.slice(0, 120)),
      ),
      [],
    )
  for (const count of [1, 10]) {
    await summary.first().waitFor()
    const ids = await summary.evaluateAll((els) => els.map((el) => el.dataset.client))
    assert.equal(ids.length, count)
    await fits(summary)
    await page.getByRole('button', { name: 'Map', exact: true }).click()
    const map = page.locator('.wholeBoard [data-move=clients]')
    await map.locator('.clientWork').first().waitFor()
    assert.deepEqual(
      await map
        .locator('[data-port^="dest-"]')
        .evaluateAll((els) => els.map((el) => el.dataset.port.slice(5))),
      ids,
    )
    assert.equal(await map.locator('.clientAllowance').count(), count)
    await fits(map.locator('.whClientHealth, .clientAllowance'))
    await map.getByRole('button', { name: 'Add a client' }).click()
    await page.getByRole('menuitem', { name: /SampleClientWithALongName9/ }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Summary', exact: true }).click()
    await summary.first().waitFor()
    await tab('running')
    await nodes.first().waitFor()
    assert.deepEqual(await nodes.evaluateAll((els) => els.map((el) => el.dataset.client)), ids)
    const links = (await page.locator('.rnPlace').getAttribute('data-out')).split(' ')
    for (const id of ids) assert.ok(links.includes('client:' + id), id)
    await fits(nodes)
    await page.setViewportSize({ width: 390, height: 820 })
    await fits(nodes)
    const project = page.locator('.rnPlace')
    await project.getByRole('button', { name: 'Add a client' }).click()
    await page.getByRole('menuitem', { name: /SampleClientWithALongName9/ }).waitFor()
    await fits(page.locator('.clientMenu, .clientMenu button'))
    await page.keyboard.press('End')
    assert.match(await page.locator('.clientMenu :focus').innerText(), /SampleClientWithALongName9/)
    await page.keyboard.press('Escape')
    await project.locator('.rnClientTools button').first().click()
    assert.equal(await nodes.count(), 0)
    await tab('home')
    await summary.first().waitFor()
    await fits(summary)
    if (count === 10) {
      await summary.last().scrollIntoViewIfNeeded()
      assert.ok(await page.locator('.clientList').evaluate((el) => el.scrollTop > 0))
      break
    }
    for (let i = 0; i < 9; i++) {
      await page.locator('.clientHealth').getByRole('button', { name: 'Add a client' }).click()
      await page.getByRole('menuitem', { name: new RegExp('SampleClientWithALongName' + i) }).click()
      await page.locator('.clientList [data-client=sample' + i + ']').waitFor()
    }
    await page.setViewportSize({ width: 1366, height: 820 })
  }
})
