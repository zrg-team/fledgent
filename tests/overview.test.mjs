// What the Overview and the Grown page say about everything that grows: texts, rules and commands.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export * from './features/grown/growing'",
      "export { endsOf, rowsOf } from './features/overview/shown'",
      "export { waysOf } from './features/grown/ways'",
      "export { createTranslator } from '@fledgent/i18n'",
      "export { maxOwnRules } from '@fledgent/contracts'",
    ].join('\n'),
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { createTranslator, endsOf, grownCount, growingOf, maxOwnRules, originOf, rowsOf, waysOf } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const t = createTranslator('en')

const note = (id, text, more) => ({
  id,
  text,
  source: 'history',
  sessions: ['claude-1', 'codex-2'],
  ...more,
})
const project = ({ rules = [], skills = [], checks = [], ...more } = {}) => ({
  ...{ rev: 1, pending: [], events: [], documents: { files: {}, drafts: [], at: 1 } },
  policy: { skills, rules, checks, automatic: [] },
  ...more,
})
const list = (a) => growingOf(a, waysOf(a, t), t)
const says = (a) => list(a).map((x) => [x.key, x.state, x.has])

test('a rule is a skill like the others, and waits only while nothing is automatic', () => {
  const pending = [note('b', 'Use pnpm.'), note('a', 'Dates in UTC.', { source: 'agent', sessions: [] })]
  assert.deepEqual(says(project({ pending })), [
    ['rule-a', 'ready', false],
    ['rule-b', 'ready', false],
  ])
  assert.deepEqual(says(project({ pending, grow: { sessions: true } })), [
    ['rule-a', 'line', false],
    ['rule-b', 'line', false],
  ])
  // The switch for documents decides about rules from documents, and no switch about an old version.
  const others = [
    note('d', 'Money in cents.', { source: 'resource', resource: 'docs/API.md', sessions: [] }),
    note('i', 'Write tests first.', { source: 'import', sessions: [] }),
  ]
  const state = (grow) => list(project({ pending: others, grow })).map((x) => x.state)
  assert.deepEqual(state({ sessions: true }), ['ready', 'ready'])
  assert.deepEqual(state({ sessions: true, documents: true }), ['ready', 'line'])
})

test('a rule that says the opposite of one of the project is left out, with the reason', () => {
  const rules = [note('kept', 'Use npm.')],
    pending = [note('new', 'Use pnpm.')],
    against = { new: 'kept' }
  const find = (grow) =>
    list(project({ rules, pending, against, grow })).find((x) => x.key === 'rule-new')
  assert.deepEqual([find().state, find().why], ['ready', { rule: 'Use npm.' }])
  const alone = find({ sessions: true })
  assert.deepEqual([alone.state, alone.has, alone.why], ['same', false, { rule: 'Use npm.' }])
})

test('a rule beyond the limit is left out, and never in silence', () => {
  const rules = Array.from({ length: maxOwnRules }, (_, i) =>
    note('r' + i, `Rule ${i}.`, { auto: true }),
  )
  const a = project({ rules, pending: [note('z', 'One more.')], grow: { sessions: true } })
  const last = list(a).find((x) => x.key === 'rule-z')
  assert.deepEqual([last.state, last.why], ['same', 'full'])
})

test('the number is that of the published ones, and commands are one skill', () => {
  const check = (command) => ({ id: command, command, evidence: '', sessions: ['claude-1'] })
  const a = project({
    rules: [note('r', 'Use npm.')],
    pending: [note('p', 'Dates in UTC.')],
    checks: [check('npm test'), check('npm run lint')],
  })
  assert.equal(list(a).length, 3)
  assert.equal(grownCount(a, t), 2)
})

test('where a skill is from is said in words, never as zero sessions', () => {
  const origin = (more) => originOf(list(project({ pending: [note('x', 'Text.', more)] }))[0], t)
  assert.equal(origin(), '2 sessions')
  assert.equal(origin({ source: 'agent', sessions: [] }), t('overview.noted'))
  assert.equal(origin({ source: 'import', sessions: [] }), t('overview.earlier'))
  assert.equal(origin({ source: 'resource', resource: 'docs/API.md', sessions: [] }), 'API.md')
})

test('what waits has a row on the map, and a wire never ends at a skill without one', () => {
  const rules = Array.from({ length: 9 }, (_, i) => note('r' + i, `Rule ${i}.`, { since: 10 + i }))
  const skills = list(project({ rules, pending: [note('z', 'Asks.')] }))
  const folds = (open) => ({ opened: 1000, isOpen: (key) => open.includes(key) })
  const { shown, hidden } = rowsOf(skills, folds([]))
  assert.equal(shown.length, 6)
  assert.equal(shown.length + hidden.length, skills.length)
  assert.ok(
    shown.some((x) => x.key === 'rule-z'),
    'what waits is in view',
  )
  // Rows keep the order of the whole list.
  assert.deepEqual(
    shown.map((x) => x.key),
    skills.filter((x) => shown.includes(x)).map((x) => x.key),
  )
  const ends = endsOf(skills, skills, folds([]))
  for (const { key } of hidden) assert.ok(!ends.some((e) => e.startsWith('skill-' + key)), key)
  assert.ok(ends.includes('skills') && ends.includes('skill-rule-z~'))
  // One that somebody opened keeps its row, and so do all with "All".
  assert.ok(rowsOf(skills, folds(['in-skill-' + hidden[0].key])).shown.includes(hidden[0]))
  assert.equal(rowsOf(skills, folds(['skills'])).hidden.length, 0)
  assert.deepEqual(endsOf([], [], folds([])), ['skills~'])
})
