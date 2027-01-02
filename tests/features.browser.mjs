// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { home } from './home.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href

const demand = 'MCP & Skills Optimization',
  bash = 'Built-in Tool Optimization (Freehand)',
  letters = 'Messages between sessions'

test('each optional feature has a switch of its own, the same everywhere', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(9000)
  await page.goto(preview, { waitUntil: 'commit' })
  await page.locator('.sideAgents .sideItem').first().click()
  const card = (name) => page.locator('.feature').and(page.getByRole('region', { name })),
    row = (name) => page.locator('.autoMore').getByRole('switch', { name }),
    isOn = async (what, on) => what.and(page.locator(`[aria-checked=${on}]`)).waitFor(),
    turn = (name) => card(name).getByRole('switch')
  /** All of them as they are now, so that a switch that changes another one is found. */
  const all = async (...on) => {
    on.push(true)
    for (const [i, name] of [demand, bash, 'Tasks', letters].entries()) await isOn(turn(name), on[i])
    assert.equal(await page.locator('.barFacts').textContent(), `${on.filter(Boolean).length} of 4 on`)
  }

  await page.locator('#agentTab-features').click()
  await card(demand).waitFor()
  assert.deepEqual(await page.locator('.feature h2').allTextContents(), [demand, bash, 'Tasks', letters])
  for (const on of [true, false]) {
    if ((await turn(demand).getAttribute('aria-checked')) !== String(on)) await turn(demand).click()
    for (const tools of [false, true, false]) {
      if ((await turn(bash).getAttribute('aria-checked')) !== String(tools)) await turn(bash).click()
      await all(on, tools, true)
    }
  }

  // Off, the clients start the servers themselves, and the page of the servers says what that costs.
  await page.locator('#agentTab-mcp').click()
  const notice = page.locator('.notice')
  await notice.getByText(/^MCP & Skills Optimization is off, so each client starts/).waitFor()
  await page.locator('#agentTab-features').click()
  await turn('Tasks').click()
  await page.locator('#agentTab-tasks[data-off]').waitFor()
  assert.equal(await card('Tasks').getByRole('button', { name: 'Open the board' }).count(), 0)
  await all(false, false, false)

  // Both cards open one map, also while they are off, with their own half marked. It leads back here.
  const bar = (name) => page.locator('.barSwitch').getByRole('switch', { name }),
    marked = page.locator('.node[data-chosen] .nodeHead strong'),
    back = () => page.locator('.bread').getByRole('button', { name: 'Features' }).click(),
    openMap = (name) => card(name).getByRole('button', { name: 'Open the tool map' }).click()
  await openMap(bash)
  assert.equal(await page.locator('#agentTab-features').getAttribute('aria-selected'), 'true')
  await page.locator('.bread', { hasText: 'Tool Optimization' }).waitFor()
  await marked.getByText('Built-in tools', { exact: true }).waitFor()
  await isOn(bar(demand), false)
  await bar(bash).click()
  await isOn(bar(bash), true)
  await back()
  await all(false, true, false)
  await openMap(demand)
  await marked.getByText('MCP & Skills', { exact: true }).waitFor()
  await bar(demand).click()
  await isOn(bar(demand), true)
  await isOn(bar(bash), true)
  await back()
  await all(true, true, false)

  // Auto learn has all of them behind one closed line.
  await page.locator('.autoButton').click()
  const more = page.locator('.autoMore')
  assert.equal(await more.getAttribute('open'), null)
  assert.equal(await row(demand).isVisible(), false)
  assert.match(await more.locator('summary').textContent(), /Features\s*3 of 4 on/)
  await more.locator('summary').click()
  await isOn(row(bash), true)
  await row('Tasks').click()
  await isOn(row('Tasks'), true)
  await row(bash).click()
  await isOn(row(bash), false)
  await isOn(row(demand), true)
  await page.keyboard.press('Escape')
  await all(true, false, true)
  await page.locator('#agentTab-tasks:not([data-off])').waitFor()
})

