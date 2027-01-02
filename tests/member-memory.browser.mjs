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

const words = async (rows) =>
  (await rows.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim())
/** The select for the members, beside what the memories are grouped by. */
const members = (p) => {
  const button = p.getByRole('group', { name: 'Grouped by' }).getByRole('button', { name: /^Members/ })
  const list = p.getByRole('dialog', { name: 'Members' })
  return { button, list, rows: list.locator('.tick'), tick: (name) => list.getByLabel(name) }
}
const toTeam = (p) =>
  p
    .locator('#agentTab-team')
    .or(p.getByRole('tab', { name: 'Team' }))
    .first()
    .click()
const openMember = async (p, name) => {
  await toTeam(p)
  await p.locator('.person .open', { hasText: name }).first().click()
}

test('one or more members are chosen right above the graph', { timeout: 60000 }, async (t) => {
  const { p, shot, titles } = await project(t)
  const { button, list, rows, tick } = members(p)
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('all')
  assert.equal(await button.innerText(), 'Members')
  await button.click()
  assert.deepEqual(await words(rows), [
    'All',
    'atlas-demo Notes of the project 2',
    'Lens Private, reads project 2',
    'Rivet Private, reads project 1',
    'Former member 1',
  ])
  assert.equal(await tick('All').isChecked(), true)
  // The same click groups them on the graph.
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('select')

  await tick('Lens').check()
  assert.deepEqual(await titles(), ['Order of a review', 'Short reviews'])
  assert.equal(await button.innerText(), 'Lens')
  assert.equal(await tick('All').isChecked(), false)
  // It has a line of its own, which says how it remembers.
  const line = p.locator('.memPlace')
  assert.match(await line.innerText(), /Lens\s+Private, reads project\s+Open in Team/)

  await tick('Rivet').check()
  assert.deepEqual(await titles(), ['Order of a review', 'Short reviews', 'Small commits'])
  assert.equal(await button.innerText(), '2 chosen')
  assert.match(await line.innerText(), /^Lens and Rivet\s*$/)
  await p.waitForTimeout(shots ? 1500 : 0)
  await shot('select-two')
  // All of them are the same as no choice.
  for (const name of ['atlas-demo', 'Former member']) await tick(name).click()
  assert.equal(await tick('All').isChecked(), true)
  assert.equal(await tick('Lens').isChecked(), false)
  await line.waitFor({ state: 'detached' })
  assert.equal((await titles()).length, 6)

  await list.getByLabel('Find a member').fill('riv')
  assert.deepEqual(await words(rows), ['Rivet Private, reads project 1'])
  await tick('Rivet').check()
  await p.keyboard.press('Escape')
  await list.waitFor({ state: 'detached' })
  assert.deepEqual(await titles(), ['Small commits'])

  // The choice stays when something else groups them, and the other filters go on with it.
  await p.getByRole('group', { name: 'Grouped by' }).getByRole('button', { name: 'Kinds' }).click()
  assert.equal(await button.innerText(), 'Rivet')
  assert.deepEqual(await titles(), ['Small commits'])
  await line.getByRole('button', { name: 'Show the notes of everyone' }).click()
  assert.equal((await titles()).length, 6)

  // A figure on the graph does the same. It lies on the canvas and leaves the pointer to it.
  await button.click()
  await p.keyboard.press('Escape')
  await p.waitForTimeout(2500)
  await shot('graph')
  const rivet = p.locator('.graphHubs > div', { hasText: 'Rivet' }).locator('.graphFace')
  const { x, y } = await rivet.boundingBox()
  await p.mouse.click(x + 12, y + 12)
  assert.deepEqual(await titles(), ['Small commits'])
  await p.waitForTimeout(shots ? 1200 : 0)
  await shot('picked')
})

test('a project without a team has no members to choose', async (t) => {
  const { p } = await project(t, { alone: true, team: false, locale: 'vi-VN' })
  const groups = p.getByRole('group', { name: 'Nhóm theo' })
  await groups.getByRole('button').first().waitFor()
  assert.deepEqual(await groups.getByRole('button').allInnerTexts(), ['Loại', 'Client'])
})

test('members can be chosen before they have a note', { timeout: 60000 }, async (t) => {
  const { w, id, p, shot, titles } = await project(t, { alone: true, modes: ['reads', 'project'] })
  const side = p.locator('.memberSide'),
    line = p.locator('.memPlace'),
    blank = p.locator('.memBook .blank')
  const { button, rows, tick } = members(p)
  const { version } = (await w.ask({ op: 'list' })).agents[0]
  await w.ask({ op: 'syncShare', id, version, on: true })
  await p.reload()
  await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
  await openMember(p, 'Lens')
  await p.waitForTimeout(shots ? 1200 : 0)
  await shot('panel-none')
  await side.getByRole('button', { name: 'Show in Memory' }).click()

  // It says why there is nothing, and what the member knows all the same.
  await blank.getByText('Lens has no notes of its own yet').waitFor()
  assert.match(await line.innerText(), /Lens\s+Private, reads project/)
  assert.equal(await button.innerText(), 'Lens')
  const hubs = (await p.locator('.graphHubs .graphName').allInnerTexts()).map((x) => x.trim())
  assert.deepEqual(hubs, ['atlas-demo 2', 'Lens', 'Rivet'])
  await p.waitForTimeout(shots ? 2500 : 0)
  await shot('none')
  await blank.getByRole('button', { name: 'Also reads 2 notes of the project' }).click()
  assert.equal((await titles()).length, 2)
  assert.match(await line.innerText(), /^Lens and atlas-demo\s*$/)

  // One that works with the memory of the project has that one.
  await button.click()
  assert.deepEqual(await words(rows), [
    'All',
    'atlas-demo Notes of the project 2',
    'Lens Private, reads project 0',
    'Rivet Project 2',
  ])
  await tick('All').check()
  await tick('Rivet').check()
  await p.keyboard.press('Escape')
  assert.match(await line.innerText(), /Rivet\s+Project/)
  assert.equal((await titles()).length, 2)

  // And back to the member.
  await line.getByRole('button', { name: 'Open in Team' }).click()
  await p.getByRole('complementary', { name: 'Rivet' }).waitFor()
})

