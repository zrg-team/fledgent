// Run against the standalone sample after building the UI.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
test('editing, request examples, held drafts, history, partial sharing, undo and manual exceptions', async (t) => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  page.setDefaultTimeout(7500)
  const click = (s) => page.locator(s).click()
  await page.goto(pathToFileURL(resolve('dist/preview.html')).href)
  await page.locator('.sideAgents .sideItem').first().click()
  await click('#agentTab-instructions')
  await page.waitForSelector('.igEditor .ProseMirror')
  const editor = page.locator('.igEditor .ProseMirror')
  const press = (k) => page.keyboard.press(k)
  const button = async (name) => page.getByRole('button', { name, exact: true }).first().click()
  const more = () => page.locator('.igPanel').innerText()
  const close = () => click('.detailsClose')
  const replace = async (md) => {
    await editor.click()
    await press('Control+a')
    await editor.evaluate((el, md) => {
      const d = new DataTransfer()
      d.setData('text/plain', md)
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }),
      )
    }, md)
  }
  const body = await editor.innerText()
  await replace('An edit to cancel.')
  await press('Escape')
  await page.waitForFunction(
    (old) => document.querySelector('.igEditor .ProseMirror').innerText === old,
    body,
  )
  await button('Compare')
  assert.equal(await page.locator('.igCompare .igPick').count(), 2)
  await click('.igCompare .iconBtn')
  await close()
  await button('Review 2')
  await page.getByText('Write different wording', { exact: true }).first().click()
  const own = page.locator('.igPanel .ProseMirror')
  await own.click()
  await page.keyboard.type('Use the project verification script.')
  await page.locator('.igPanel .btn.primary').last().click()
  await page.locator('.igReceipt').waitFor()
  assert.match(await editor.innerText(), /verification script/)
  await button('Undo')
  await page.waitForFunction(
    (old) => document.querySelector('.igEditor .ProseMirror').innerText === old,
    body,
  )
  await close()

  await page.evaluate(
    () =>
      (navigator.clipboard.writeText = async (text) => {
        window.copied = text
      }),
  )

  await replace('## Notes\n\nUse **TypeScript** and run tests.')
  await click('.igPreview')
  await page.locator('.igPanel .igInput pre').filter({ hasText: 'TypeScript' }).waitFor()
  await button('Copy JSON')
  await page.waitForFunction(() => window.copied?.startsWith('{'))
  const example = await page.evaluate(() => JSON.parse(window.copied))
  assert.equal(example.messages.length, 1)
  assert.match(example.instructions[0].text, /TypeScript/)
  await button('View JSON')
  await page.locator('.igSegment button').filter({ hasText: 'After a tool call' }).click()
  const json = async () => JSON.parse(await page.locator('.igPanel pre').first().innerText())
  const { messages } = await json()
  assert.equal(messages.length, 3)
  assert.equal(messages[2].tool_call_id, messages[1].tool_call.id)
  await click('.igPanel .igPick')
  await page.locator('.popAt input').fill('Codex')
  await press('Enter')
  await page.locator('.igPanel pre').filter({ hasText: 'AGENTS.md' }).waitFor()
  assert.equal((await json()).messages.length, 3)
  assert.match((await json()).instructions[0].text, /\*\*TypeScript\*\*/)
  await close()
  await button('Copy unified Markdown')
  await page.waitForFunction(() => window.copied?.startsWith('## Notes'))
  assert.match(await page.evaluate(() => window.copied), /\*\*TypeScript\*\*/)
  await button('Version history')
  await page.locator('.igPanel summary').first().click()
  await button('Restore this text')
  await page.waitForFunction(
    (old) => document.querySelector('.igEditor .ProseMirror').innerText === old,
    body,
  )

  await replace('Never keep the scroll position when returning to the project list.')
  await press('Control+Enter')
  await page.locator('.igPanel .igWording').first().waitFor()
  await click('.igPreview')
  await page.locator('.igInput').waitFor()
  assert.doesNotMatch(await more(), /Never keep/)
  await page.locator('.igPage button.igWarn').first().click()
  await button('Discard draft')
  await button('Review 2')

  await button('Review together')
  await page.locator('.igCard input').first().uncheck()
  await button('Share 1 selected')
  await page.locator('.igReceipt').waitFor()

  await button('Undo')
  await page.locator('.igPage header .primary').filter({ hasText: 'Review 2' }).waitFor()
  await button('Keep separate (2)')
  await close()
  await button('Auto sync off')
  await click('.igPanel [role=switch]')
  await button('Apply')
  await page.locator('.igPage header button').filter({ hasText: 'Auto sync on' }).waitFor()
  assert.match(await page.locator('.igRows').innerText(), /Kept separate/)

  assert.deepEqual(errors, [])
})
