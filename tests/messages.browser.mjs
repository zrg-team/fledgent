// Optional, like tasks.browser.mjs. Build the app first and provide Playwright with Chromium.
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { project } from './messageClients.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const preview = pathToFileURL(resolve('dist/preview.html')).href
const name = 'Messages between sessions'

async function visit(t, size, locale = 'en-US') {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale, viewport: size })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  return { page, errors }
}
const shot = async (page, part) =>
  process.env.SHOT && page.screenshot({ path: process.env.SHOT.replace('.png', `-${part}.png`) })

/** The page with the real app behind it, in the project. */
async function app(t, w) {
  const { page, errors } = await visit(t, { width: 1280, height: 860 })
  await page.route('**/*', async (route) => {
    const request = route.request(),
      { host, pathname } = new URL(request.url())
    if (host !== 'localhost') return route.abort()
    if (pathname === '/rpc') return route.fulfill({ json: await w.reply(request.postDataJSON()) })
    const file = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|html|css)$/.test(file)) return route.abort()
    return route.fulfill({ path: join(resolve('dist/ui'), file) })
  })
  await page.goto('http://localhost/')
  await page.locator('.projectOpen').first().click()
  return { page, errors }
}

test('the page of a project shows who writes to whom', async (t) => {
  const { page, errors } = await visit(t, { width: 1280, height: 860 })
  await page.goto(preview, { waitUntil: 'commit' })
  await page.locator('.sideAgents .sideItem').first().click()
  await page.locator('#agentTab-features').click()
  await page.getByRole('region', { name }).getByRole('button', { name: 'Show messages' }).click()
  // It fills the page and leads back, like the page of every other feature.
  assert.equal(await page.locator('#agentTab-features').getAttribute('aria-selected'), 'true')
  await page.locator('.bread').getByRole('button', { name: 'Features' }).waitFor()
  const talks = page.getByRole('navigation', { name: 'Conversations' }).getByRole('button')
  assert.equal(await talks.count(), 3)
  await talks.filter({ hasText: 'Build the projects page' }).click()
  const said = page.locator('.msSaid > li')
  assert.deepEqual(await said.evaluateAll((all) => all.map((x) => x.dataset.side)), [
    'left',
    'right',
    'left',
  ])
  assert.ok(await page.locator('.msSaid').getByText('Please show it on the page.').isVisible())

  // Without a limit at first, and a limit is one choice away.
  const limit = page.locator('.barSwitch select')
  assert.equal(await limit.inputValue(), '')
  await limit.selectOption('5')
  await page.waitForFunction(() => document.querySelector('.barSwitch select').value === '5')

  // One click stops them, and what waits is not delivered.
  await talks.first().click()
  await said.getByText('Waiting until you have answered the question of that session').waitFor()
  await page.getByRole('switch', { name }).click()
  await said.getByText('Not delivered: messages were turned off').waitFor()
  await said.getByRole('button', { name: 'Delete this message' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.msTalks button').length === 2)

  // A small window shows one conversation, and the others are in a list that opens.
  await page.setViewportSize({ width: 520, height: 760 })
  const pick = page.locator('.msPick')
  await pick.waitFor()
  assert.equal(await page.locator('.msTalks').isVisible(), false)
  const { x, width } = await pick.boundingBox()
  assert.ok(x + width <= 520, 'the list is in the window')
  assert.deepEqual(errors, [])
})

test('the user sees, allows and deletes messages where they work', { timeout: 180000 }, async (t) => {
  const w = await project(t, false)
  const { page, errors } = await app(t, w)

  // Off at first: the card is there, and the page says what it is and turns it on.
  await page.locator('#agentTab-features').click()
  const card = page.getByRole('region', { name })
  await card.getByRole('switch').and(page.locator('[aria-checked=false]')).waitFor()
  await card.getByRole('button', { name: 'Show messages' }).click()
  await page.getByRole('heading', { name: 'Messages are off' }).waitFor()
  await shot(page, 'off')
  await page.getByRole('button', { name: 'Turn on messages' }).click()
  await page.getByRole('heading', { name: 'No messages yet' }).waitFor()

  const from = await w.open('claude', 'Load the list faster')
  const to = await w.open('codex', 'Build the page, take your time')
  await w.send(from, to, 'The field is called `status`.')
  await w.message('The field is called `status`.', 'waiting')
  await page.locator('.msSaid').getByText('The field is called').waitFor()
  await shot(page, 'page')
  // It has no place in the other session yet, and its button opens that session as it is.
  await page.locator('.msSaid').getByRole('button', { name: /^Build the page/ }).click()
  await page.locator('.tmPane').and(page.getByLabel('Build the page')).first().waitFor()
  assert.equal(await page.locator('.tmPane [data-hit]').count(), 0)

  // Both sessions show it above their terminal, each with the way to the other one.
  await page.locator('#agentTab-agentTerminals').click()
  const row = (text) => page.locator('.slRow').filter({ hasText: text }).first()
  const strip = page.locator('.msStrip')
  await row('Build the page').click()
  await strip.getByRole('button', { name: 'Load the list faster' }).waitFor()
  await strip.getByText('Waits for its turn').waitFor()
  await strip.getByRole('button', { name: 'Load the list faster' }).click()
  await strip.getByRole('button', { name: /^Build the page/ }).waitFor()
  await shot(page, 'strip')
  await strip.getByRole('button', { name: '1 message' }).click()
  await strip.getByRole('button', { name: 'Delete this message' }).click()
  await strip.waitFor({ state: 'detached' })
  w.put('go', '')
  assert.deepEqual(w.got(to), [])

  // At a limit of the user the session asks, and one click lets it go on.
  await w.set('messageLimit', { most: 1 })
  await w.send(from, to, 'First')
  await w.message('First', 'delivered')
  await w.send(from, to, 'Second')
  await strip.and(page.locator('[data-ask]')).waitFor()
  await shot(page, 'limit')
  await strip.getByRole('button', { name: 'Allow 1 more' }).click()
  await w.message('Second', 'delivered')
  assert.equal(w.got(to).length, 2)

  // One that has ended gets nothing until the user continues it.
  await w.set('messageLimit', { most: null })
  await w.ask({ op: 'terminalClose', id: to })
  assert.match((await w.send(from, to, 'Too late')).out, /has ended/)
  await strip.getByText('Not delivered: that session has ended').waitFor()
  await shot(page, 'ended')
  await strip.getByRole('button', { name: 'Continue that session' }).click()
  await w.message('Too late', 'delivered')
  assert.deepEqual(errors, [])
})

test('every message leads to its place in the session', { timeout: 180000 }, async (t) => {
  const w = await project(t)
  const from = await w.open('claude', 'Load the list faster'),
    to = await w.open('codex', 'Build the page')
  await w.sendAsAgent(from, to, 'The field is called `status`.')
  await w.message('The field is called `status`.', 'delivered')
  for (const text of ['It comes with every row.', 'It is never empty.']) {
    await w.sendAsAgent(from, to, text)
    await w.message(text, 'delivered')
  }
  const { page, errors } = await app(t, w)
  const show = async () => {
    await page.locator('#agentTab-features').click()
    await page.getByRole('region', { name }).getByRole('button', { name: 'Show messages' }).click()
    await said.first().waitFor()
  }
  const said = page.locator('.msSaid > li'),
    head = page.locator('.msTalk > header'),
    pane = page.locator('.tmPane'),
    /** The row that a click has led to. */
    hit = pane.locator('[data-hit]')
  await show()
  // Both sessions can be opened from the line above, each with an icon that says so.
  assert.equal(await head.locator('button .msGo svg').count(), 2)
  // Each message has both: the session that sent it, and the one that it was for.
  assert.equal(await said.locator('button .msGo svg').count(), 6)
  await shot(page, 'icons')
  await head.getByRole('button', { name: /^Build the page/ }).click()
  await pane.and(page.getByLabel('Build the page')).first().waitFor()
  assert.equal(await hit.count(), 0)

  // A message opens the session that wrote it, at the command that sent it.
  await show()
  await said
    .nth(1)
    .getByRole('button', { name: /^Load the list faster/ })
    .click()
  await hit.getByText('It comes with every row.').waitFor()
  assert.equal(await hit.count(), 1)
  await shot(page, 'place')
  await page.getByRole('button', { name: /Back to the terminal/ }).click()
  await hit.waitFor({ state: 'detached' })

  // Its other button opens the session that got it, at the place where it arrived.
  await show()
  await said.nth(1).getByRole('button', { name: /^Build the page/ }).click()
  await hit.getByText('Message from').waitFor()
  await hit.getByText('It comes with every row.').waitFor()
  assert.equal(await hit.count(), 1)

  await page.locator('.slRow').filter({ hasText: 'Load the list faster' }).first().click()
  // Above the terminal it names the other session, and leads to where it arrived there.
  await page.locator('.msStrip').getByRole('button', { name: '3 messages' }).click()
  const row = page.locator('.msList > li').filter({ hasText: 'The field is called' })
  await row.getByRole('button', { name: /^Build the page/ }).click()
  await hit.getByText('The field is called').waitFor()
  await hit.getByText('Message from').waitFor()
  await shot(page, 'arrived')

  // It works as well after the terminal is gone.
  await w.ask({ op: 'terminalClose', id: from })
  await show()
  await said
    .nth(2)
    .getByRole('button', { name: /^Load the list faster/ })
    .click()
  await hit.getByText('It is never empty.').waitFor()
  await page.getByRole('button', { name: 'Continue session' }).waitFor()
  await show()
  await head.getByRole('button', { name: /^Load the list faster/ }).click()
  await page.getByRole('button', { name: 'Continue session' }).waitFor()
  assert.deepEqual(errors, [])
})

test('an agent of the team is shown with its picture and its name', { timeout: 120000 }, async (t) => {
  const w = await project(t)
  const lens = {
    ...{ id: 'm-lens', name: 'Lens', title: 'Reviewer', role: 'reviewer', defaults: 'reviewer@1' },
    ...{ look: { hat: 'hat', main: '#d8a03c' }, memory: { mode: 'reads' }, prompt: 'Role', always: [] },
    skills: { project: false, own: [], off: [], texts: {} },
    servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
  }
  const { revision } = await w.ask({ op: 'teamSave', id: w.id, revision: 0, members: [lens] })
  const from = await w.open('codex', 'Review the page', lens.id),
    to = await w.open('claude', 'Build the page')
  await w.send(from, to, 'The button has no name.')
  await w.message('The button has no name.', 'delivered')
  // The other agent reads it as well.
  assert.match(w.got(to)[0].text, /From: .*Lens, /)

  const { page, errors } = await app(t, w)
  await page.locator('#agentTab-features').click()
  await page.getByRole('region', { name }).getByRole('button', { name: 'Show messages' }).click()
  for (const part of ['.msTalks', '.msTalk > header', '.msSaid']) {
    const agent = page.locator(part).locator('.msAgent')
    await agent.locator('svg.member').waitFor()
    assert.equal(await agent.count(), 1, 'the other session has no agent')
    assert.equal((await agent.innerText()).trim(), 'Lens')
  }
  await shot(page, 'agent')
  // The same above the terminal of the session that got it.
  await page.locator('#agentTab-agentTerminals').click()
  await page.locator('.slRow').filter({ hasText: 'Build the page' }).first().click()
  await page.locator('.msStrip .msAgent svg.member').waitFor()
  await shot(page, 'agent-strip')
  // One that has left the team keeps its name.
  await w.ask({ op: 'teamSave', id: w.id, revision, members: [] })
  await page.reload()
  await page.locator('.msStrip .msAgent, .projectOpen').first().waitFor()
  if (await page.locator('.projectOpen').count()) await page.locator('.projectOpen').first().click()
  await page.locator('#agentTab-features').click()
  await page.getByRole('region', { name }).getByRole('button', { name: 'Show messages' }).click()
  await page.locator('.msSaid .msAgent').getByText('Lens').waitFor()
  assert.equal(await page.locator('.msSaid .msAgent svg').count(), 0)
  assert.deepEqual(errors, [])
})

test(
  'Restart and resend requires confirmation and targets only the old recipient',
  { timeout: 150000 },
  async (t) => {
    const w = await project(t)
    const from = await w.open('claude', 'Check prices')
    const to = await w.open('codex', 'Build the page, take your time')
    const text = 'Here is the price list'
    await w.send(from, to, text)
    const m = await w.message(text, 'waiting')
    // The fixture is current. Reproduce the delivery result returned by an older client.
    const db = new DatabaseSync(join(w.env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    try {
      db.prepare("UPDATE session_messages SET state='failed',why='old',changed=? WHERE id=?").run(
        Date.now(),
        m.id,
      )
    } finally {
      db.close()
    }
    w.put('go', '')
    assert.equal((await w.reply({ op: 'messageAgain', id: m.id, restart: from })).ok, false)
    const { page, errors } = await app(t, w)
    await page.locator('#agentTab-features').click()
    await page.getByRole('region', { name }).getByRole('button', { name: 'Show messages' }).click()
    const restart = page.locator('.msSaid').getByRole('button', { name: 'Restart and resend' })
    await restart.click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    assert.equal((await w.message(text, 'failed')).to.terminal, to)
    await restart.click()
    await dialog.getByRole('button', { name: 'Restart and resend' }).click()
    await dialog.waitFor({ state: 'detached' })
    const delivered = await w.message(text, 'delivered')
    assert.notEqual(delivered.to.terminal, to)
    assert.equal(delivered.from.terminal, from)
    assert.equal(w.got(delivered.to.terminal).length, 1)
    assert.deepEqual(errors, [])
  },
)
