import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { zstdCompressSync } from 'node:zlib'
import { build } from 'esbuild'
import { home } from './home.mjs'

async function load(name) {
  const { outputFiles } = await build({
    entryPoints: ['apps/ui/src/features/tasks/' + name],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
}
const model = await load('model.ts')
const { mapTasks } = await load('mapLayout.ts')
const source = {
  client: 'codex',
  key: 'demo-1',
  id: 'run-1',
  title: 'Find the missing state',
  at: 1,
}
const task = {
  ...model.blank('t-043.md', 'in-progress'),
  title: 'Save filters: "Search" #43',
  description: 'Preserve filters.\n\nKeep selection per project.',
  tags: ['UI'],
  checks: [{ ok: true, text: 'Verify the count' }],
  runs: [source, { ...source, id: 'run-2' }],
}
const note = {
  name: model.stable(source),
  run: source,
  body: 'Latest state',
  saved: 1000,
  sequence: 2,
  tasks: ['.tasks/t-043.md'],
  linked: ['codex/run-2'],
  used: [],
}

test('tasks round-trip Markdown with distinct runs, unknown metadata and additional sections', () => {
  const text =
    model.taskMarkdown(task).replace('type: task', 'type: task\nx-local: custom') +
    '\n## Extra\n\nKeep this.\n'
  const parsed = model.readTask({ name: task.name, text })
  assert.deepEqual(parsed.runs, task.runs)
  assert.deepEqual(parsed.checks, task.checks)
  assert.equal(parsed.description, task.description)
  assert.equal(parsed.title, task.title)
  const edited = model.taskMarkdown({ ...parsed, priority: 'High' })
  assert.match(edited, /x-local: custom/)
  assert.match(edited, /## Extra\n\nKeep this\./)
  assert.equal(model.readTask({ name: task.name, text: edited }).priority, 'High')
  assert.throws(() => model.readTask({ name: task.name, text: 'no frontmatter' }))
  const missing = { ...task, needs: ['t-009.md'] }
  assert.deepEqual(model.blocked(missing, [missing]), ['t-009.md'])
  assert.throws(() =>
    model.readTask({ name: task.name, text: model.taskMarkdown({ ...task, needs: ['../x.md'] }) }),
  )
  assert.equal(model.linkConflicts([{ ...task, needs: ['t-044.md'] }], 't-044.md', 'needs').has(task.name), true)
})

test('headings and code samples stay in the description before the actual checklist', () => {
  const description = '## Checklist\n\nExample\n\n```md\n## Checklist\n- [x] Code example\n```'
  const parsed = model.readTask({ name: task.name, text: model.taskMarkdown({ ...task, description }) })
  assert.equal(parsed.description, description)
  assert.deepEqual(parsed.checks, task.checks)
})

test('a run gets the images of its task with a path that it can open', () => {
  const images = {
    ...task,
    title: 'Fix it',
    description:
      'See\n![Image](images/t-043-0a1b2c3d.png)\n![a \\] b](./images/two.png "Title")\n![](../docs/x.png) ![](https://example.org/x.png)',
    checks: [{ ok: false, text: 'Like ![](images/t-043-0a1b2c3d.png)' }],
  }
  assert.deepEqual(model.imagesIn(images), [
    'images/t-043-0a1b2c3d.png',
    './images/two.png',
    '../docs/x.png',
    'https://example.org/x.png',
  ])
  assert.equal(
    model.taskPrompt(images, 'Task file'),
    'Fix it\nSee\n![Image](.tasks/images/t-043-0a1b2c3d.png)\n![a \\] b](.tasks/images/two.png "Title")\n' +
      '![](docs/x.png) ![](https://example.org/x.png)\n- [ ] Like ![](.tasks/images/t-043-0a1b2c3d.png)\n' +
      'Task file: .tasks/t-043.md',
  )
  // Elsewhere they go along as files.
  assert.equal(
    model.taskPrompt(images, 'Task file', '/my tasks/t-043.md'),
    ['Fix it', images.description, '- [ ] ' + images.checks[0].text, 'Task file: /my tasks/t-043.md'].join('\n'),
  )
})
test('one stable file per client session, readable compacts only, links survive refresh', () => {
  assert.equal(model.stable({ ...source, id: 'run-2' }), note.name)
  assert.notEqual(model.stable({ ...source, client: 'claude' }), note.name)
  const parsed = model.readNote({ name: note.name, text: model.noteMarkdown(note) })
  assert.deepEqual(parsed.linked, note.linked)
  assert.equal(parsed.run.title, source.title)
  assert.equal(model.summary([{ kind: 'compact', place: 3 }]), undefined)
  const rows = [
    { kind: 'compact', place: 8, summary: 'New result' },
    { kind: 'step', text: 'private tool payload', place: 9 },
    { kind: 'ask', text: 'Latest correction', place: 10 },
  ]
  assert.deepEqual(model.summary(rows), { sequence: 9, body: 'New result' })
  const next = model.replaceSummary(
    parsed,
    { ...source, id: 'run-2' },
    [...rows, { kind: 'compact', place: 3, summary: 'delayed' }],
    2000,
  )
  assert.equal(next.body, 'New result')
  assert.equal(next.run.id, 'run-2')
  assert.deepEqual(next.linked, parsed.linked)
  assert.deepEqual(next.tasks, parsed.tasks)
  assert.equal(model.replaceSummary(next, source, rows, 3000), undefined)
  assert.equal(model.replaceSummary(next, source, [{ kind: 'compact', place: 23 }], 3000), undefined)
  assert.equal(model.replaceSummary(parsed, { ...source, key: 'other' }, rows, 3000), undefined)
  assert.match(model.draft(rows), /Latest correction/)
  assert.doesNotMatch(model.draft(rows), /payload/)
})
test('a draft has the last messages and always the request they answer', () => {
  const says = (place) => ({ kind: 'say', text: 'Answer ' + place, place })
  const asks = (place) => ({ kind: 'ask', text: 'Question ' + place, place })
  const long = [asks(1), asks(2), ...[3, 4, 5, 6, 7, 8].map(says)]
  const places = (rows) => model.recent(rows).map((r) => r.place)
  assert.deepEqual(places(long), [2, 5, 6, 7, 8])
  // The older half of a conversation arrives after the newer one.
  assert.deepEqual(places([...long.slice(0, 4), ...model.recent(long.slice(4))]), [2, 5, 6, 7, 8])
  assert.deepEqual(places([...long, asks(9)]), [6, 7, 8, 9])
  assert.deepEqual(places([says(1), { kind: 'step', place: 2 }]), [1])
  const summary = { kind: 'compact', place: 4, summary: '## State\n\nThe list works.' }
  assert.equal(
    model.draft([...long.slice(0, 3), summary, says(5)]),
    '## State\n\nThe list works.\n\n## Response\n\nAnswer 5',
  )
})
test('task folders opt in, preserve conflicts and isolate local handoffs across storage changes', async (t) => {
  const w = await home(t),
    id = w.init('project')
  w.start()
  const read = (area) => w.ask({ op: 'filesWorkspace', id, area })
  const settings = (mode, folder) => w.ask({ op: 'filesTaskSettings', id, mode, folder })
  const initial = await read('settings')
  assert.equal(initial.location.mode, 'off')
  assert(!fs.existsSync(path.join(w.base, 'project', '.tasks')))
  await settings('project')
  const folder = await read('tasks')
  const write = {
    op: 'filesWriteNote',
    id,
    area: 'tasks',
    path: folder.path,
    name: task.name,
    revision: '',
    text: model.taskMarkdown(task),
  }
  const revision = await w.ask(write)
  const file = path.join(w.base, 'project', '.tasks', task.name)
  assert.equal(fs.readFileSync(file, 'utf8'), write.text)
  assert.equal((await w.reply(write)).ok, false)
  assert.equal((await w.reply({ ...write, name: '../bad.md' })).ok, false)
  assert.equal((await read('tasks')).files[0].revision, revision)
  fs.writeFileSync(file, 'edited by another tool')
  assert.equal((await w.reply({ ...write, revision })).ok, false)
  assert.equal(fs.readFileSync(file, 'utf8'), 'edited by another tool')
  const image = {
    op: 'filesAddImage',
    id,
    path: folder.path,
    name: 't-043-0a1b2c3d.png',
    data: fs.readFileSync('docs/assets/tasks-board.png', 'base64'),
  }
  await w.ask(image)
  assert.equal((await w.reply(image)).ok, false)
  for (const name of ['../t-043-0a1b2c3d.png', 't-043.png', 't-043-0a1b2c3d.svg'])
    assert.equal((await w.reply({ ...image, name })).ok, false)
  const src = 'images/' + image.name
  const url = 'data:image/png;base64,' + image.data
  assert.equal(await w.ask({ op: 'filesImage', id, src }), url)
  // It can be deleted, but no other file can.
  const { data: _, ...gone } = { ...image, op: 'filesRemoveImage' }
  for (const name of ['../t-043.md', 't-043.md', 'logo.png'])
    assert.equal((await w.reply({ ...gone, name })).ok, false)
  assert.equal(await w.ask(gone), url)
  assert.equal(await w.ask(gone), null)
  assert.equal((await w.reply({ op: 'filesImage', id, src })).ok, false)
  assert.equal((await read('tasks')).files.length, 1)
  // Only a task can be deleted, and only as it was last seen. One that is gone already is fine.
  const drop = { op: 'filesRemoveTask', id, path: folder.path, name: task.name, revision }
  for (const wrong of [{}, { name: 'fledgent-board.md' }, { name: '../t-043.md' }, { path: w.base }])
    assert.equal((await w.reply({ ...drop, ...wrong })).ok, false)
  assert.equal(fs.readFileSync(file, 'utf8'), 'edited by another tool')
  assert.equal(await w.ask({ ...drop, name: 't-999.md' }), null)
  const store = await read('handoffs')
  const handoff = {
    ...write,
    area: 'handoffs',
    path: store.handoffs,
    name: note.name,
    text: model.noteMarkdown(note),
  }
  const rev = await w.ask(handoff)
  await w.ask({
    ...handoff,
    revision: rev,
    text: model.noteMarkdown({ ...note, body: 'Updated state', sequence: 3 }),
  })
  const custom = w.dir('backlog')
  await settings('custom', custom)
  const other = await read('tasks')
  assert.equal(other.path, custom)
  assert.equal(other.files.length, 0)
  await w.ask({ ...write, path: other.path })
  assert(fs.existsSync(path.join(custom, task.name)))
  await settings('off')
  assert.deepEqual((await read('settings')).location, { mode: 'off', previous: 'custom', folder: custom })
  assert.equal((await w.reply({ op: 'filesWorkspace', id, area: 'tasks' })).ok, false)
  await settings('private')
  const local = await read('tasks')
  assert(!local.path.startsWith(path.join(w.base, 'project') + path.sep))
  assert.equal(local.files.length, 0)
  await w.ask({ ...write, path: local.path })
  await settings('off')
  assert.deepEqual((await read('settings')).location, { mode: 'off', previous: 'private' })
  assert.equal((await w.reply(write)).ok, false)
  const notes = await read('handoffs')
  assert.equal(notes.files.length, 1)
  assert.equal(model.readNote(notes.files[0]).body, 'Updated state')
  assert(fs.existsSync(path.join(local.path, task.name)))
})

test('the session viewer exposes a readable Claude summary without repeating it as a user request', async (t) => {
  const w = await home(t)
  w.init('sample')
  const key = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001',
    cwd = w.dir('sample')
  const file = w.talk(key, cwd, ['Review saved selection'])
  const line = (event) =>
    JSON.stringify({ sessionId: key, cwd, timestamp: new Date().toISOString(), ...event }) + '\n'
  const content = 'Verified search and pending keyboard cases.'
  fs.appendFileSync(
    file,
    line({ type: 'system', subtype: 'compact_boundary' }) +
      line({ type: 'user', isCompactSummary: true, message: { role: 'user', content } }),
  )
  w.start()
  const page = await w.ask({ op: 'terminalView', client: 'claude', key, from: 0 })
  assert.equal(model.summary(page.rows)?.body, content)
  assert(!page.rows.some((row) => row.kind === 'ask' && row.text === content))
})

test('a compact preview is scoped to the source session and contains only summary text', () => {
  const row = { kind: 'compact', at: 123, place: 0, summary: 'Review task-list. token=abc123' }
  assert.equal(model.compactNote(source, { ...row, summary: ' ' }), undefined)
  assert.equal(model.compactNote(source, { ...row, kind: 'say' }), undefined)
  assert.equal(model.compactNote({ ...source, key: undefined }, row), undefined)
  const preview = model.compactNote({ ...source, terminal: { private: true } }, row)
  assert.deepEqual(preview, {
    ...note,
    body: 'Review task-list. [redacted]',
    sequence: 1,
    saved: row.at,
    linked: [],
    tasks: [],
  })
  const file = '/project/.tasks/' + task.name
  assert(model.belongsToTask(preview, task, file))
  const removed = model.toggleTask(preview, task, file)
  const read = model.readNote({ name: preview.name, text: model.noteMarkdown(removed) })
  assert(!model.belongsToTask(read, task, file))
  assert(model.belongsToTask(read, task, '/other/.tasks/' + task.name))
  assert(model.belongsToTask(model.toggleTask(read, task, file), task, file))
})

test('handoff previews skip client framing and keep quoted examples intact', () => {
  const request = '## Next steps\n\n> Check **one** `task`.'
  const reminder = '<system-reminder>\nUse the available tools.\n</system-reminder>'
  const claude = [
    'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.',
    reminder,
    'Summary:',
    request,
    'If you need specific details from before compaction, read the full transcript at: transcript.jsonl',
    'Continue the conversation from where it left off without asking the user any further questions.',
  ].join('\n')
  const codex =
    'Another language model started to solve this problem and produced a summary of its thinking process. You also have access to the state of the tools used by that language model. Use this to build on the work that has already been done and avoid duplicating work. Here is the summary produced by the other language model, use the information in this summary to assist with your own analysis:'
  assert.equal(model.handoffText(claude), request)
  assert.equal(model.handoffText(codex + '\n' + request), request)
  assert.equal(model.handoffExcerpt(claude), 'Next steps ·\n\nCheck one task.')
  const list = '## Requests\n\n- Fix [the list](fledgent:file/docs/list.md)\n- Keep *it* small\n\n## Results\n\n- Done'
  assert.equal(
    model.handoffExcerpt(list),
    'Requests · Fix the list\n· Keep *it* small\n\nResults · Done',
  )
  assert.equal(model.handoffExcerpt('- One\n- [ ] Two - three'), 'One\n· [ ] Two - three')
  for (const text of [request, reminder, 'Summary: ' + request, '```\n' + claude + '\n```'])
    assert.equal(model.handoffText(text), text)
})

test('all clients return only their latest readable compact, with incremental cursors', async (t) => {
  const w = await home(t)
  w.init('project')
  const key = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a001'
  const line = (x) => JSON.stringify(x) + '\n'
  const claude = (content) => line({ type: 'user', isCompactSummary: true, message: { content } })
  const file = w.talk(key, w.dir('project'), ['First request'])
  const first = claude('Older compact')
  const last = claude([
    { type: 'text', text: 'Review the search fix.' },
    { type: 'thinking', text: 'private reasoning' },
    { type: 'text', text: 'token=secret123' },
  ])
  const tail = line({ type: 'system', subtype: 'compact_boundary' })
  const next = claude('Now test keyboard shortcuts.')
  // The summary is older than a full viewer page and a search block.
  const padding = line({ type: 'note', text: 'x'.repeat(1024) }).repeat(8300)
  fs.appendFileSync(file, first + last + padding + tail + next.slice(0, 16))
  const log = w.put(
    'codex/sessions/thread.jsonl',
    line({ type: 'compacted', payload: { message: 'Continue the review.' } }) +
      line({
        type: 'compacted',
        payload: { message: '', replacement_history: [{ encrypted_content: 'opaque state' }] },
      }) +
      line({ type: 'compacted', payload: { message: 'Context compacted.' } }),
  )
  const db = new DatabaseSync(path.join(w.base, 'codex/state_5.sqlite'))
  const archived = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a002'
  w.put(
    'codex/archived_sessions/rollout-2026-12-30-' + archived + '.jsonl',
    line({ type: 'compacted', payload: { message: '已完成测试。' } }),
  )
  // The summary is encrypted, but what was said stands beside it.
  const encrypted = '7c1f0f0e-31d4-4b0e-9a55-2f1f4dd8a003'
  w.put(
    'codex/archived_sessions/rollout-2026-12-31-' + encrypted + '.jsonl',
    line({
      type: 'compacted',
      payload: {
        message: '',
        replacement_history: [{ encrypted_content: 'opaque state' }],
        retained_context: {
          user_messages: [
            { text: '<image name=[Image #1] path="a.png">\n</image>\n[Image #1] Why is it gray?' },
          ],
          assistant_messages: [
            { text: 'It is blue, token=secret123', phase: 'final_answer' },
            { text: 'I check the dark theme.', phase: 'commentary' },
          ],
        },
      },
    }),
  )
  db.exec('CREATE TABLE threads(id TEXT,rollout_path TEXT)')
  db.prepare('INSERT INTO threads VALUES(?,?)').run(key, log)
  db.close()
  const open = new DatabaseSync(w.env.OPENCODE_DB)
  open.exec(
    "CREATE TABLE session(id TEXT); INSERT INTO session VALUES('old');" +
      'CREATE TABLE message(id TEXT,session_id TEXT,time_created INT,time_updated INT,data TEXT);' +
      'CREATE TABLE part(id TEXT,message_id TEXT,session_id TEXT,time_updated INT,data TEXT);' +
      "CREATE TABLE session_v2(id TEXT); INSERT INTO session_v2 VALUES('new');" +
      'CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INT,time_created INT,time_updated INT,data TEXT);' +
      'CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INT,time_updated INT,data TEXT);',
  )
  const message = open.prepare("INSERT INTO message VALUES(?,'old',?,?,?)")
  const part = open.prepare("INSERT INTO part VALUES(?,?,'old',?,?)")
  message.run('a', 1, 1, JSON.stringify({ role: 'user' }))
  message.run('b', 2, 2, JSON.stringify({ role: 'assistant', summary: true, time: { completed: 2 } }))
  part.run('1', 'b', 2, JSON.stringify({ type: 'text', text: 'Run the tests.' }))
  part.run('2', 'b', 2, JSON.stringify({ type: 'text', text: 'Check the UI.' }))
  message.run('c', 3, 3, JSON.stringify({ role: 'assistant', summary: true, time: { created: 3 } }))
  part.run('3', 'c', 3, JSON.stringify({ type: 'text', text: 'Still in progress' }))
  const v2 = open.prepare("INSERT INTO session_message VALUES(?,'new','compaction',?,?,?,?)")
  v2.run('v', 1, 1, 1, JSON.stringify({ content: [{ type: 'text', text: 'Try the new format.' }] }))
  v2.run('w', 2, 2, 2, JSON.stringify({ text: 'Failed compact', error: {} }))
  open.close()
  w.start()
  const sessions = [
    { client: 'claude', key },
    { client: 'codex', key },
    { client: 'opencode', key: 'old' },
    { client: 'opencode', key: 'new' },
    { client: 'claude', key: 'gone' },
    { client: 'codex', key: archived },
    { client: 'codex', key: encrypted },
  ]
  const check = (last = []) =>
    w.ask({
      op: 'terminalCompacts',
      sessions: sessions.map((s, i) => ({ ...s, from: last[i]?.to ?? 0 })),
    })
  const pages = await check()
  assert.deepEqual(
    pages.map((p) => p?.row?.summary),
    [
      'Review the search fix.\ntoken=•••',
      'Continue the review.',
      'Run the tests.\nCheck the UI.',
      'Try the new format.',
      undefined,
      '已完成测试。',
      '## Requests\n\n- [Image #1] Why is it gray?\n\n' +
        '## Results\n\n- It is blue, token=•••\n\n' +
        '## In progress\n\n- I check the dark theme.',
    ],
  )
  assert.equal(pages[2].row.place, 1)
  assert.equal(pages[4], null)
  assert.doesNotMatch(JSON.stringify(pages), /reasoning|secret123|opaque state|First request/)
  fs.appendFileSync(file, next.slice(16))
  const updated = await check(pages)
  assert.equal(updated[0].row.place, pages[0].to)
  assert.equal(updated[0].row.summary, 'Now test keyboard shortcuts.')
  assert(updated.slice(1).every((page) => !page?.row))
  assert((await check(updated)).every((page) => !page?.row))
  fs.writeFileSync(log + '.zst', zstdCompressSync(fs.readFileSync(log)))
  fs.unlinkSync(log)
  assert.equal((await check())[1].row.summary, 'Continue the review.')
})

test('custom columns preserve status IDs and completion semantics across Markdown edits', () => {
  const cols = [
    model.unplaced,
    { id: 'review', title: 'QA', stage: 'in-progress' },
    { id: 'shipped', title: 'Released', stage: 'done' },
  ]
  const config = model.boardMarkdown(cols)
  assert.deepEqual(model.readBoard(config).columns, cols)
  assert.deepEqual(
    model.moveColumn(cols, 'shipped', 'review').map((x) => x.id),
    ['none', 'shipped', 'review'],
  )
  assert.equal(model.moveColumn(cols, 'review', 'none'), cols)
  const colors = new Map([
    ['ui', 'red'],
    ['planning', 'green'],
    ['infra', 'indigo'],
    ['bugs', '#aa304F'],
  ])
  assert.deepEqual(model.readBoard(model.boardMarkdown(cols, config, colors)).colors, colors)
  for (const priority of model.priorities) {
    const text = model.taskMarkdown({ ...task, priority })
    assert.equal(model.readTask({ name: task.name, text }).priority, priority)
  }
  assert.throws(() => model.readBoard(config.replace('id: shipped', 'id: review')))
  const parse = (t) => model.readTask({ name: t.name, text: model.taskMarkdown(t) })
  const card = parse({
    ...task,
    state: 'shipped',
    tags: ['UI', 'Design', 'design'],
    owners: ['You', 'codex'],
  })
  assert.deepEqual(card.tags, ['UI', 'Design'])
  assert.deepEqual(card.owners, ['You', 'codex'])
  const next = { ...model.blank('t-099.md'), needs: [task.name] }
  assert.deepEqual(model.blocked(next, [card], cols), [])
  assert.deepEqual(model.blocked(next, [{ ...card, state: 'review' }], cols), [task.name])
  const prior = parse({ ...card, owners: ['codex'], tags: ['Design'] })
  assert.deepEqual(prior.owners, ['codex'])
  assert.deepEqual(prior.tags, ['Design'])
  assert.match(prior.raw, /x-fledgent-owner: codex/)
  assert.deepEqual(parse({ ...prior, owners: [], tags: [] }).owners, [])
  assert.deepEqual(parse({ ...prior, owners: [], tags: [] }).tags, [])
})

test('board keeps manual positions, new files and valid custom tag colors', () => {
  const items = [10, 9, 8, 7].map((n) => ({ name: `t-${n}.md`, state: n === 10 ? 'todo' : 'review' }))
  const order = model.cardOrder(items, 't-10.md', 'review', 't-8.md')
  assert.deepEqual(order, ['t-9.md', 't-10.md', 't-8.md', 't-7.md'])
  const config = model.boardMarkdown(model.initialColumns, undefined, new Map(), order)
  const sorted = model.orderedCards([...items, { name: 't-11.md' }], model.readBoard(config).order)
  assert.deepEqual(
    sorted.map((x) => x.name),
    ['t-11.md', ...order],
  )
  assert.deepEqual(model.cardOrder(items, 't-10.md', 'review'), [
    't-9.md',
    't-8.md',
    't-7.md',
    't-10.md',
  ])
  assert.equal(model.cardOrder(items, 't-10.md', 'review', 'missing'), undefined)
  assert.equal(model.tagColor('#ff2277'), '#ff2277')
  for (const invalid of ['#12', 'red;', 'url()', '#abcd1234', {}])
    assert.equal(model.tagColor(invalid), undefined)
})

test('task links distinguish a dependency from a reverse or missing link', () => {
  const root = {
    ...task,
    name: 't-001.md',
    needs: ['t-002.md', 't-006.md'],
    related: ['t-003.md', 't-006.md'],
  }
  const tasks = [
    root,
    ...[2, 3, 4, 5].map((n) => ({
      ...task,
      name: `t-00${n}.md`,
      needs: n === 4 ? [root.name] : [],
      related: n === 5 ? [root.name] : [],
    })),
  ]
  const { edges, missing } = model.taskLinks(root, tasks)
  assert.deepEqual(
    edges.map((e) => e.kind),
    ['needs', 'related', 'blocks', 'related'],
  )
  assert.deepEqual(missing, ['t-006.md'])
  const runs = ['codex', 'claude', 'codex', 'codex'].map((client, i) => ({
    client,
    id: String(i),
    key: i === 2 ? undefined : 'same',
  }))
  assert.deepEqual(
    model.numberedRuns(runs).map(({ r, number }) => [r.id, number]),
    [
      ['0', 2],
      ['1', 1],
      ['2', 1],
      ['3', 1],
    ],
  )
})

test('run sources distinguish Fledgent terminals, other windows and saved history', () => {
  const { originOf } = model
  assert.equal(originOf({ terminal: { id: 'open' } }), 'here')
  assert.equal(originOf({ terminal: { id: 'closed', ended: { at: 10 } } }), 'here')
  assert.equal(originOf({ outside: { host: 'app' } }), 'outside')
  assert.equal(originOf({ outside: { host: 'terminal' } }), 'outside')
  assert.equal(originOf({ stored: { runs: { terminal: 'open' } } }), 'here')
  assert.equal(originOf({ stored: { runs: {} } }), 'outside')
  assert.equal(originOf({ stored: {} }), 'history')
})

test('run lookup prefers an exact run and retains the first session source per client', () => {
  const exact = { ...source, id: 'later' }
  const other = { ...source, client: 'claude' }
  const sources = [source, exact, other]
  assert.equal(model.resolve(sources, exact), exact)
  assert.equal(model.resolve(sources, { ...source, id: 'old' }), source)
  assert.equal(model.resolve(sources, { ...other, id: 'old' }), other)
  assert.equal(model.resolve(sources, { ...source, id: 'old', key: undefined }), undefined)
  assert.equal(model.resolve([exact], source), exact)
})

test('checklist session links follow each line and survive resumed runs', () => {
  const second = { ...source, id: 'run-2' }
  const other = { ...source, client: 'claude' }
  let t = { ...task, checks: [...task.checks, { ok: false, text: task.checks[0].text }] }
  t = { ...t, ...model.linkStep(t, 0, source) }
  t = { ...t, ...model.linkStep(t, 1, second) }
  assert.equal(t.runs.length, 2)
  assert.deepEqual(t.checks.map((x) => x.session), ['codex:demo-1', 'codex:demo-1'])
  t = { ...t, ...model.linkStep(t, 1, other) }
  assert.equal(t.runs.length, 3)
  const text = model.taskMarkdown(t)
  assert.match(text, /- \[x\] Verify the count <!-- fledgent:session codex:demo-1 -->/)
  const swapped = text.replace(/(- \[x\] .+)\n(- \[ \] .+)/, '$2\n$1')
  const parsed = model.readTask({ name: t.name, text: swapped })
  assert.deepEqual(parsed.checks, [...t.checks].reverse())
  const unlinked = { ...parsed, ...model.linkStep(parsed, 0) }
  assert.deepEqual(unlinked.checks[0], { text: t.checks[1].text, ok: false })
  assert.equal(unlinked.checks[1].session, 'codex:demo-1')
  assert.equal(unlinked.runs.length, 3)
  assert.doesNotMatch(model.taskMarkdown(unlinked), /fledgent:session claude/)
})

test('a client publishing its session key upgrades every link to its pending terminal', () => {
  const pending = { ...source, key: undefined, id: 'terminal 1' }
  let t = { ...task, runs: [pending], checks: [...task.checks, { ok: false, text: 'Check again' }] }
  t = { ...t, ...model.linkStep(t, 0, pending) }
  t = { ...t, ...model.linkStep(t, 1, pending) }
  const parsed = model.readTask({ name: t.name, text: model.taskMarkdown(t) })
  assert.deepEqual(parsed.checks, t.checks)
  const ready = model.withSessionKeys(parsed, [{ ...pending, key: 'demo-1' }])
  assert.ok(ready.checks.every((c) => c.session === model.stepSession(source)))
  assert.doesNotMatch(model.taskMarkdown(ready), /fledgent:session codex:run:/)
})

test('child files reference their immediate parent without creating dependencies', () => {
  const child = { ...model.blank('t-044.md'), title: 'Quick child', parent: task.name }
  const text = model.taskMarkdown(child)
  assert.match(text, /x-fledgent-parent: t-043\.md/)
  const parsed = model.readTask({ name: child.name, text })
  const last = { ...child, name: 't-045.md', parent: child.name }
  const all = [task, parsed, last]
  assert.deepEqual(model.childTasks(all, task.name), [parsed])
  assert.deepEqual(model.childTasks(all, child.name), [last])
  assert.deepEqual(model.blocked(parsed, all), [])
  assert.equal(model.linkConflicts(all, last.name, 'child').has(task.name), true)
  assert.equal(model.linkConflicts(all, task.name, 'parent').has(last.name), true)
  assert.equal(model.linkConflicts(all, last.name, 'parent').has(task.name), false)
  assert.equal(model.linkConflicts(all, last.name, 'needs').has(task.name), false)
  assert.doesNotMatch(model.taskMarkdown({ ...parsed, parent: undefined }), /x-fledgent-parent/)
  for (const invalid of [child.name, '../t-001.md', '[]']) {
    assert.throws(() => model.readTask({ name: child.name, text: text.replace(task.name, invalid) }))
  }
})

test('the map of all tasks puts what comes first on the left and keeps every task', () => {
  const task = (id, links = {}) => ({ ...model.blank(model.filename(id)), ...links })
  const name = model.filename
  const names = ({ groups, alone }) => ({
    groups: groups.map((g) => g.map((column) => column.map((t) => model.taskId(t.name)))),
    alone: alone.map((t) => model.taskId(t.name)),
  })
  const board = [
    task(1),
    task(2, { parent: name(1), needs: [name(4)] }),
    task(3, { parent: name(1), related: [name(99)] }),
    task(4),
    task(5, { related: [name(6)] }),
    task(6, { related: [name(5)] }),
    task(7),
    task(8, { needs: [name(2)] }),
  ]
  const map = mapTasks(board)
  assert.deepEqual(names(map), { groups: [[[1, 4], [3, 2], [8]], [[5], [6]]], alone: [7] })
  // A link that both files have is one line, and one to a file that is gone is none.
  assert.equal(map.edges.length, 5)

  // Somebody can write a circle, or link a task with itself.
  const circle = [task(1, { needs: [name(3)] }), task(2, { needs: [name(1)] }), task(3, { needs: [name(2)] })]
  const { groups, edges } = mapTasks([...circle, task(4, { needs: [name(4)] })])
  assert.equal(groups.flat(2).length, 3)
  assert.equal(edges.length, 3)
  // A prerequisite of a late task stands right before it.
  const late = [task(1), task(2, { needs: [name(1)] }), task(3, { needs: [name(2), name(4)] }), task(4)]
  assert.deepEqual(names(mapTasks(late)).groups, [[[1], [2, 4], [3]]])
})

test('tasks and handoffs let go of a task that was deleted', () => {
  const task = (id, links = {}) => ({ ...model.blank(model.filename(id)), ...links })
  const name = model.filename
  const other = task(5, { needs: [name(3)] })
  const all = [
    task(2, { needs: [name(1), name(3)], parent: name(1) }),
    task(4, { related: [name(1)], parent: name(3) }),
    other,
  ]
  assert.deepEqual(model.withoutTask(all, name(1)), [
    task(2, { needs: [name(3)], parent: undefined }),
    task(4, { parent: name(3) }),
  ])
  const notes = [
    { ...note, tasks: ['/a/t-001.md', '/a/t-002.md'], excluded: [] },
    { ...note, tasks: [], excluded: ['/a/t-001.md'] },
    { ...note, tasks: ['/b/t-001.md'] },
  ]
  assert.deepEqual(model.noteWithout(notes, '/a/t-001.md'), [
    { ...note, tasks: ['/a/t-002.md'], excluded: [] },
    { ...note, tasks: [], excluded: [] },
  ])
})

test('two tasks let go of each other in both files, and a parent stays apart from the rest', () => {
  const task = (id, links = {}) => ({ ...model.blank(model.filename(id)), ...links })
  const name = model.filename
  const a = task(1, { needs: [name(2), name(3)], parent: name(2) })
  const b = task(2, { related: [name(1)] })
  assert.deepEqual(model.unlinkTasks(a, b.name, b), [
    { before: a, after: { needs: [name(3)], related: [] } },
    { before: b, after: { needs: [], related: [] } },
  ])
  assert.deepEqual(model.unlinkTasks(a, b.name, b, true), [{ before: a, after: { parent: undefined } }])
  // The file of the other one can be gone.
  assert.deepEqual(model.unlinkTasks(a, name(3)), [{ before: a, after: { needs: [name(2)], related: [] } }])
  assert.deepEqual(model.unlinkTasks(b, name(9), task(9)), [])
})
