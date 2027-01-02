import { testClient, relay, loginTerminal } from './login-fixture.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { server } from '../serve.mjs'
import { chromium } from 'playwright-core'

test(
  'Apps resume after connecting and require sign-in before creating a project',
  { timeout: 360000 },
  async (t) => {
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const browser = await chromium.launch({ executablePath: process.env.CHROME })
    t.after(() => browser.close())
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1360, height: 880 } })
    page.setDefaultTimeout(60000)
    const faults = []
    page.on('pageerror', (e) => faults.push(e.message))
    page.on('dialog', (dialog) => dialog.accept())
    await testClient(page)
    await relay(page)
    await page.addInitScript(() => {
      const key = 'fledgent-web-v1.opencode'
      if (!localStorage.getItem(key)) localStorage.setItem(key, 'off')
    })
    await page.goto('http://127.0.0.1:' + site.address().port + '/')
    const panel = page.locator('.appPanel')
    try {
      await page.getByText('Apps', { exact: true }).first().click()
      await page.locator('.appCard[data-app=sprite-stack]').click()
      await panel.getByText('No client is installed on this computer yet.').waitFor()
      assert.ok(await panel.getByRole('button', { name: 'Create project' }).isDisabled())
      assert.equal(await panel.locator('.obGet').count(), 0)
      const example = page.locator('.appTries.rowList button').first()
      await example.click()
      const text = await example.locator('q').innerText()
      await panel.getByRole('button', { name: 'Install one' }).click()
      const wizard = page.locator('.ob .obMain .obGet')
      await wizard.getByRole('heading', { name: 'Use the AI you already have' }).waitFor()
      assert.deepEqual(await wizard.locator('.obTools b').allTextContents(), [
        'Claude Code',
        'Codex',
        'OpenCode',
      ])
      assert.deepEqual(await wizard.locator('.obTools button:enabled b').allTextContents(), ['OpenCode'])
      assert.equal(await wizard.locator('.obPromises li').count(), 3)
      assert.equal(await wizard.locator('.webOptions').count(), 0)
      await wizard.getByRole('button', { name: 'Set up OpenCode' }).click()
      await wizard.getByRole('button', { name: 'Use Anura', exact: true }).click()
      await loginTerminal(page)
      await page.keyboard.press('Enter')
      const create = panel.locator('form button.primary.big')
      await create.waitFor()
      assert.equal(await example.getAttribute('aria-pressed'), 'true')
      await create.click()
      const request = panel.locator('.firstRequest textarea')
      await request.waitFor()
      assert.equal(await request.inputValue(), text)
      assert.ok(await panel.getByRole('button', { name: 'Start with OpenCode' }).isEnabled())
      // The project's Apps tab must recognize the same saved account.
      await panel.locator('.setUpEnd button').last().click()
      await page.locator('#agentTab-agentApps').click()
      await page.locator('.usedApp').waitFor()
      await page.locator('.firstRequest').waitFor()
      assert.deepEqual(faults, [])
    } catch (error) {
      console.log('App state', (await page.locator('body').innerText()).slice(-550), faults)
      throw error
    }
  },
)
