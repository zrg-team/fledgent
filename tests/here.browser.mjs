// A computer that has only some of the clients, in the sample: `#only=` and their IDs. Every place where
// somebody chooses a client shows these and no other. It needs a build and Playwright.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright')

const sample = pathToFileURL(path.resolve('dist/preview.html')).href
const names = ['Claude Code', 'Codex', 'OpenCode']

async function open(t, only) {
  const browser = await chromium.launch({ channel: process.env.PAGES_CHANNEL })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1200, height: 800 } })
  page.setDefaultTimeout(8000)
  await page.goto(`${sample}#only=${only}`)
  const button = (name, at = page) => at.getByRole('button', { name }).filter({ visible: true }).first()
  /** The clients that can be chosen there. Logos have their name only for a screen reader. */
  const offered = async (at) => {
    await at.first().waitFor()
    const said = await at
      .first()
      .evaluate((el) =>
        [...el.querySelectorAll('button, option')]
          .map((x) => x.getAttribute('aria-label') ?? x.textContent)
          .join('\n'),
      )
    return names.filter((name) => said.includes(name))
  }
  const project = () => page.getByText('atlas-demo').first().click()
  const tab = (id) => page.locator('#agentTab-' + id).click()
  const close = () => page.keyboard.press('Escape')
  return { page, button, offered, project, tab, close }
}

test('with two clients, no choice offers the third', { timeout: 90000 }, async (t) => {
  const { page, button, offered, project, tab, close } = await open(t, 'claude,codex')
  const two = names.slice(0, 2),
    l = (at) => page.locator(at)
  await button(/^Sessions/).click()
  await button(/^Bring in/).click()
  assert.deepEqual(await offered(l('.bringDialog .seg')), two, 'bring in')
  await close()
  await button(/^New session/).click()
  assert.deepEqual(await offered(l('.startDialog .startClients')), two, 'new session')
  await close()

  await project()
  await button('Optimize project').click()
  assert.deepEqual(await offered(l('.optimizePanel .seg')), two, 'optimize')

  await tab('skills')
  await button(/^Test/).click()
  assert.deepEqual(await offered(l('dialog .seg')), two, 'tests of skills')
  await close()

  await tab('memory')
  await l('.memFoot textarea').fill('Use short commit messages')
  assert.deepEqual(await offered(l('.memWho')), two, 'who should know it')

  await tab('features')
  await button(/map/i, l('.page')).click()
  const map = page.getByRole('combobox', { name: 'Choose a client' })
  assert.deepEqual(await offered(map), two, 'tool map')

  await tab('team')
  await l('.first .set').first().click()
  await l('.person').first().waitFor()
  await l('.person').first().click()
  await l('.memberLine').first().waitFor()
  await button(/^Works with/).click()
  assert.deepEqual(await offered(page.getByRole('menu')), two, 'the client of a member')
  await close()
})

test('with one client nobody is asked, and it starts that one', { timeout: 60000 }, async (t) => {
  const { page, button, offered, project, tab, close } = await open(t, 'codex')
  await project()
  // The project was made for another one.
  await button('Run agent').click()
  assert.equal(await page.locator('.startDialog .startSingle').innerText(), 'Codex')
  assert.equal(await page.locator('.startDialog .startClients').count(), 0)
  assert(await button('Start session').isEnabled())
  await close()
  await button('Project settings').click()
  const settings = page.locator('.runDefaults')
  await settings.getByText(/Claude Code is unavailable.*Codex/).waitFor()
  const only = settings.getByRole('radio')
  assert.equal(await only.count(), 1)
  assert.equal(await only.isChecked(), false)
  await settings.getByText('Codex', { exact: true }).click()
  await settings.getByText(/New sessions start with the default client/).waitFor()
  assert.equal(await settings.locator('.runClient').innerText(), 'Codex')
  assert.equal(await only.count(), 0)
  await tab('home')
  await button('Optimize project').click()
  await button('Start with Codex').waitFor()
  assert.equal(await page.locator('.optimizePanel .seg').count(), 0)
  await tab('skills')
  await button(/^Test/).click()
  await page.getByText('On your Codex plan').waitFor()
  assert.equal(await page.locator('dialog .seg').count(), 0)
})

test('an app leads to where the first client is installed', { timeout: 60000 }, async (t) => {
  const { page, button } = await open(t, 'nothing')
  await button('Apps').click()
  await page.locator('.appCard, .gallery button').first().click()
  await page.getByText('No client is installed on this computer yet.').waitFor()
  assert(await button('Create project').isDisabled())
  await button('Install one').click()
  await page.getByRole('heading', { name: 'Use the AI you already have' }).waitFor()
})
