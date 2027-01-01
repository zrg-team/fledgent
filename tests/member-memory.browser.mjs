// The Memory page of a project with a team: what each member has noted for itself, and what is for
// everyone. It is the real app in a home of its own, and it needs a build and Playwright.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { home } from './home.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const member = (id, name, main) => ({
  ...{ id, name, client: 'claude', title: 'Reviewer', role: 'reviewer', defaults: 'reviewer@1' },
  ...{ look: { hat: 'hat', main }, memory: { project: true }, prompt: 'Role', always: [] },
  skills: { project: false, own: [], off: [], texts: {} },
  servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
})
const shots = process.env.MEMORY_SHOTS

async function project(t, { locale = 'en-US', alone = false } = {}) {
  const w = await home(t, { claude: 'process.exit(0)' })
  const id = w.init('atlas-demo')
  w.start()
  const members = [
    member('m-lens', 'Lens', '#d8a03c'),
    member('m-rivet', 'Rivet', '#4c9fe0'),
    member('m-gone', 'Ghost', '#8a5cd8'),
  ]
  const book = await w.ask({ op: 'teamSave', id, revision: 0, members })
  const note = (who, title, text) =>
    w.ask({ op: 'teamMemory', id, member: who, request: { op: 'add', title, text } })
  const save = (text) =>
    w.ask({ op: 'memorySave', place: id, kind: 'project', clients: ['claude'], text })
  await save('Prices are in cents.')
  await save('Releases go out on Monday.')
  if (!alone) {
    await note('m-lens', 'Short reviews', 'Only what is wrong, with the line.')
    await note(
      'm-lens',
      'Order of a review',
      'Security first, then the tests. See [[short-reviews]] and [[prices-are-in-cents]].',
    )
    await note('m-rivet', 'Small commits', 'One change in each of them.')
    await note('m-gone', 'Old habit', 'From somebody who has left.')
  }
  await w.ask({ op: 'teamSave', id, revision: book.revision, members: members.slice(0, 2) })

  const browser = await chromium.launch()
  const p = await browser.newPage({ locale, viewport: { width: 1440, height: 900 } })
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
  await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
  await p.locator('#agentTab-memory').click()
  await p.locator('.memBook .memRow').first().waitFor()
  const shot = async (name) => shots && p.screenshot({ path: path.join(shots, name + '.png') })
  const titles = async () =>
    (await p.locator('.memBook .memRow b').allInnerTexts()).map((text) => text.trim()).sort()
  return { w, id, p, shot, titles }
}

test('the notes of one member are a choice, and a group on the graph', { timeout: 60000 }, async (t) => {
  const { p, shot, titles } = await project(t)
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('all')
  const filter = p
    .locator('.memBook')
    .getByRole('button', { name: /^Filter by/ })
    .first()
  await filter.click()
  const who = p.getByRole('group', { name: 'Members' }).last()
  assert.deepEqual(
    (await who.getByRole('button').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()),
    ['Everyone 2', 'Lens 2', 'Rivet 1', 'Former member 1'],
  )
  await p.waitForTimeout(shots ? 400 : 0)
  await shot('filter')
  await who.getByRole('button', { name: 'Lens' }).click()
  await p.keyboard.press('Escape')
  assert.deepEqual(await titles(), ['Order of a review', 'Short reviews'])
  await p.locator('.filtered').getByRole('button', { name: /Lens/ }).click()
  assert.equal((await titles()).length, 6)

  const groups = p.getByRole('group', { name: 'Grouped by' })
  await groups.getByRole('button', { name: 'Members' }).click()
  // The dots need a moment until they rest.
  await p.waitForTimeout(2500)
  await shot('graph')
  // A hub lies on the canvas and leaves the pointer to it. The one in the middle is for everyone.
  const rivet = p.locator('.graphHubs > div', { hasText: 'Rivet' }).locator('.graphFace')
  const { x, y } = await rivet.boundingBox()
  await p.mouse.click(x + 12, y + 12)
  assert.deepEqual(await titles(), ['Small commits'])
  await shot('picked')
})

test('a project whose members have no notes has nothing to choose there', async (t) => {
  const { p } = await project(t, { alone: true, locale: 'vi-VN' })
  const groups = p.getByRole('group', { name: 'Nhóm theo' })
  assert.deepEqual(await groups.getByRole('button').allInnerTexts(), ['Loại', 'Client'])
  await p
    .locator('.memBook')
    .getByRole('button', { name: /^Lọc theo/ })
    .first()
    .click()
  assert.equal(await p.getByRole('group', { name: 'Thành viên' }).count(), 0)
})

test('the panel of a member shows its memory as the same graph', { timeout: 60000 }, async (t) => {
  const { w, id, p, shot, titles } = await project(t)
  await p
    .locator('#agentTab-team')
    .or(p.getByRole('tab', { name: 'Team' }))
    .first()
    .click()
  await p.locator('.person .open', { hasText: 'Lens' }).first().click()
  const side = p.locator('.memberSide')
  await side.locator('.memberPart .memberLine', { hasText: 'Memory' }).click()
  const map = side.locator('.memberMap')
  await map.locator('.graphFace').first().waitFor()
  const hubs = async () => (await map.locator('.graphName').allInnerTexts()).map((x) => x.trim())
  assert.deepEqual(await hubs(), ['Lens 2', 'Everyone 1'])
  await p.waitForTimeout(2500)
  await map.scrollIntoViewIfNeeded()
  await shot('panel')

  // A row opens its note, and so does its dot. The arrow keys go from dot to dot.
  const rows = side.locator('.memberNotes .memberNote')
  assert.equal(await rows.count(), 2)
  await rows.filter({ hasText: 'Short reviews' }).getByRole('button').first().click()
  const open = side.locator('.memberNotes [data-chosen]')
  assert.match(await open.locator('[role=textbox]').last().innerText(), /Only what is wrong/)
  await shot('panel-open')
  await open.getByRole('button').first().click()
  assert.equal(await open.count(), 0)

  // What a session writes meanwhile comes to both of them by itself.
  const more = { op: 'add', title: 'Third', text: 'Ask for the log. See [[short-reviews]].' }
  await w.ask({ op: 'teamMemory', id, member: 'm-lens', request: more })
  await rows.filter({ hasText: 'Third' }).waitFor({ timeout: 20000 })
  assert.deepEqual(await hubs(), ['Lens 3', 'Everyone 1'])

  await map.getByRole('button', { name: 'Show in Memory' }).click()
  await p.locator('.memBook .memRow').first().waitFor()
  assert.deepEqual(await titles(), ['Order of a review', 'Short reviews', 'Third'])
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('from-panel')
})
