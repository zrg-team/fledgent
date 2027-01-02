// Optional end-to-end test. Build Fledgent, make Playwright and its Chromium
// browser available, then run node --test tests/tasks.browser.mjs.
// Only HTTP transport is substituted. The app, files and PTY are real.
// Both the session log and CLI are fixtures in an isolated home.
import { home, until } from './home.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
const { chromium } = createRequire(import.meta.url)('playwright')

async function chooseRunClient(l, name) {
  const form = l('.startDialog')
  await form.locator('.startSingle, .startClients').waitFor()
  if (await form.locator('.startSingle').count()) {
    assert.equal(await form.locator('.startSingle').innerText(), name)
    return
  }
  await form.getByRole('button', { name, exact: true }).click()
}

async function openTasks(page) {
  // Until the switch is saved, a click would open the setup.
  await page.locator('#agentTab-tasks:not([data-off])').click()
  await page.locator('#agentTab-tasks[aria-selected=true]').waitFor()
}

/** The tab is always there. While Tasks is off, it is dimmed and opens the setup. */
async function checkTasksItem(page, enabled) {
  const state = enabled ? ':not([data-off])' : '[data-off][aria-haspopup=dialog]'
  await page.locator('#agentTab-tasks' + state).waitFor()
}

/** A Codex session that has compacted. Only what was said beside its summary can be read. */
function encryptedThread(w, key, title) {
  const cwd = w.dir('atlas-demo'),
    timestamp = new Date().toISOString()
  const picture = '<image name=[Image #1] path="C:\\shots\\one.png">\n</image>\n[Image #1] '
  const message = (role, text) => ({
    type: 'response_item',
    payload: { type: 'message', role, content: [{ type: 'input_text', text }] },
  })
  const log = w.put(
    `codex/sessions/2026/12/31/rollout-2026-12-31T10-00-00-${key}.jsonl`,
    [
      { type: 'session_meta', payload: { id: key, cwd, timestamp } },
      { type: 'event_msg', payload: { type: 'user_message', message: title } },
      message('user', title),
      message('assistant', 'The names are there.'),
      message('user', picture + 'The name is missing here'),
      {
        type: 'compacted',
        payload: {
          message: '',
          replacement_history: [{ type: 'compaction', encrypted_content: 'opaque' }],
          retained_context: {
            user_messages: [{ text: title }, { text: picture + 'The name is missing here' }],
            assistant_messages: [{ text: 'The names are there.', phase: 'final_answer' }],
          },
        },
      },
    ]
      .map((x) => JSON.stringify({ timestamp, ...x }) + '\n')
      .join(''),
  )
  const db = new DatabaseSync(path.join(w.base, 'codex/state_5.sqlite'))
  db.exec(
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)',
  )
  const now = Math.floor(Date.now() / 1000)
  db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,0)').run(key, log, now, now, 'cli', cwd, title)
  db.close()
}

