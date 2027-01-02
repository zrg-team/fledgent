// The page that adds a project: what it makes of a look at the folder, and what it asks to be saved.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export * from './features/setup/model'",
      "export { apart, askOf, fixText, outcome, settledBy, valueOf } from './features/setup/words'",
      "export { changesOf, choicesOf, saidIn } from './features/setup/finish'",
      "export { sampleFound, sampleLook, sampleSync, simulate } from './demo/simulate'",
      "export { SyncUndo, SyncSolve, SetUp } from '@fledgent/contracts'",
      "export { catalogs, createTranslator } from '@fledgent/i18n'",
      "export { en } from '../../../packages/i18n/locales/en'",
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
const ui = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
ui.catalogs.en = ui.en
const t = ui.createTranslator('en')

const side = (text, clients, at) => ({
  key: text,
  clients,
  places: [{ file: 'A.md', line: 1 }],
  text,
  at,
})
const gap = (id, texts, more) => ({
  ...{ id, area: 'instructions', scope: 'project', state: 'differs', title: texts[0], how: 'tell' },
  sides: texts.map((text, i) => side(text, i ? ['codex', 'opencode'] : ['claude'], 10 - i)),
  ...{
    without: [],
    safe: false,
    choice: true,
    by: { newer: 0, most: 1, codex: 1 },
    status: 'open',
    ...more,
  },
})
const look = (gaps, more) => ({
  ...{ root: '/shop', name: 'shop', memories: {}, guides: [] },
  found: { path: '/shop', name: 'shop', clients: [], sessions: 0, used: 0, memories: 0 },
  sync: { clients: ['claude', 'codex', 'opencode'], same: 4, gaps },
  ...more,
})
const plan = (gaps, more) => ({ ...ui.start(ui.foundOf(look(gaps), 0.1), 'shop'), ...more })
const port = gap('a', ['- The dev server runs on port 3000.', '- The dev server runs on port 5173.'])

test('the words that differ stand for the whole entry', () => {
  const parts = (...texts) => ui.apart(texts).parts
  assert.deepEqual(parts('- Runs on port 3000.', 'Runs on port 5173.'), ['3000', '5173'])
  assert.deepEqual(parts('Run `npm test` first', 'Run `pnpm test` first'), ['npm', 'pnpm'])
  // One of them only says less. It still has to say something.
  assert.deepEqual(parts('Never deploy', 'Never deploy on a Friday'), ['deploy', 'deploy on a Friday'])
  assert.deepEqual(parts('Tabs', 'Two spaces'), ['Tabs', 'Two spaces'])
  assert.equal(ui.askOf(t, port), 'The dev server runs on port …?')
  assert.equal(ui.askOf(t, gap('b', ['Tabs', 'Two spaces'])), t('setup.askWhat_instructions'))
  assert.equal(ui.valueOf(t, port, port.sides[1]), '5173')
  assert.deepEqual(
    [0, 'leave'].map((x) => ui.outcome(t, port, x)),
    ['3000', t('setup.staysApart')],
  )
})

test('a look at a folder says who knows it, and only what really differs', () => {
  const gaps = [
    port,
    gap('b', ['x', 'x'], { state: 'copies' }),
    gap('c', ['x', 'y'], { status: 'solved' }),
  ]
  const guides = [
    { label: 'AGENTS.md', clients: ['codex', 'opencode'], scope: 'project' },
    { label: '~/.claude/CLAUDE.md', clients: ['claude'], scope: 'user' },
  ]
  const found = ui.foundOf(look(gaps, { guides, memories: { codex: 3, claude: 1 } }), 0.2)
  assert.deepEqual(
    found.list.map((x) => x.id),
    ['a'],
  )
  assert.deepEqual([found.known, found.memories, found.fresh], [['codex', 'opencode'], 4, false])
  // Nobody has worked here, and what differs is only in the settings of the user.
  const user = gap('u', ['x', 'y'], { scope: 'user' })
  assert.equal(ui.foundOf(look([user]), 0).fresh, true)
  const { autos, step } = ui.start(ui.foundOf(look([user]), 0), 'shop')
  assert.deepEqual([autos.memories, autos.sync, step], [false, true, 'basics'])
})

