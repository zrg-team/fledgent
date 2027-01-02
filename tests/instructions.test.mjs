import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { home } from './home.mjs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const result = await build({
  entryPoints: ['apps/ui/src/features/instructions/model.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
})
const { bookOf, splitDocument, comparison, suspect, resolve } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
)
const sides = [
  { key: 'a', clients: ['claude'], text: 'Keep logs for 7 days.', at: 100 },
  { key: 'b', clients: ['codex', 'opencode'], text: 'Keep logs for 30 days.', at: 100 },
]
const gap = {
  id: '1',
  area: 'instructions',
  status: 'open',
  state: 'differs',
  how: 'tell',
  choice: true,
  by: { claude: 0, codex: 1, newer: 0, most: 1 },
  sides,
  without: [],
}
const files = sides.map((s) => ({ clients: s.clients, text: s.text }))
const policy = '## Start\n\nKeep this paragraph.'
function book(sync = {}, totals = { claude: 1, codex: 2, opencode: 0 }) {
  return bookOf(
    { scan: { totals }, policy: { instructions: policy }, sync },
    { files, book: { gaps: [gap], common: ['A common line.'], additions: {} } },
  )
}
test('project instructions count clients with local sessions and handle a new or single-client folder', () => {
  assert.deepEqual(book().own, ['claude', 'codex'])
  assert.deepEqual(book().gaps[0].sides[1].clients, ['codex'])
  assert.deepEqual(book({}, {}).own, [])
  assert.equal(book({}, {}).files.length, 0)
  assert.equal(book({}, { claude: 1 }).gaps.length, 0)
  assert.equal(book({}, { claude: 1 }).files.length, 1)
})
test('only chosen wording enters the unified preview, while each client retains its own source', () => {
  const active = book({ solved: [{ id: '1', side: 'b' }] })
  assert.match(active.unified, /30 days/)
  assert.doesNotMatch(active.unified, /7 days/)
  assert.equal(active.additions('codex'), '')
  assert.equal(active.additions('claude'), sides[1].text)
  assert.equal(comparison(active, 'claude', 'codex').length, 0)
  for (const b of [book(), book({ left: ['1'] })]) {
    assert.doesNotMatch(b.unified, /days/)
    assert.equal(comparison(b, 'claude', 'codex').length, 1)
  }
})
test('linked file paragraphs are not duplicated in policy and deletion yields a manual exception', () => {
  const b = book({ solved: [{ id: '1', side: 'b' }] })
  assert.deepEqual(splitDocument(b, b.content), { text: policy, separate: [] })
  assert.deepEqual(splitDocument(b, b.content + '\n\nOutro.'), {
    text: policy + '\n\nOutro.',
    separate: [],
  })
  assert.deepEqual(splitDocument(b, policy), { text: policy, separate: ['1'] })
  assert.deepEqual(suspect(b, policy + '\n\nKeep logs for 14 days.').conflicts, ['1'])
  assert.deepEqual(suspect(b, policy + '\n\n~~~\nKeep logs for 14 days.\n~~~').conflicts, [])
})
test('a short format change prompts review across different phrasings', () => {
  const b = book()
  b.gaps[0].sides[0].text = 'Save screenshots as PNG.'
  assert.deepEqual(suspect(b, 'Use JPEG for all screen captures.').conflicts, ['1'])
  assert.deepEqual(suspect(b, 'Use JPEG for the cover image.').conflicts, [])
  b.common = ['Use npm for all tests.']
  assert.deepEqual(suspect(b, 'Use pnpm for all tests.').common, b.common)
})
test('a tie is held in automatic mode, but the user can choose one client or settle a batch', () => {
  const g = book().gaps[0]
  assert.equal(resolve(g, 'newer', true), undefined)
  assert.equal(resolve(g, 'most', true), undefined)
  assert.equal(resolve(g, 'codex', true).key, 'b')
  assert.equal(resolve(g, 'newer').key, 'a')
})

