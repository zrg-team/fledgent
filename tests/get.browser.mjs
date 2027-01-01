// The page for a computer without any client, with the real app process behind it. Like the other
// browser tests it needs a build and Playwright.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { home, until } from './home.mjs'
import { maker } from './maker.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const ui = path.resolve('dist/ui')
const win = process.platform === 'win32'

/** The page of the app. Its questions go to the process of this home. */
async function open(t) {
  const w = await home(t),
    connect = maker(w)
  w.start()
  const browser = await chromium.launch({ channel: process.env.PAGES_CHANNEL })
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1000, height: 760 } })
  page.setDefaultTimeout(20000)
  const errors = [],
    terminals = [],
    texts = {}
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url())
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') {
      const asked = request.postDataJSON(),
        json = await w.reply(asked)
      if (asked.op === 'terminalGet' && json.ok) terminals.push(json.data)
      if (asked.op === 'terminalRead' && json.ok)
        texts[asked.id] = (texts[asked.id] ?? '') + json.data.text
      return route.fulfill({ json }).catch(() => {})
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (!/^(parts\/)?[\w.-]+\.(js|html|css)$/.test(name)) return route.abort()
    return route.fulfill({ path: path.join(ui, name) })
  })
  await page.goto('http://localhost/')
  const button = (name) => page.getByRole('button', { name })
  await button(/Choose project folder|Add project/)
    .first()
    .click()
  const title = (name) => page.getByRole('heading', { level: 1, name }).waitFor()
  /** The screen is a picture, so what it says is read on its way there. */
  const prints = (n, text) =>
    until(() => terminals.length === n && texts[terminals.at(-1)]?.includes(text), text, 20000)
  return { w, connect, page, button, title, errors, terminals, prints }
}

test('the page installs a client and signs in, and says what did not work', async (t) => {
  const { w, connect, page, button, title, errors, terminals, prints } = await open(t)
  const says = (text) => page.locator('.obGetEnd').getByText(text).waitFor()
  const shot = (name) =>
    process.env.GET_SHOTS && page.screenshot({ path: path.join(process.env.GET_SHOTS, name + '.png') })

  await title('Use the AI you already have')
  assert.deepEqual(await page.locator('.obPromises li').allTextContents(), [
    'No extra AI cost',
    'No API key',
    'Your login stays in the tool',
  ])
  // Each one leads to its maker, and looking there chooses nothing.
  const tools = page.locator('.obTools'),
    chosen = () => tools.locator('[aria-pressed=true] b').allTextContents()
  assert.deepEqual(await tools.locator('a').evaluateAll((all) => all.map((a) => a.href)), [
    'https://claude.com/product/claude-code',
    'https://openai.com/codex/',
    'https://opencode.ai/',
  ])
  assert.deepEqual(await chosen(), ['OpenCode'])
  await tools.getByRole('button', { name: /Codex/ }).click()
  assert.deepEqual(await chosen(), ['Codex'])
  await button('Set up Codex').waitFor()
  await tools.getByRole('button', { name: /OpenCode/ }).click()
  await page.locator('.obRuns').getByText('curl -fsSL https://opencode.ai/v2/install | bash').waitFor()
  await button('Set up OpenCode').click()

  // There is no network.
  await says('OpenCode is not installed. The lines above say why.')
  await prints(1, 'No network')
  await shot('no-network')

  connect()
  await button('Try again').click()
  await title('Sign in with OpenCode')
  // In their own terminal, which does not know the new folder yet. Nothing runs here meanwhile.
  await says('Waiting for you to sign in. This page then continues by itself.')
  const line = await page.locator('.obRuns code').innerText()
  assert.match(
    line,
    win
      ? /^\S+\\\.opencode\\bin\\opencode\.cmd auth login$/
      : /^~\/\.opencode\/bin\/opencode auth login$/,
  )
  assert.equal(await page.locator('.terminalBox').count(), 0)
  await shot('own-terminal')

  await button('Sign in here').click()
  await prints(3, 'Press Enter')
  await page.keyboard.press('q')
  await says('You are not signed in yet.')
  await shot('not-signed-in')

  await button('Try again').click()
  await prints(4, 'Press Enter')
  await page.keyboard.press('Enter')
  await title('Open your project')
  await page.getByText('OpenCode is ready. Now choose the folder of your project.').waitFor()
  await shot('ready')

  // Nobody sees these terminals any more, so none is left.
  assert.equal(terminals.length, 4)
  await until(async () => {
    const all = await Promise.all(terminals.map((id) => w.reply({ op: 'terminalRead', id, from: 0 })))
    return all.every((x) => !x.ok)
  }, 'the terminals to close')
  assert.deepEqual(errors, [])
})

test('both commands can run in a terminal of the user, and the page goes on', async (t) => {
  const { w, connect, page, button, title, errors, terminals } = await open(t)
  const back = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await title('Use the AI you already have')
  const self = win ? 'You can also run it in Git Bash.' : 'You can also run it yourself.'
  await page.locator('.obRuns').getByText(self).waitFor()
  // Coming back without it changes nothing.
  await back()
  await page.waitForTimeout(600)
  await title('Use the AI you already have')
  connect()
  w.install()
  await back()
  await title('Sign in with OpenCode')
  await page.locator('.obRuns code').waitFor()
  // What the client keeps once somebody is signed in. Nobody comes back to the page this time.
  fs.writeFileSync(path.join(w.env.FLEDGENT_HOME, 'signed'), '')
  await title('Open your project')
  await page.getByText('OpenCode is ready. Now choose the folder of your project.').waitFor()
  assert.deepEqual([terminals, errors], [[], []])
  assert.ok(await button('Install one').isHidden())
})

test('nobody has to install anything, and can still do it later', async (t) => {
  const { page, button, title, errors, terminals } = await open(t)
  await title('Use the AI you already have')
  await button('Continue without one').click()
  await title('Open your project')
  await button('Install one').click()
  await title('Use the AI you already have')
  assert.deepEqual([terminals, errors], [[], []])
  assert.ok(await page.locator('.obTools').isVisible())
})