test(
  'the panel of a member has one way to its notes, and everything else is there',
  {
    timeout: 90000,
  },
  async (t) => {
    const { w, id, p, shot, titles } = await project(t)
    const { version } = (await w.ask({ op: 'list' })).agents[0]
    await w.ask({ op: 'syncShare', id, version, on: true })
    await p.reload()
    await p.locator('.projectOpen[aria-label*="atlas-demo"]').click()
    await openMember(p, 'Lens')
    const memory = p.locator('.memberSide .memberMemory')
    await memory.getByText('Private, reads project · 2 notes').waitFor()
    await p.waitForTimeout(shots ? 1200 : 0)
    await shot('panel')
    await memory.getByRole('button', { name: 'Show in Memory' }).click()
    await p.locator('.memBook .memRow').first().waitFor()
    assert.deepEqual(await titles(), ['Order of a review', 'Short reviews'])
    await p.waitForTimeout(shots ? 2500 : 0)
    await shot('from-panel')

    // What is written down here now is a note of this member.
    const field = p.getByPlaceholder('What should Lens remember?')
    await field.fill('Ask for the log first.')
    await p.waitForTimeout(shots ? 500 : 0)
    await shot('tell')
    await field.press('Enter')
    await p.locator('.memRow', { hasText: 'Ask for the log first' }).waitFor()
    assert.equal((await titles()).length, 3)
    const own = async () => {
      const request = { op: 'list' }
      const { notes } = await w.ask({ op: 'teamMemory', id, member: 'm-lens', request })
      return notes.filter((n) => n.own).map((n) => n.text)
    }
    assert.ok((await own()).includes('Ask for the log first.'))

    // Only the user gives it to all of them, and can take that back.
    const open = p.locator('.memOpen')
    await p.locator('.memRow', { hasText: 'Ask for the log first' }).click()
    await open.getByText('Only Lens receives this note').waitFor()
    await p.waitForTimeout(shots ? 800 : 0)
    await shot('note')
    await open.getByRole('button', { name: 'Share with the project' }).click()
    await open.getByText('Only Lens receives this note').waitFor({ state: 'detached' })
    assert.ok(!(await own()).includes('Ask for the log first.'))
    await p.getByRole('button', { name: 'Undo' }).click()
    await p.waitForTimeout(600)
    assert.ok((await own()).includes('Ask for the log first.'))

    // It can become a rule of the member, which stands in its instructions then.
    await openMember(p, 'Lens')
    await memory.getByRole('button', { name: 'Show in Memory' }).click()
    await p.locator('.memRow', { hasText: 'Short reviews' }).click()
    await open.getByRole('button', { name: /^More/ }).click()
    await p.getByRole('menuitem', { name: 'Make it a rule' }).click()
    await p.getByText('Lens is changed.').waitFor()
    const { members: team } = await w.ask({ op: 'teamRead', id })
    assert.deepEqual(team[0].always, ['Only what is wrong, with the line.'])
  },
)

test('where a member keeps what it learns is one choice', { timeout: 60000 }, async (t) => {
  const { w, id, p, shot } = await project(t)
  await openMember(p, 'Lens')
  const side = p.locator('.memberSide .memberMemory')
  const mode = side.getByRole('button', { name: /^What may this member remember/ })
  const need = side.locator('.need')
  const change = async (name) => {
    await mode.click()
    await p.waitForTimeout(shots ? 300 : 0)
    if (name === 'Project') await shot('modes')
    await p
      .getByRole('menuitemradio')
      .filter({ has: p.getByText(name, { exact: true }) })
      .click()
  }
  const saved = async () => {
    const { members } = await w.ask({ op: 'teamRead', id })
    return members.find((m) => m.id === 'm-lens').memory
  }
  // Nobody shares a memory in this project yet. One click changes that.
  await mode.getByText('Private, reads project · 2 notes').waitFor()
  await need.getByText('only has its own notes').waitFor()
  await p.waitForTimeout(shots ? 800 : 0)
  await shot('mode-unshared')
  await need.getByRole('button', { name: 'Turn on one memory for all clients' }).click()
  await need.waitFor({ state: 'detached' })

  // What it has noted stays, and the page says that it is not used.
  await change('Project')
  await mode.getByText('Project', { exact: true }).waitFor()
  await side.getByRole('button', { name: 'Show in Memory' }).click()
  await p.getByText('These notes are kept, but this member does not use them now.').waitFor()
  await p.getByPlaceholder('What should they remember about atlas-demo?').waitFor()
  await p.getByRole('button', { name: 'Open in Team' }).click()
  await change('Off')
  await mode.getByText('Off', { exact: true }).waitFor()
  await change('Private')
  await mode.getByText('Private · 2 notes').waitFor()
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
  await openMember(p, 'Lens')
  await mode.waitFor()
  assert.equal(await need.getByText('Without Tool Optimization').count(), 0)
  await change('Private, reads project')
  await need.getByText('Claude Code only has the notes of the member itself').waitFor()
  await shot('mode-needs')
  await need.getByRole('button', { name: 'Turn on MCP & Skills Optimization' }).click()
  await need.getByText('Without Tool Optimization').waitFor({ state: 'detached' })
})