test('the desktop request reads local sessions and applies a versioned choice without rewriting either file', async (t) => {
  const h = await home(t)
  const id = h.init('shop'),
    cwd = h.dir('shop')
  h.dir('shop/.git')
  const first = 'Use npm for the development build.\n\nCheck the result.'
  const second = 'Use yarn for the development build.\n\nCheck the result.'
  const a = h.put('shop/CLAUDE.md', first),
    b = h.put('shop/AGENTS.md', second)
  h.start()
  const agent = async () => (await h.ask({ op: 'list' })).agents.find((a) => a.id === id)
  const send = async (op, body) => h.ask({ op, id, version: (await agent()).version, ...body })
  const read = () => h.ask({ op: 'guides', id, project: true })
  assert.deepEqual((await read()).files, [])
  h.talk('first', cwd, ['Open the project'])
  const key = '00000000-0000-4000-8000-000000000034',
    timestamp = new Date().toISOString()
  h.put(
    'codex/sessions/rollout-' + key + '.jsonl',
    [
      { type: 'session_meta', timestamp, payload: { id: key, cwd, timestamp } },
      { type: 'event_msg', timestamp, payload: { type: 'user_message', message: 'Check this project' } },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n',
  )
  await send('scan', { source: 'all' })
  const view = await agent(),
    data = await read()
  const model = bookOf(view, data)
  assert.deepEqual(model.own, ['claude', 'codex'])
  assert.ok(model.common.includes('Check the result.'))
  const conflict = model.waiting.find((g) => g.sides.length === 2)
  assert.ok(conflict)
  const side = conflict.sides.find((s) => s.text.includes('npm')).key
  await send('instructions', {
    previous: '',
    text: '## Start here',
    decisions: { picks: [{ gap: conflict.id, side }], separate: [], reopen: [] },
  })
  const saved = bookOf(await agent(), await read())
  assert.match(saved.unified, /## Start here/)
  assert.match(saved.additions('codex'), /npm/)
  assert.equal(saved.additions('claude'), '')
  assert.equal(readFileSync(a, 'utf8'), first)
  assert.equal(readFileSync(b, 'utf8'), second)
})

test('switching between sibling projects isolates their sessions, sources, saved Markdown and history', async (t) => {
  const h = await home(t)
  const studio = h.init('studio'),
    copy = h.init('studio-copy'),
    fresh = h.init('fresh')
  h.put('studio-copy/CLAUDE.md', 'Use the copy only.')
  h.put('fresh/AGENTS.md', 'A file without a session.')
  for (let i = 0; i < 4; i++) h.talk('story-' + i, h.dir('studio'), ['Read chapter ' + i])
  h.talk('copy-only', h.dir('studio-copy'), ['Read the copy'])
  h.start()
  const agent = async (id) => (await h.ask({ op: 'list' })).agents.find((a) => a.id === id)
  const send = async (id, op, fields) => h.ask({ id, op, version: (await agent(id)).version, ...fields })
  const read = async (id) => bookOf(await agent(id), await h.ask({ op: 'guides', project: true, id }))
  for (const id of [studio, copy, fresh]) await send(id, 'scan', { source: 'all' })
  const text = '## Notes\n\nWrite **clearly**.\n\n'.padEnd(3959, 'a') + '\n\nLast line.'
  await send(studio, 'instructions', { text: 'Previous studio version.' })
  await send(studio, 'instructions', { text })
  await send(copy, 'instructions', { text: 'Work on the copy.' })

  const other = await read(copy)
  assert.equal(other.unified, 'Work on the copy.')
  assert.deepEqual(
    other.files.map((f) => f.text),
    ['Use the copy only.'],
  )
  assert.ok(!other.history.includes('Previous studio version.'))

  const empty = await read(fresh)
  assert.deepEqual(empty.own, [])
  assert.deepEqual(empty.files, [])
  assert.equal(empty.unified, '')
  assert.deepEqual(empty.history, [])

  const original = await read(studio)
  assert.equal((await agent(studio)).scan.totals.claude, 4)
  assert.deepEqual(original.own, ['claude'])
  assert.deepEqual(original.files, [])
  assert.equal(original.unified, text)
  assert.equal(original.content, text)
  assert.equal(original.history[0], 'Previous studio version.')
  assert.ok(!original.history.includes('Work on the copy.'))
})
