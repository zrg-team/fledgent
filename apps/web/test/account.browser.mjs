import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'
import { testClient, relay, loginTerminal } from './login-fixture.mjs'

async function open(t, mode = { relay: 'ws://127.0.0.1:1/' }) {
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(80000)
  await testClient(page)
  await page.addInitScript((config) => {
    const key = 'fledgent-web-v1.opencode'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(config))
  }, mode)
  await page.goto('http://127.0.0.1:' + site.address().port + '/')
  return page
}

async function current(page) {
  const options = page.locator('.obGet .webOptions')
  await options.getByRole('button', { name: 'Check all' }).waitFor()
  assert.equal(await page.locator('.terminalBox,.obTwo,.appPanel').count(), 0)
  await options.locator('[data-active=true] .webChoice').click()
}

async function centered(page) {
  const picker = page.locator('.obTwo .obSide:only-child .obFolderAt')
  await picker.waitFor()
  const bounds = await picker.boundingBox()
  assert.ok(Math.abs(bounds.x + bounds.width / 2 - page.viewportSize().width / 2) < 2)
}

test(
  'Settings uses the shared terminal, handles a failed relay and cancels back to Settings',
  { timeout: 180000 },
  async (t) => {
    const page = await open(t)
    await page.locator('.sidePanel').getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.locator('.webSettings')
    const login = settings.getByRole('button', { name: 'Sign in with OpenCode' })
    await login.click()
    const wizard = page.locator('.obGet')
    await current(page)
    await wizard.getByText(/Could not reach/).waitFor()
    await relay(page)
    await current(page)
    await loginTerminal(page)
    await page.locator('.obTop button').last().click()
    await login.waitFor()
    assert.equal(await page.locator('.terminalBox').count(), 0)
  },
)

for (const action of ['Start a new one', 'Choose folder']) {
  test(
    action + ' requires a terminal sign-in, retries and recognizes the saved login',
    { timeout: 200000 },
    async (t) => {
      const page = await open(t)
      await relay(page)
      const start = page.locator('.welcome .btn.primary')
      await start.click()
      await current(page)
      const wizard = page.locator('.obGet')
      await loginTerminal(page)
      await page.keyboard.type('cancel')
      await page.keyboard.press('Enter')
      await wizard.getByText('You are not signed in yet.').waitFor()
      await wizard.getByRole('button', { name: 'Try again' }).click()
      await loginTerminal(page)
      await page.keyboard.press('Enter')
      const button = page.locator('.obTwo .obActs').getByRole('button', { name: action })
      await button.waitFor()
      await centered(page)
      await page.locator('.obTop button').last().click()
      await start.click()
      await current(page)
      await button.waitFor()
      assert.equal(await wizard.count(), 0)
      if (action === 'Start a new one') {
        await button.click()
        await page.locator('input.obBig').waitFor()
      } else {
        const picker = page.waitForEvent('filechooser')
        await button.click()
        assert.ok((await picker).isMultiple())
      }
    },
  )
}

test(
  'Apps check the selected connection before sign-in and before reusing a saved account',
  { timeout: 160000 },
  async (t) => {
    const page = await open(t)
    await relay(page)
    await page.getByText('Apps', { exact: true }).first().click()
    await page.locator('.appCard[data-app=sprite-stack]').click()
    const panel = page.locator('.appPanel')
    await current(page)
    await loginTerminal(page)
    await page.keyboard.press('Enter')
    await panel.locator('form button.primary.big:enabled').waitFor()
    await page.locator('.appPage .bread button').first().click()
    await page.locator('.appCard[data-app=sprite-stack]').click()
    await current(page)
    await panel.locator('form button.primary.big:enabled').waitFor()
    assert.equal(await page.locator('.terminalBox').count(), 0)
  },
)

test(
  'Browser Fetch can keep its configuration in Projects and Apps without any relay or restart',
  { timeout: 150000 },
  async (t) => {
    const mode = { base: 'http://127.0.0.1:11434/v1', model: 'tiny' }
    const page = await open(t, mode)
    const sockets = []
    page.on('websocket', (socket) => sockets.push(socket.url()))
    const keep = async () => {
      const options = page.locator('.obGet .webOptions')
      await options.getByRole('button', { name: 'Check all' }).waitFor()
      await page.getByRole('button', { name: 'Continue with Browser Fetch' }).click()
    }
    await page.locator('.welcome .btn.primary').click()
    await keep()
    await centered(page)
    await page.locator('.obTop .obLeave').click()
    await page.getByText('Apps', { exact: true }).first().click()
    await page.locator('.appCard[data-app=sprite-stack]').click()
    await keep()
    await page.locator('.appPanel form button.primary.big:enabled').waitFor()
    assert.deepEqual(sockets, [])
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem('fledgent-web-v1.opencode'))),
      mode,
    )
  },
)