test('a switch reaches the program, and nothing in the clients changes', async (t) => {
  const w = await home(t, { claude: `console.log('2.1.0')` })
  // One server that can be routed, and one with a list of tools that only Fledgent can keep to for others.
  w.put('claude/.claude.json', JSON.stringify({ mcpServers: { docs: { command: 'docs' } } }))
  w.put('codex/config.toml', `[mcp_servers.few]\ncommand = 'few'\nenabled_tools = ['a']\n`)
  const files = () =>
    ['claude/.claude.json', 'codex/config.toml'].map((x) => fs.readFileSync(join(w.base, x), 'utf8'))
  const before = files()
  const id = w.init('alpha')
  w.start()
  const project = async () => (await w.ask({ op: 'list' })).agents.find((a) => a.id === id)
  const settings = async () => {
    const { onDemand, freehand } = (await project()).settings
    return [onDemand, freehand]
  }
  assert.deepEqual(await settings(), ['all', false])

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 860 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.route('**/*', async (route) => {
    const request = route.request(),
      { host, pathname } = new URL(request.url())
    if (host !== 'localhost') return route.abort()
    if (pathname === '/rpc') return route.fulfill({ json: await w.reply(request.postDataJSON()) })
    const name = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|html|css)$/.test(name)) return route.abort()
    return route.fulfill({ path: join(resolve('dist/ui'), name) })
  })
  await page.goto('http://localhost/')
  await page.locator('.projectOpen').first().click()
  await page.locator('#agentTab-features').click()
  const card = (name) => page.locator('.feature').and(page.getByRole('region', { name })),
    turn = (name) => card(name).getByRole('switch'),
    isOn = (name, on) =>
      turn(name)
        .and(page.locator(`[aria-checked=${on}]`))
        .waitFor()
  await isOn(demand, true)
  await isOn(bash, false)
  await isOn('Tasks', false)

  await turn(bash).click()
  await isOn(bash, true)
  assert.deepEqual(await settings(), ['all', true])
  await turn(demand).click()
  await isOn(demand, false)
  assert.deepEqual(await settings(), ['off', true])
  await card(bash).getByRole('button', { name: 'Open the tool map' }).click()
  const bar = page.locator('.barSwitch').getByRole('switch', { name: bash })
  await bar.click()
  await bar.and(page.locator('[aria-checked=false]')).waitFor()
  assert.deepEqual(await settings(), ['off', false])

  // The popover of Auto learn changes the same.
  await page.locator('.autoButton').click()
  await page.locator('.autoMore summary').click()
  await page.locator('.autoMore').getByRole('switch', { name: 'Tasks' }).click()
  await page.locator('#agentTab-tasks:not([data-off])').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.bread').getByRole('button', { name: 'Features' }).click()
  await isOn('Tasks', true)
  await isOn(demand, false)
  await isOn(bash, false)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })

  // No switch has shared a server of one client with the others.
  const shared = async () =>
    (await project()).freehand.routes.filter((r) => r.enabled).map((r) => r.name)
  assert.deepEqual(await shared(), [])

  // One that only works on demand is named once it is shared, with both ways out.
  const { freehand, version } = await project()
  const { key } = freehand.routes.find((r) => r.name === 'few')
  await w.ask({ op: 'route', id, version, key, enabled: true })
  await card(demand)
    .getByText(/^1 server only works with MCP & Skills Optimization/)
    .waitFor()
  await page.locator('#agentTab-mcp').click()
  await page.getByText(/^few only works with MCP & Skills Optimization/i).waitFor()
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-mcp.png') })
  await page.getByRole('button', { name: 'Turn this server off' }).click()
  await page.getByText(/^few only works with/i).waitFor({ state: 'detached' })
  assert.deepEqual(await shared(), [])
  assert.deepEqual(files(), before)
  assert.deepEqual(errors, [])
})
