// The way of every skill on the Grown page: from its source to a draft, its test and the project.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './features/grown/ways'; export { createTranslator } from '@fledgent/i18n'",
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { asks, createTranslator, filesRead, rangesOf, stageOf, waysOf } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const t = createTranslator('en')

const file = 'CONTRIBUTING.md'
/** A skill from two lines of a document. */
const skill = (name, line) => ({
  name,
  origin: 'resource',
  file,
  description: name,
  body: `## ${name}\n- One\n- Two`,
  source_trajectories: [`${file}#L${line}`, `${file}#L${line + 1}`],
})
const [early, late] = [skill('early', 3), skill('late', 8)]
/** A project as the page gets it. */
const project = ({ skills = [], drafts = [], ...more } = {}) => ({
  rev: 1,
  settings: {},
  policy: { skills, rules: [], checks: [], automatic: [] },
  documents: { files: { [file]: { hash: 'a', lines: 9 } }, drafts, at: 1 },
  ...more,
})
/** A client tests drafts, or has done so. */
function tests(items, ended) {
  const now = Date.now()
  const run = { from: 'documents', client: 'codex', auto: false, since: now - 1000, pulse: now }
  return { documents: { ...run, ended, items: items.map((i) => ({ step: 0, steps: 5, ...i })) } }
}
const rows = (a) => waysOf(a, t).map((w) => [w.key, w.state, stageOf(w)])

test('a skill keeps its row from the draft over the test to the project', () => {
  const drafts = [late, early]
  // In the order of the lines, not of the drafts.
  assert.deepEqual(rows(project({ drafts })), [
    ['early', 'asks', 'draft'],
    ['late', 'asks', 'draft'],
  ])
  assert.deepEqual(rows(project({ drafts, grow: { documents: true } })), [
    ['early', 'line', 'draft'],
    ['late', 'line', 'draft'],
  ])

  const running = tests([
    { name: 'early', state: 'testing', step: 2 },
    { name: 'late', state: 'waiting' },
  ])
  const busy = project({ drafts, evaluation: running })
  assert.deepEqual(rows(busy), [
    ['early', 'testing', 'test'],
    ['late', 'line', 'draft'],
  ])
  assert.deepEqual([waysOf(busy, t)[0].step, waysOf(busy, t)[0].steps], [2, 5])

  // Answers were better with the first one only.
  const now = Date.now(),
    result = { at: now, client: 'codex', tasks: 3, with: 0.5, without: 0.5, trigger: 1 }
  const ended = tests(
    [
      { name: 'early', state: 'added', before: 0, after: 1 },
      { name: 'late', state: 'same', before: 0.5, after: 0.5 },
    ],
    now + 1000,
  )
  const done = project({
    skills: [{ ...early, proof: { at: 1, inputRev: 1, appliedAt: now } }],
    drafts: [{ ...late, test: result }],
    evaluation: ended,
  })
  assert.deepEqual(rows(done), [
    ['early', 'added', 'added'],
    ['late', 'same', 'test'],
  ])
  const [first, second] = waysOf(done, t)
  assert.deepEqual([first.before, first.after, second.before, second.after], [0, 1, 0.5, 0.5])
  assert.equal(second.test, result)
})

test('a new text for a skill of the project has no second row', () => {
  const a = project({ skills: [early], drafts: [early] })
  assert.deepEqual(rows(a), [['early', 'asks', 'draft']])
  assert.equal(waysOf(a, t)[0].grown.s, early, 'what the project has now stays in reach')
})

test('the draft from sessions waits for the user only when nothing else goes on with it', () => {
  const trial = { mode: 'sleep', state: 'waiting', rev: 1, train: ['claude-1', 'claude-2'] }
  const way = (of, more) => {
    const a = project({ trial: { ...trial, validation: ['codex-3'], ...of }, ...more })
    return waysOf(a, t)[0]
  }
  const state = (...args) => {
    const w = way(...args)
    return [w.state, stageOf(w), asks(w)]
  }
  const terminal = { client: 'claude', since: Date.now() }
  assert.deepEqual(state(), ['asks', 'draft', true])
  assert.deepEqual(state({ auto: true }, { grow: { sessions: true } }), ['line', 'draft', false])
  assert.deepEqual(state({}, { terminal }), ['testing', 'test', false])
  const broken = { ...terminal, ended: { at: Date.now(), code: 1 } }
  assert.deepEqual(state({}, { terminal: broken }), ['failed', 'test', true])
  assert.deepEqual(state({ state: 'review', baseline: 0.4, candidate: 0.8 }), ['ready', 'test', true])
  assert.deepEqual(state({ state: 'rejected' }), ['same', 'test', false])
  assert.deepEqual(state({}, { rev: 2 }), ['old', 'draft', true])
  assert.deepEqual([way().clients, way().count], [['claude', 'codex'], 3])
})

test('the sources are named and counted like they are listed', () => {
  const read = { 'docs/A.md': { hash: 'a', lines: 4 }, 'docs/B.md': { hash: 'b', lines: 4 } }
  const a = project({ skills: [early] })
  a.documents.files = read
  const ways = waysOf(a, t)
  assert.equal(ways[0].file, file)
  assert.equal(filesRead(a, ways), 3, 'with the one that is no longer read')
  const lines = ['a.md#L70', 'a.md#L63', 'a.md#L65', 'a.md#L64']
  assert.equal(rangesOf({ source_trajectories: lines }), '63–65, 70')
})
