// Build the standalone preview first and provide Playwright with Chromium.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')

test('Files opens rendered previews and keeps code and unsaved edits in Source', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US' })
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(resolve('dist/preview.html')).href)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-files').click()
  const pick = (path) => page.locator(`.fileTree [title="${path}"]`).click()
  const main = page.locator('.fileMain')
  const mode = (name) => main.getByRole('button', { name, exact: true })
  const editor = main.locator('.cm-content')

  await pick('docs')
  await pick('site')
  await pick('site/icons')
  for (const [path, content] of [
    ['docs/launch-plan.md', 'main h1'],
    ['site/index.html', 'header h1'],
    ['site/icons/loaf.svg', 'svg'],
  ]) {
    await pick(path)
    assert.equal(await mode('Preview').getAttribute('aria-pressed'), 'true', path)
    await main.frameLocator('iframe').locator(content).waitFor()
    await mode('Source').click()
    await editor.waitFor()
  }

  await pick('site/styles.css')
  await main.locator('[aria-label="site/styles.css"] .cm-content').waitFor()
  assert.equal(await mode('Preview').count(), 0)

  await pick('docs/launch-plan.md')
  await mode('Source').click()
  await editor.press('End')
  await page.keyboard.insertText('Unsaved edit')
  await main.locator('.fileDirty').waitFor()
  await pick('site/index.html')
  await main.locator('iframe').waitFor()
  await pick('docs/launch-plan.md')
  await editor.waitFor()
  assert.match(await editor.textContent(), /Unsaved edit/)
  assert.equal(await mode('Preview').isDisabled(), true)
})
