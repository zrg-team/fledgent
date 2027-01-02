// The Memory page for all projects: who wrote each note, and one memory for all of them at once. It is
// the real app in a home of its own, and it needs a build and Playwright.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { home } from './home.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

/** Two projects, of which one has a note of each writer, and the page with them. */
async function open(t) {
  const w = await home(t, { claude: 'process.exit(0)', codex: 'process.exit(0)' })
  const projects = ['shop', 'blog'].map((name) => w.init(name))
  const folder = path.join(w.base, 'shop').replace(/[^a-zA-Z0-9]/g, '-'),
    put = (file, text) => w.put(`claude/projects/${folder}/memory/${file}.md`, text)
  const notes = [
    ['prices', 'Prices are in cents', 'Claude Code', ''],
    ['deploy', 'Deploys go through main', 'Codex', '  by: codex\n'],
    ['release', 'Ask before a release', 'You', '  by: user\n'],
  ]
  for (const [name, title, , by] of notes)
    put(name, `---\nname: ${name}\nmetadata:\n  type: project\n${by}---\n\n${title}.\n`)
  put('MEMORY', notes.map(([name, title]) => `- [${title}](${name}.md)\n`).join(''))
  w.start()

  const browser = await chromium.launch()
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  p.setDefaultTimeout(8000)
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') return route.fulfill({ json: await w.reply(req.postDataJSON()) })
    if (req.method() !== 'GET') return route.fulfill({ json: {} })
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|css|html)$/.test(name)) return route.abort()
    await route.fulfill({ path: 'dist/ui' + name })
  })
  await p.goto('http://localhost/')
  return { w, p, notes, projects }
}

test('notes say who wrote them, and one switch shares all projects', { timeout: 60000 }, async (t) => {
  const { w, p, notes, projects } = await open(t)
  await p.getByRole('button', { name: 'Memory', exact: true }).first().click()
  const row = (title) => p.locator('.memBook .memRow', { hasText: title })

  const one = p.locator('.memAuto', { hasText: 'One memory for all clients' }),
    shares = async () =>
      (await w.ask({ op: 'list' })).agents.map((a) => !!a.sync?.share).filter(Boolean).length
  await one.getByText('On in 0 of 2 projects').waitFor()
  await one.getByRole('switch').click()
  await one.getByText('On in 2 of 2 projects').waitFor()
  assert.equal(await shares(), projects.length)

  // Every client knows all of them now, and each row still names the one that wrote it.
  for (const [, title, who] of notes) await row(title).getByLabel(`Written by: ${who}`).waitFor()

  await one.getByRole('switch').click()
  await one.getByText('On in 0 of 2 projects').waitFor()
  assert.equal(await shares(), 0)
})

test('a client in a project shows only what it wrote there', { timeout: 60000 }, async (t) => {
  const { p, notes } = await open(t)
  await p.locator('.projectOpen[aria-label*="shop"]').click()
  await p.locator('#agentTab-memory').click()
  await p.getByRole('switch', { name: 'One memory for all clients' }).click()
  await p.getByRole('button', { name: /^Codex · 1$/ }).click()
  const panel = p.locator('.memOpen')
  await panel.getByText('All clients of this project use one memory.').waitFor()
  await panel.getByText('1 of 3').waitFor()
  const rows = panel.locator('.memRow')
  assert.deepEqual(await rows.locator('b').allInnerTexts(), [notes[1][1]])
  // Other projects, and figures of the whole computer, are for the page with all of them.
  const text = await panel.innerText()
  for (const other of ['blog', 'Knows', 'Size', 'Where it is']) assert.ok(!text.includes(other), other)
  await rows.first().click()
  await panel.getByText('Who knows it').waitFor()

  await p.getByRole('button', { name: 'Memory', exact: true }).first().click()
  await p
    .getByRole('button', { name: /^Codex · 1$/ })
    .first()
    .click()
  await panel.getByText('Where it is').waitFor()
  await panel.getByText('Knows', { exact: true }).waitFor()
})
