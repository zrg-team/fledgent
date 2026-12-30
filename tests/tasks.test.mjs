import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
import { home } from './home.mjs'

const { outputFiles } = await build({
  entryPoints: ['apps/ui/src/features/tasks/model.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
})
const model = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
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
  assert.equal(model.cycles([{ ...task, needs: ['t-044.md'] }], 't-044.md', task.name), true)
})

test('headings and code samples stay in the description before the actual checklist', () => {
  const description = '## Checklist\n\nExample\n\n```md\n## Checklist\n- [x] Code example\n```'
  const parsed = model.readTask({ name: task.name, text: model.taskMarkdown({ ...task, description }) })
  assert.equal(parsed.description, description)
  assert.deepEqual(parsed.checks, task.checks)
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
