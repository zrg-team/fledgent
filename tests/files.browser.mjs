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
    ['site/icons/loaf.svg', '.picture-room img'],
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

test('terminals of several kinds open below the files and leave room for them', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(resolve('dist/preview.html')).href)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-files').click()
  const panel = page.locator('.shells')
  const button = (name) => panel.getByRole('button', { name, exact: true })
  const tabs = panel.getByRole('tab')
  const screen = panel.locator('.terminalBox')
  const typing = () => page.evaluate(() => !!document.activeElement?.closest('.terminalBox'))
  const types = () => page.waitForFunction(() => !!document.activeElement?.closest('.terminalBox'))

  // None starts by itself.
  assert.equal(await tabs.count(), 0)
  assert.equal(await screen.count(), 0)
  await button('Terminal').click()
  await types()
  await screen.and(page.locator('[data-ready="true"]')).waitFor()
  await page.keyboard.type('pwd\r')

  await button('New terminal').click()
  await page.getByRole('menuitem', { name: 'Git Bash' }).click()
  await tabs.nth(1).waitFor()
  await types()
  // The kind that was used last comes again, with a number.
  await page.keyboard.press('Control+Shift+Backquote')
  await tabs.nth(2).waitFor()
  assert.deepEqual(await tabs.allInnerTexts(), ['PowerShell', 'Git Bash', 'Git Bash 2'])
  assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true')
  assert.equal(await screen.count(), 1)

  // A shell has its own use for Ctrl+P and Ctrl+B. The page takes them outside of it.
  await types()
  await page.keyboard.press('Control+p')
  await page.keyboard.press('Control+b')
  assert.equal(await typing(), true)
  await page.keyboard.press('Control+Backquote')
  await screen.waitFor({ state: 'detached' })
  assert.equal(await tabs.count(), 3)
  await page.keyboard.press('Control+p')
  await page.waitForFunction(() => document.activeElement?.matches('.fileActions input'))
  await page.keyboard.press('Control+Backquote')
  await types()

  // A file that opens is never behind the terminals.
  await button('Maximize').click()
  await page.locator('.fileMain').waitFor({ state: 'hidden' })
  await page.locator('.fileTree [title="docs"]').click()
  await page.locator('.fileTree [title="docs/launch-plan.md"]').click()
  await page.locator('.fileMain').waitFor()
  const edge = panel.getByRole('separator')
  const before = (await panel.boundingBox()).height
  await edge.press('ArrowUp')
  assert.equal((await panel.boundingBox()).height, before + 32)

  // What was written is still there after another page.
  await tabs.first().click()
  await page.locator('#agentTab-memory').click()
  await page.locator('#agentTab-files').click()
  await screen.waitFor()
  assert.equal(await tabs.count(), 3)
  assert.equal(await typing(), false)

  await tabs.nth(1).click({ button: 'middle' })
  await tabs.nth(2).waitFor({ state: 'detached' })
  await button('Close Git Bash 2').click({ force: true })
  await tabs.first().click()
  await types()
  await page.keyboard.type('exit\r')
  await screen.waitFor({ state: 'detached' })
  assert.equal(await tabs.count(), 0)
})

test('File tree marks, context actions, keyboard shortcuts and drag and drop', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 820 } })
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(resolve('dist/preview.html')).href)
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-files').click()
  const row = (path) => page.locator(`.fileTree [data-tree-path="${path}"]`)
  const menu = async (path, action) => {
    await row(path).click({ button: 'right' })
    await page.getByRole('menuitem', { name: action, exact: true }).click()
  }
  const enter = async (value) => {
    const input = page.locator('.fileNameEdit input')
    await input.fill(value)
    await input.press('Enter')
    await input.waitFor({ state: 'hidden' })
  }
  const confirm = (name) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await row('.cache').click()
  assert.equal(await row('.cache/log.txt').getAttribute('data-status'), 'ignored')
  assert.ok(
    await row('.cache')
      .locator('.cut')
      .evaluate((e) => Number(getComputedStyle(e).opacity) < 1),
  )
  await row('site').click()
  assert.equal(await row('site/styles.css').locator('.fileBadge').textContent(), 'M')
  await page.getByRole('button', { name: 'New Folder', exact: true }).click()
  await enter('.notes')
  await menu('.notes', 'New File')
  await enter('test.txt')
  await row('.notes/test.txt').click()
  await page.keyboard.press('F2')
  await enter('one.txt')
  await menu('.notes/one.txt', 'Copy')
  await menu('.notes', 'Paste')
  await row('.notes/one copy.txt').waitFor()
  await menu('.notes/one copy.txt', 'Cut')
  await menu('site', 'Paste')
  await row('site/one copy.txt').waitFor()
  await row('.notes/one.txt').dragTo(row('site'))
  await confirm('Move')
  await row('site/one.txt').waitFor()
  await page.keyboard.down('Control')
  await row('.notes').dragTo(row('site'))
  await page.keyboard.up('Control')
  await row('site/.notes').waitFor()
  await row('.notes').waitFor()
  await menu('site/.notes', 'Delete')
  await confirm('Delete')
  await row('site/.notes').waitFor({ state: 'hidden' })
  await row('site/one.txt').click()
  const editor = page.locator('.fileMain .cm-content')
  await editor.click()
  await page.keyboard.insertText('Keep this draft')
  await page.locator('.fileDirty').waitFor()
  await menu('site', 'Delete')
  await confirm('Delete')
  await page.getByText('Save or discard edits inside this item first.').waitFor()
  await confirm('Cancel')
  assert.match(await editor.textContent(), /Keep this draft/)
  await menu('site', 'Open in Integrated Terminal')
  await page.locator('.terminalBox').waitFor()
})