async function project(
  t,
  { rich = false, history = 0, anotherProject = false, icon, prepare, twoClients = false, claude } = {},
) {
  // After hooks run in registration order. Stop browser polling before home closes the RPC pipe.
  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const w = await home(t, {
    ...(twoClients || claude ? { claude: claude ?? 'console.log("[]")' } : {}),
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
  if (anotherProject) w.init('second-project')
  for (let i = 1; i <= history; i++) {
    const sessionId = i.toString(16).padStart(8, '0') + key.slice(8)
    w.talk(sessionId, w.dir('atlas-demo'), ['Review keyboard navigation ' + i], i + 1)
  }
  prepare?.(w)
  w.start()
  if (icon) {
    const { agents } = await w.ask({ op: 'list' })
    const { version } = agents.find((a) => a.id === id)
    await w.ask({ op: 'setIcon', id, version, icon })
  }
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
  await l('.projectOpen[aria-label*="atlas-demo"]').click()
  await l('.agentHead').waitFor()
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
  return { w, id, session, key, compact, p, l, b, errors }
}
test(
  'session compacts are readable everywhere and become a file only when used',
  { timeout: 55000 },
  async (t) => {
    const { w, id, key, compact, p, l, b, errors } = await project(t)
    const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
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
    // The text is there at once, without another click.
    await b('Handoff', '.tmPane').click()
    assert.equal(await l('dialog .ftProse').innerText(), newest)
    await b('Close', 'dialog').click()
    await l('dialog').waitFor({ state: 'detached' })
    assert.equal((await files()).length, 0)

    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await openTasks(p)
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
    await b('Hand off', '.ftNote').click()
    assert((await l('.startDialog textarea').inputValue()).includes(later))
    await p.keyboard.press('Escape')
    await l('.startDialog').waitFor({ state: 'detached' })
    assert.equal((await files()).length, 0)
    await b('Hand off', '.ftNote').click()
    await chooseRunClient(l, 'Codex')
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
  'the dialog of a session shows its handoff, those of others and its tasks',
  { timeout: 60000 },
  async (t) => {
    const thread = '019d1f55-4bfe-7900-8000-000000000004'
    const { w, id, compact, p, l, b, errors } = await project(t, {
      prepare(w) {
        encryptedThread(w, thread, 'Name the apps on the map')
        w.talk('7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a009', w.dir('atlas-demo'), ['Check the key order'], 1)
      },
    })
    const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
    const saved = async (name) => (await files()).find((f) => f.name === name)?.text ?? ''
    const own = 'codex-' + thread + '.md'
    const other = 'claude-7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001.md'
    compact('Search every session from one field.')
    const task = path.join(w.base, 'atlas-demo/.tasks/t-009.md')
    for (const [n, title, status] of [
      ['009', 'Improve the map', 'in-progress'],
      ['010', 'Ship the update', 'done'],
    ])
      w.put(
        `atlas-demo/.tasks/t-${n}.md`,
        `---\ntype: task\ntitle: ${title}\nx-fledgent-status: ${status}\n---\n\nText\n`,
      )
    await l('#agentTab-agentTerminals').click()
    const show = async (title) => {
      await l('.tmList .slRow').filter({ hasText: title }).click()
      await b('Handoff', '.tmPane').click()
    }
    const text = l('.ftReview .ftProse')
    const draft = l('.ftReview [aria-label="Handoff summary"]')
    const save = b('Save handoff', '.ftReview')
    const place = () =>
      l('.ftReview').evaluate((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight].join())
    // Nothing that is done here opens a second dialog on top of this one.
    const alone = async () => assert.equal(await l('dialog').count(), 1)

    // Codex encrypts its summary. What was said beside it is the handoff, and no file is needed.
    await show('Name the apps on the map')
    await text.waitFor()
    assert.match(await text.innerText(), /\[Image #1\] The name is missing/)
    assert.match(
      await l('.ftReviewSource').innerText(),
      /Name the apps on the map[^]*Codex[^]*Latest compact/,
    )
    assert.equal(await b('Generate handoff', '.ftReview').count(), 0)
    assert.equal((await files()).length, 0)
    const where = await place()

    // A new text comes into the same place. It is kept only when it gets saved.
    await b('Regenerate', '.ftReview').click()
    await until(() => save.isEnabled(), 'the draft', 5000)
    await p.keyboard.press('Escape')
    await draft.waitFor({ state: 'detached' })
    assert.equal((await files()).length, 0)
    await b('Regenerate', '.ftReview').click()
    await until(() => save.isEnabled(), 'the draft', 5000)
    await alone()
    await b('Summary', '.ftReview').click()
    assert.match(await draft.inputValue(), /## Requests/)
    await draft.fill('## State\n\nThe names come from the scan.')
    await save.click()
    await text.getByText('The names come from the scan.').waitFor()
    await until(async () => (await saved(own)).includes('from the scan'), 'the saved handoff', 5000)

    // The list to add from takes the place of the text. It leaves out the session itself.
    await b('Add handoff to this run', '.ftReview').click()
    const library = l('.ftLibrary')
    await library.getByText('Search every session').waitFor()
    await alone()
    assert.equal(await library.locator('.ftNote').count(), 1)
    await b('Generate from a run', '.ftLibrary').click()
    assert.equal(await library.locator('.ftRunOption').count(), 2)
    assert.equal(await library.locator('.ftRunOption').filter({ hasText: 'Name the apps' }).count(), 0)
    await b('Handoff store', '.ftLibrary').click()
    await library.locator('.ftExcerpt').click()
    await b('Add to this run', '.ftReview').click()

    // The added one is open to read, beside that of the session.
    const tabs = l('.ftReview .ftLibraryKinds button')
    await text.getByText('Search every session from one field.').waitFor()
    await alone()
    assert.equal(await tabs.count(), 2)
    assert.equal(await tabs.nth(1).getAttribute('aria-pressed'), 'true')
    assert(
      await b('Add handoff to this run', '.ftReview').evaluate((e) => document.activeElement === e),
    )
    await until(async () => /linked_runs:\s+- codex\//.test(await saved(other)), 'the link', 5000)
    await b('Add handoff to this run', '.ftReview').click()
    assert.equal(await b('Added', '.ftLibrary').getAttribute('aria-pressed'), 'true')
    await p.keyboard.press('Escape')
    await b('This session', '.ftReview').click()
    await text.getByText('The names come from the scan.').waitFor()
    await tabs.nth(1).click()
    await b('Remove from run', '.ftReview').click()
    await tabs.first().waitFor({ state: 'detached' })
    await text.getByText('The names come from the scan.').waitFor()
    await until(async () => /linked_runs: \[\]/.test(await saved(other)), 'no link', 5000)

    // Tasks is off, so it gets set up on the way. What is worked on comes first.
    await b('Link to task', '.ftReview').click()
    await b('Turn on Tasks', '.ftSetup').click()
    const options = l('.ftLinkPicker [role=option]')
    await options.first().waitFor()
    await alone()
    assert.match(await options.first().innerText(), /Improve the map/)
    assert.equal(await options.count(), 2)
    await p.keyboard.press('Enter')
    const row = l('.ftReviewSource .ftChild')
    await row.getByText('Improve the map').waitFor()
    await until(() => fs.readFileSync(task, 'utf8').includes(thread), 'the run in the task', 5000)
    await b('Link to task', '.ftReview').click()
    assert.equal(await options.count(), 1)
    await p.keyboard.press('Escape')
    await options.first().waitFor({ state: 'detached' })
    await b('Remove link', '.ftReview').click()
    await row.waitFor({ state: 'detached' })
    await until(() => !fs.readFileSync(task, 'utf8').includes(thread), 'no run in the task', 5000)
    await b('Link to task', '.ftReview').click()
    await options.first().click()
    assert.equal(await place(), where)
    await row.click()
    await l('.ftPanel .ftNote').getByText('The names come from the scan').waitFor()
    assert.equal(await l('dialog').count(), 0)

    // A session without a handoff has the same dialog, and gets its first one in there.
    await l('#agentTab-agentTerminals').click()
    await show('About Check the key order')
    await l('.ftReviewSource').getByText('No handoff yet').waitFor()
    assert.equal(await place(), where)
    assert.equal(await b('Regenerate', '.ftReview').count(), 0)
    await b('Generate handoff', '.ftReview').click()
    await until(() => save.isEnabled(), 'the draft', 5000)
    assert.match(await text.innerText(), /Check the key order/)
    await save.click()
    await b('Regenerate', '.ftReview').waitFor()
    await until(async () => (await files()).length === 3, 'the first handoff', 5000)
    assert.deepEqual(errors, [])
  },
)
test(
  'choose a compact from New session and keep Main as the default agent',
  { timeout: 45000 },
  async (t) => {
    const { w, id, compact, p, l, b, errors } = await project(t, {
      icon: { shape: 'fox', color: '#ff964c', motion: 'blink', speed: 'normal', effect: 'hearts' },
    })
    const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
    const content = 'Keep the selection visible after switching projects.'
    compact(content)
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.person').first().waitFor()
    await l('#agentTab-agentTerminals').click()
    await b('New session', '.tmList').click()
    await b('Agent: Main', '.startDialog').click()
    const menu = p.getByRole('grid', { name: 'Agent' })
    await menu.locator('.member').first().waitFor()
    await menu.locator('.avatar[data-effect=hearts]').waitFor()
    const rows = await menu.getByRole('button').evaluateAll((buttons) =>
      buttons.map((row) => {
        const icon = getComputedStyle(row.querySelector('.avatar, .member'))
        return [icon.width, icon.height, row.querySelector('.pickName').offsetLeft, row.offsetHeight]
      }),
    )
    assert(rows.length > 1 && rows[0][0] === rows[0][1] && parseFloat(rows[0][0]) > 0)
    for (const row of rows) assert.deepEqual(row, rows[0])
    await menu.getByRole('button', { name: 'Main Project default' }).click()
    const field = l('.startDialog textarea')
    const request = 'Check the selection.'
    await field.fill(request)
    await b('Choose a handoff', '.startDialog').click()
    await l('.ftLibrary .ftExcerpt').click()
    await l('.ftReview .ftProse').getByText(content).waitFor()
    // The form makes room meanwhile, so there is only one dialog to see.
    assert.equal(await l('.startDialog').isVisible(), false)
    await b('Use handoff', '.ftReview').click()
    assert(await l('.startDialog').isVisible())
    assert((await field.inputValue()).startsWith(request))
    assert((await field.inputValue()).endsWith(content))
    const updated = 'Also test shortcuts. ' + request
    await field.fill((await field.inputValue()).replace(request, updated))
    await b('Remove handoff', '.startDialog').click()
    assert.equal(await field.inputValue(), updated)
    assert.deepEqual(await files(), [])
    await b('Choose a handoff', '.startDialog').click()
    await b('Use handoff', '.ftLibrary').click()
    const draft = await field.inputValue()
    assert.equal(draft.split(content).length, 2)
    assert.deepEqual(await files(), [])
    await chooseRunClient(l, 'Codex')
    await l('.startDialog button.primary').click()
    const received = path.join(w.base, 'atlas-demo', 'received.json')
    await until(() => fs.existsSync(received), 'client received first task', 15000)
    assert(JSON.parse(fs.readFileSync(received, 'utf8')).some((arg) => arg.includes(draft)))
    await until(async () => (await files())[0]?.text.includes('codex/'), 'handoff saved on start', 15000)
    assert.deepEqual(errors, [])
  },
)

test('a session lists its tasks at one button and opens them', { timeout: 60000 }, async (t) => {
  const { w, key, p, l, b, errors } = await project(t, { anotherProject: true })
  const put = (name, title, more = '') =>
    w.put('atlas-demo/.tasks/' + name + '.md', `---\ntype: task\ntitle: ${title}\n${more}---\n\nText\n`)
  const read = (name) => fs.readFileSync(path.join(w.base, 'atlas-demo/.tasks', name + '.md'), 'utf8')
  const run = { id: 'claude:' + key, client: 'claude', key, title: 'Review search results', at: 1 }
  // A resumed session has a run for each of its terminals, and is still one session.
  const runs = (...all) => 'x-fledgent-run-details: ' + JSON.stringify(all) + '\n'
  put('t-001', 'Search across projects', 'x-fledgent-status: in-progress\n' + runs(run, { ...run, id: 'earlier' }))
  put('t-002', 'Keep the last search', runs(run))
  put('t-003', 'Another session', runs({ ...run, id: 'x', key: 'another' }))
  const shot = async (name) => {
    if (process.env.TASK_SHOTS) await p.screenshot({ path: path.join(process.env.TASK_SHOTS, name + '.png') })
  }
  const pop = l('.ftSessionTasks')
  const rows = pop.locator('.ftChild')
  const button = (name) => b(name, '.tmPane')
  const openSession = async () => {
    await l('.tmList .slRow').filter({ hasText: 'Review search results' }).click()
    await l('.tmPane').waitFor()
  }

  // While Tasks is off, the button leads to turning it on, and then shows the list.
  await l('#agentTab-agentTerminals').click()
  await openSession()
  await l('.tmPane .iconBtn[data-off]').waitFor()
  await button('Linked tasks').click()
  await b('Turn on Tasks', 'dialog').last().click()
  await rows.nth(1).waitFor()
  assert.equal(await rows.count(), 2)
  await l('.popAt.ftSessionTasks').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await shot('session-tasks')
  assert.deepEqual(await rows.locator('.cut').allInnerTexts(), ['Search across projects', 'Keep the last search'])
  await p.keyboard.press('Escape')
  await pop.waitFor({ state: 'detached' })
  assert.equal(await l('.tmPane .iconBtn[data-off]').count(), 0)
  await button('Linked tasks (2)').click()
  await rows.first().click()
  await l('.ftPanel [aria-label="Task title"]').waitFor()
  assert.equal(await l('.ftPanel [aria-label="Task title"]').inputValue(), 'Search across projects')
  await l('#agentTab-agentTerminals[aria-selected=true]').waitFor()
  const panel = l('.tmBeside .ftPanel')
  await panel.waitFor()
  const conversation = await l('.tmPane').elementHandle()
  const side = await panel.boundingBox()
  const chat = await conversation.boundingBox()
  assert.ok(chat.width > 0 && chat.x + chat.width <= side.x)
  await shot('task-beside-session')
  await b('Markdown', '.ftPanel').click()
  assert.match(await panel.locator('.ftRaw').first().innerText(), /Search across projects/)
  await b('Details', '.ftPanel').click()
  await button('Linked tasks (2)').click()
  await rows.last().click()
  const title = panel.locator('[aria-label="Task title"]')
  assert.equal(await title.inputValue(), 'Keep the last search')
  await title.fill('Keep this search')
  await title.blur()
  await until(() => read('t-002').includes('Keep this search'), 'edited beside the session', 5000)
  await b('Close details', '.ftPanel').click()
  await panel.waitFor({ state: 'detached' })
  assert.ok(await conversation.evaluate((el) => el.isConnected))
  await button('Linked tasks (2)').click()
  await rows.first().click()

  // The same on the page of all projects, for a session that has just been started from a task.
  await b('New run', '.ftPanel > footer').click()
  await chooseRunClient(l, 'Codex')
  await l('dialog button.primary').click()
  await until(() => /client: codex|"client":"codex"/.test(read('t-001')), 'the run in the task', 15000)
  await l('.sidePanel').getByRole('button', { name: /^Sessions/ }).click()
  await button('Linked tasks (1)').click()
  await b('Link to task', '.ftSessionTasks').click()
  const picker = l('.ftLinkPicker')
  const other = picker.getByRole('option').filter({ hasText: 'Another session' })
  await other.waitFor()
  assert.equal(await picker.getByRole('option').count(), 2)
  await other.click()
  await until(() => read('t-003').includes('codex'), 'the new link', 5000)
  assert.deepEqual(await rows.locator('.cut').allInnerTexts(), ['Search across projects', 'Another session'])
  await shot('session-tasks-all')
  await rows.first().hover()
  await pop.getByRole('button', { name: 'Remove link' }).first().click()
  await until(() => !read('t-001').includes('codex/'), 'without the session', 5000)
  // Removing the run keeps its assignment. Linking an existing session never assigns it.
  assert.match(read('t-001'), /x-fledgent-owner: codex/)
  assert.doesNotMatch(read('t-001'), /client: codex|"client":"codex"/)
  assert.doesNotMatch(read('t-003'), /x-fledgent-(owner|assignees)/)
  assert(read('t-001').includes(key))
  await button('Linked tasks (1)').waitFor()
  await rows.click()
  await until(
    async () => (await l('.ftPanel [aria-label="Task title"]').inputValue()) === 'Another session',
    'the task from the page of all projects',
    5000,
  )
  await panel.waitFor()
  await p.setViewportSize({ width: 660, height: 850 })
  await shot('task-beside-narrow')
  const narrow = await l('.tmPane').boundingBox()
  assert.ok(narrow.height > 0 && narrow.y + narrow.height <= (await panel.boundingBox()).y)
  await b('Markdown', '.ftPanel').click()
  await p.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await l('.tmPane').waitFor()
  assert.deepEqual(errors, [])
})

/** Two real terminals with a local client whose reported activity can change during a confirmation. */
async function taskSessions(t) {
  const claude = `
    if (process.argv.includes('mcp') || process.argv.includes('--version')) return console.log('[]')
    const fs = require('node:fs'), path = require('node:path')
    const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions')
    fs.mkdirSync(dir, { recursive: true })
    const old = process.argv.indexOf('--resume')
    const sessionId = old < 0 ? require('node:crypto').randomUUID() : process.argv[old + 1]
    fs.writeFileSync(path.join(dir, process.pid + '.json'), JSON.stringify({
      pid: process.pid, sessionId,
      cwd: process.cwd(), startedAt: Date.now(), status: 'idle',
    }))
    process.stdin.resume()
  `
  const ui = await project(t, { claude })
  const { w, p, id, l } = ui
  p.setDefaultTimeout(12000)
  // The window reads the project at the same time, which can change its version in between.
  await until(async () => {
    const [a] = (await w.ask({ op: 'list' })).agents
    const done = await w.reply({ op: 'install', id, version: a.version, client: 'claude' })
    if (!done.ok) assert.equal(done.message?.code, 'dataChanged', JSON.stringify(done))
    return done.ok
  }, 'the client of the project')
  await w.ask({ op: 'filesTaskSettings', id, mode: 'project' })
  const list = () => w.ask({ op: 'terminalList' })
  for (const task of ['Review the layout', 'Check the copy'])
    await w.ask({ op: 'terminalStart', agent: id, client: 'claude', task })
  await until(
    async () => (await list()).filter((x) => x.look?.state === 'idle').length === 2,
    'idle clients',
    15000,
  )
  const runs = (await list()).map((x) => ({
    id: x.id,
    client: x.client,
    key: x.resume,
    title: x.task,
    at: x.since,
  }))
  const folder = 'atlas-demo/.tasks/'
  w.put(
    folder + 'fledgent-board.md',
    [
      '---',
      'type: task-board',
      'columns:',
      '  - {id: todo, stage: todo}',
      '  - {id: in-progress, stage: in-progress}',
      '  - {id: review, title: Review, stage: in-progress}',
      '  - {id: shipped, title: Shipped, stage: done}',
      '---',
      '',
    ].join('\n'),
  )
  const file = w.put(
    folder + 't-001.md',
    [
      '---',
      'type: task',
      'title: Publish the new page',
      'x-fledgent-status: in-progress',
      'x-fledgent-run-details: ' + JSON.stringify(runs),
      'custom: keep',
      '---',
      '',
      'Keep this text.',
      '',
    ].join('\n'),
  )
  const read = () => fs.readFileSync(file, 'utf8')
  await p.reload()
  await l('.projectOpen').first().click()
  await l('#agentTab-agentTerminals').click()
  await l('.slEntry[data-mood="idle"]').nth(1).waitFor()
  const shot = async (name) => {
    if (process.env.TASK_SHOTS)
      await p.screenshot({
        animations: 'disabled',
        path: path.join(process.env.TASK_SHOTS, name + '.png'),
      })
  }
  return { ...ui, list, read, shot }
}

test('the task panel follows the session chosen from the grid', { timeout: 60000 }, async (t) => {
  const { l, b, list, errors } = await taskSessions(t)
  const target = (await list())[1]
  await b('Side by side', '.tmList').click()
  const tile = l('.tmGrid .tmPane').filter({ hasText: target.task })
  await tile.getByRole('button', { name: 'Linked tasks (1)' }).click()
  await l('.ftSessionTasks .ftChild').click()
  const panel = l('.tmBeside .ftPanel')
  await panel.waitFor()
  await l('.tmBeside .tmPane').filter({ hasText: target.task }).waitFor()
  await b('Results', '.ftPanel').click()
  assert.equal(await panel.locator('.ftResultSession select').inputValue(), 'claude:' + target.resume)
  await b('Results', '.tmPane').click()
  await panel.waitFor({ state: 'detached' })
  await l('.tmMade > .pvBeside').waitFor()
  await b('Linked tasks (1)', '.tmPane').click()
  await l('.ftSessionTasks .ftChild').click()
  await panel.waitFor()
  assert.equal(await l('.tmMade > .pvBeside').count(), 0)
  await l('.slEntry[data-on=false][data-mood=idle] .slRow').click()
  await panel.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test(
  'a session can check its own and shared steps without affecting another session',
  { timeout: 60000 },
  async (t) => {
    const { p, w, l, b, list, read, shot, errors } = await taskSessions(t)
    const sessions = await list()
    const steps = sessions.map(
      (s, i) => '- [ ] Step ' + i + ' <!-- fledgent:session claude:' + s.resume + ' -->',
    )
    const before = read() + '\n## Checklist\n\n' + steps.join('\n') + '\n- [ ] Shared step\n'
    w.put('atlas-demo/.tasks/t-001.md', before)
    await p.reload()
    await l('.projectOpen').first().click()
    await l('#agentTab-agentTerminals').click()
    await b('Linked tasks (1)', '.tmPane').click()
    const checks = l('.ftSessionSteps input')
    await checks.nth(1).waitFor()
    assert.equal(await checks.count(), 2)
    const index = Number((await l('.ftSessionSteps label').first().innerText()).match(/Step (\d)/)[1])
    await checks.first().check()
    await checks.nth(1).check()
    await shot('session-steps')
    await until(() => read().includes('- [x] Shared step'), 'shared check', 5000)
    assert(read().includes(steps[index].replace('[ ]', '[x]')))
    assert(read().includes(steps[1 - index]))
    assert.match(read(), /status: in-progress/)
    await checks.first().uncheck()
    await until(() => read().includes(steps[index]), 'unchecked linked step', 5000)
    await p.keyboard.press('Escape')
    await openTasks(p)
    await l('.ftCardBody').first().click()
    assert.equal(await l('.ftChecklist input[type=checkbox]:checked').count(), 1)
    assert.deepEqual(errors, [])
  },
)

test(
  'resuming completed work offers to reopen once and keeps past runs',
  { timeout: 60000 },
  async (t) => {
    const { p, w, id, l, b, list, read, shot, errors } = await taskSessions(t)
    const sessions = await list()
    for (const s of sessions) w.talk(s.resume, w.dir('atlas-demo'), [s.task])
    const original = read().replace('status: in-progress', 'status: shipped')
    w.put('atlas-demo/.tasks/t-001.md', original)
    await p.reload()
    await l('.projectOpen').first().click()
    await l('#agentTab-agentTerminals').click()
    await b('Linked tasks (1)', '.tmPane').waitFor()
    const prompt = l('.ftAfterSession')
    for (const s of sessions) await w.ask({ op: 'terminalStop', id: s.id })
    await until(async () => (await list()).every((x) => x.ended), 'both sessions ended', 10000)
    await l('.slEntry[data-mood=idle]').first().waitFor({ state: 'detached' })
    assert.equal(await prompt.count(), 0)
    const resume = async (s) => {
      const next = await w.ask({ op: 'terminalStart', agent: id, client: 'claude', resume: s.resume })
      await prompt.waitFor()
      return next
    }
    await resume(sessions[0])
    await b('Keep done', '.ftAfterSession').click()
    await prompt.waitFor({ state: 'detached' })
    assert.equal(read(), original)
    const next = await resume(sessions[1])
    assert.equal(await prompt.locator('select').inputValue(), 'in-progress')
    await prompt.locator('select').selectOption('review')
    await shot('reopen')
    await b('Reopen', '.ftAfterSession').click()
    await until(() => read().includes('status: review'), 'reopened in Review', 6000)
    assert(read().includes(next))
    for (const s of sessions) assert(read().includes(s.id))
    assert.match(read(), /custom: keep/)
    await prompt.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
  },
)

test(
  'pending questions take precedence over Review and lead to the matching reply form',
  { timeout: 60000 },
  async (t) => {
    const { p, w, l, b, list, read, shot, errors } = await taskSessions(t)
    const [first, second] = await list()
    const before = read()
    const text = 'Which headline should we use?'
    const { reply } = w
    w.reply = async (request) => {
      const result = await reply(request)
      if (request.op === 'live' && result.ok) {
        const target = result.data.sessions.find((s) => s.terminal === second.id)
        if (target)
          target.asks = {
            id: 'ask-test',
            kind: 'question',
            title: null,
            text: null,
            about: null,
            questions: [{ text, header: null, own: true, many: false, options: [] }],
          }
      }
      return result
    }
    await p.reload()
    await l('.projectOpen').first().click()
    await openTasks(p)
    const question = l('.ftCard .ftQuestion').filter({ hasText: text })
    await question.waitFor()
    assert.equal(await l('.ftCardFoot [data-mood=review]').count(), 0)
    await l('.ftFilter select').selectOption('waiting')
    await question.waitFor()
    await l('.ftCardBody').click()
    await l('.ftPanel .ftQuestion').filter({ hasText: text }).waitFor()
    await shot('task-question')
    await b('Mark done', '.ftPanel').click()
    await l('.ftFinish li[data-mood=waiting]').filter({ hasText: second.task }).waitFor()
    assert.equal(await l('.ftFinish li').count(), 2)
    await b('Cancel', '.ftFinish').click()
    assert.equal(read(), before)
    await question.click()
    await l('.rnPane .rnAskPart').filter({ hasText: text }).waitFor()
    assert(!(await l('.rnPane').innerText()).includes(first.task))
    await shot('task-answer')
    assert.deepEqual(errors, [])
  },
)

test(
  'a client without a question form opens the waiting terminal from the task list',
  { timeout: 60000 },
  async (t) => {
    const { p, w, l, b, list, errors } = await taskSessions(t)
    const [waiting] = await list()
    const folder = path.join(w.env.CLAUDE_CONFIG_DIR, 'sessions')
    for (const name of fs.readdirSync(folder)) {
      const file = path.join(folder, name)
      const client = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (client.sessionId === waiting.resume)
        fs.writeFileSync(file, JSON.stringify({ ...client, status: 'waiting' }))
    }
    const { reply } = w
    w.reply = async (request) => {
      const response = await reply(request)
      if (request.op === 'live' && response.ok)
        for (const session of response.data.sessions) delete session.asks
      return response
    }
    await l('.slEntry[data-mood=waiting]').waitFor()
    await openTasks(p)
    await b('List', '.ftTabs').click()
    await l('.ftEntry .ftCardFoot [data-mood=waiting]').click()
    await l('#agentTab-agentTerminals[aria-selected=true]').waitFor()
    await l('.tmPane header').getByText(waiting.task, { exact: true }).first().waitFor()
    assert.deepEqual(errors, [])
  },
)

test('session status edits and the last exit use the project board', { timeout: 60000 }, async (t) => {
  const { p, l, b, list, read, shot, errors } = await taskSessions(t)
  await b('Linked tasks (1)', '.tmPane').click()
  const picker = l('.ftSessionTasks select')
  await picker.waitFor()
  await shot('choose-status')
  await picker.selectOption('review')
  await until(() => read().includes('x-fledgent-status: review'), 'custom status from Sessions', 5000)
  await p.keyboard.press('Escape')
  await b('End session', '.tmPane').click()
  await until(async () => (await list()).filter((x) => x.ended).length === 1, 'first exit', 10000)
  const remaining = l('.slEntry[data-mood="idle"] .slRow')
  await remaining.click()
  assert.equal(await l('.ftAfterSession').count(), 0)
  await b('End session', '.tmPane').click()
  const after = l('.ftAfterSession')
  assert.equal(await after.locator('select').inputValue(), 'review')
  await shot('last-session')
  await after.locator('select').selectOption('shipped')
  assert.match(read(), /x-fledgent-status: review/)
  await b('Save', '.ftAfterSession').click()
  await until(() => read().includes('x-fledgent-status: shipped'), 'status after last session', 5000)
  assert.match(read(), /custom: keep/)
  assert.match(read(), /Keep this text\./)
  assert.deepEqual(errors, [])
})

test(
  'Review keeps each session’s files separate and leaves the task status alone',
  { timeout: 60000 },
  async (t) => {
    const { p, w, l, b, list, read, shot, errors } = await taskSessions(t)
    const original = read()
    const cwd = w.dir('atlas-demo')
    for (const [i, x] of (await list()).entries()) {
      const file = 'src/work-' + i + '.ts'
      const content = 'export const task = ' + i
      const input = { file_path: path.join(cwd, file), content }
      w.put('atlas-demo/' + file, content)
      const log = w.talk(x.resume, cwd, [x.task])
      for (const [type, part] of [
        ['assistant', { type: 'tool_use', id: 'write', name: 'Write', input }],
        ['user', { type: 'tool_result', tool_use_id: 'write', content: '' }],
      ]) {
        const message = { role: type, content: [part] }
        const row = { sessionId: x.resume, cwd, timestamp: new Date().toISOString(), type, message }
        if (type === 'user')
          row.toolUseResult = { type: 'create', filePath: input.file_path, structuredPatch: [] }
        fs.appendFileSync(log, JSON.stringify(row) + '\n')
      }
    }
    await openTasks(p)
    await l('.ftFilter select').selectOption('review')
    await b('Review', '.ftCardFoot').click()
    const picker = l('.ftResultSession select')
    await picker.waitFor()
    assert.equal(await picker.locator('option').count(), 2)
    const files = l('.ftPanel .pvList')
    await files.locator('[title="src/work-0.ts"]').waitFor()
    await shot('task-review')
    await files.locator('[title="src/work-0.ts"]').click()
    await l('.ftPanel .pvCode').waitFor()
    await picker.selectOption({ index: 1 })
    await files.locator('[title="src/work-1.ts"]').waitFor()
    assert.equal(await files.locator('[title="src/work-0.ts"]').count(), 0)
    await b('Agent changes', '.ftPanel').click()
    await l('.ftPanel .rnFile').filter({ hasText: 'work-1.ts' }).waitFor()
    await shot('task-changes')
    await p.setViewportSize({ width: 420, height: 770 })
    await b('Details', '.ftPanel').click()
    await b('Results', '.ftPanel').click()
    await picker.waitFor()
    assert(await l('.ftPanel > header').evaluate((e) => e.clientWidth >= e.scrollWidth))
    await shot('task-review-small')
    await b('Mark done', '.ftPanel').click()
    await b('Cancel', '.ftFinish').click()
    assert.equal(read(), original)
    await b('Open run', '.ftPanel').click()
    await l('.ftViewer .tmPane').waitFor()
    assert.deepEqual(errors, [])
  },
)

test(
  'Running can change a task and Manage checks sessions outside its own pane',
  { timeout: 60000 },
  async (t) => {
    const { p, l, b, list, read, errors } = await taskSessions(t)
    await l('#agentTab-running').click()
    const card = l('.rnCard[data-state=idle] .rnOpen').first()
    await card.press('Enter')
    await b('Linked tasks (1)', '.rnPane').click()
    const status = l('.ftSessionTasks select')
    await status.selectOption('review')
    await until(() => read().includes('x-fledgent-status: review'), 'status from Running', 5000)
    await p.keyboard.press('Escape')
    await openTasks(p)
    await b('Manage', '.ftTabs').click()
    await b('Linked tasks (1)', '.tmPane').click()
    assert.equal(await status.inputValue(), 'review')
    await status.selectOption('shipped')
    const ask = l('.ftFinish')
    await ask.waitFor()
    assert.equal(await ask.locator('li').count(), 2)
    await b('Cancel', '.ftFinish').click()
    assert.equal((await list()).filter((x) => !x.ended).length, 2)
    assert.match(read(), /x-fledgent-status: review/)
    assert.deepEqual(errors, [])
  },
)

test(
  'last-session prompt respects new links on disk and can be dismissed',
  { timeout: 60000 },
  async (t) => {
    const { w, l, b, list, read, errors } = await taskSessions(t)
    await b('Linked tasks (1)', '.tmPane').waitFor()
    const previous = read()
    const other = previous.replace('Publish the new page', 'Review the launch')
    const file = w.put('atlas-demo/.tasks/t-002.md', other)
    const done = other.replace('status: in-progress', 'status: shipped')
    w.put('atlas-demo/.tasks/t-003.md', done)
    for (const x of await list()) await w.ask({ op: 'terminalStop', id: x.id })
    const after = l('.ftAfterSession')
    await after.locator('select').nth(1).waitFor()
    assert.equal(await after.locator('select').count(), 2)
    await after.locator('select').first().selectOption('review')
    await b('Keep current status').click()
    await after.waitFor({ state: 'detached' })
    assert.equal(read(), previous)
    assert.equal(fs.readFileSync(file, 'utf8'), other)
    assert.deepEqual(errors, [])
  },
)

test('Change status only keeps every session running', { timeout: 60000 }, async (t) => {
  const { w, p, l, b, list, read, shot, errors } = await taskSessions(t)
  const dir = path.join(w.env.CLAUDE_CONFIG_DIR, 'sessions')
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const file = path.join(dir, name)
    const client = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(file, JSON.stringify({ ...client, status: 'busy' }))
  }
  await until(
    async () => (await list()).every((s) => s.look?.state === 'working'),
    'busy clients',
    10000,
  )
  await openTasks(p)
  await l('.ftCardBody').click()
  await b('Mark done', '.ftPanel').click()
  const ask = l('.ftFinish')
  await ask.locator('li[data-mood=working]').nth(1).waitFor()
  assert.match(await ask.innerText(), /Shipped/)
  await p.setViewportSize({ width: 390, height: 740 })
  assert(await ask.evaluate((e) => e.clientWidth >= e.scrollWidth))
  await shot('confirm-working-small')
  await b('Change status only', '.ftFinish').click()
  await ask.waitFor({ state: 'detached' })
  await until(() => read().includes('x-fledgent-status: shipped'), 'status saved', 6000)
  const sessions = await list()
  assert.equal(sessions.filter((x) => !x.ended).length, 2)
  for (const s of sessions) assert(read().includes(s.id))
  assert.deepEqual(errors, [])
})

test(
  'Done checks for new activity before closing working sessions and keeps their history',
  { timeout: 60000 },
  async (t) => {
    const { w, p, l, b, list, read, shot, errors } = await taskSessions(t)
    await b('Linked tasks (1)', '.tmPane').click()
    await l('.ftSessionTasks select').selectOption('shipped')
    const ask = l('.ftFinish')
    await ask.waitFor()
    assert.equal(await ask.locator('li').count(), 2)
    await b('Cancel', '.ftFinish').click()
    assert.equal((await list()).filter((x) => !x.ended).length, 2)
    assert.match(read(), /x-fledgent-status: in-progress/)
    await openTasks(p)
    await l('.ftCard').dragTo(l('[data-column=shipped] header'))
    await b('Cancel', '.ftFinish').click()
    await l('[data-column=in-progress] .ftCardBody').click()
    await b('Mark done').click()
    await ask.waitFor()
    await shot('confirm-done')
    const dir = path.join(w.env.CLAUDE_CONFIG_DIR, 'sessions')
    const file = path.join(
      dir,
      fs.readdirSync(dir).find((name) => name.endsWith('.json')),
    )
    const client = JSON.parse(fs.readFileSync(file, 'utf8'))
    const activity = async (status, state) => {
      fs.writeFileSync(file, JSON.stringify({ ...client, status }))
      await until(
        async () => (await list()).some((x) => x.resume === client.sessionId && x.look?.state === state),
        state,
        10000,
      )
    }
    await activity('busy', 'working')
    await l('.ftCardFoot [data-mood=review]').waitFor({ state: 'detached' })
    await b('Close all sessions', '.ftFinish').click()
    await ask.getByRole('alert').waitFor()
    await ask.locator('li[data-mood=working]').waitFor()
    assert.equal((await list()).filter((x) => !x.ended).length, 2)
    assert.match(read(), /x-fledgent-status: in-progress/)
    await b('Cancel', '.ftFinish').click()
    await b('Mark done').click()
    await ask.locator('li[data-mood=working]').waitFor()
    assert.equal(await ask.locator('li[data-mood=idle]').count(), 1)
    assert.equal(await l('.ftPage [role=alert]').count(), 0)
    await shot('confirm-working')
    await b('Close all sessions', '.ftFinish').click()
    await until(() => read().includes('x-fledgent-status: shipped'), 'done after confirmed exits', 10000)
    assert.equal((await list()).filter((x) => x.ended?.stopped).length, 2)
    await l('[data-column=shipped] .ftCard').waitFor()
    assert.equal(await l('.ftAfterSession').count(), 0)
    assert.match(read(), /x-fledgent-run-details/)
    assert.deepEqual(errors, [])
  },
)

test('switching projects drops the private handoff and keeps the request', async (t) => {
  const { w, id, compact, l, b, errors } = await project(t, { anotherProject: true })
  compact('For the first project only.')
  await l('#agentTab-agentTerminals').click()
  await b('New session', '.tmList').click()
  const field = l('.startDialog textarea')
  await field.fill('Review the checklist.')
  await b('Choose a handoff', '.startDialog').click()
  await b('Use handoff', '.ftLibrary').click()
  assert((await field.inputValue()).endsWith('For the first project only.'))
  await l('.startDialog .startProject').click()
  await l('.switcher .switchAgent').filter({ hasText: 'second-project' }).click()
  assert.equal(await field.inputValue(), 'Review the checklist.')
  await b('Choose a handoff', '.startDialog').click()
  await l('.ftLibrary').getByText('0 handoffs', { exact: true }).waitFor()
  assert.deepEqual((await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files, [])
  assert.deepEqual(errors, [])
})

test(
  'a long handoff travels as editable Markdown alongside the first task',
  { timeout: 45000 },
  async (t) => {
    const { w, id, compact, p, l, b, errors } = await project(t)
    const content = 'Résumé of the previous work.\n'.repeat(400) + 'Keep these final steps.'
    compact(content)
    await l('#agentTab-agentTerminals').click()
    await b('New session', '.tmList').click()
    const field = l('.startDialog textarea')
    await field.fill('Check the last step.')
    await b('Choose a handoff', '.startDialog').click()
    await b('Use handoff', '.ftLibrary').click()
    const draft = await field.inputValue()
    assert(draft.endsWith(content))
    await field.fill(draft.replace('previous work', 'earlier work'))
    await l('.startDialog .notice')
      .getByText(/handoff\.md/)
      .waitFor()
    await chooseRunClient(l, 'Codex')
    await l('.startDialog button.primary').click()
    const received = path.join(w.base, 'atlas-demo', 'received.json')
    await until(() => fs.existsSync(received), 'client received handoff file', 15000)
    const message = JSON.parse(fs.readFileSync(received, 'utf8')).find((arg) =>
      arg.includes('Check the last step.'),
    )
    assert(message && message.length < 8000)
    const file = message.match(/^- (.+-handoff\.md)$/m)?.[1]
    assert(file && path.resolve(file).startsWith(path.join(w.base, 'temp') + path.sep))
    assert(fs.readFileSync(file, 'utf8').endsWith(content.replace('previous work', 'earlier work')))
    const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
    await until(async () => (await files())[0]?.text.includes(content), 'original summary retained')
    assert.deepEqual(errors, [])
  },
)

test('New task links a private handoff and New run can select it', { timeout: 35000 }, async (t) => {
  const { w, id, compact, p, l, b, errors } = await project(t)
  const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
  const content = 'Private notes on restoring selected items.'
  compact(content)
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await b('New task').click()
  await l('.ftCreate [aria-label="Task title"]').fill('Restore selected items')
  await b('Choose a handoff', '.ftCreate').click()
  await b('Use handoff', '.ftLibrary').click()
  assert.deepEqual(await files(), [])
  await b('Create task').click()
  await l('.ftPanel .ftNote').getByText(content).waitFor()
  await until(async () => (await files())[0]?.text.includes('t-001.md'), 'private link to new task')
  const task = path.join(w.base, 'atlas-demo', '.tasks', 't-001.md')
  await until(() => fs.existsSync(task), 'new task')
  assert(!fs.readFileSync(task, 'utf8').includes(content))
  await b('New run', '.ftPanel footer').click()
  await b('Choose a handoff', '.startDialog').click()
  await l('.ftLibrary select[aria-label="Linked tasks"]').selectOption('current')
  await b('Use handoff', '.ftLibrary').click()
  const text = await l('.startDialog textarea').inputValue()
  assert(text.startsWith('Restore selected items'))
  assert(text.endsWith(content))
  await p.keyboard.press('Escape')
  assert.deepEqual(errors, [])
})

test(
  'Link a run filters the entire project history and keeps link counts current',
  { timeout: 45000 },
  async (t) => {
    const { p, l, b, errors } = await project(t, { history: 126 })
    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await openTasks(p)
    await b('New task').click()
    await l('.ftCreate [aria-label="Task title"]').fill('Improve keyboard navigation')
    await b('Create task').click()
    await b('Link run').click()
    const dialog = l('dialog.ftRunLibrary')
    const count = (n) =>
      dialog.getByText(n + (n === 1 ? ' session' : ' sessions'), { exact: true }).waitFor()
    await count(127)
    assert((await l('.ftRunOption').count()) < 30)
    await dialog.locator('.ftLibraryList').evaluate((el) => (el.scrollTop = el.scrollHeight))
    await dialog.getByText(/navigation 126$/).waitFor()
    await dialog.locator('select[aria-label="Sort runs"]').selectOption('old')
    await l('.ftRunOption')
      .first()
      .getByText(/navigation 126$/)
      .waitFor()
    await dialog.locator('select[aria-label="Run status"]').selectOption('active')
    await count(0)
    await dialog.locator('select[aria-label="Run status"]').selectOption('finished')
    await dialog.locator('select[aria-label="Run date"]').selectOption('1')
    await count(1)
    await dialog.locator('select[aria-label="Client"]').selectOption('codex')
    await count(0)
    await b('Clear filters', 'dialog').click()
    await count(127)
    const search = dialog.locator('input[type=search]')
    await search.fill('0000007e-31d4-4b0e')
    await count(1)
    await b('Link run', 'dialog').click()
    await b('Unlink', 'dialog').waitFor()
    await search.fill('')
    await b('Unlinked', 'dialog').click()
    await count(126)
    await b('Linked', 'dialog').click()
    await count(1)
    await dialog.getByText(/navigation 126$/).waitFor()
    await b('Unlink', 'dialog').click()
    await count(0)
    await b('Clear filters', 'dialog').click()
    await count(127)
    assert.deepEqual(errors, [])
  },
)

test('Link a run combines session sources with search, status and links', { timeout: 45000 }, async (t) => {
  const { w, id, key, p, l, b, errors } = await project(t, { history: 3 })
  const { reply } = w
  // A saved session can be known to be open before its window appears in the live list.
  w.reply = async (message) => {
    const result = await reply(message)
    if (message.op === 'storageSessions' && result.ok) {
      for (const s of result.data.list) {
        if (s.key === key) s.runs = { terminal: 'here' }
        if (s.key.startsWith('00000001-')) s.runs = {}
      }
    }
    return result
  }
  w.put('atlas-demo/.tasks/t-001.md', '---\ntype: task\ntitle: Team feature\n---\n')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('[data-card="t-001.md"] .ftCardBody').click()
  await b('Link run', '.ftPanel').click()
  const dialog = l('dialog.ftRunLibrary')
  const group = dialog.getByRole('group', { name: 'Session sources' })
  const source = (name) => group.getByRole('button', { name, exact: true })
  const count = (n) =>
    dialog.getByText(n + (n === 1 ? ' session' : ' sessions'), { exact: true }).waitFor()
  await count(4)
  await source('Other windows').click()
  assert.deepEqual(await group.locator('em').allTextContents(), ['1', '1', '2'])
  await count(1)
  await dialog.locator('.ftRunOption').getByText(/navigation 1$/).waitFor()
  await b('Link run', 'dialog').click()
  await b('Unlink', 'dialog').waitFor()
  await source('In Fledgent').click()
  await count(2)
  await dialog.locator('.ftRunOption').getByText(/search results$/).waitFor()
  assert.equal(await group.locator('[aria-pressed=true]').count(), 2)
  await b('Linked', 'dialog').click()
  await count(1)
  await b('Unlink', 'dialog').waitFor()
  await b('All', 'dialog').click()
  await dialog.locator('input[type=search]').fill('navigation')
  await count(1)
  await dialog.locator('select[aria-label="Run status"]').selectOption('finished')
  await count(0)
  assert.deepEqual(await group.locator('em').allTextContents(), ['0', '0', '2'])
  await source('Earlier sessions').click()
  await count(2)
  await b('Clear filters', 'dialog').click()
  await count(4)
  assert.equal(await group.locator('[aria-pressed=true]').count(), 0)
  assert.deepEqual(errors, [])
})

test('the list of runs starts with what works, then with what waits', { timeout: 45000 }, async (t) => {
  const { w, id, key, p, l, b, errors } = await project(t, { history: 40 })
  const { reply } = w
  const old = (n) => n.toString(16).padStart(8, '0') + key.slice(8)
  const session = (n, state) => ({
    client: 'claude',
    key: old(n),
    name: '',
    title: 'About Review keyboard navigation ' + n,
    prompt: null,
    state,
    since: Date.now() - (n + 1) * 86400000,
    started: Date.now() - (n + 1) * 86400000,
    dir: w.dir('atlas-demo'),
    agent: id,
    host: 'terminal',
    app: null,
  })
  const list = [session(20, 'idle'), session(25, 'waiting'), session(30, 'working'), session(35, 'working')]
  w.reply = (message) =>
    message.op === 'terminalElsewhere'
      ? { ok: true, data: { at: 1, ids: list.map((x) => x.client + ':' + x.key), list } }
      : reply(message)
  w.put('atlas-demo/.tasks/t-001.md', '---\ntype: task\ntitle: Team feature\n---\n')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('[data-card="t-001.md"] .ftCardBody').click()
  await b('Link run', '.ftPanel').click()
  const rows = l('.ftRunLibrary .ftRunOption')
  const first = async () => (await rows.locator('b').allTextContents()).slice(0, 5).map((x) => x.replace(/.* /, ''))
  await l('.ftRunOption [data-mood="working"]').first().waitFor()
  await until(async () => (await first())[4] === '1', 'the history of the project')
  // A session that is ready for more is not at work, so it stays in order of time.
  assert.deepEqual(await first(), ['30', '35', '25', 'results', '1'])
  const outside = b('Other windows', '.ftRunLibrary')
  await outside.click()
  assert.deepEqual(await first(), ['30', '35', '25', '20'])
  await outside.click()
  await l('.ftRunLibrary').getByText('41 sessions', { exact: true }).waitFor()
  const sort = l('.ftRunLibrary select[aria-label="Sort runs"]')
  assert.equal(await sort.inputValue(), 'working')
  await sort.selectOption('new')
  assert.deepEqual((await first()).slice(0, 2), ['results', '1'])
  await b('Clear filters', '.ftRunLibrary').click()
  assert.equal((await first())[0], '30')
  await b('Close', '.ftRunLibrary').click()

  // The same order where a handoff is made from a run.
  await b('Hand off', '.ftPanel').click()
  await b('Generate from a run', '.ftLibrary').click()
  await l('.ftLibrary .ftRunOption').first().waitFor()
  await l('.ftLibrary select[aria-label="Sort runs"]').selectOption('working')
  assert.match(await l('.ftLibrary .ftRunOption b').first().textContent(), /navigation 30$/)
  assert.deepEqual(errors, [])
})

test('everything that was added to a task can be taken off again', { timeout: 60000 }, async (t) => {
  const { w, id, key, compact, p, l, b, errors } = await project(t)
  const dir = 'atlas-demo/.tasks/'
  const runs = [
    { id: 'claude:' + key, client: 'claude', title: 'Review search results', key, at: 3 },
    { id: 'job2', client: 'codex', title: 'Build the roster', key: 'roster', at: 2 },
    { id: 'job1', client: 'codex', title: 'Build the roster', key: 'roster', at: 1 },
  ]
  const seed = (n, title, extra = '', body = '') =>
    w.put(dir + 't-00' + n + '.md', '---\ntype: task\ntitle: ' + title + '\n' + extra + '---\n\n' + body)
  const links = 'x-fledgent-parent: t-002.md\nx-fledgent-needs: [t-003.md, t-099.md]\nx-fledgent-related: [t-004.md]\n'
  const details = 'x-fledgent-run-details: ' + JSON.stringify(runs) + '\n'
  const body = 'Read [@team.ts](fledgent:file/src/team.ts) first.\n\n## Checklist\n- [ ] Draw it <!-- fledgent:session codex:roster -->\n'
  const file = seed(1, 'Team feature', links + details + 'tags: [planned]\nx-fledgent-owner: codex\n', body)
  seed(2, 'Release plan')
  seed(3, 'Collect the roles')
  // Both files have this link. One click has to be enough.
  const related = seed(4, 'Team page', 'x-fledgent-related: [t-001.md]\n')
  const next = seed(5, 'Announce the team', 'x-fledgent-needs: [t-001.md]\n')
  const child = seed(6, 'Draw the icons', 'x-fledgent-parent: t-001.md\n')
  compact('Current state. The search works.')
  const text = (path) => fs.readFileSync(path, 'utf8')
  const gone = (path, pattern) => until(() => !pattern.test(text(path)), 'without ' + pattern, 5000)
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('[data-card="t-001.md"] .ftCardBody').click()
  const panel = l('.ftPanel')
  const off = (name, within = '.ftPanel') => b(name, within).click()

  // A handoff that came by itself with its session stays away once it was removed.
  const notes = panel.locator('.ftNote')
  await notes.waitFor()
  await off('Remove from task')
  await notes.waitFor({ state: 'detached' })

  // One run of a session. The other one stays, and so does the session itself.
  const rows = panel.locator('.ftRun')
  assert.equal(await rows.count(), 3)
  await panel.locator('.ftLinked:has(.ftRun)').nth(1).getByRole('button', { name: 'Unlink run' }).click()
  await gone(file, /job2/)
  assert.match(text(file), /job1/)
  // A wrong click is no problem.
  const back = (path, pattern) => until(() => pattern.test(text(path)), 'again ' + pattern, 5000)
  await off('Undo last edit')
  await back(file, /job2/)
  await panel.locator('.ftLinked:has(.ftRun)').nth(1).getByRole('button', { name: 'Unlink run' }).click()
  await gone(file, /job2/)
  await off('Unlink run')
  await gone(file, new RegExp(key))
  assert.equal(await rows.count(), 1)
  await notes.waitFor({ state: 'detached' })
  await off('Unlink run')
  await gone(file, /job1/)
  assert.equal(await rows.count(), 0)
  // Its step keeps the session, which has a button of its own.
  assert.match(text(file), /fledgent:session codex:roster/)
  await panel.locator('.ftStepLink [aria-haspopup="dialog"]').click()
  await off('Unlink session', '.ftStepPicker')
  await gone(file, /fledgent:session/)

  await off('Unlink child task')
  await gone(child, /t-001/)
  assert.match(text(child), /Draw the icons/)
  await off('Remove parent link')
  await gone(file, /t-002/)
  const edge = (name) => panel.locator('.ftEdge').filter({ hasText: name }).getByRole('button', { name: 'Remove link' })
  // The link that both files have comes back in both.
  await edge('Team page').click()
  await gone(related, /t-001/)
  await off('Undo last edit')
  await back(related, /t-001/)
  await back(file, /t-004/)
  for (const name of ['t-099.md', 'Collect the roles', 'Team page', 'Announce the team']) {
    await edge(name).click()
    await edge(name).waitFor({ state: 'detached' })
  }
  await gone(file, /t-0(99|03|04)/)
  await gone(related, /t-001/)
  await gone(next, /t-001/)
  // A mention goes with one key, like a letter.
  await panel.locator('.ftTextFields .ftDescription p').click({ position: { x: 2, y: 5 } })
  await p.keyboard.press('Home')
  for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Backspace')
  await gone(file, /team\.ts/)
  assert.match(text(file), /Read\s+first/)
  assert.deepEqual(errors, [])
})

test('a deleted task leaves no link behind, and a changed one asks again', { timeout: 60000 }, async (t) => {
  const { w, id, key, p, l, b, errors } = await project(t)
  const dir = 'atlas-demo/.tasks/'
  const seed = (n, title, extra = '') =>
    w.put(dir + 't-00' + n + '.md', '---\ntype: task\ntitle: ' + title + '\n' + extra + '---\n')
  let file = seed(1, 'Team feature', 'x-fledgent-related: [t-004.md]\n')
  const child = seed(2, 'Draw the icons', 'x-fledgent-parent: t-001.md\n')
  const next = seed(3, 'Announce the team', 'x-fledgent-needs: [t-001.md]\n')
  seed(4, 'Release plan')
  const board = w.put(
    dir + 'fledgent-board.md',
    '---\ntype: task-board\ncard-order: [t-002.md, t-001.md]\ncolumns:\n  - id: todo\n    stage: todo\n---\n',
  )
  const text = (path) => fs.readFileSync(path, 'utf8')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  const { path: folder, handoffs } = await w.ask({ op: 'filesWorkspace', id, area: 'tasks' })
  const link = folder.replaceAll('\\', '/') + '/t-001.md'
  const name = 'claude-' + key + '.md'
  const head = { type: 'handoff', client: 'claude', session: key, source: 'claude:' + key, started: 1 }
  const more = { session_name: 'Search', sequence: 1, saved: '2026-12-31T10:00:00.000Z', tasks: [link] }
  const note = '---\n' + JSON.stringify({ ...head, ...more }) + '\n---\n\nThe search works.\n'
  await w.ask({ op: 'filesWriteNote', id, area: 'handoffs', path: handoffs, name, revision: '', text: note })

  // The trash belongs to the person who runs this test, so only the last step is played here.
  const seen = []
  await p.route('**/rpc', async (route) => {
    const msg = route.request().postDataJSON()
    if (msg.op !== 'filesRemoveTask') return route.fallback()
    seen.push(msg.name)
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== msg.revision)
      return route.fallback()
    fs.rmSync(file)
    await route.fulfill({ json: { ok: true, data: null } })
  })
  await openTasks(p)
  await l('[data-card="t-004.md"] .ftCardBody').click()
  await l('.ftPanel .ftEdge').getByText('Team feature').click()
  await l('.ftPanel .ftNote').waitFor()
  const ask = l('dialog[aria-label="Delete “Team feature”?"]')
  await b('Delete task', '.ftPanel').click()
  await ask.getByText('t-001.md').waitFor()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await ask.waitFor({ state: 'detached' })
  assert.deepEqual(seen, [])

  await b('Delete task', '.ftPanel').click()
  fs.appendFileSync(file, '\nAn agent is writing here.\n')
  await ask.getByRole('button', { name: 'Delete task' }).click()
  await ask.getByText('The file has just changed').waitFor()
  assert.match(text(file), /An agent is writing/)
  await ask.getByRole('button', { name: 'Delete task' }).click()
  await ask.waitFor({ state: 'detached' })
  assert(!fs.existsSync(file))
  await l('[data-card="t-001.md"]').waitFor({ state: 'detached' })
  // Back to the task that led to it.
  await l('.ftPanel h1').getByText('Release plan').waitFor()
  for (const place of [child, next, board, path.join(handoffs, name)])
    await until(() => !/t-001/.test(text(place)), 'without it: ' + place, 5000)
  assert.match(text(child), /Draw the icons/)
  assert.match(text(board), /t-002/)
  await b('Refresh files').click()
  assert.equal(await l('[data-card]').count(), 3)
  await b('Run', '[data-card="t-003.md"]').waitFor()

  // Right from a card, on the board and in the list. The task that is open beside it stays.
  for (const [view, n, title] of [['Board', 3, 'Announce the team'], ['List', 2, 'Draw the icons']]) {
    await b(view, '.ftToolbar').click()
    file = { 2: child, 3: next }[n]
    const card = l('[data-card="t-00' + n + '.md"]')
    const quick = card.getByRole('button', { name: 'Delete task · ' + title })
    await p.mouse.move(0, 0)
    assert.equal(await quick.evaluate((x) => getComputedStyle(x).opacity), '0')
    await card.hover()
    assert.equal(await quick.evaluate((x) => getComputedStyle(x).opacity), '1')
    await quick.click()
    const sure = l('dialog[aria-label="Delete “' + title + '”?"]')
    await sure.getByRole('button', { name: 'Delete task' }).click()
    await card.waitFor({ state: 'detached' })
    await sure.waitFor({ state: 'detached' })
    assert(!fs.existsSync(file))
    await l('.ftPanel h1').getByText('Release plan').waitFor()
  }
  assert.deepEqual(errors, [])
})

test('a link can be taken off on the map', { timeout: 45000 }, async (t) => {
  const { w, key, p, l, b, errors } = await project(t)
  const dir = 'atlas-demo/.tasks/'
  const run = [{ id: 'claude:' + key, client: 'claude', title: 'Review search results', key, at: 3 }]
  const seed = (n, title, extra = '') =>
    w.put(dir + 't-00' + n + '.md', '---\ntype: task\ntitle: ' + title + '\n' + extra + '---\n')
  const file = seed(
    1,
    'Team feature',
    'x-fledgent-parent: t-002.md\nx-fledgent-needs: [t-099.md]\nx-fledgent-run-details: ' + JSON.stringify(run) + '\n',
  )
  seed(2, 'Release plan')
  const next = seed(3, 'Announce the team', 'x-fledgent-needs: [t-001.md]\n')
  const child = seed(4, 'Draw the icons', 'x-fledgent-parent: t-001.md\n')
  const gone = (path, pattern) => until(() => !pattern.test(fs.readFileSync(path, 'utf8')), 'without ' + pattern, 5000)
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('.ftToolbar').getByRole('button', { name: 'Map' }).click()
  await l('.ftWhole [data-move="t-001.md"] button').click()
  for (const [card, label, path, pattern] of [
    ['runs', 'Unlink run', file, new RegExp(key)],
    ['children', 'Unlink child task', child, /t-001/],
    ['blocks', 'Remove link', next, /t-001/],
    ['needs', 'Remove link', file, /t-099/],
    ['parent', 'Remove parent link', file, /t-002/],
  ]) {
    const node = l(`.ftGraph [data-move="${card}"]`)
    const button = node.getByRole('button', { name: label })
    await node.waitFor()
    await p.mouse.move(5, 5)
    await until(async () => (await button.evaluate((e) => getComputedStyle(e).opacity)) === '0', 'a quiet row')
    await node.locator('.ftLinked').hover()
    await button.click()
    await gone(path, pattern)
    await node.waitFor({ state: 'detached' })
    if (card !== 'children') continue
    await b('Undo last edit').click()
    await until(() => pattern.test(fs.readFileSync(path, 'utf8')), 'the child is back', 5000)
    await node.locator('.ftLinked').hover()
    await button.click()
    await gone(path, pattern)
  }
  await l('.ftGraph [data-move="task"]').waitFor()
  assert.deepEqual(errors, [])
})

test('filter and revisit a large handoff library', { timeout: 45000 }, async (t) => {
  const { w, id, session, key, p, l, b, errors } = await project(t)
  const { handoffs } = await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })
  assert(path.resolve(handoffs).startsWith(path.resolve(w.base) + path.sep))
  fs.mkdirSync(handoffs, { recursive: true })
  w.put(
    'atlas-demo/.tasks/t-001.md',
    '---\ntype: task\ntitle: Team feature\n---\n\nReview the team roster.\n',
  )
  const task = path.join(w.base, 'atlas-demo', '.tasks', 't-001.md').replaceAll('\\', '/')
  const titles = [
    'Review workspace permissions',
    'Improve project search',
    'Remember team members',
    'Keyboard navigation',
  ]
  for (let i = 0; i < 240; i++) {
    const client = ['claude', 'codex', 'opencode'][i % 3]
    const name = client + '-work-' + i + '.md'
    const saved = new Date(Date.now() - (i + 1) * 3600000).toISOString()
    const text = [
      '---',
      'type: handoff',
      'client: ' + client,
      'session: work-' + i,
      'source: run-' + i,
      'session_name: ' + titles[i % 4] + ' ' + i,
      'started: 10',
      'sequence: 0',
      'saved: ' + saved,
      'tasks: ' + JSON.stringify(i % 4 === 0 ? [task] : []),
      '---',
      '',
      'Continue reviewing open changes. Run the checks before handing off to the next session.',
      i === 178 ? 'Background details. '.repeat(100) + 'Restore the [pinned] results.' : '',
    ].join('\n')
    fs.writeFileSync(path.join(handoffs, name), text)
  }
  fs.appendFileSync(
    session,
    JSON.stringify({
      sessionId: key,
      cwd: w.dir('atlas-demo'),
      timestamp: new Date().toISOString(),
      type: 'user',
      isCompactSummary: true,
      message: { role: 'user', content: 'Track changes to project search.' },
    }) + '\n',
  )
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await l('#agentTab-agentTerminals').click()
  await b('Handoffs', '.tmList').click()
  const count = (n) =>
    l('dialog .ftLibraryFoot')
      .getByText(n + ' handoff' + (n === 1 ? '' : 's'), { exact: true })
      .waitFor()
  await count(241)
  const list = l('dialog .ftLibraryList')
  const rows = list.locator('.ftNote')
  await rows.first().waitFor()
  assert((await rows.count()) < 30)
  await b('Automatic', 'dialog').click()
  await count(1)
  assert.match(await rows.first().innerText(), /Track changes/)
  await b('Saved', 'dialog').click()
  await count(240)
  await l('dialog select[aria-label="Client"]').selectOption('codex')
  await count(80)
  await l('dialog select[aria-label="Linked tasks"]').selectOption('linked')
  await count(20)
  await l('dialog select[aria-label="Handoff date"]').selectOption('1')
  await count(2)
  await b('Clear filters', 'dialog').click()
  await count(241)
  const search = l('dialog input[type="search"]')
  await search.fill('[pinned]')
  await count(1)
  assert.equal(await list.locator('mark').innerText(), '[pinned]')
  await search.fill('missing-phrase')
  await l('dialog').getByText('No matching handoffs.').waitFor()
  await b('Clear filters', 'dialog').click()
  await l('dialog select[aria-label="Sort handoffs"]').selectOption('old')
  await count(241)
  await list.getByText('Keyboard navigation 239').waitFor()
  await list.evaluate((el) => {
    el.scrollTop = 9000
  })
  const middle = list.locator('[data-index="76"] .ftExcerpt')
  await middle.scrollIntoViewIfNeeded()
  await middle.click()
  await b('All handoffs', 'dialog').click()
  assert.equal(await l('dialog select[aria-label="Sort handoffs"]').inputValue(), 'old')
  await middle.waitFor()
  assert((await list.evaluate((el) => el.scrollTop)) > 6000)
  assert.deepEqual(errors, [])
})
test('review a compact and edit its summary in place', { timeout: 40000 }, async (t) => {
  const { w, id, session, key, p, l, b, errors } = await project(t)
  const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
  const body = [
    'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.',
    '<system-reminder>\n<tools-used-before-summary>Read, Bash</tools-used-before-summary>\n</system-reminder>\nSummary:',
    '## 1. Primary Request and Intent',
    '**Latest request**\n> Keep the selected search result when I reopen the project.',
    'Remember the last selection in `search.ts` and restore it when the results are ready.',
    '## 2. Current work',
    '- Restore selection by **file path**.\n- Keep keyboard focus in the results.',
    '| Check | Status |\n| --- | --- |\n| Keyboard | Passed |\n| Reload | Pending |',
    '```ts\nconst selected = findByPath(results, path)\n```',
    '![external image](https://example.invalid/pixel) <img src="https://example.invalid/pixel">',
    '## 3. Next steps',
    'Run the reload test with a missing file.',
  ].join('\n\n')
  fs.appendFileSync(
    session,
    JSON.stringify({
      sessionId: key,
      cwd: w.dir('atlas-demo'),
      timestamp: new Date().toISOString(),
      type: 'user',
      isCompactSummary: true,
      message: { role: 'user', content: body },
    }) + '\n',
  )
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await b('New task').click()
  await l('dialog [aria-label="Task title"]').fill('Keep selection')
  await b('Create task').click()
  await b('Link run').click()
  await b('Link run', 'dialog').click()
  await b('Close', 'dialog').click()
  const card = l('.ftPanel .ftNote')
  await card.locator('.ftExcerpt').click()
  assert.doesNotMatch(await card.innerText(), /system-reminder|previous conversation/)
  const dialog = await l('dialog.ftReview').elementHandle()
  const preview = l('dialog .ftProse')
  assert.equal(await b('Preview', 'dialog').getAttribute('aria-pressed'), 'true')
  assert.doesNotMatch(await preview.innerText(), /system-reminder|previous conversation|^##/)
  assert.equal(await preview.locator('h2').count(), 3)
  assert.equal(
    await preview.locator('blockquote').innerText(),
    'Keep the selected search result when I reopen the project.',
  )
  assert.equal(await preview.locator('table tbody tr').count(), 2)
  assert.equal(await preview.locator('img').count(), 0)
  await l('dialog select').selectOption({ label: '3. Next steps' })
  assert.equal(await l('dialog h2:focus').innerText(), '3. Next steps')
  const position = () => l('dialog .ftReadArea').evaluate((el) => el.scrollTop)
  const at = await position()
  assert(at > 0)
  await b('Summary', 'dialog').click()
  assert.equal(await l('dialog .ftRaw').textContent(), body)
  await b('Preview', 'dialog').click()
  assert.equal(await position(), at)
  await b('Markdown', 'dialog').click()
  assert.match(await l('dialog .ftRaw').innerText(), /^---\s+type: handoff/)
  await b('Copy Markdown', 'dialog').waitFor()
  await b('Edit', 'dialog').click()
  const field = l('dialog [aria-label="Handoff summary"]')
  assert.equal(await field.inputValue(), body)
  await field.fill('Discard this.')
  await b('Cancel', 'dialog').click()
  assert.equal(await b('Markdown', 'dialog').getAttribute('aria-pressed'), 'true')
  assert.equal((await files()).length, 0)
  await b('Preview', 'dialog').click()
  await b('Edit', 'dialog').click()
  const revised = '## Next steps\n\nRun the keyboard test with **two projects**.'
  await field.fill(revised)
  await b('Preview', 'dialog').click()
  assert.equal(await preview.locator('strong').innerText(), 'two projects')
  await b('Summary', 'dialog').click()
  assert.equal(await field.inputValue(), revised)
  assert.equal((await files()).length, 0)
  await b('Save', 'dialog').click()
  await preview.waitFor()
  assert(
    await dialog.evaluate((el) => el.isConnected && document.querySelector('dialog.ftReview') === el),
  )
  await until(async () => (await files())[0]?.text.includes(revised), 'inline edit of task handoff')
  const [copy] = await files()
  assert.equal(copy.name, 'claude-' + key + '.md')
  assert.match(copy.text, /t-001\.md/)
  await b('Close', 'dialog').click()
  await card.locator('.ftNoteFile').click()
  assert.equal((await l('dialog .ftRaw').textContent()).trim(), copy.text.trim())
  await b('Edit', 'dialog').click()
  await field.fill('Updated text')
  await field.press('Control+s')
  await until(async () => (await files())[0]?.text.includes('Updated text'), 'update handoff')
  assert.equal((await files()).length, 1)
  assert.match((await files())[0].text, /t-001\.md/)
  await b('Edit', 'dialog').click()
  await field.fill('My local draft')
  fs.appendFileSync(
    session,
    JSON.stringify({
      sessionId: key,
      cwd: w.dir('atlas-demo'),
      timestamp: new Date().toISOString(),
      type: 'user',
      isCompactSummary: true,
      message: { role: 'user', content: 'Newer summary' },
    }) + '\n',
  )
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await l('dialog [role="alert"]')
    .filter({ hasText: /newer summary/i })
    .waitFor()
  assert.equal(await field.inputValue(), 'My local draft')
  assert(await b('Save', 'dialog').isDisabled())
  await b('Cancel', 'dialog').click()
  assert.equal(await preview.innerText(), 'Newer summary')
  assert.deepEqual(errors, [])
})

function taskFolderPicker(page) {
  const button = page.getByRole('button', { name: /^Task folder: / })
  const menu = page.getByRole('menu', { name: 'Task folder' })
  async function choose(name) {
    await button.click()
    await menu.getByText(name, { exact: true }).click()
  }
  return { button, menu, choose }
}

test('new tasks follow the Git checkbox until a folder is explicitly chosen', async (t) => {
  const { p, l, b, errors } = await project(t)
  await p.reload()
  await l('.projectAdd').click()
  await b('Start a new one').click()
  const git = p.getByRole('checkbox', { name: 'Start a Git repository' })
  const { button, menu, choose } = taskFolderPicker(p)
  await l('.ftChoice input').check()
  assert.equal(await button.innerText(), 'Excluded from source control')
  await l('.ftDest small').filter({ hasText: /Agents can edit.*Git leaves this folder out/ }).waitFor()
  await button.click()
  const options = menu.getByRole('menuitemradio')
  assert.deepEqual(await options.locator('.pickName > span').allTextContents(), [
    'In this project',
    'Excluded from source control',
    'Fledgent’s private folder',
    'Choose another folder…',
  ])
  const hints = await options.locator('small').allTextContents()
  assert.equal(hints.length, 4)
  assert(hints.every((hint) => hint.trim()))
  assert.equal(await options.nth(1).getAttribute('aria-checked'), 'true')
  assert(await options.last().isDisabled())
  assert.match(await options.last().innerText(), /desktop app/)
  await p.keyboard.press('Escape')
  await git.uncheck()
  assert.equal(await button.innerText(), 'In this project')
  assert.match(await l('.ftDest small').innerText(), /share .* with your code/)
  await button.click()
  assert(await options.nth(1).isDisabled())
  assert.match(await options.nth(1).innerText(), /Start a Git repository/)
  await p.keyboard.press('Escape')
  await choose('Fledgent’s private folder')
  assert.match(await l('.ftDest small').innerText(), /outside the project/)
  await git.check()
  assert.equal(await button.innerText(), 'Fledgent’s private folder')
  assert.deepEqual(errors, [])
})

test('opening a folder checks exclusion only after a project is chosen', async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const root = w.dir('second-project')
  execFileSync('git', ['init', '--quiet'], { cwd: root, env: w.env, windowsHide: true })
  const rules = path.join(root, '.git/info/exclude')
  const before = fs.existsSync(rules) ? fs.readFileSync(rules, 'utf8') : undefined
  await p.reload()
  await l('.projectAdd').click()
  await l('.ftChoice input').check()
  const { button, menu } = taskFolderPicker(p)
  const excluded = menu.getByRole('menuitemradio', { name: /Excluded from source control/ })
  await button.click()
  assert(await excluded.isDisabled())
  assert.match(await excluded.innerText(), /Choose a project folder/)
  await p.keyboard.press('Escape')
  const field = l('.obCalled > input')
  await field.fill(root)
  await field.press('Enter')
  await b('Skip', '.obMain').click()
  await l('.ob .obNext').click()
  await l('.ob[data-step=alone] .ftChoice .pick').waitFor()
  await button.click()
  await excluded.getByText(/Git leaves this folder out/).waitFor()
  await excluded.click()
  assert.equal(await button.innerText(), 'Excluded from source control')
  assert.equal(fs.existsSync(rules) ? fs.readFileSync(rules, 'utf8') : undefined, before)
  assert.deepEqual(errors, [])
})

test('the task folder picker says why SVN cannot leave it out', async (t) => {
  const { p, l, errors } = await project(t, {
    prepare(w) {
      w.dir('atlas-demo/.svn')
    },
  })
  await checkTasksItem(p, false)
  await l('#agentTab-tasks').click()
  const { button, menu } = taskFolderPicker(p)
  await button.click()
  const excluded = menu.getByRole('menuitemradio', { name: /Excluded from source control/ })
  await excluded.getByText(/isn’t on this computer|can’t confirm a rule/).waitFor()
  assert(await excluded.isDisabled())
  assert(await menu.getByRole('menuitemradio', { name: /^Fledgent’s private folder/ }).isEnabled())
  await p.keyboard.press('Escape')
  assert.equal(await button.innerText(), 'In this project')
  assert.deepEqual(errors, [])
})

test('a new Git project offers ignored tasks and keeps the same files when sharing', async (t) => {
  const { w, p, l, b, errors } = await project(t, {
    prepare(w) {
      execFileSync('git', ['init', '--quiet'], { cwd: w.dir('atlas-demo'), env: w.env, windowsHide: true })
    },
  })
  await checkTasksItem(p, false)
  await l('#agentTab-tasks').click()
  const { button, menu, choose } = taskFolderPicker(p)
  await until(
    async () => (await button.innerText()) === 'Excluded from source control',
    'default task folder',
  )
  await l('.ftDest small').filter({ hasText: 'Git leaves this folder out' }).waitFor()
  await button.click()
  await menu.waitFor()
  await p.keyboard.press('ArrowUp')
  await p.keyboard.press('Enter')
  assert.equal(await button.innerText(), 'In this project')
  await choose('Excluded from source control')
  await b('Turn on Tasks', 'dialog').click()
  await b('New task').click()
  await l('dialog [aria-label="Task title"]').fill('An ignored task')
  await b('Create task').click()
  const name = '.tasks/t-001.md'
  const file = path.join(w.base, 'atlas-demo', name)
  await until(() => fs.existsSync(file), 'first ignored file', 5000)
  await b('New run', '.ftPanel > footer').click()
  assert((await l('.startDialog textarea').inputValue()).includes('Task file: ' + name))
  await p.keyboard.press('Escape')
  await b('Project settings').click()
  await choose('In this project')
  await l('.ftSetting[aria-busy=false]').waitFor()
  assert.equal(await button.innerText(), 'In this project')
  assert.match(await l('.ftSetting .ftDest small').innerText(), /share .* with your code/)
  execFileSync('git', ['add', '--', name], { cwd: w.dir('atlas-demo'), env: w.env, windowsHide: true })
  await choose('Excluded from source control')
  await l('.ftSetting [role=alert]').filter({ hasText: 'Git already follows' }).waitFor()
  assert.equal(await button.innerText(), 'In this project')
  await openTasks(p)
  await l('.ftCardBody').filter({ hasText: 'An ignored task' }).waitFor()
  assert.deepEqual(errors, [])
})

test(
  'a task takes the latest session handoff into one terminal shared by Manage and Sessions',
  { timeout: 55000 },
  async (t) => {
    const { w, id, session, key, p, l, b, errors } = await project(t)
    await checkTasksItem(p, false)
    assert.equal(await l('.agentHead [aria-label="Handoffs"]').count(), 0)
    await l('#agentTab-agentTerminals').click()
    await b('Handoffs', '.tmList').click()
    await b('Generate from a run', 'dialog').waitFor()
    await p.keyboard.press('Escape')
    const settings = b('Project settings')
    const toggle = p.getByRole('switch', { name: 'Tasks', exact: true })
    const { button, choose } = taskFolderPicker(p)
    const mode = async () =>
      (await w.ask({ op: 'filesWorkspace', area: 'settings', id })).location.mode
    await l('#agentTab-tasks').click()
    assert.equal(await button.innerText(), 'In this project')
    await choose('Fledgent’s private folder')
    await b('Cancel', 'dialog').click()
    await l('dialog').waitFor({ state: 'detached' })
    await checkTasksItem(p, false)
    assert.equal(await l('#agentTab-tasks').getAttribute('aria-selected'), 'false')
    assert.equal(await mode(), 'off')
    // It starts with the saved folder again, not with the one that was cancelled.
    await l('#agentTab-tasks').press('Enter')
    assert.equal(await button.innerText(), 'In this project')
    await b('Turn on Tasks', 'dialog').click()
    await l('#agentTab-tasks[aria-selected=true]').waitFor()
    await checkTasksItem(p, true)
    await b('New task').waitFor()
    assert.equal(await l('dialog').count(), 0)
    assert.equal(await mode(), 'project')
    await settings.click()
    assert.equal(await button.innerText(), 'In this project')
    await choose('Fledgent’s private folder')
    await toggle.click()
    await l('.ftSetting[aria-busy=false]').waitFor()
    await checkTasksItem(p, false)
    assert.equal(await button.count(), 0)
    await p.reload()
    await l('.projectOpen').first().click()
    await settings.click()
    await toggle.click()
    await checkTasksItem(p, true)
    assert.equal(await button.innerText(), 'Fledgent’s private folder')
    await choose('In this project')
    await l('.ftSetting[aria-busy=false]').waitFor()
    await openTasks(p)
    await l('.ftLocation').click()
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    assert.equal(await button.innerText(), 'In this project')
    await openTasks(p)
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
    await b('Hand off', '.ftPanel').click()
    await b('Generate from a run', 'dialog').click()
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
    await openTasks(p)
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

    await b('Hand off', '.ftNote').click()
    await l('.startDialog textarea').waitFor()
    assert((await l('.startDialog textarea').inputValue()).includes(content))
    await chooseRunClient(l, 'Codex')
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

    await openTasks(p)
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
    const { w, p, l, b, errors } = await project(t, { rich: true })
    const press = (key) => p.keyboard.press(key)
    const type = (text) => p.keyboard.type(text)
    const d = l('[aria-label="Task description"]')
    await b('Project settings').click()
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await openTasks(p)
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
    await openTasks(p)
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
    await openTasks(p)
    await press('Control+k')
    await l('.foundBar input').fill('src/Team Notes')
    await l('.found [role=option]')
      .filter({ hasText: 'Team Notes' })
      .filter({ hasText: 'src' })
      .first()
      .click()
    await l('.fileTree [title="src/Team Notes"][aria-expanded=true]').waitFor()
    await openTasks(p)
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

test('Markdown in a description is shown, typed, styled and saved as Markdown', { timeout: 60000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const body = '- It should be hand off\n- Also map feature must support view all\\\n  ## hello\n'
  const table = '| Page | State |\n| --- | --- |\n| Map | open |'
  const file = w.put('atlas-demo/.tasks/t-001.md', '---\ntype: task\ntitle: Fix the page\n---\n\n' + body)
  const saved = () => fs.readFileSync(file, 'utf8').split('---\n').slice(2).join('---\n').trim()
  const written = (text) => until(() => saved() === text, 'saved ' + JSON.stringify(text), 5000).catch((e) => {
    assert.equal(saved(), text)
    throw e
  })
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('[data-card="t-001.md"] .ftCardBody').click()
  const d = l('.ftPanel [aria-label="Task description"]')
  const bar = p.getByRole('toolbar', { name: 'Text styles' })
  const style = (name) => bar.getByRole('button', { name, exact: true })
  const press = (key) => p.keyboard.press(key)
  assert.equal(await d.locator('li h2').innerText(), 'hello')
  assert.doesNotMatch(await d.innerText(), /##|\\/)

  // The styles come with the end of a selection and leave with it.
  assert.equal(await bar.count(), 0)
  const first = d.locator('li').first().locator('p')
  const box = await first.boundingBox()
  await p.mouse.move(box.x + 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + 80, box.y + box.height / 2, { steps: 5 })
  assert.equal(await bar.count(), 0)
  await p.mouse.up()
  await bar.waitFor()
  const place = await bar.boundingBox()
  assert(place.y + place.height <= box.y, 'the styles are above the text')
  await d.locator('h2').click()
  await bar.waitFor({ state: 'detached' })

  await d.locator('h2').dblclick()
  await style('Bold').click()
  assert.equal(await style('Bold').getAttribute('aria-pressed'), 'true')
  assert.equal(await style('Heading 2').getAttribute('aria-pressed'), 'true')
  await style('Bold').click()
  await style('Heading 3').click()
  await written('- It should be hand off\n- Also map feature must support view all\n  ### hello')
  // Escape closes the styles and keeps what was written.
  await press('Escape')
  await bar.waitFor({ state: 'detached' })
  assert.equal(await d.locator('h3').innerText(), 'hello')
  assert(await l('.ftPanel').isVisible())

  // With the keyboard alone.
  await d.locator('h3').click()
  await press('End')
  await press('Shift+Home')
  await bar.waitFor()
  await press('Alt+F10')
  await press('ArrowRight')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Italic')
  await press('Enter')
  await press('Escape')
  await bar.waitFor({ state: 'detached' })
  await until(() => saved().endsWith('### *hello*'), 'italic', 5000)
  assert(await d.evaluate((el) => document.activeElement === el))

  // Text from a code editor has colors but no format. It is Markdown.
  const put = (text, html) =>
    d.evaluate(
      (el, [text, html]) => {
        const data = new DataTransfer()
        data.setData('text/plain', text)
        if (html) data.setData('text/html', html)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      },
      [text, html],
    )
  await press('Control+a')
  await bar.waitFor()
  const text = '## Plan\n\n- [ ] **Map**\n- [x] Store\n\n' + table
  await put(text, '<div style="color:#ccc"><div><span>' + text.replaceAll('\n', '</span></div><div><span>') + '</span></div></div>')
  await written(text)
  const boxes = d.getByRole('checkbox')
  assert.deepEqual(await boxes.evaluateAll((all) => all.map((x) => x.checked)), [false, true])
  await boxes.first().click()
  await written(text.replace('[ ]', '[x]'))
  assert.equal(await d.locator('th').count(), 2)

  // Cells of a table have only styles for text.
  await d.locator('td').last().dblclick()
  await bar.waitFor()
  assert.equal(await style('Heading 1').count(), 0)
  await style('Strikethrough').click()
  await d.locator('td').last().click()
  await press('End')
  await press('Tab')
  await p.keyboard.type('Store')
  await until(() => saved().endsWith('| Map | ~~open~~ |\n| Store |  |'), 'a new row', 5000)

  // A new task has the same editor.
  await b('Close details').click()
  await b('New task').click()
  await l('.ftCreate [aria-label="Task title"]').fill('Second')
  const text2 = l('.ftCreate [aria-label="Task description"]')
  await text2.click()
  await p.keyboard.type('one')
  await press('Shift+Enter')
  await p.keyboard.type('two words')
  await press('Shift+Home')
  await style('Numbered list').click()
  await style('Link').click()
  await l('.ftLinkEntry input').fill('https://example.org')
  await press('Enter')
  await b('Create task').click()
  const second = path.join(w.base, 'atlas-demo/.tasks/t-002.md')
  await until(() => fs.existsSync(second), 'the second task', 5000)
  assert.match(fs.readFileSync(second, 'utf8'), /\none\n\n1\. \[two words\]\(https:\/\/example\.org\)\n/)
  assert.deepEqual(errors, [])
})

test('images are pasted into a task, and a step can mention a file', { timeout: 60000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t, { rich: true })
  const shot = fs.readFileSync('docs/assets/tasks-board.png')
  const folder = path.join(w.base, 'atlas-demo/.tasks')
  // A file that is being written has a name of its own for a moment.
  const images = () =>
    fs.existsSync(folder + '/images') ? fs.readdirSync(folder + '/images').filter((name) => name[0] !== '.') : []
  const read = (name) => fs.readFileSync(path.join(folder, name), 'utf8')
  const paste = (to, files) =>
    to.evaluate(
      async (el, files) => {
        const data = new DataTransfer()
        for (const { name, type, bytes } of files)
          data.items.add(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], name, { type }))
        el.focus()
        // The browser tells the editor a moment later where the caret is.
        await new Promise((next) => requestAnimationFrame(() => setTimeout(next)))
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      },
      files.map(([name, type = 'image/png']) => ({ name, type, bytes: shot.toString('base64') })),
    )
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)

  // A new task keeps its images only when it is created, and only those that are still in it.
  await b('New task').click()
  await l('dialog [aria-label="Task title"]').fill('Fix the board')
  const draft = l('dialog [aria-label="Task description"]')
  await draft.click()
  await p.keyboard.type('It looks wrong')
  await paste(draft, [['image.png'], ['two.png']])
  const shown = draft.locator('.ftImage img')
  await shown.nth(1).waitFor()
  assert(await shown.first().evaluate((img) => img.naturalWidth > 100))
  await p.keyboard.type('after both')
  await draft.locator('.ftImage').nth(1).hover()
  await draft.getByRole('button', { name: 'Remove image' }).nth(1).click()
  await shown.nth(1).waitFor({ state: 'detached' })
  // A click shows it in full size. The dialog comes back with everything in it.
  await draft.getByRole('button', { name: 'Open image · Image' }).click()
  const whole = l('.ftImageView img')
  await whole.waitFor()
  assert((await whole.boundingBox()).width > (await shown.boundingBox()).width)
  await p.keyboard.press('Escape')
  await whole.waitFor({ state: 'detached' })
  await b('Add step', 'dialog').click()
  await p.keyboard.type('Compare with @team.ts')
  await l('.ftSuggestions [role=option]').filter({ hasText: 'src/team.ts' }).waitFor()
  await p.keyboard.press('Enter')
  await p.keyboard.type('first')
  await p.keyboard.press('Enter')
  await p.keyboard.type('Ship it')
  assert.deepEqual(images(), [])
  await b('Create task').click()
  await until(() => fs.existsSync(folder + '/t-045.md'), 'the task', 5000)
  const [image, ...more] = images()
  assert.deepEqual(more, [])
  assert.match(image, /^t-045-[0-9a-f]{8}\.png$/)
  assert(fs.readFileSync(path.join(folder, 'images', image)).equals(shot))
  assert(read('t-045.md').includes(`\nIt looks wrong\n![Image](images/${image})\n`), read('t-045.md'))
  assert(read('t-045.md').includes('\nafter both\n'))
  assert(
    read('t-045.md').includes('- [ ] Compare with [@team.ts](fledgent:file/src/team.ts) first\n- [ ] Ship it'),
  )

  // It is read from the folder again, and a run gets its path.
  await p.reload()
  await l('.projectOpen').first().click()
  await openTasks(p)
  await l('.ftCardBody').filter({ hasText: 'Fix the board' }).click()
  const d = l('.ftPanel [aria-label="Task description"]')
  await d.locator('.ftImage img').waitFor()
  assert.equal(await l('.ftStep .ftMention').innerText(), '@team.ts')
  await b('New run', '.ftPanel > footer').click()
  const prompt = await l('.startDialog textarea').inputValue()
  assert(prompt.includes(`![Image](.tasks/images/${image})`), prompt)
  assert.equal(await l('.startDialog .tmAttach li').count(), 0)
  await p.keyboard.press('Escape')

  // An existing task keeps an image at once. What is no image is refused, and nothing is added.
  await d.focus()
  await p.keyboard.press('Control+End')
  await paste(d, [['notes.pdf', 'application/pdf']])
  await l('.ftPanel .ftWriting').getByRole('status').filter({ hasText: 'PNG, JPEG' }).waitFor()
  assert.equal(images().length, 1)
  await paste(d, [['Login page.png']])
  await until(() => images().length === 2, 'the second image', 5000)
  await until(() => /!\[Login page\]\(images\/t-045-/.test(read('t-045.md')), 'its link', 5000)
  // Backspace takes it out like a letter, and undo brings it back.
  await p.keyboard.press('Backspace')
  await p.keyboard.press('Backspace')
  // Its file goes with it and comes back with it.
  const [login] = images().filter((name) => name !== image)
  await until(() => !read('t-045.md').includes('Login page'), 'without it', 5000)
  await until(() => images().join() === image, 'without its file', 5000)
  await p.keyboard.press('Control+z')
  await until(() => read('t-045.md').includes('Login page'), 'with it again', 5000)
  assert(fs.readFileSync(path.join(folder, 'images', login)).equals(shot))
  await d.locator('.ftImage img').nth(1).waitFor()

  // A step takes one too, and gets its old text back when it is left empty.
  const step = l('.ftPanel [aria-label="Checklist step 2"]')
  await step.focus()
  await p.keyboard.press('End')
  await paste(step, [['image.png']])
  await step.locator('.ftImage img').waitFor()
  await until(() => /- \[ \] Ship it !\[Image\]\(images\/t-045-\w{8}\.png\)/.test(read('t-045.md')), 'step', 5000)
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Backspace')
  await until(async () => !(await step.innerText()).trim(), 'an empty step', 5000)
  await d.focus()
  await until(() => read('t-045.md').endsWith('- [ ] Ship it\n'), 'the old step', 5000)
  await until(() => images().length === 2, 'without the image that was pasted there', 5000)

  // The file stays while another task shows it, also one that somebody else has just written.
  w.put('atlas-demo/.tasks/t-046.md', '---\ntype: task\ntitle: Other\n---\n\n![Login page](images/' + login + ')\n')
  const takeOut = (within) => within.locator('.ftImage').last().getByRole('button', { name: 'Remove image' }).click()
  await takeOut(d)
  await until(() => !read('t-045.md').includes(login), 'only in the other task', 5000)
  // An unfinished step shows the paste without leaving a file behind on Escape.
  const entry = l('.ftPanel [aria-label="New step"]')
  const before = images().sort()
  await b('Add step', '.ftPanel').click()
  await paste(entry, [['cancel.png']])
  await entry.locator('.ftImage img').waitFor()
  assert.deepEqual(images().sort(), before)
  await entry.press('Escape')
  await entry.waitFor({ state: 'detached' })
  assert.deepEqual(images().sort(), before)

  // A step takes its image along.
  await b('Add step', '.ftPanel').click()
  await p.keyboard.type('Look at ')
  await paste(entry, [['image.png']])
  await p.keyboard.press('Enter')
  await until(() => images().length === 3 && read('t-045.md').includes('Look at '), 'the new step', 5000)
  const extra = images().find((name) => name !== image && name !== login)
  assert(extra && read('t-045.md').includes(extra))
  const last = l('.ftPanel .ftStep').filter({ hasText: 'Look at' })
  await last.hover()
  await last.getByRole('button', { name: 'Remove step' }).click()
  await until(() => images().length === 2, 'without the image of the step', 5000)
  assert(!images().includes(extra) && images().includes(login))
  await b('Undo last edit', '.ftPanel').click()
  await until(() => images().includes(extra) && read('t-045.md').includes(extra), 'the step again', 5000)

  // Clients may have limited access outside the project. Include the file path and attach images.
  fs.cpSync(folder, w.dir('elsewhere'), { recursive: true })
  const agent = (await w.ask({ op: 'list' })).agents[0].id
  await w.ask({ op: 'filesTaskSettings', id: agent, mode: 'custom', folder: w.dir('elsewhere') })
  await p.reload()
  await l('.projectOpen').first().click()
  await openTasks(p)
  await l('.ftCardBody').filter({ hasText: 'Fix the board' }).click()
  await b('New run', '.ftPanel > footer').click()
  await l('.startDialog .tmAttach li img').nth(1).waitFor()
  assert.equal(await l('.startDialog .tmAttach li').count(), 2)
  const external = w.dir('elsewhere').replaceAll('\\', '/') + '/t-045.md'
  assert((await l('.startDialog textarea').inputValue()).includes('Task file: ' + external))
  assert.deepEqual(errors, [])
})

test(
  'Main returns to the project default after an assigned task suggests another client',
  { timeout: 45000 },
  async (t) => {
    const { w, id, p, l, b, errors } = await project(t, { twoClients: true })
    w.put(
      'atlas-demo/.tasks/t-001.md',
      [
        '---',
        'type: task',
        'title: Review the roster',
        'x-fledgent-assignees:',
        '  - Rivet',
        '  - claude',
        '---',
        '',
      ].join('\n'),
    )
    await l('#agentTab-team').click()
    await l('.first .set').first().click()
    await l('.person').first().waitFor()
    await b('Project settings').click()
    const starts = (name) => p.getByRole('radiogroup', { name: 'Default client' }).getByRole('radio', { name })
    assert.equal(await starts('Claude Code').isChecked(), true)
    await starts('Codex').click()
    await l('.runPick:has-text("Codex") :checked').waitFor()
    const saved = (await w.ask({ op: 'list' })).agents.find((a) => a.id === id)
    assert.equal(saved.client, 'codex')
    assert.equal(saved.settings.runDefaults?.codex, undefined)
    await p.reload()
    await l('.projectOpen').first().click()
    await l('.runButton').first().click()
    const selected = l('.startClients [aria-pressed=true]')
    assert.equal(await selected.innerText(), 'Codex')
    await b('Cancel', '.startDialog').click()
    await b('Project settings').click()
    assert.equal(await starts('Codex').isChecked(), true)
    await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
    await openTasks(p)
    await b('Run', '.ftCardFoot').click()
    await b('Agent: Rivet', '.startDialog').waitFor()
    assert.equal(await selected.innerText(), 'Claude Code')
    await b('Agent: Rivet', '.startDialog').click()
    await p.getByRole('grid', { name: 'Agent' }).getByRole('button', { name: /^Main/ }).click()
    assert.equal(await selected.innerText(), 'Codex')
    await l('.startDialog button.primary').click()
    await until(
      () => fs.existsSync(path.join(w.base, 'atlas-demo', 'received.json')),
      'Codex started',
      15000,
    )
    assert.deepEqual(errors, [])
  },
)

test('task runs honor local model choices and override this project only once', { timeout: 45000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t, {
    prepare(w) {
      w.put('codex/models_cache.json', JSON.stringify({
        models: ['one', 'two'].map((slug) => ({
          slug, visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }],
        })),
      }))
    },
  })
  w.put('atlas-demo/.tasks/t-001.md', '---\ntype: task\ntitle: Review the roster\n---\n')
  await b('Project settings').click()
  const fields = (area) => l(area + ' .runFields select')
  const defaults = fields('.runDefaults .runRow:has-text("Codex")')
  await defaults.first().selectOption('one')
  await defaults.last().selectOption('high')
  // Each choice saves itself, and the second one waits for the first.
  await until(
    async () => {
      const { settings } = (await w.ask({ op: 'list' })).agents[0]
      return settings.runDefaults?.codex?.model === 'one' && settings.runDefaults.codex.effort === 'high'
    },
    'both choices are saved',
    15000,
  )
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await b('Run', '.ftCardFoot').click()
  const run = fields('.startDialog')
  assert.equal(await run.count(), 0)
  await b('Model and effort', '.startDialog').click()
  assert.equal(await run.first().inputValue(), 'one')
  assert.equal(await run.last().inputValue(), 'high')
  await run.first().selectOption('two')
  assert.deepEqual(await run.last().locator('option').evaluateAll((list) => list.map((o) => o.value)), [
    '', 'low', 'high',
  ])
  await run.last().selectOption('low')
  await l('.startDialog button.primary').click()
  const received = path.join(w.base, 'atlas-demo', 'received.json')
  await until(() => fs.existsSync(received), 'task reached the client', 15000)
  const args = JSON.parse(fs.readFileSync(received, 'utf8'))
  assert.equal(args[args.indexOf('--model') + 1], 'two')
  assert(args.includes('model_reasoning_effort="low"'))
  await b('New run', '.ftManager').click()
  assert.equal(await run.count(), 0)
  await b('Model and effort', '.startDialog').click()
  assert.equal(await run.first().inputValue(), 'one')
  assert.equal(await run.last().inputValue(), 'high')
  assert.deepEqual(errors, [])
})

test('task cards keep co-owners when a different member starts a run', { timeout: 45000 }, async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const file = w.put('atlas-demo/.tasks/t-001.md', '---\ntype: task\ntitle: Review the roster\n---\n')
  const read = () => fs.readFileSync(file, 'utf8')
  await l('#agentTab-team').click()
  await l('.first .set').first().click()
  await l('.person').first().waitFor()
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  const assignees = l('.ftCardFoot .ftAssigned')
  const option = (name) => p.getByRole('menuitemcheckbox', { name })
  await assignees.click()
  await option('You').click()
  await option(/^Rivet/).click()
  assert(await option('You').isChecked())
  assert(await option(/^Rivet/).isChecked())
  await p.keyboard.press('Escape')
  assert.equal(await assignees.getAttribute('title'), 'You, Rivet')
  await b('Run', '.ftCardFoot').click()
  await b('Agent: Rivet', '.startDialog').click()
  await p.getByRole('grid', { name: 'Agent' }).getByRole('button', { name: /^Lens/ }).click()
  await chooseRunClient(l, 'Codex')
  await l('.startDialog button.primary').click()
  await until(() => read().includes('codex/'), 'member run', 15000)
  assert.match(read(), /x-fledgent-status: in-progress/)
  assert.match(read(), /x-fledgent-assignees:\s+- You\s+- Rivet\s+- Lens/)
  assert.equal(await b('Assignees', '.ftManager').getAttribute('title'), 'You, Rivet, Lens')

  // A second run for an existing owner must not add that owner twice.
  await b('New run', '.ftManager').click()
  await b('Agent: Rivet', '.startDialog').waitFor()
  await chooseRunClient(l, 'Codex')
  await l('.startDialog button.primary').click()
  await until(() => read().split('codex/').length === 3, 'second run', 15000)
  await p.reload()
  await l('.projectOpen').first().click()
  await openTasks(p)
  await b('List', '.ftTabs').click()
  assert.equal(await assignees.getAttribute('title'), 'You, Rivet, Lens')
  assert(await assignees.locator('.cut').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await assignees.click()
  await option(/^Rivet/).click()
  assert.equal(await assignees.getAttribute('title'), 'You, Lens')
  await option('Unassigned').click()
  await p.keyboard.press('Escape')
  await until(() => !/x-fledgent-(owner|assignees)/.test(read()), 'cleared owners', 5000)
  assert.equal(await assignees.getAttribute('title'), 'Unassigned')
  assert.match(read(), /codex\//)
  assert.deepEqual(errors, [])
})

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
    await openTasks(p)
    await first.waitFor()
  }
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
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

test('status headers stay visible as tasks scroll in Board and List', async (t) => {
  const { w, p, l, b, errors } = await project(t)
  for (let i = 1; i <= 24; i++) {
    w.put(
      'atlas-demo/.tasks/t-' + String(i).padStart(3, '0') + '.md',
      '---\ntype: task\ntitle: Card ' + i + '\nx-fledgent-status: in-progress\n---\n',
    )
  }
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  const canvas = l('.ftCanvas')
  const lane = l('.ftLane[data-column="in-progress"]')
  const header = lane.locator('header')
  await lane.locator('[data-card]').last().waitFor()
  const scroll = async () => {
    await canvas.evaluate((el) => (el.scrollTop = 310))
    const top = (await canvas.boundingBox()).y
    assert(Math.abs((await header.boundingBox()).y - top) <= 1)
    assert(
      await header
        .locator('button')
        .last()
        .evaluate((btn) => {
          const r = btn.getBoundingClientRect()
          return btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
    )
  }
  await scroll()
  // Empty columns must also keep their headings when a neighboring column is long.
  assert.equal(
    (await l('.ftLane').first().locator('header').boundingBox()).y,
    (await header.boundingBox()).y,
  )
  const start = await header.boundingBox()
  await p.mouse.move(start.x + 35, start.y + 20)
  await p.mouse.down()
  await p.mouse.move(start.x + 75, start.y + 20, { steps: 5 })
  const ghost = await l('.ftDragGhost header').boundingBox()
  assert(Math.abs(ghost.y - start.y) <= 1)
  assert.equal(await canvas.evaluate((el) => el.scrollTop), 310)
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await b('List', '.ftTabs').click()
  await scroll()
  const first = lane.locator('[data-card]').first()
  await first.evaluate((el) => el.scrollIntoView({ block: 'nearest' }))
  const pinned = await header.boundingBox()
  assert((await first.boundingBox()).y >= pinned.y + pinned.height - 1)
  await p.setViewportSize({ width: 580, height: 720 })
  await b('Board', '.ftTabs').click()
  await scroll()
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
  await openTasks(p)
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
  await openTasks(p)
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
    await openTasks(p)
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
    // Without a selected task the map shows all of them, and one with links has a card of its own.
    await b('Close details').click()
    await b('Map', '.ftTabs').click()
    const card = (id) => l(`.ftWhole [data-move="t-00${id}.md"]`)
    await card(2).waitFor()
    assert.equal(await l('.ftWholeColumn .node').count(), 6)
    assert.equal(await l('.ftWhole .wires:first-child path[data-wire]').count(), 5)
    const left = async (id) => (await card(id).boundingBox()).x
    assert.ok((await left(3)) < (await left(2)) && (await left(2)) < (await left(5)))
    assert.deepEqual(await l('.ftWholeRest .ftMapTask b').allInnerTexts(), [
      'Compare runs',
      'Write a migration guide',
      'Team feature',
    ])
    const find = p.getByPlaceholder('Search tasks')
    await find.fill('filters')
    await until(async () => (await l('.ftWhole .ftMapTitle').count()) === 2, 'only what was searched')
    await find.fill('no such task')
    await b('Clear filters').click()
    await card(2).getByRole('button').click()
    const chooser = p.getByRole('combobox', { name: 'Choose task' })
    const choose = (id) => chooser.selectOption(`t-00${id}.md`)
    const node = (name) => l(`.ftGraph [data-move="${name}"]`)
    const wires = l('.ftGraph .wires:first-child path[data-wire]')
    await node('needs').waitFor()
    assert.equal(await chooser.inputValue(), 't-002.md')
    await b('All tasks', '.ftToolbar').click()
    await card(2).getByRole('button').click()
    await node('needs').waitFor()
    // Escape goes back one step at a time, and stays on this page.
    await node('task').locator('.ftMapTitle').click()
    await l('.ftPanel').waitFor()
    await p.keyboard.press('Escape')
    await l('.ftPanel').waitFor({ state: 'detached' })
    await node('needs').waitFor()
    await p.keyboard.press('Escape')
    await card(2).waitFor()
    await b('Board', '.ftTabs').click()
    await l('[data-card="t-001.md"] .ftCardBody').click()
    await b('Show on map').click()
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

test('hand off a task with a note from the store or a run', { timeout: 60000 }, async (t) => {
  const { w, id, key, compact, p, l, b, errors } = await project(t, { history: 1 })
  const files = async () => (await w.ask({ op: 'filesWorkspace', id, area: 'handoffs' })).files
  const text = 'Current state. The filter works.'
  compact(text)
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await b('New task').click()
  await l('dialog [aria-label="Task title"]').fill('Finish the filter')
  // The form that creates a task offers both ways too, and comes back as it was.
  await b('Choose a handoff', '.ftCreate').click()
  await b('Generate from a run', '.ftLibrary').click()
  await b('Generate', '.ftLibrary').click()
  const draft = l('dialog [aria-label="Handoff summary"]')
  await until(async () => !!(await draft.inputValue()), 'draft')
  await b('Cancel', 'dialog:has([aria-label="Handoff summary"])').click()
  assert.equal(await b('Generate from a run', '.ftLibrary').getAttribute('aria-pressed'), 'true')
  await b('Close', '.ftLibrary').click()
  await b('Create task').click()
  assert.deepEqual(await files(), [])

  // From the store. Its button leads straight to the new run.
  await b('Hand off', '.ftPanel').click()
  await l('.ftLibrary .ftNote').waitFor()
  await b('Hand off', '.ftLibrary .ftNote').click()
  const message = l('.startDialog textarea')
  await message.waitFor()
  assert.match(await message.inputValue(), /Finish the filter[^]*The filter works/)
  await b('Cancel', '.startDialog').click()
  assert.deepEqual(await files(), [])

  const task = () => fs.readFileSync(path.join(w.base, 'atlas-demo/.tasks/t-001.md'), 'utf8')
  assert.doesNotMatch(task(), /x-fledgent-(owner|assignees|status|runs)/)

  // From a run without a compact. The draft becomes a file of this task and goes along at once.
  await b('Hand off', '.ftPanel').click()
  await b('Generate from a run', '.ftLibrary').click()
  const rows = l('.ftLibrary .ftRunOption')
  await rows.nth(1).waitFor()
  assert.equal(await rows.first().getByRole('button', { name: 'Hand off' }).count(), 1)
  const other = rows.filter({ hasText: 'keyboard navigation' })
  assert.equal(await other.getByRole('button', { name: 'Hand off' }).count(), 0)
  await other.getByRole('button', { name: 'Generate' }).click()
  await until(async () => !!(await draft.inputValue()), 'draft of the run')
  await draft.fill('Test the keyboard next.')
  await b('Hand off', 'dialog').click()
  await message.waitFor()
  assert.match(await message.inputValue(), /Finish the filter[^]*Test the keyboard next/)
  await until(async () => (await files()).length === 1, 'the handoff is a file')
  const [note] = await files()
  assert.match(note.text, /t-001\.md/)
  assert(!note.name.includes(key))
  await l('.startDialog button.primary').click()
  await until(async () => (await files())[0].text.includes('codex/'), 'the run is noted', 15000)
  await until(() => task().includes('codex/'), 'the task has the new run', 15000)
  assert.match(task(), /x-fledgent-owner: codex/)
  assert.match(task(), /x-fledgent-status: in-progress/)
  assert.deepEqual(errors, [])
})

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
  await openTasks(p)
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
  await rows.nth(0).getByRole('textbox').fill('Finish the team mockup')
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
  await openTasks(p)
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
  await openTasks(p)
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
  await b('Status: All statuses', '.ftLinkPicker').click()
  await p.getByRole('menuitemradio', { name: /^Done\s*1$/ }).click()
  assert.equal(await options.count(), 1)
  assert.match(await options.first().innerText(), /signed-in trial/)
  await b('Status: Done', '.ftLinkPicker').click()
  await p.getByRole('menuitemradio', { name: /^All statuses\s*3$/ }).click()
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

test('Blockers show every prerequisite on the board and in the column editor', async (t) => {
  const { w, p, l, b, errors } = await project(t)
  w.put(
    'atlas-demo/.tasks/t-001.md',
    '---\ntype: task\ntitle: Ship team page\nx-fledgent-status: todo\nx-fledgent-needs: [t-099.md, t-002.md]\n---\n',
  )
  w.put('atlas-demo/.tasks/t-002.md', '---\ntype: task\ntitle: Check layout\n---\n')
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  const card = l('[data-card="t-001.md"]')
  await card.waitFor()
  await b('Edit column · To do').click()
  await l('.ftColumnForm select').selectOption('done')
  await b('Review blockers', '.ftColumnForm').click()
  const review = l('.ftBlockers')
  await review.getByText(/Check layout/).waitFor()
  await review.getByText(/t-099.md/).waitFor()
  await b('Open task', '.ftBlockers').click()
  await l('.ftPanel').waitFor()
  await p.keyboard.press('Escape')
  await card.dragTo(l('[data-column=done] header'))
  await review.getByText(/Check layout/).waitFor()
  await b('Remove missing link', '.ftBlockers').click()
  await review.getByText(/t-099.md/).waitFor({ state: 'detached' })
  await until(
    () => !fs.readFileSync(path.join(w.base, 'atlas-demo/.tasks/t-001.md'), 'utf8').includes('t-099.md'),
    'missing link removed',
  )
  assert.match(fs.readFileSync(path.join(w.base, 'atlas-demo/.tasks/t-001.md'), 'utf8'), /t-002.md/)
  await p.keyboard.press('Escape')
  await card.locator('.ftCardBody').click()
  await b('New run', '.ftPanel footer').click()
  await review.getByText(/Check layout/).waitFor()
  assert.deepEqual(errors, [])
})

test('Review modal when one outside session ends', async (t) => {
  const { w, p, l, b, id, errors } = await project(t)
  const make = (key, host) => ({
    client: 'codex',
    key,
    agent: id,
    dir: w.dir('atlas-demo'),
    state: 'working',
    host,
    app: 'editor',
    title: key,
    since: Date.now(),
    started: Date.now(),
  })
  const open = [make('writer-test', 'app'), make('reviewer-test', 'terminal')]
  const links = open.map((s) => ({
    client: s.client,
    key: s.key,
    id: 'codex:' + s.key,
    title: s.title,
    at: s.since,
  }))
  w.put(
    'atlas-demo/.tasks/t-001.md',
    '---\ntype: task\ntitle: Verify release\nx-fledgent-status: in-progress\nx-fledgent-run-details: ' +
      JSON.stringify(links) +
      '\n---\n',
  )
  let version = 1,
    seen = 0
  const reply = w.reply
  w.reply = async (req) => {
    if (req.op === 'terminalElsewhere') {
      seen = version
      return {
        ok: true,
        data: { at: version, ids: open.map((x) => x.client + ':' + x.key), list: open },
      }
    }
    if (req.op === 'live') {
      const res = await reply(req)
      res.data.sessions = open.map((s) => ({
        ...s,
        id: s.key,
        terminal: null,
        closes: s.host === 'terminal',
        tasks: [],
        past: [],
        steps: [],
        processes: [],
      }))
      return res
    }
    return reply(req)
  }
  await b('Project settings').click()
  await p.getByRole('switch', { name: 'Tasks', exact: true }).click()
  await openTasks(p)
  await l('.ftCardBody').click()
  await b('Mark done', '.ftPanel footer').click()
  await l('.ftFinish li').nth(1).waitFor()
  assert(await b('Close all sessions', '.ftFinish').isDisabled())
  open.shift()
  version++
  await until(() => seen === 2, 'outside refresh', 15000)
  await l('.ftFinish')
    .getByRole('button', { name: 'Close session', exact: true, disabled: false })
    .waitFor()
  assert.equal(await l('.ftFinish li').count(), 1)
  open.pop()
  version++
  await until(() => seen === 3, 'last session ended', 15000)
  await l('.ftFinish').getByText('All sessions have ended.').waitFor()
  await b('Cancel', '.ftFinish').click()
  assert.deepEqual(errors, [])
})

test('Restore an edited profile after reviewing a backup', async (t) => {
  const { w, id, p, l, b, errors } = await project(t)
  const a = (await w.ask({ op: 'list' })).agents.find((x) => x.id === id)
  await w.ask({ op: 'install', id, version: a.version, client: 'codex' })
  const file = w.put('atlas-demo/' + a.profiles.codex.path, 'My edits')
  await p.reload()
  await l('.projectOpen[aria-label*="atlas-demo"]').click()
  await l('#agentTab-agentTerminals').click()
  await b('New session', '.tmList').click()
  await b('Review changes', '.startDialog').click()
  await p.setViewportSize({ width: 520, height: 760 })
  const panel = l('.profileComparison')
  await panel.getByText('My edits').waitFor()
  const restore = b('Restore profile', '.startDialog')
  const bounds = await restore.boundingBox()
  assert(bounds.y + bounds.height <= (await l('.startDialog .formEnd').last().boundingBox()).y)
  const backup = path.join(w.base, 'atlas-demo', await panel.locator('code').innerText())
  const replacement = await panel.locator('pre').last().textContent()
  assert.equal(fs.readFileSync(file, 'utf8'), 'My edits')
  await restore.click()
  await panel.waitFor({ state: 'detached' })
  assert.equal(fs.readFileSync(file, 'utf8'), replacement)
  assert.equal(fs.readFileSync(backup, 'utf8'), 'My edits')
  assert.deepEqual(errors, [])
})

test('Retry finds a project when the folder returns', async (t) => {
  const { w, p, l, b, errors } = await project(t)
  const dir = w.dir('atlas-demo')
  fs.renameSync(dir, dir + '-moved')
  await p.reload()
  await l('.projectOpen[aria-label*="atlas-demo"]').click()
  await b('Retry', '.folderGone').click()
  await l('.folderGone [role=status]').waitFor()
  fs.renameSync(dir + '-moved', dir)
  await b('Retry', '.folderGone').click()
  await l('.folderGone').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('Locate folder previews the new path and waits for confirmation', async (t) => {
  const { w, id, p, l, b, errors } = await project(t)
  const dir = w.dir('atlas-demo')
  const moved = dir + '-moved'
  fs.renameSync(dir, moved)
  // Simulate the desktop bridge. All requests still go to the real service.
  await p.addInitScript((selected) => {
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      invoke: async (name, args) => {
        if (name === 'folder') return selected
        if (name === 'request') {
          const res = await fetch('/rpc', { method: 'POST', body: JSON.stringify(args.message) })
          return res.json()
        }
      },
      transformCallback: () => 1,
      unregisterCallback: () => {},
    }
  }, moved)
  await p.reload()
  await l('.projectOpen[aria-label*="atlas-demo"]').click()
  await b('Locate folder', '.folderGone').click()
  assert.equal(await l('.folderRecovery code').innerText(), moved)
  await b('Cancel', '.folderGone').click()
  const current = async () => (await w.ask({ op: 'list' })).agents.find((x) => x.id === id)
  assert.equal((await current()).root, dir)
  await b('Locate folder', '.folderGone').click()
  await b('Reconnect project', '.folderGone').click()
  await l('.folderGone').waitFor({ state: 'detached' })
  assert.equal((await current()).root, moved)
  assert.deepEqual(errors, [])
})
