// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

async function open(t) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(4500)
  await page.goto(preview)
  await page.locator('.sideAgents .sideItem').first().click()
  return page
}

test('the sidebar keeps the current tab when switching or reselecting a project', async (t) => {
  const page = await open(t)
  const other = page.locator('.sideAgents .sideItem').nth(1)
  const name = await other.locator('.sideName').textContent()
  const running = page.locator('#agentTab-running')
  await running.click()
  await page.locator('#agentPanel[aria-labelledby="agentTab-running"]').waitFor()

  await other.click()
  await page.locator('.agentPick').getByText(name, { exact: true }).waitFor()
  assert.equal(await running.getAttribute('aria-selected'), 'true')
  await other.click()
  assert.equal(await running.getAttribute('aria-selected'), 'true')
})

test('project tabs reveal names inside their own buttons and keep primary tabs labeled', async (t) => {
  const page = await open(t)
  const tabs = page.locator('.agentTabs')
  const tab = (id) => tabs.locator('#agentTab-' + id)
  const label = (id) => tab(id).locator('.tabWord')
  const assertPrimary = async () => {
    const words = tabs.locator(':scope > .tabGroup .tabWord')
    assert.deepEqual(await words.allTextContents(), ['Overview', 'Running', 'Sessions'])
    assert.ok(
      await words.evaluateAll((all) =>
        all.every((word) => {
          const rect = word.getBoundingClientRect()
          return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth
        }),
      ),
    )
  }
  await tab('home').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some((a) => a instanceof CSSTransition && a.transitionProperty === 'width'),
  )

  await assertPrimary()
  assert.equal(await tabs.locator('[aria-haspopup]').count(), 0)
  assert.equal(await tabs.locator('.tabShortcuts .tabWord:visible').count(), 0)
  const memory = tab('memory')
  const icon = memory.locator('svg')
  const before = await icon.boundingBox()
  await memory.hover()
  await label('memory').waitFor()
  await page.waitForFunction(() => {
    const word = document.querySelector('#agentTab-memory .tabWord')
    return word.clientWidth >= word.scrollWidth
  })
  assert.equal(await label('memory').innerText(), 'Memory')
  const after = await icon.boundingBox()
  const name = await label('memory').boundingBox()
  assert.ok(Math.abs(after.x - before.x) < 1)
  assert.ok(name.x > after.x + after.width)
  const info = page.locator('.tip[data-on="true"][data-list]')
  await info.waitFor()
  assert.equal(await info.textContent(), 'Agent context')
  assert.match(await info.getAttribute('data-detail'), /memories, learned skills, and features/)
  assert.deepEqual((await info.getAttribute('data-list')).split(/\s*·\s*/), [
    'Memory',
    'Grown',
    'Features',
  ])
  assert.match(await memory.getAttribute('aria-description'), /Agent context/)
  assert.ok(await label('memory').isVisible())
  await page.keyboard.press('Escape')
  await info.waitFor({ state: 'detached' })
  for (const id of ['features', 'mcp', 'skills', 'results', 'files']) {
    await tab(id).hover()
    await label(id).waitFor()
    await tabs.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
    })
    assert.equal(await tab(id).evaluate((el) => el.matches(':hover')), true)
  }
  await info.waitFor()
  assert.equal(await info.textContent(), 'Resources')
  assert.deepEqual((await info.getAttribute('data-list')).split(/\s*·\s*/), [
    'Instructions',
    'MCP',
    'Skills',
    'Results',
    'Files',
  ])
  await tab('mcp').focus()
  for (const id of ['skills', 'results', 'files']) {
    await page.keyboard.press('ArrowRight')
    assert.ok(await tab(id).evaluate((el) => el === document.activeElement))
  }
  await memory.click()
  // The pointer stays on Memory as the keyboard moves to the next tab.
  await page.keyboard.press('ArrowRight')
  await label('grown').waitFor()
  await label('memory').waitFor({ state: 'hidden' })
  assert.ok(await tab('grown').evaluate((el) => el === document.activeElement))
  await memory.hover()
  await label('memory').waitFor()
  await label('grown').waitFor({ state: 'hidden' })
  await page.mouse.move(1, 1)
  await label('memory').waitFor({ state: 'hidden' })
  assert.equal(await memory.getAttribute('aria-selected'), 'true')
  await page.setViewportSize({ width: 320, height: 800 })
  await assertPrimary()
  await memory.press('End')
  await tab('storage').locator('.tabWord').waitFor()
  assert.equal(await tab('storage').evaluate((el) => el === document.activeElement), true)
  await page.waitForFunction(() => {
    const button = document.getElementById('agentTab-storage')
    const word = button.querySelector('.tabWord')
    return (
      word.clientWidth >= word.scrollWidth &&
      button.getBoundingClientRect().right <=
        button.closest('.tabShortcuts').getBoundingClientRect().right + 1
    )
  })
  await info.waitFor()
  assert.equal(await info.textContent(), 'Project usage')
  const bounds = await info.boundingBox()
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320)
  await page.keyboard.press('Enter')
  await info.waitFor({ state: 'detached' })
  await tab('storage').and(page.locator('[aria-selected=true]')).waitFor()
  await assertPrimary()
})
