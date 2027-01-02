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
  ...{ look: { hat: 'hat', main }, memory: { mode: 'reads' }, prompt: 'Role', always: [] },
  skills: { project: false, own: [], off: [], texts: {} },
  servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
})
const shots = process.env.MEMORY_SHOTS

async function project(t, { locale = 'en-US', alone = false, modes = [], team = true } = {}) {
  const w = await home(t, { claude: 'process.exit(0)' })
  const id = w.init('atlas-demo')
  w.start()
  const members = [
    member('m-lens', 'Lens', '#d8a03c'),
    member('m-rivet', 'Rivet', '#4c9fe0'),
    member('m-gone', 'Ghost', '#8a5cd8'),
  ]
  for (const [at, mode] of modes.entries()) members[at].memory = { mode }
  if (!team) members.length = 0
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
  // It has a line of its own, which says how it remembers and leads back to everyone.
  const line = p.locator('.memPlace')
  assert.match(await line.innerText(), /Lens\s+Private, reads project\s+Open in Team/)
  await line.getByRole('button', { name: 'Show the notes of everyone' }).click()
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

test('a project without a team has no members to choose', async (t) => {
  const { p } = await project(t, { alone: true, team: false, locale: 'vi-VN' })
  const groups = p.getByRole('group', { name: 'Nhóm theo' })
  assert.deepEqual(await groups.getByRole('button').allInnerTexts(), ['Loại', 'Client'])
})

test('members can be chosen before they have a note', { timeout: 60000 }, async (t) => {
  const { w, id, p, shot, titles } = await project(t, { alone: true, modes: ['reads', 'project'] })
  const team = p
    .locator('#agentTab-team')
    .or(p.getByRole('tab', { name: 'Team' }))
    .first()
  const side = p.locator('.memberSide'),
    line = p.locator('.memPlace'),
    blank = p.locator('.memBook .blank')
  const open = async (name) => {
    await team.click()
    await p.locator('.person .open', { hasText: name }).first().click()
  }
  const { version } = (await w.ask({ op: 'list' })).agents[0]
  await w.ask({ op: 'syncShare', id, version, on: true })
  await p.reload()
  await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
  await open('Lens')
  await p.waitForTimeout(shots ? 1200 : 0)
  await shot('panel-none')
  await side.getByRole('button', { name: 'Show in Memory' }).click()

  // It says why there is nothing, and what the member knows all the same.
  await blank.getByText('Lens has no notes of its own yet').waitFor()
  assert.match(await line.innerText(), /Lens\s+Private, reads project/)
  const groups = p.getByRole('group', { name: 'Grouped by' })
  assert.equal(
    await groups.getByRole('button', { name: 'Members' }).getAttribute('aria-pressed'),
    'true',
  )
  const hubs = (await p.locator('.graphHubs .graphName').allInnerTexts()).map((x) => x.trim())
  assert.deepEqual(hubs, ['Everyone 2', 'Lens', 'Rivet'])
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('none')
  await blank.getByRole('button', { name: 'Also reads 2 notes of the project' }).click()
  assert.equal((await titles()).length, 2)

  // One that works with the memory of the project has that one.
  await p
    .locator('.memBook')
    .getByRole('button', { name: /^Filter by/ })
    .first()
    .click()
  const who = p.getByRole('group', { name: 'Members' }).last()
  assert.deepEqual(
    (await who.getByRole('button').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()),
    ['Everyone 2', 'Lens 0', 'Rivet 2'],
  )
  await shot('none-filter')
  await who.getByRole('button', { name: 'Rivet' }).click()
  await p.keyboard.press('Escape')
  assert.match(await line.innerText(), /Rivet\s+Project/)
  assert.equal((await titles()).length, 2)
  await shot('none-project')

  // And back to the member.
  await line.getByRole('button', { name: 'Open in Team' }).click()
  await p.getByRole('complementary', { name: 'Rivet' }).waitFor()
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

  await side.getByRole('button', { name: 'Show in Memory' }).click()
  await p.locator('.memBook .memRow').first().waitFor()
  assert.deepEqual(await titles(), ['Order of a review', 'Short reviews', 'Third'])
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('from-panel')
})

test('where a member keeps what it learns is one choice', { timeout: 60000 }, async (t) => {
  const { w, id, p, shot } = await project(t)
  await p
    .locator('#agentTab-team')
    .or(p.getByRole('tab', { name: 'Team' }))
    .first()
    .click()
  await p.locator('.person .open', { hasText: 'Lens' }).first().click()
  const side = p.locator('.memberSide')
  const line = side.locator('.memberPart .memberLine', { hasText: 'Memory' }).first()
  await line.getByText('Private, reads project · 2 notes').waitFor()
  await line.click()
  const mode = side.getByRole('button', { name: /^What may this member remember/ })
  const own = side.locator('.memberMap'),
    need = side.locator('.need')
  const change = async (name) => {
    await mode.click()
    await p.waitForTimeout(shots ? 300 : 0)
    if (name === 'Project') await shot('modes')
    await p
      .getByRole('menuitemradio')
      .filter({ has: p.getByText(name, { exact: true }) })
      .click()
    await mode.getByText(name, { exact: true }).waitFor()
  }
  const saved = async () => {
    const { members } = await w.ask({ op: 'teamRead', id })
    return members.find((m) => m.id === 'm-lens').memory
  }
  // Nobody shares a memory in this project yet. One click changes that.
  await need.getByText('only has its own notes').waitFor()
  await need.getByRole('button', { name: 'Turn on one memory for all clients' }).click()
  await need.waitFor({ state: 'detached' })
  await side.getByRole('button', { name: /^From the project/ }).waitFor()
  await p.waitForTimeout(shots ? 2000 : 0)
  await shot('mode-reads')

  await change('Project')
  await own.waitFor({ state: 'detached' })
  await side.getByText('2 notes of its own are kept, but not used now.').waitFor()
  assert.equal(await side.getByRole('button', { name: 'Add a note' }).count(), 0)
  await side.getByRole('button', { name: /^From the project/ }).click()
  await side.locator('.kitShared').getByText('Prices are in cents.').waitFor()
  await shot('mode-project')
  await change('Off')
  await side.locator('.kitShared').waitFor({ state: 'detached' })
  await shot('mode-off')
  await change('Private')
  await own.waitFor()
  assert.equal(await side.locator('.memberNotes .memberNote').count(), 2)
  assert.equal(await side.getByRole('button', { name: /^From the project/ }).count(), 0)
  await p.waitForTimeout(500)
  assert.deepEqual(await saved(), { mode: 'private' })

  // Without both optimizations only a client that keeps the notes itself has some. The member here
  // works with that one.
  for (const op of ['freehand', 'onDemand']) {
    const { version } = (await w.ask({ op: 'list' })).agents[0]
    await w.ask({ op, id, version, enabled: false })
  }
  await p.reload()
  await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
  await p
    .locator('#agentTab-team')
    .or(p.getByRole('tab', { name: 'Team' }))
    .first()
    .click()
  await p.locator('.person .open', { hasText: 'Lens' }).first().click()
  await line.waitFor()
  if ((await line.getAttribute('aria-expanded')) !== 'true') await line.click()
  await mode.waitFor()
  assert.equal(await need.getByText('Without Tool Optimization').count(), 0)
  await change('Private, reads project')
  await need.getByText('Claude Code only has the notes of the member itself').waitFor()
  await shot('mode-needs')
  await need.getByRole('button', { name: 'Turn on MCP & Skills Optimization' }).click()
  await need.getByText('Without Tool Optimization').waitFor({ state: 'detached' })
})
