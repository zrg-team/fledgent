// The project summary, the Overview map and the Grown page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "import { renderToStaticMarkup } from 'react-dom/server.edge'",
      "import { I18nProvider } from './i18n/I18nProvider'",
      "import { SkillWarning } from './features/grow/SkillWarning'",
      "import { StatePill } from './features/grown/Rail'",
      "import { ErrorNotice } from './app/ErrorNotice'",
      "import { Projects } from './features/projects/Projects'",
      "import { Allowance, WorkCount } from './features/clients/ClientHealth'",
      "export { taskIndex, workload } from './features/clients/work'",
      "import { AgentNode } from './features/grown/AgentNode'",
      'export const draw = (node, props) => {',
      '  const Component = { Allowance, WorkCount, warning: SkillWarning, pill: StatePill, error: ErrorNotice, projects: Projects }[node] ?? AgentNode',
      '  return renderToStaticMarkup(<I18nProvider><Component {...props}/></I18nProvider>)',
      '}',
      "export * from './features/grown/growing'",
      "export { endsOf, rowsOf } from './features/overview/shown'",
      "export { weeklyUsage, bytesOf } from './features/overview/model'",
      "export { progressOf } from './features/overview/progress'",
      "export { recent } from './lib/dates'",
      "export { waysOf } from './features/grown/ways'",
      "export { createTranslator, loadLocale } from '@fledgent/i18n'",
      "export { maxOwnRules } from '@fledgent/contracts'",
    ].join('\n'),
    resolveDir: 'apps/ui/src',
    loader: 'tsx',
  },
  jsx: 'automatic',
  // Start the UI in sample mode without a desktop or a browser.
  banner: {
    js: `const window = { addEventListener() {} }
         const document = { documentElement: { dataset: { demo: "yes" } } }
         const location = { hash: "" }`,
  },
  define: { 'navigator.languages': '["en"]' },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
})
const {
  taskIndex,
  workload,
  createTranslator,
  draw,
  endsOf,
  grownCount,
  growingOf,
  maxOwnRules,
  originOf,
  rowsOf,
  waysOf,
  weeklyUsage,
  bytesOf,
  progressOf,
  recent,
  loadLocale,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
await loadLocale('en')
const t = createTranslator('en')

test('the summary counts only this project and seven local days, keeping unpriced usage visible', () => {
  const days = recent(8)
  const row = (agent, day, kind = 'estimated', usd = 2) => ({
    agent,
    day,
    kind,
    usd,
    input: 10,
    output: 6,
    read: 4,
    write: 2,
    calls: 1,
  })
  const rows = [
    row('project', days[0]),
    row('project', days[1]),
    row('project', days[7], 'unknown', 0),
    row('other', days[7]),
    row(undefined, days[7]),
  ]
  assert.equal(weeklyUsage({ at: null, rows: [] }, 'project'), undefined)
  const { tokens, amount, unknown } = weeklyUsage({ at: Date.now(), rows }, 'project')
  assert.deepEqual([tokens, amount, unknown], [44, 2, 1])
  assert.equal(
    bytesOf(
      {
        rows: [
          { agent: 'project', bytes: 20 },
          { agent: 'other', bytes: 15 },
        ],
      },
      'project',
    ),
    20,
  )
  assert.equal(bytesOf(undefined, 'project'), undefined)
})

test('task progress follows custom stages, missing dependencies and the order within each priority', () => {
  const columns = [
    { id: 'review', stage: 'in-progress' },
    { id: 'shipped', stage: 'done' },
  ]
  const task = (name, state, needs = [], priority = 'Medium') => ({ name, state, needs, priority })
  const { first, ...counts } = progressOf(
    [
      task('a', 'shipped', ['missing']),
      task('b', 'none', ['missing'], 'Urgent'),
      task('c', 'review', ['a']),
      task('d', 'review', ['c'], 'High'),
      task('e', 'review'),
    ],
    columns,
  )
  assert.deepEqual(counts, { total: 5, done: 1, working: 3, todo: 1, blocked: 2 })
  assert.deepEqual(
    first.map((x) => [x.task.name, x.blocked]),
    [
      ['d', true],
      ['c', false],
    ],
  )
  assert.deepEqual(progressOf([], columns).first, [])
})

const note = (id, text, more) => ({
  id,
  text,
  source: 'history',
  sessions: ['claude-1', 'codex-2'],
  ...more,
})
const project = ({ rules = [], skills = [], checks = [], ...more } = {}) => ({
  ...{ rev: 1, pending: [], events: [], documents: { files: {}, drafts: [], at: 1 } },
  settings: {},
  policy: { skills, rules, checks, automatic: [] },
  ...more,
})
const list = (a) => growingOf(a, waysOf(a, t), t)
const says = (a) => list(a).map((x) => [x.key, x.state, x.has])

test('an unreadable project shows its name, folder and problem with no actions', () => {
  const unreadable = [{ name: 'archive', root: '/old/site', problem: { code: 'projectJson' } }]
  const ctx = {
    db: { agents: [], unreadable },
    terminals: { list: [] },
    outside: { list: [] },
  }
  const card = draw('projects', { ctx, ready: true }).match(/<article.*?<\/article>/)?.[0]
  assert.match(card, /archive/)
  assert.ok(card.includes('/old/site') && card.includes(t('errors.projectJson')))
  assert.doesNotMatch(card, /<button|<a |<input|tabindex/i)
})

test('Grown shows all 24 skills, including the ones added by hand', () => {
  const skills = Array.from({ length: 24 }, (_, i) => ({
    name: 'skill-' + i,
    description: 'Skill ' + i,
    origin: 'resource',
    source_trajectories: [],
    body: 'Steps',
    auto: i < 12,
  }))
  const a = project({ skills })
  const hub = draw('grown', {
    ctx: { a },
    all: skills.map(() => ({ scores: [], used: 0 })),
    skills: list(a),
    port: () => ({}),
  })
  assert.equal(hub.match(/data-s="added"/g)?.length, 24)
  assert.equal(grownCount(a, t), 24)
  assert.deepEqual(new Set(list(a).map((x) => x.key)), new Set(skills.map((s) => s.name)))
})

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

const withSkills = (count, allowed) => ({
  policy: { skills: Array.from({ length: count }, (_, i) => ({ name: 's' + i })) },
  settings: { allowMoreSkills: allowed },
})

test('the choice about skill 13 is only where a skill is about to be added, in both languages', async () => {
  const render = (count, adds, allowed) =>
    draw('warning', { ctx: { a: withSkills(count, allowed) }, adds })
  // A project that simply has 12 skills is told nothing.
  assert.equal(render(12, 0), '')
  assert.equal(render(11, 1), '')
  assert.match(render(12, 1), /0\.21\.0/)
  assert.match(render(12, 1), /<button/)
  assert.match(render(11, 2), /0\.21\.0/)
  assert.equal(render(11, 1, false), '')
  assert.match(render(12, 1, false), /0\.21\.0/)
  assert.equal(render(12, 1, true), '')
  assert.equal(render(13, 1), '')
  await loadLocale('vi')
  for (const locale of ['en', 'vi']) {
    const warning = createTranslator(locale)('errors.skillCompatibility')
    assert.match(warning, /0\.21\.0/)
    assert.match(warning, /13/)
    assert.match(warning, locale === 'vi' ? /dự án/ : /projects/)
  }
})

test('a draft that waits for room says so in the list, and the others do not', () => {
  const t = createTranslator('en')
  const draft = (name) => ({
    name,
    description: name,
    body: '## ' + name,
    source_trajectories: ['docs/a.md#L1'],
    origin: 'resource',
  })
  const held = (count, { allowed, name = 'new' } = {}) => {
    const a = withSkills(count, allowed)
    a.policy.skills = a.policy.skills.map((s) => ({ ...draft(s.name) }))
    return waysOf({ ...a, rev: 1, documents: { drafts: [draft(name)] } }, t).find((w) => w.key === name)
  }
  assert.equal(held(12).held, true)
  assert.match(draw('pill', { w: held(12) }), /Waits for your OK/)
  for (const w of [held(11), held(12, { allowed: true }), held(12, { name: 's0' }), held(13)]) {
    assert.ok(!w.held)
    assert.doesNotMatch(draw('pill', { w }), /Waits for your OK/)
  }
})

test('a refused change, such as an undo to 13 skills, offers the choice beside the reason', () => {
  const error = { code: 'skillCompatibility', text: 'No room' }
  assert.match(draw('error', { error, clear() {}, allow() {} }), /Allow more than 12 skills/)
  assert.doesNotMatch(draw('error', { error: 'Other', clear() {}, allow() {} }), /Allow more/)
})

test('each client counts a shared task once across several linked runs and resumes', () => {
  const first = { client: 'codex', id: 'a', key: 'one' }
  const second = { client: 'codex', id: 'b' }
  const other = { client: 'claude', id: 'a', key: 'one' }
  const index = taskIndex([
    { name: 'shared', runs: [first, second, other] },
    { name: 'resumed', runs: [first] },
    { name: 'old', runs: [{ client: 'claude', id: 'old' }] },
    { name: 'assigned', owners: ['codex'], runs: [] },
  ])
  const counts = workload(index, [
    { ...first, terminal: 'new', state: 'working' },
    { ...second, terminal: 'b', state: 'waiting' },
    { ...other, state: 'idle' },
    { client: 'claude', terminal: 'unrelated', state: 'working' },
  ])
  assert.deepEqual(counts.codex, { total: 2, active: 2, sessions: 2 })
  assert.deepEqual(counts.claude, { total: 2, active: 0, sessions: 2 })
  assert.deepEqual(counts.opencode, { total: 0, active: 0, sessions: 0 })
  const show = (status) => draw('WorkCount', { c: 'codex', work: { status, live: true, counts } })
  assert.match(show('ready'), /2 tasks.*2 active.*2 sessions/)
  assert.match(show('off'), /Tasks is off.*2 sessions/)
  assert.doesNotMatch(show('loading') + show('error'), /\d+ tasks/)
})

test('client health shows credit alongside current limits and distinguishes zero from unavailable', () => {
  const now = Date.now()
  const plan = { client: 'codex', asks: true, at: now }
  const show = (part, asking = false) =>
    draw('Allowance', { c: plan.client, plans: [{ ...plan, ...part }], asking, ctx: {} })
  const week = { minutes: 10080, resets: now + 60000, used: 73 }
  const credit = { currency: 'USD', balance: 0, unlimited: false }
  assert.match(show({ windows: [week], credit }), /Weekly.*27\.0% left.*Extra credit.*\$0.* left/)
  assert.match(show({ windows: [{ ...week, used: 101 }] }), /0\.0% left/)
  assert.match(show({ windows: [week], failed: true }), /As of/)
  assert.match(show({ credit: { unlimited: true } }), /Unlimited/)
  assert.match(show({ windows: [{ ...week, used: null }] }, true), /Checking/)
  assert.match(show({ windows: [{ ...week, resets: now - 1 }] }), /Credit unavailable/)
  assert.match(show({ asks: false }, true), /Credit unavailable/)
})
