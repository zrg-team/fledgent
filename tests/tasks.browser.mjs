// Optional end-to-end test. Build Fledgent, make Playwright and its Chromium
// browser available, then run node --test tests/tasks.browser.mjs.
// Only HTTP transport is substituted. The app, files and PTY are real.
// Both the session log and CLI are fixtures in an isolated home.
import { home, until } from './home.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
async function project(t, rich = false) {
  // After hooks run in registration order. Stop browser polling before home closes the RPC pipe.
  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const w = await home(t, {
    codex: `
const fs=require('fs')
if(process.argv.includes('mcp')){console.log('[]'); process.exit(0)}
if(process.argv.includes('--version')){console.log('codex-cli 0.135.0'); process.exit(0)}
fs.writeFileSync('received.json', JSON.stringify(process.argv))
process.stdout.write('Codex fixture ready\\r\\n')
process.stdin.on('data',chunk=>{fs.appendFileSync('test-input.log',chunk)})
setInterval(()=>{},2000)
`,
  })
  if (rich) {
    w.put('atlas-demo/src/team.ts', 'export const team = []')
    fs.mkdirSync(path.join(w.base, 'atlas-demo/src/Team Notes'), { recursive: true })
    w.put('atlas-demo/docs/Team Notes/roles.md', 'Role descriptions')
    w.put(
      'atlas-demo/.claude/skills/team-audit/SKILL.md',
      '---\nname: team-audit\ndescription: Review team agents and project permissions.\n---\nCheck every team member and their assigned roles.\n',
    )
    w.put(
      'atlas-demo/.tasks/t-044.md',
      '---\ntype: task\ntitle: Design the team roster\n---\n\nTeam list\n',
    )
  }
  const id = w.init('atlas-demo'),
    key = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001'
  const session = w.talk(key, w.dir('atlas-demo'), ['Review search results'])
  w.start()
  if (rich)
    await w.ask({
      op: 'memorySave',
      place: id,
      kind: 'feedback',
      clients: ['codex'],
      text: 'Remember team roles for this project.',
    })
  const p = await browser.newPage({ viewport: { width: 1460, height: 932 } }),
    l = (s) => p.locator(s),
    b = (name, s = 'body') => l(s).getByRole('button', { name, exact: true }).first()
  const errors = []
  p.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  p.setDefaultTimeout(5200)
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.host !== 'localhost') return route.abort()
    if (url.pathname === '/rpc') {
      const msg = req.postDataJSON()
      return route.fulfill({ json: await w.reply(msg) })
    }
    if (req.method() !== 'GET') return route.fulfill({ json: {} })
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    if (!/^\/(parts\/)?[\w.-]+\.(js|css|html)$/.test(name)) return route.abort()
    await route.fulfill({ path: 'dist/ui' + name })
  })
  await p.goto('http://localhost/')
  await l('.projectOpen').first().click()
  await l('.agentHead').waitFor()
  return { w, id, session, key, p, l, b, errors }
}
test(
  'session compacts are readable everywhere and become a file only when used',
  { timeout: 55000 },
  async (t) => {
    const { w, id, session, key, p, l, b, errors } = await project(t)
    const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
    const compact = (content) =>
      fs.appendFileSync(
        session,
        JSON.stringify({
          sessionId: key,
          cwd: w.dir('atlas-demo'),
          timestamp: new Date().toISOString(),
          type: 'user',
          isCompactSummary: true,
          message: { role: 'user', content },
        }) + '\n',
      )
    const newest = 'Keep the selected search result on reload.'
    compact('Old search summary.')
    compact(newest)
    compact(' ')
    await l('#agentTab-agentTerminals').click()
    await b('Handoffs', '.tmList').click()
    const card = l('dialog .ftNote')
    await card.getByText(newest).waitFor()
    assert.equal(await card.count(), 1)
    assert.match(await card.innerText(), /Latest compact/)
    await card.locator('.ftName').click()
    const marker = l('.tmPane .tkLooked').filter({ hasText: 'Conversation compacted' }).last()
    await marker.locator('summary').click()
    await marker.getByText(newest).waitFor()
    await b('Handoff', '.tmPane').click()
    await card.locator('.ftExcerpt').click()
    assert.equal(await l('dialog .ftRaw').innerText(), newest)
    await b('Close', 'dialog').click()
    assert.equal((await files()).length, 0)

    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await l('#agentTab-tasks').click()
    await b('New task').click()
    await l('dialog [aria-label="Task title"]').fill('Keep selection')
    await b('Create task').click()
    await b('Link run').click()
    await b('Link run', 'dialog').click()
    await b('Close', 'dialog').click()
    await l('.ftPanel .ftNote').getByText(newest).waitFor()
    const later = 'Check keyboard navigation after reload.'
    compact(later)
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await l('.ftPanel .ftNote').getByText(later).waitFor()
    await b('New run', '.ftNote').click()
    assert((await l('.startDialog textarea').inputValue()).includes(later))
    await p.keyboard.press('Escape')
    await l('.startDialog').waitFor({ state: 'detached' })
    assert.equal((await files()).length, 0)
    await b('New run', '.ftNote').click()
    await l('dialog').getByText('Codex', { exact: true }).click()
    await l('dialog button.primary').click()
    await until(async () => (await files()).length === 1, 'automatic copy after starting a run', 15000)
    const [copy] = await files()
    assert.equal(copy.name, 'claude-' + key + '.md')
    assert(copy.text.includes(later))
    assert.match(copy.text, /t-001\.md/)
    assert.match(copy.text, /used_in_runs:\s+- codex\//)
    assert.doesNotMatch(copy.text, /Old search summary|Keep the selected search/)
    assert.deepEqual(errors, [])
  },
)
test(
  'a task takes the latest session handoff into one terminal shared by Manage and Sessions',
  { timeout: 55000 },
  async (t) => {
    const { w, id, session, key, p, l, b, errors } = await project(t)
    assert.equal(await l('#agentTab-tasks').count(), 0)
    assert.equal(await l('.agentHead [aria-label="Handoffs"]').count(), 0)
    await l('#agentTab-agentTerminals').click()
    await b('Handoffs', '.tmList').click()
    await b('Generate handoff', 'dialog').waitFor()
    await p.keyboard.press('Escape')
    const settings = b('Project settings')
    const toggle = p.getByRole('switch', { name: 'Tasks', exact: true })
    const folder = p.getByRole('combobox', { name: 'Task folder' })
    const tab = l('#agentTab-tasks')
    await settings.click()
    await toggle.click()
    await tab.waitFor()
    assert.equal(await l('dialog').count(), 0)
    assert.equal(await folder.inputValue(), 'project')
    await folder.selectOption('private')
    await toggle.click()
    await tab.waitFor({ state: 'detached' })
    assert.equal(await folder.count(), 0)
    await p.reload()
    await l('.projectOpen').first().click()
    await settings.click()
    await toggle.click()
    await tab.waitFor()
    assert.equal(await folder.inputValue(), 'private')
    await folder.selectOption('project')
    await l('.ftSetting[aria-busy=false]').waitFor()
    await tab.click()
    await l('.ftLocation').click()
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    assert.equal(await folder.inputValue(), 'project')
    await tab.click()
    await b('New task').click()
    await l('dialog [aria-label="Task title"]').fill('Search across projects')
    await b('Create task').click()
    const file = path.join(w.base, 'atlas-demo', '.tasks', 't-001.md')
    await until(() => fs.existsSync(file), 'initial file', 4500)
    const title = l('.ftPanel [aria-label="Task title"]')
    await title.fill('Unfinished change')
    await title.press('Escape')
    assert.equal(await title.inputValue(), 'Search across projects')
    await title.fill('Keep highlighted matches between projects')
    await title.press('Enter')
    await b('Priority').click()
    await p.getByRole('menuitemradio', { name: 'High', exact: true }).click()
    await b('Add step').click()
    await l('[aria-label="New step"]').fill('Try switching twice')
    await l('[aria-label="New step"]').press('Enter')
    await until(() => fs.readFileSync(file, 'utf8').includes('Try switching twice'), 'save edits', 5000)
    assert.match(fs.readFileSync(file, 'utf8'), /x-fledgent-priority: high/)
    await b('Generate handoff').click()
    await b('Generate', 'dialog').click()
    const field = l('dialog [aria-label="Handoff summary"]')
    await until(async () => !!(await field.inputValue()), 'conversation', 5000)
    assert.match(await field.inputValue(), /Review search results/)
    await b('Save handoff', 'dialog').click()
    await b('Close', 'dialog').click()
    await until(
      async () => (await w.ask({ op: 'filesWorkspace', area: 'handoffs', id })).files.length === 1,
      'local handoff',
      4000,
    )
    const before = (await w.ask({ op: 'filesWorkspace', area: 'handoffs', id })).files[0]
    const content = 'Current compact after testing keyboard navigation.'
    const line = (event) =>
      JSON.stringify({
        sessionId: key,
        cwd: w.dir('atlas-demo'),
        timestamp: new Date().toISOString(),
        ...event,
      }) + '\n'
    fs.appendFileSync(
      session,
      line({ type: 'system', subtype: 'compact_boundary' }) +
        line({ type: 'user', isCompactSummary: true, message: { role: 'user', content } }),
    )
    await p.reload()
    await l('.projectOpen').first().click()
    await l('#agentTab-tasks').click()
    await l('.ftCardBody').first().click()
    assert.equal(await title.inputValue(), 'Keep highlighted matches between projects')
    await l('.ftNote').waitFor()
    assert.equal(await l('.ftNote').count(), 1)
    await until(
      async () => (await l('.ftNote').innerText()).includes(content),
      'refresh from new compaction',
      7500,
    )
    await until(
      async () =>
        (await w.ask({ op: 'filesWorkspace', area: 'handoffs', id })).files[0].text.includes(content),
      'file refreshed',
      5000,
    )
    const notes = (await w.ask({ op: 'filesWorkspace', area: 'handoffs', id })).files
    assert.equal(notes.length, 1)
    assert.equal(notes[0].name, before.name)
    assert(notes[0].text.includes(content))
    assert(!notes[0].text.includes('Done with Review search results'))

    await b('New run', '.ftNote').click()
    await l('.startDialog textarea').waitFor()
    assert((await l('.startDialog textarea').inputValue()).includes(content))
    await l('dialog').getByText('Codex', { exact: true }).click()
    await l('dialog button.primary').click()
    const received = path.join(w.base, 'atlas-demo', 'received.json')
    await until(() => fs.existsSync(received), 'real client launcher', 15000)
    assert(fs.readFileSync(received, 'utf8').includes(content))
    const [started] = await w.ask({ op: 'terminalList' })
    assert(started)
    const type = async (selector, text) => {
      const box = l(selector + ' .terminalBox[data-ready=true] .xterm-helper-textarea').first()
      await box.waitFor({ state: 'attached', timeout: 10000 })
      await box.focus()
      await box.pressSequentially(text, { delay: 18 })
      await p.keyboard.press('Enter')
      const log = path.join(w.base, 'atlas-demo', 'test-input.log')
      await until(
        () => fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes(text),
        'pty receives ' + text,
        5500,
      )
    }
    await type('.ftViewer', 'from manage')
    assert.equal(await l('.ftViewer .tmList').count(), 0)
    await l('#agentTab-agentTerminals').click()
    await type('.tmPane', 'from sessions')
    const after = await w.ask({ op: 'terminalList' })
    assert.equal(after.length, 1)
    assert.equal(after[0].id, started.id)

    await l('#agentTab-tasks').click()
    await l('.ftCardBody').first().click()
    await l('.ftNote .ftName').click()
    await l('.tmPane').first().waitFor()
    await l('.tmPane').getByText('About Review search results', { exact: true }).first().waitFor()
    assert.deepEqual(errors, [])
  },
)

test(
  'inline formatting and six types of project mentions survive a reload',
  { timeout: 45000 },
  async (t) => {
    const { w, p, l, b, errors } = await project(t, true)
    const press = (key) => p.keyboard.press(key)
    const type = (text) => p.keyboard.type(text)
    const d = l('[aria-label="Task description"]')
    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await l('#agentTab-tasks').click()
    await b('New task').click()
    const title = l('dialog [aria-label="Task title"]')
    await title.fill('Implement team agents')
    await title.press('Enter')
    assert(await d.evaluate((el) => document.activeElement === el))
    await type('## Plan')
    await press('Enter')
    await type('- Use ')
    await press('Control+b')
    await type('roles')
    await press('Control+b')
    await type(' with `agentId`')
    await press('Enter')
    await type('Check **access** for @')
    await l('.ftSuggestions').waitFor()
    await press('Escape')
    await l('.ftSuggestions').waitFor({ state: 'detached' })
    await type('team')
    await l('[role=option]').filter({ hasText: 'src/team.ts' }).click()
    await press('Enter')
    await press('Enter')
    await type('@Team Notes')
    const folders = l('.ftSuggestions [role=option]')
    await folders.filter({ hasText: 'src/Team Notes/' }).waitFor()
    await b('Folders', '.ftKinds').click()
    assert.equal(await folders.count(), 2)
    await folders.filter({ hasText: 'src/Team Notes/' }).click()
    await d.locator('[data-kind=folder]').waitFor()
    const choices = [
      ['session', 'Sessions'],
      ['memory', 'Memory'],
      ['skill', 'Skills'],
      ['task', 'Tasks'],
    ]
    for (const [kind, label] of choices) {
      await type('@')
      await b(label, '.ftKinds').click()
      await l('.ftSuggestions [role=option]').first().waitFor()
      await press('Enter')
      await l('dialog .ftMention[data-kind=' + kind + ']').waitFor()
    }
    await press('Enter')
    await type('Project notes')
    await press('Shift+Home')
    await press('Control+k')
    await l('.ftLinkEntry input').fill('https://example.org/team')
    await press('Enter')
    await l('.ftDescription a').waitFor()
    await press('Control+Enter')
    const file = path.join(w.base, 'atlas-demo', '.tasks', 't-045.md')
    await until(() => fs.existsSync(file), 'rich task', 4000)
    const md = fs.readFileSync(file, 'utf8')
    assert(md.includes('## Plan'))
    assert(md.includes('**roles** with `agentId`'))
    assert(md.includes('**access** for [@team.ts](fledgent:file/src/team.ts)'))
    assert(md.includes('[@src/Team Notes/](fledgent:folder/src/Team%20Notes)'))
    assert(md.includes('[Project notes](https://example.org/team)'))
    for (const [kind] of choices) assert(md.includes('](fledgent:' + kind + '/'))
    await p.reload()
    await l('.projectOpen').first().click()
    await l('#agentTab-tasks').click()
    await l('.ftCardBody').filter({ hasText: 'Implement team agents' }).click()
    await d.waitFor()
    assert.equal(await d.locator('h2').innerText(), 'Plan')
    assert.equal(await d.locator('li').count(), 2)
    assert.equal(await d.locator('strong').count(), 2)
    assert.equal(await d.locator('.ftMention').count(), 6)
    await d.focus()
    await press('Control+End')
    await press('Enter')
    await type('Temporary')
    await press('Control+z')
    assert(!(await d.innerText()).includes('Temporary'))
    await press('Escape')
    await d.locator('[data-kind=folder]').click()
    await l('.fileTree [title="src/Team Notes"][aria-expanded=true]').waitFor()
    const search = l('.fileActions input')
    await search.fill('docs/Team Notes/')
    await l('.fileTree[data-results=true] [title="docs/Team Notes"]').waitFor()
    await search.press('Enter')
    await l('.fileTree [title="docs/Team Notes"][aria-expanded=true]').waitFor()
    await l('.fileTree [title="docs/Team Notes/roles.md"]').waitFor()
    await l('#agentTab-tasks').click()
    await press('Control+k')
    await l('.foundBar input').fill('src/Team Notes')
    await l('.found [role=option]')
      .filter({ hasText: 'Team Notes' })
      .filter({ hasText: 'src' })
      .first()
      .click()
    await l('.fileTree [title="src/Team Notes"][aria-expanded=true]').waitFor()
    await l('#agentTab-tasks').click()
    await l('.ftCardBody').filter({ hasText: 'Implement team agents' }).click()
    await d.locator('[data-kind=task]').click()
    await until(
      async () =>
        (await l('.ftPanel [aria-label="Task title"]').inputValue()) === 'Design the team roster',
      'open mentioned task',
      3500,
    )
    assert.deepEqual(errors, [])
  },
)

test('board columns, assignees and tags persist in the task folder', { timeout: 55000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const folder = path.join(w.base, 'atlas-demo', '.tasks')
  const board = path.join(folder, 'fledgent-board.md')
  const file = path.join(folder, 't-001.md')
  const name = l('.ftColumnForm input')
  const lane = (title) => l('.ftLane').filter({ has: l('header [title="' + title + '"]') })
  const first = l('.ftLane').first()
  const check = (who) => p.getByRole('menuitemcheckbox', { name: who, exact: true })
  const reload = async () => {
    await p.reload()
    await l('.projectOpen').first().click()
    await l('#agentTab-tasks').click()
    await first.waitFor()
  }
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await l('#agentTab-tasks').click()
  await first.waitFor()
  assert.match(await first.innerText(), /No status/)
  assert.equal(await first.locator('[aria-label^="Edit column"]').count(), 0)
  await b('Add column').click()
  await name.fill('Review')
  await l('.ftColumnForm select').selectOption('in-progress')
  await name.press('Enter')
  await b('Add task in Review').click()
  await l('dialog [aria-label="Task title"]').fill('Review the team roster')
  await b('Priority', 'dialog').click()
  assert.equal(await l('.ftPriority [role=menuitemradio]').count(), 5)
  await p.getByRole('menuitemradio', { name: 'Urgent' }).click()
  await b('Assignees', 'dialog').click()
  await check('You').click()
  await check('Codex').click()
  await p.keyboard.press('Escape')
  await b('Add tag', 'dialog').click()
  const tag = l('.ftTagPop input')
  await tag.fill('planned')
  await tag.press('Enter')
  await tag.fill('team')
  await tag.press(',')
  await tag.fill('TEAM')
  await tag.press('Enter')
  await tag.press('Escape')
  assert.equal(await l('.ftProps .ftTag').count(), 2)
  await b('Tag color · planned').click()
  assert.equal(await l('.ftSwatches button').count(), 18)
  await b('Violet', '.ftColorPicker').click()
  await b('Tag color · team').click()
  await b('Green', '.ftColorPicker').click()
  await b('Create task', 'dialog').click()
  await until(() => fs.existsSync(file) && fs.existsSync(board), 'new card and board', 5000)
  const saved = fs.readFileSync(file, 'utf8')
  assert.match(saved, /x-fledgent-status: review/)
  assert.match(saved, /x-fledgent-priority: urgent/)
  assert.match(saved, /x-fledgent-assignees:/)
  await b('Close details').click()
  await b('Edit column · Review').click()
  await name.fill('Ready to ship')
  await name.press('Enter')
  await lane('Ready to ship').locator('header .cut').dragTo(lane('Done').locator('header .cut'))
  assert.equal(await l('.ftLane').nth(3).getAttribute('data-column'), 'review')
  await until(
    () => {
      const data = fs.readFileSync(board, 'utf8')
      return data.includes('Ready to ship') && data.indexOf('Ready to ship') < data.indexOf('id: done')
    },
    'rename and order',
    5000,
  )
  assert.equal(fs.readFileSync(file, 'utf8'), saved)
  await reload()
  const card = lane('Ready to ship').locator('.ftCard')
  await card.waitFor()
  assert.match(await card.innerText(), /You, Codex/)
  assert.deepEqual(await card.locator('.ftTag').allInnerTexts(), ['planned', 'team'])
  assert.equal(await card.locator('.ftTag').first().getAttribute('data-tint'), 'violet')
  assert.equal(await card.locator('.ftTag').last().getAttribute('data-tint'), 'green')
  assert.equal(await card.locator('.ftBars').getAttribute('data-level'), 'Urgent')
  await card.dragTo(lane('In progress').locator('header'))
  await lane('In progress').locator('.ftCard').dragTo(lane('Ready to ship').locator('header'))
  await card.locator('.ftCardBody').click()
  await b('Status', '.ftPanel').click()
  await b('Add column', '.ftOptions').click()
  await name.fill('Shipped')
  await l('.ftColumnForm select').selectOption('done')
  await name.press('Enter')
  await b('Reopen', '.ftPanel').waitFor()
  await b('Tag color · team').click()
  await b('Teal', '.ftColorPicker').click()
  assert.equal(await l('.ftEditTag').last().getAttribute('data-tint'), 'teal')
  await b('Tag color · team').click()
  assert.equal(
    await l('.ftCustomTint [type=color]').inputValue(),
    await l('.ftEditTag')
      .last()
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--ftTint').trim().toLowerCase()),
  )
  const hex = p.getByRole('textbox', { name: 'Hex color' })
  await hex.fill('not a color')
  assert.ok(await b('Apply color').isDisabled())
  await hex.fill('34a5b6')
  await hex.press('Enter')
  assert.equal(await l('.ftEditTag').last().getAttribute('data-tint'), '#34a5b6')
  await b('Remove · planned').click()
  await b('Assignees').click()
  await check('You').click()
  await p.keyboard.press('Escape')
  await b('Close details').click()
  await b('Edit column · Shipped').click()
  await b('Remove column').click()
  await b('Remove', '.ftColumnForm').click()
  await first.locator('.ftCard').waitFor()
  await until(
    () => {
      const text = fs.readFileSync(file, 'utf8')
      return (
        !text.includes('x-fledgent-status') &&
        !text.includes('planned') &&
        text.includes('x-fledgent-owner: codex') &&
        !fs.readFileSync(board, 'utf8').includes('Shipped')
      )
    },
    'remove column without losing card',
    5000,
  )
  await reload()
  await first.locator('.ftCard').waitFor()
  assert.equal(await first.locator('.ftTag').getAttribute('data-tint'), '#34a5b6')
  assert.equal(await lane('Shipped').count(), 0)
  assert.equal(await lane('Ready to ship').count(), 1)
  assert.deepEqual(errors, [])
})

test('board drag follows the grab point and saves the previewed gap', { timeout: 45000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const dir = 'atlas-demo/.tasks/'
  for (const id of [1, 2, 3, 4]) {
    const state = id === 4 ? 'todo' : 'in-progress'
    w.put(
      dir + `t-00${id}.md`,
      `---\ntitle: Card ${id}\ntype: task\nx-fledgent-status: ${state}\n---\n`,
    )
  }
  const board = path.join(w.base, dir, 'fledgent-board.md')
  const file = path.join(w.base, dir, 't-001.md')
  const original = fs.readFileSync(file, 'utf8')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await l('#agentTab-tasks').click()
  const lane = l('.ftLane[data-column="in-progress"]')
  const card = (id) => l(`[data-card="t-00${id}.md"]`)
  const check = async (ids) =>
    assert.deepEqual(
      await lane.locator('[data-card]').evaluateAll((nodes) => nodes.map((n) => n.dataset.card)),
      ids.map((id) => `t-00${id}.md`),
    )
  const move = async (source, destination, yOffset) => {
    const start = await source.boundingBox(),
      end = await destination.boundingBox()
    const x = end.x + 137,
      y = end.y + yOffset
    await p.mouse.move(start.x + 43, start.y + 21)
    await p.mouse.down()
    await p.mouse.move(x, y, { steps: 15 })
    const ghost = await l('.ftDragGhost').boundingBox()
    assert.ok(Math.abs(ghost.x + 43 - x) <= 1 && Math.abs(ghost.y + 21 - y) <= 1)
    assert.equal(ghost.width, start.width)
    assert.equal(ghost.height, start.height)
  }
  await card(4).waitFor()
  await check([3, 2, 1])
  await move(card(4), card(2), 7)
  await lane.locator('.ftDropSlot + [data-card="t-002.md"]').waitFor()
  await p.mouse.up()
  await check([3, 4, 2, 1])
  await until(
    () => fs.existsSync(board) && fs.readFileSync(board, 'utf8').includes('card-order'),
    'saved gap',
    5000,
  )
  await p.reload()
  await l('.projectOpen').first().click()
  await l('#agentTab-tasks').click()
  await card(4).waitFor()
  await check([3, 4, 2, 1])
  await move(card(1), card(3), 4)
  await p.keyboard.press('Escape')
  await p.mouse.up()
  assert.equal(await l('.ftDropSlot, .ftDragGhost, [data-lifted]').count(), 0)
  await check([3, 4, 2, 1])
  await move(card(1), card(3), 4)
  await p.mouse.up()
  await check([1, 3, 4, 2])
  await until(
    () => {
      const saved = fs.readFileSync(board, 'utf8')
      return saved.indexOf('t-001.md') < saved.indexOf('t-003.md')
    },
    'reordered within column',
    5000,
  )
  assert.equal(fs.readFileSync(file, 'utf8'), original)
  await b('Undo last edit').click()
  await check([3, 4, 2, 1])
  const todo = l('.ftLane[data-column="todo"]')
  await move(todo, lane.locator('header'), 14)
  await p.mouse.up()
  assert.deepEqual(
    await l('.ftBoard .ftLane').evaluateAll((nodes) => nodes.map((n) => n.dataset.column)),
    ['none', 'in-progress', 'todo', 'done'],
  )
  // A stationary pointer near the edge must keep the board moving underneath the card.
  await p.setViewportSize({ width: 960, height: 850 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  const canvas = l('.ftCanvas')
  const edge = await canvas.boundingBox()
  const start = await card(4).boundingBox()
  await p.mouse.move(start.x + 28, start.y + 32)
  await p.mouse.down()
  await p.mouse.move(edge.x + edge.width - 7, edge.y + 112)
  await until(() => canvas.evaluate((el) => el.scrollLeft > 70), 'edge scrolling', 3000)
  const copy = await l('.ftDragGhost').boundingBox()
  assert.ok(Math.abs(copy.x + 28 - (edge.x + edge.width - 7)) <= 1)
  await p.mouse.move(edge.x + 100, edge.y - 10)
  await p.mouse.up()
  await check([3, 4, 2, 1])
  await b('List', '.ftTabs').click()
  await l('.ftList').waitFor()
  await move(card(1), card(3), 6)
  await p.mouse.up()
  await check([1, 3, 4, 2])
  assert.deepEqual(errors, [])
})

test(
  'task map fits actual connections and preserves focus across panels and runs',
  { timeout: 45000 },
  async (t) => {
    const { p, l, b, errors, w, key } = await project(t)
    const dir = 'atlas-demo/.tasks/'
    function task(id, title, stage, extras = '', steps = '') {
      w.put(
        dir + 't-' + String(id).padStart(3, '0') + '.md',
        `---\ntype: task\ntitle: ${title}\nx-fledgent-status: ${stage}\n${extras}\n---\n\n${steps}`,
      )
    }
    const run = (id, client, title, key) => ({ id, client, title, key, at: 30000 })
    const runs = [run('session1', 'claude', 'Project setup', 'session1')]
    task(
      1,
      'Team feature',
      'in-progress',
      'tags: [planned]\nx-fledgent-owner: claude\nx-fledgent-run-details: ' + JSON.stringify(runs),
      'Plan the team feature.\n\n## Checklist\n- [x] Build the team UI mockup\n- [x] Check project performance\n- [ ] Research storage for team memory',
    )
    runs.push(
      run('job2', 'codex', 'Review the project picker', key),
      run('job1', 'codex', 'Check the migration', key),
    )
    task(
      2,
      'Keep search filters between pages',
      'in-progress',
      'tags: [search, ui]\nx-fledgent-priority: high\nx-fledgent-owner: codex\nx-fledgent-needs: [t-003.md, t-004.md]\nx-fledgent-related: [t-007.md]\nx-fledgent-run-details: ' +
        JSON.stringify(runs),
      '## Checklist\n- [x] Save filters\n- [ ] Restore saved filters',
    )
    task(3, 'Add shortcuts to the command menu', 'done')
    task(4, 'Test empty search results', 'done')
    task(5, 'Test filters on mobile', 'todo', 'x-fledgent-needs: [t-002.md]')
    task(6, 'Preview matches in the file tree', 'todo', 'x-fledgent-needs: [t-002.md]')
    task(7, 'Find repeated searches', 'todo')
    task(8, 'Write a migration guide', 'todo')
    task(
      9,
      'Compare runs',
      'todo',
      'x-fledgent-needs: [t-099.md]\nx-fledgent-run-details: ' +
        JSON.stringify([...runs, run('job3', 'codex', 'Third attempt', 'other')]),
    )
    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await l('#agentTab-tasks').click()
    await l('[data-card="t-001.md"] .ftCardBody').click()
    const pathRow = l('.ftTaskFile')
    assert.equal(await pathRow.textContent(), '.tasks/t-001.md')
    assert.equal(
      await pathRow.locator('code').evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgba(0, 0, 0, 0)',
    )
    await pathRow.click()
    await l('.ftRaw').waitFor()
    assert.match(await l('.ftBody .ftTaskPath').getAttribute('title'), /[\\/]t-001\.md$/)
    await b('Details', '.ftPanel').click()
    await b('Show on map').click()
    const chooser = p.getByRole('combobox', { name: 'Choose task' })
    const choose = (id) => chooser.selectOption(`t-00${id}.md`)
    const node = (name) => l(`.ftGraph [data-move="${name}"]`)
    const wires = l('.ftGraph .wires:first-child path[data-wire]')
    await node('runs').waitFor()
    assert.equal(await wires.count(), 1)
    assert.equal(await l('.ftGraph [data-move]').count(), 2)
    const focus = await node('task').boundingBox()
    const runsBox = await node('runs').boundingBox()
    assert.ok(Math.abs(focus.x + focus.width / 2 - runsBox.x - runsBox.width / 2) < 1)
    const gap = runsBox.y - focus.y - focus.height
    assert.ok(gap > 0 && gap < 80)
    assert.match(await node('task').innerText(), /2\/3/)
    await choose(2)
    await node('blocks').waitFor()
    assert.equal(await wires.count(), 4)
    assert.equal(await node('needs').locator('.ftMapTask').count(), 2)
    assert.match(await node('related').innerText(), /Find repeated searches/)
    await b('Close details').click()
    assert.equal(await chooser.inputValue(), 't-002.md')
    await p.setViewportSize({ width: 840, height: 680 })
    await until(
      () =>
        l('.mapRoom').evaluate((room) => {
          const surface = room.getBoundingClientRect()
          const controls = room.querySelector('.mapTools').getBoundingClientRect()
          const boxes = Array.from(room.querySelectorAll('.ftGraph [data-move]'), (n) =>
            n.getBoundingClientRect(),
          )
          const separate = (a, b) =>
            a.bottom <= b.top || a.top >= b.bottom || a.left >= b.right || a.right <= b.left
          return (
            boxes.length === 5 &&
            boxes.every(
              (a, i) =>
                a.top >= surface.top &&
                a.bottom <= surface.bottom &&
                a.left >= surface.left &&
                a.right <= surface.right &&
                separate(a, controls) &&
                boxes.slice(i + 1).every((b) => separate(a, b)),
            )
          )
        }),
      'all branches fit beside the task and clear the controls',
      5000,
    )
    await node('related').locator('.ftMapTask').click()
    assert.equal(await chooser.inputValue(), 't-007.md')
    assert.match(await node('related').innerText(), /Keep search filters/)
    await choose(8)
    assert.equal(await wires.count(), 0)
    await b('Link task', '.ftMapActions').click()
    await l('.ftLinkPicker [role=option]').filter({ hasText: 'Test empty search results' }).click()
    await node('needs').waitFor()
    assert.equal(await wires.count(), 1)
    await choose(9)
    assert.match(await node('needs').innerText(), /t-099.md/)
    assert.equal(await l('.ftMapRun').count(), 3)
    await b('Show more', '.ftGraph').click()
    assert.equal(await l('.ftMapRun').count(), 4)
    await p.setViewportSize({ width: 1460, height: 932 })
    await choose(2)
    const second = l('.ftMapRun').filter({ hasText: 'Run 2' })
    await second.click()
    await l('.ftManager').waitFor()
    assert.match(await l('.ftManager .ftRun[aria-pressed="true"]').innerText(), /Run 2/)
    assert.deepEqual(errors, [])
  },
)

test('step sessions link many checklist items without changing completion', { timeout: 45000 }, async (t) => {
  const { p, l, b, errors, w } = await project(t)
  const runs = [
    { id: 'job2', client: 'codex', title: 'Research team memory', key: 'shared', at: 3 },
    { id: 'job1', client: 'codex', title: 'Review memory usage', key: 'shared', at: 2 },
    { id: 'job3', client: 'claude', title: 'Team UI', key: 'design', at: 1 },
  ]
  const file = w.put(
    'atlas-demo/.tasks/t-001.md',
    '---\ntype: task\ntitle: Team feature\nx-fledgent-status: in-progress\nx-fledgent-run-details: ' +
      JSON.stringify(runs) +
      '\n---\n\n## Checklist\n- [x] Build the team UI mockup\n- [ ] Research memory storage\n- [ ] Handle evaluation\n',
  )
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await l('#agentTab-tasks').click()
  const card = l('[data-card="t-001.md"] .ftCardBody')
  await card.click()
  const rows = l('.ftStep')
  const picker = l('.ftStepPicker')
  const changeSession = (i) => rows.nth(i).locator('[aria-haspopup="dialog"]').click()
  await changeSession(0)
  assert.equal(await picker.getByRole('button', { name: /Codex/ }).count(), 1)
  await picker.getByRole('button', { name: /Team UI/ }).click()
  await b('Manage runs').click()
  const manager = l('.ftManager')
  await manager.locator('.ftRun').first().click()
  await b('Link steps', '.ftManager').click()
  const choices = picker.getByRole('checkbox')
  await choices.nth(1).click()
  await choices.nth(2).click()
  assert.equal(await picker.locator('[aria-checked="true"]').count(), 2)
  await p.keyboard.press('Escape')
  await picker.waitFor({ state: 'hidden' })
  assert.equal(await manager.locator('.ftStep input:checked').count(), 1)
  assert.deepEqual((await manager.locator('.ftLinkedSteps').allTextContents()).map(Number), [2, 2, 1])
  assert.equal(await manager.locator('.ftStepLink[data-current="true"]').count(), 2)
  await manager.locator('.ftRun').last().click()
  assert.equal(await manager.locator('.ftStepLink[data-current="true"]').count(), 1)
  await rows.nth(0).locator('textarea').fill('Finish the team mockup')
  await until(
    () => {
      const saved = fs.readFileSync(file, 'utf8')
      return (
        saved.includes('[x] Finish the team mockup <!-- fledgent:session claude:design -->') &&
        (saved.match(/fledgent:session codex:shared/g) || []).length === 2
      )
    },
    'two steps saved for one session',
    5000,
  )
  await p.reload()
  await l('.projectOpen').first().click()
  await l('#agentTab-tasks').click()
  await card.click()
  await rows.nth(2).locator('.ftStepTarget').click()
  assert.match(await manager.locator('.ftRun[aria-pressed="true"]').innerText(), /Research team memory/)
  await changeSession(1)
  await b('Unlink session').click()
  assert.equal(await manager.locator('.ftStepTarget').count(), 2)
  await changeSession(1)
  await picker.getByRole('searchbox').fill('Review search')
  await picker.getByRole('button', { name: /Review search/ }).click()
  assert.equal(await manager.locator('.ftRun').count(), 4)
  assert.match(await rows.nth(1).innerText(), /Review search/)
  assert.match(await rows.nth(2).innerText(), /Research team memory/)
  assert.deepEqual(errors, [])
})

test('quick child tasks and the link picker keep the parent open', { timeout: 45000 }, async (t) => {
  const { p, w, l, b, errors } = await project(t)
  const dir = 'atlas-demo/.tasks/'
  const seed = (id, title, state) =>
    w.put(dir + 't-00' + id + '.md', '---\ntype: task\ntitle: ' + title + '\nx-fledgent-status: ' + state + '\n---\n')
  const parent = seed(1, 'Team feature', 'in-progress')
  const original = fs.readFileSync(parent, 'utf8')
  seed(2, 'Memory usage analysis', 'todo')
  seed(3, 'Scheduler', 'in-progress')
  seed(4, 'Choose the signed-in trial for Team', 'done')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await l('#agentTab-tasks').click()
  const card = l('[data-card="t-001.md"]')
  await card.locator('.ftCardBody').click()
  const linkChild = b('Link child task', '.ftPanel')
  assert(await b('Add child task', '.ftPanel').isVisible())
  assert(await linkChild.isVisible())
  await linkChild.click()
  assert.equal(await b('Parent of', '.ftLinkPicker').getAttribute('aria-pressed'), 'true')
  await l('.ftLinkPicker').getByRole('combobox').press('Escape')
  assert.equal(await l('.ftChildEntry').count(), 0)
  await b('Close details').click()
  await card.hover()
  await card.locator('.ftQuickChild').click()
  const field = p.getByRole('textbox', { name: 'Child task title' })
  const children = l('.ftPanel .ftChild')
  await field.fill('  ')
  await field.press('Enter')
  assert.equal(await children.count(), 0)
  for (const step of ['Design the member list', 'Review team permissions']) {
    await field.fill(step)
    await field.press('Enter')
    await children.filter({ hasText: step }).waitFor()
    assert.equal(await field.inputValue(), '')
    assert(await field.evaluate((el) => el === document.activeElement))
  }
  const picker = l('.ftLinkPicker')
  const options = picker.getByRole('option')
  await linkChild.click()
  assert.equal(await b('Parent of', '.ftLinkPicker').getAttribute('aria-pressed'), 'true')
  assert.equal(await options.count(), 3)
  await picker.getByRole('combobox').press('Escape')
  await field.press('Escape')
  assert.equal(await children.count(), 2)
  assert.equal(await card.locator('.ftChildCount').innerText(), '0/2')
  await b('Link task', '.ftPanel').click()
  const search = picker.getByRole('combobox')
  await search.waitFor()
  assert(await search.evaluate((el) => document.activeElement === el))
  assert.equal(await options.count(), 5)
  assert.equal(fs.readFileSync(parent, 'utf8'), original)
  await search.press('ArrowDown')
  assert.equal(await options.nth(1).getAttribute('aria-selected'), 'true')
  await search.press('ArrowUp')
  assert.equal(await options.first().getAttribute('aria-selected'), 'true')
  await search.fill('#3')
  assert.equal(await options.count(), 1)
  await search.press('Enter')
  await l('.ftEdge').filter({ hasText: 'Scheduler' }).waitFor()
  await linkChild.click()
  await search.fill('signed-in trial')
  await search.press('Enter')
  await children.filter({ hasText: 'Choose the signed-in trial' }).waitFor()
  assert.equal(await card.locator('.ftChildCount').innerText(), '1/3')
  await children.filter({ hasText: 'Design the member list' }).click()
  await l('.ftParent .ftText').waitFor()
  assert.match(await l('.ftParent .ftText').innerText(), /Team feature/)
  await b('Link task', '.ftPanel').click()
  await b('Parent of', '.ftLinkPicker').click()
  await search.fill('#1')
  assert.equal(await options.getAttribute('aria-disabled'), 'true')
  await search.press('Enter')
  assert(await picker.isVisible())
  await search.press('Escape')
  await l('.ftParent .ftText').click()
  await until(
    () => ['004', '005', '006'].every((id) => {
      const file = path.join(w.base, dir, 't-' + id + '.md')
      return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('x-fledgent-parent: t-001.md')
    }),
    'child Markdown files',
    4500,
  )
  assert.equal(fs.readFileSync(parent, 'utf8').includes('x-fledgent-parent'), false)
  assert(fs.readFileSync(parent, 'utf8').includes('t-003.md'))
  await p.reload()
  await l('.projectOpen').first().click()
  await l('#agentTab-tasks').click()
  await card.locator('.ftCardBody').click()
  assert.equal(await children.count(), 3)
  await b('Show on map').click()
  await l('[data-move=children] .ftMapTask').first().click()
  await l('[data-move=parent] .ftMapTask').click()
  await l('[data-move=children]').waitFor()
  await children.filter({ hasText: 'Review team permissions' }).click()
  await b('Remove parent link').click()
  assert.equal(await l('.ftParent').count(), 0)
  await b('Undo last edit').click()
  await l('.ftParent .ftText').waitFor()
  await b('Remove parent link').click()
  await b('Link task', '.ftPanel').click()
  await b('Child of', '.ftLinkPicker').click()
  await search.fill('Team feature')
  await options.click()
  await l('.ftParent .ftText').click()
  await children.filter({ hasText: 'Review team permissions' }).waitFor()
  await b('Link task', '.ftPanel').click()
  await b('Child of', '.ftLinkPicker').click()
  await search.fill('Review team permissions')
  assert.equal(await options.getAttribute('aria-disabled'), 'true')
  await search.press('Escape')
  await b('Manage', '.ftTabs').click()
  await b('Link child task', '.ftManager').click()
  assert.equal(await b('Parent of', '.ftLinkPicker').getAttribute('aria-pressed'), 'true')
  await search.press('Escape')
  assert(await b('Add child task', '.ftManager').isVisible())
  assert.deepEqual(errors, [])
})
