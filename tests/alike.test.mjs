// What the page says about the things that the clients of a project do not have in common.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export { driftOf, sumUp } from './features/sync/model'",
      "export { apartOf } from './features/memory/apart'",
      "export { alikeSample, settleSample } from './demo/sync'",
    ].join('\n'),
    resolveDir: 'apps/ui/src',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { alikeSample, apartOf, driftOf, settleSample, sumUp } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

const side = (...clients) => ({ key: clients.join(), clients, places: [] })
const gap = (id, more) => ({
  ...{ id, area: 'instructions', scope: 'project', state: 'missing', title: id, sides: [side('codex')] },
  ...{ without: ['claude'], safe: true, choice: false, fate: 'make', status: 'open', ...more },
})
const sum = (gaps, own = ['claude', 'codex'], more = {}, auto = false) =>
  sumUp({ clients: ['claude', 'codex', 'opencode'], same: 1, gaps }, { events: [], ...more }, own, auto)
const ids = (list) => list.map((x) => x.id)

test('only what the clients of the project do not have in common is a difference', () => {
  const versions = [side('claude'), side('opencode')]
  const gaps = [
    gap('told'),
    gap('elsewhere', { sides: [side('claude', 'codex')], without: ['opencode'] }),
    gap('two', { state: 'differs', sides: versions, without: [], safe: false, choice: true }),
    gap('three', { state: 'differs', sides: versions, without: ['codex'], safe: false, choice: true }),
    gap('same', { state: 'copies', sides: [side('claude', 'codex')], without: ['opencode'] }),
  ]
  const { open, safe, choice, counts } = sum(gaps)
  // OpenCode does not work with this project, so nobody misses anything in it.
  assert.deepEqual(ids(open), ['told', 'three'])
  assert.deepEqual([safe, ids(choice)], [['told'], ['three']])
  assert.deepEqual(counts, [{ area: 'instructions', count: 2 }])
  assert.deepEqual(ids(sum(gaps, ['claude', 'codex', 'opencode']).open), [
    'told',
    'elsewhere',
    'two',
    'three',
  ])
  // Nobody can read a skill with a broken head, also not the client whose folder it is in.
  const broken = gap('broken', { area: 'skills', state: 'unread', without: [], safe: false })
  assert.deepEqual(ids(sum([broken]).open), ['broken'])
  assert.deepEqual(ids(sum([broken], ['claude']).open), [])
  // One client alone still has something to learn from the files of the others.
  assert.deepEqual(ids(sum(gaps, ['claude']).open), ['told'])
})

test('what is settled counts no longer, and can be taken back', () => {
  const freehand = { routes: [{ key: 'k1', name: 'docs', enabled: true }] }
  const solved = [
    { id: 'a', area: 'instructions', side: 'x' },
    { id: 's', area: 'servers', side: 'k1' },
  ]
  const gaps = [gap('a', { status: 'solved' }), gap('b', { status: 'left' })]
  const { open, settled } = sum(gaps, undefined, { freehand, sync: { solved } })
  assert.equal(open.length, 0)
  // Those that are still there come with their versions, so that another one can be chosen.
  assert.deepEqual(
    settled.map((x) => [x.title, x.by, x.alike, x.gap?.id, x.side]),
    [
      ['a', 'solve', true, 'a', 'x'],
      ['b', 'leave', false, 'b', undefined],
      // The service does not list a server any more that every client reaches.
      ['docs', 'solve', true, undefined, undefined],
    ],
  )
  // Somebody has turned it off again, so it is there, but nobody has it in common.
  freehand.routes[0].enabled = false
  const off = gap('s', { area: 'servers', status: 'solved' }),
    again = sum([off], undefined, { freehand, sync: { solved } })
  assert.deepEqual(again.settled, [
    { id: 's', area: 'servers', title: 's', by: 'solve', alike: false, gap: off, side: 'k1' },
  ])
})

test('with a rule only what it would guess is asked, and the rest says what becomes of it', () => {
  const gaps = [
    gap('told'),
    gap('even', { safe: false, choice: true, fate: 'ask' }),
    gap('server', { area: 'servers', fate: 'leave' }),
    gap('done', { status: 'solved', fate: 'ask' }),
  ]
  const { open, soon, stays, settled, safe, choice } = sum(gaps, undefined, undefined, true)
  assert.deepEqual([open, soon, stays, settled, choice].map(ids), [
    ['even'],
    ['told'],
    ['server'],
    ['done'],
    ['even'],
  ])
  assert.deepEqual(safe, [])
  const all = sum(gaps)
  assert.deepEqual([ids(all.open), all.soon, all.stays], [['told', 'even', 'server'], [], []])
})