test('one rule decides where nothing shows what is right, and the user where they want to', () => {
  const sure = gap('s', ['npm', 'pnpm'], {
      safe: true,
      choice: false,
      likely: { side: 1, why: 'project' },
    }),
    stuck = gap('k', ['1', '2'], { how: undefined, choice: false }),
    three = plan([port, sure, stuck])
  const answers = (p) => p.from.list.map((x) => ui.answerOf(p, x))
  assert.deepEqual(answers(three), [0, 1, 'leave'])
  assert.deepEqual(answers({ ...three, rule: 'most' }), [1, 1, 'leave'])
  assert.deepEqual(answers({ ...three, answers: { a: 'leave', s: 0 } }), ['leave', 0, 'leave'])
  // The button names exactly those that it settles.
  assert.equal(ui.fixText(t, three), 'Fix 2 automatically')
  assert.equal(ui.fixText(t, plan([port, sure])), 'Fix all 2 automatically')
  assert.equal(ui.fixText(t, plan([stuck])), t('setup.next'))
  assert.equal(
    ui.settledBy(t, three),
    '1 was clear. For 1 the newer one counts. 1 stays as it is, to be safe.',
  )
})

test('one request has everything that was chosen', () => {
  const chosen = plan([port, gap('b', ['x', 'y']), gap('c', ['x', 'y'])], { fixed: true })
  const asked = ui.choicesOf(
    { ...chosen, answers: { a: 1, b: 'leave' } },
    ['claude', 'codex'],
    'English',
  )
  assert.deepEqual(asked, {
    clients: ['claude', 'codex'],
    // The rest follows the rule, so nobody has to name it.
    picks: [{ gap: 'a', side: port.sides[1].key }],
    left: ['b'],
    alike: true,
    // The first one only changes when something is loaded. Bash waits until somebody turns it on.
    onDemand: true,
    freehand: false,
    // Messages can start turns in other sessions, so they wait for the user as well.
    messages: false,
    rest: 'newer',
    tidy: { language: 'English' },
  })
  const off = {
    sync: false,
    sessions: true,
    memories: false,
    onDemand: false,
    freehand: false,
    messages: true,
  }
  const fresh = ui.start(ui.nothing('/new'), 'new')
  const other = ui.choicesOf(
    { ...fresh, autos: off, about: ' A shop. ', added: ['Ask first', 'Small steps'] },
    ['codex'],
    'English',
  )
  assert.deepEqual(other, {
    ...{ clients: ['codex'], picks: [], left: [], alike: false, sessions: true },
    ...{ onDemand: false, freehand: false, messages: true },
    instructions: 'A shop.\n\n- Ask first\n- Small steps',
  })
  assert.equal(ui.saidIn({ about: 'x'.repeat(9000), added: [] }).length, 6000)
})

test('what is changed after that takes the old answer back first', () => {
  const gaps = Array.from({ length: 1200 }, (_, i) => gap('g' + i, ['x' + i, 'y' + i])),
    before = plan(gaps, { fixed: true })
  assert.deepEqual(ui.changesOf(before, before), [])
  assert.deepEqual(ui.changesOf(before, { ...before, answers: { g1: 1, g2: 'leave' } }), [
    { op: 'syncUndo', gaps: ['g1', 'g2'] },
    { op: 'syncSolve', picks: [{ gap: 'g1', side: 'y1' }] },
  ])
  // Another rule changes all of them, and no request is too long for the service.
  const all = ui.changesOf(before, { ...before, rule: 'most' })
  assert.deepEqual(
    all.map((r) => [r.op, (r.gaps ?? r.picks).length]),
    ['syncUndo', 'syncSolve'].flatMap((op) => [500, 500, 200].map((n) => [op, n])),
  )
})

test('the sample has folders of every kind, and sets one up', async () => {
  const found = await ui.sampleFound(),
    root = '~/Work/client-portal'
  assert.ok(found.length > 6 && found.every((f, i) => !i || f.used <= found[i - 1].used))
  const seen = ui.foundOf(await ui.sampleLook(root), 0)
  assert.ok(seen.list.length > 200)
  const ids = seen.list.map((x) => x.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.every((id) => /^[0-9a-f]{16}$/.test(id)))
  const { agents } = ui.simulate({ op: 'create', root, name: 'client-portal', client: 'claude' }),
    a = agents.at(-1)
  const all = ui.choicesOf({ ...ui.start(seen, a.name), fixed: true }, seen.clients, 'English')
  const now = ui.simulate({ op: 'setUp', id: a.id, version: a.version, ...all }).agents.at(-1)
  assert.deepEqual([now.sync.share, now.sync.rule, now.memoryAuto], [true, 'newer', true])
  assert.ok(Object.values(now.profiles).every((p) => p.state === 'ready'))
  const open = ui.sampleSync(a.id).gaps.filter((g) => g.status === 'open')
  assert.deepEqual(
    open.map((g) => g.title),
    ['sentry'],
  )
  assert.equal(now.events[0].kind, 'setUp')
  assert.equal(now.events[0].detail, String(seen.list.length - 1))
  assert.ok(!(await ui.sampleFound()).some((f) => f.path === root))
})
