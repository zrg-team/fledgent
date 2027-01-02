// What the page makes of the files of a project, before anything is drawn.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { home } from './home.mjs'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export * from './features/projectFiles/model'",
      "export { clientFacts } from '@fledgent/contracts'",
    ].join('\n'),
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  write: false,
})
// Some of its files ask the page for its language when they are loaded.
Object.assign(globalThis, {
  window: globalThis,
  document: { documentElement: { dataset: {}, lang: 'en' } },
  location: { search: '', hash: '' },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  addEventListener() {},
})
const { asks, canIgnore, clientFacts, firstPlace, needsYes, rowsOf, wholeOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const system = (state) => ({ name: state, title: state, state })

test('a new project starts where nobody else sees its files', () => {
  assert.equal(firstPlace([]), 'project', 'nothing could share or leave out the folder')
  assert.equal(firstPlace([system('ready')]), 'ignored')
  // One system can do it, and the other one can't.
  for (const state of ['followed', 'missing', 'refused']) {
    assert.equal(firstPlace([system('ready'), system(state)]), 'managed')
    assert.equal(canIgnore([system('ready'), system(state)]), false)
  }
  // A rule for more than this project needs a yes, so it is never the first choice.
  for (const state of ['computer', 'team']) {
    assert.equal(firstPlace([system(state)]), 'managed')
    assert.ok(canIgnore([system(state)]))
    assert.deepEqual(needsYes([system('ready'), system(state)]), [state])
  }
  assert.equal(firstPlace(undefined), 'managed', 'until anybody knows')
})

test('what needs somebody is told apart from what only happened', () => {
  const skill = 'skills/release/SKILL.md'
  const rows = rowsOf({
    files: 'project',
    folder: '/shop/.fledgent',
    all: [
      { file: 'project.json', count: 1 },
      { file: skill, count: 1 },
      { file: 'rules.md', count: 3 },
      { file: 'instructions.md', count: 2 },
    ],
    edits: [{ file: 'rules.md', at: 1, less: [], more: ['- New'] }],
    differences: [
      { file: skill, line: 3, why: 'head' },
      { file: 'instructions.md', line: 0, why: 'key' },
      { file: 'skills/new/SKILL.md', line: 0, why: 'held' },
      { file: 'notes.txt', line: 0, why: 'added' },
    ],
    keys: [
      { file: 'instructions.md', line: 2, id: 'a', hint: 'sk-…' },
      { file: 'rules.md', line: 1, id: 'b', hint: 'sk-…' },
    ],
  })
  assert.deepEqual(
    rows.map((r) => [r.file, r.state, asks(r)]),
    [
      ['instructions.md', 'key', true],
      ['rules.md', 'outside', false],
      ['skills/new/SKILL.md', 'waits', false],
      [skill, 'broken', true],
      ['project.json', undefined, false],
    ],
  )
  assert.deepEqual([rows[0].keys.map((k) => k.id), rows[0].count, rows[3].line], [['a'], 2, 3])
})

test('something about the whole folder comes before its files', () => {
  const of = (why) =>
    wholeOf({
      differences: [
        { file: 'rules.md', why: 'both' },
        { file: '', why },
      ],
    })?.kind
  assert.deepEqual(['missing', 'open', 'away', 'denied', 'full'].map(of), [
    'gone',
    'left',
    'away',
    'denied',
    'stuck',
  ])
  assert.equal(wholeOf({ differences: [{ file: 'rules.md', why: 'both' }] }), undefined)
})

test('the page names a profile before it is there, as the app writes it', async (t) => {
  const w = await home(t)
  w.init('shop')
  w.start()
  const { profiles } = (await w.ask({ op: 'list' })).agents[0]
  assert.deepEqual(Object.keys(profiles).sort(), Object.keys(clientFacts).sort())
  for (const [client, { path }] of Object.entries(profiles))
    assert.equal(clientFacts[client].profile.replace('{name}', 'shop'), path)
})