test('the sample solves, leaves and takes back like the real one', () => {
  const routes = [{ key: '3'.repeat(32), name: 'docs', origin: 'opencode', enabled: false }]
  const a = { id: 'demo-0', rev: 1, events: [], freehand: { routes }, kit: { skills: [{}] } }
  const now = () => sumUp(alikeSample(a), a, ['claude', 'codex'], false)
  const first = now()
  assert.deepEqual([first.open.length, first.safe.length, first.choice.length], [6, 3, 3])
  assert.ok(first.open.every((g) => /^[0-9a-f]{16}$/.test(g.id)))
  settleSample(a, { op: 'syncSolve', picks: first.safe.map((gap) => ({ gap })) })
  assert.deepEqual([now().open.length, now().settled.length, routes[0].enabled], [3, 3, true])
  settleSample(a, { op: 'syncSolve', rest: 'newer' })
  assert.deepEqual([now().open.length, now().settled.length], [0, 6])
  // The other version can count as well, also afterwards.
  const { gap: two, side: used } = now().settled.find((x) => x.gap?.sides.length === 2),
    other = two.sides.find((s) => s.key !== used).key
  settleSample(a, { op: 'syncSolve', picks: [{ gap: two.id, side: other }] })
  assert.deepEqual([now().settled.length, now().settled.find((x) => x.id === two.id).side], [6, other])
  settleSample(a, { op: 'syncUndo', gaps: ids(now().settled) })
  assert.deepEqual([now().open.length, routes[0].enabled], [6, false])
  settleSample(a, { op: 'syncLeave', gap: first.open[0].id })
  assert.deepEqual([now().open.length, ids(now().settled)], [5, [first.open[0].id]])
  settleSample(a, { op: 'syncLeave', gap: first.open[0].id, back: true })
  assert.equal(now().open.length, 6)
})

test('the Overview warns about instructions and skills, with a rule only about what it would guess', () => {
  const versions = [side('claude'), side('codex')]
  const gaps = [
    gap('told'),
    gap('two', { state: 'differs', sides: versions, without: [], safe: false, choice: true }),
    gap('hard', { state: 'differs', sides: versions, without: [], safe: false, fate: 'ask' }),
    gap('skill', { area: 'skills' }),
    gap('server', { area: 'servers', fate: 'leave' }),
    gap('done', { status: 'solved' }),
  ]
  const drift = (auto, own = ['claude', 'codex']) =>
    driftOf({ clients: own, same: 0, gaps }, { events: [] }, own, auto)
  assert.deepEqual(drift(false), { instructions: 3, skills: 1, settled: 1 })
  assert.deepEqual(drift(true), { instructions: 1, skills: 0, settled: 4 })
  // Before the service has answered, nothing is known, so nothing is wrong.
  const none = { instructions: 0, skills: 0, settled: 0 }
  assert.deepEqual(driftOf(undefined, { events: [] }, ['claude'], false), none)
})

test('memories are apart only when a client of the project does not know them', () => {
  const list = [{ clients: ['claude'] }, { clients: ['claude', 'codex'] }, { clients: ['codex'] }]
  assert.deepEqual(apartOf(list, ['claude', 'codex']), { count: 2, without: ['claude', 'codex'] })
  assert.deepEqual(apartOf(list.slice(0, 2), ['claude', 'codex']), { count: 1, without: ['codex'] })
  assert.equal(apartOf(list.slice(1, 2), ['claude', 'codex']), undefined)
  assert.equal(apartOf(list.slice(0, 1), ['claude']), undefined)
  assert.equal(apartOf([], ['claude']), undefined)
  assert.equal(apartOf(undefined, ['claude', 'codex']), undefined)
})

test('in the sample a rule settles what is there, but no tie and no server', () => {
  const routes = [{ key: '3'.repeat(32), name: 'docs', origin: 'opencode', enabled: false }]
  const a = { id: 'demo-0', rev: 1, events: [], freehand: { routes }, kit: { skills: [{}] } }
  settleSample(a, { op: 'syncAuto', rule: 'newer' })
  const now = () => sumUp(alikeSample(a), a, ['claude', 'codex'], true)
  const { open, stays, settled } = now()
  assert.deepEqual(
    [open.map((g) => g.title), stays.map((g) => g.area)],
    [['release-notes'], ['servers']],
  )
  assert.deepEqual([settled.length, a.sync.rule, routes[0].enabled], [4, 'newer', false])
  // What the user takes back stays as it is. The rule would only solve it again.
  settleSample(a, { op: 'syncUndo', gaps: [settled[0].id] })
  assert.deepEqual([now().soon, now().settled.filter((x) => x.by === 'leave').length], [[], 1])
  settleSample(a, { op: 'syncAuto' })
  assert.equal(a.sync.rule, undefined)
})
