import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')

test('Skills and MCP keep topics level with the first card in Discover', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL('dist/preview.html').href)
  await page.locator('.sideAgents .sideItem').first().click()
  const bar = page.locator('.toolRow')
  const card = page.locator('.shelfCard').first()
  const topics = page.locator('.shelfTopics')
  async function checkAlignment() {
    await card.waitFor()
    await topics.waitFor()
    assert.equal((await card.boundingBox()).y, (await topics.boundingBox()).y)
    assert.match(await bar.getByRole('status').innerText(), /\d/)
  }

  for (const tab of ['skills', 'mcp']) {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.locator('#agentTab-' + tab).click()
    await page.getByRole('button', { name: 'Discover', exact: true }).click()
    await checkAlignment()
    await bar.getByRole('button', { name: tab === 'skills' ? 'Growing' : 'On this computer' }).click()
    await page.locator('.shopHead small').waitFor()
    await checkAlignment()

    await page.setViewportSize({ width: 440, height: 800 })
    await page.locator('.topicSelect').waitFor()
    await bar.locator('.fitRow select').waitFor()
    assert.equal(await topics.isVisible(), false)
    assert.ok(await bar.evaluate((row) => row.scrollWidth <= row.clientWidth))
  }
})
