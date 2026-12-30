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
  ...{ without: ['claude'], safe: true, choice: false, status: 'open', ...more },
})
const sum = (gaps, own = ['claude', 'codex'], more = {}) =>
  sumUp({ clients: ['claude', 'codex', 'opencode'], same: 1, gaps }, { events: [], ...more }, own)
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
  assert.deepEqual([safe, choice], [['told'], 1])
  assert.deepEqual(counts, [{ area: 'instructions', count: 2 }])
  assert.deepEqual(ids(sum(gaps, ['claude', 'codex', 'opencode']).open), ['told', 'elsewhere', 'two', 'three'])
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
  assert.deepEqual(
    settled.map((x) => [x.title, x.by, x.alike]),
    [
      ['a', 'solve', true],
      ['b', 'leave', false],
      // The service does not list a server any more that every client reaches.
      ['docs', 'solve', true],
    ],
  )
  // Somebody has turned it off again, so it is there, but nobody has it in common.
  freehand.routes[0].enabled = false
  const again = sum([gap('s', { area: 'servers', status: 'solved' })], undefined, {
    freehand,
    sync: { solved },
  })
  assert.deepEqual(again.settled, [
    { id: 's', area: 'servers', title: 's', by: 'solve', alike: false },
  ])
})

test('the sample solves, leaves and takes back like the real one', () => {
  const routes = [{ key: '3'.repeat(32), name: 'docs', origin: 'opencode', enabled: false }]
  const a = { id: 'demo-0', rev: 1, events: [], freehand: { routes }, kit: { skills: [{}] } }
  const now = () => sumUp(alikeSample(a), a, ['claude', 'codex'])
  const first = now()
  assert.deepEqual([first.open.length, first.safe.length, first.choice], [5, 3, 2])
  assert.ok(first.open.every((g) => /^[0-9a-f]{16}$/.test(g.id)))
  settleSample(a, { op: 'syncSolve', picks: first.safe.map((gap) => ({ gap })) })
  assert.deepEqual([now().open.length, now().settled.length, routes[0].enabled], [2, 3, true])
  settleSample(a, { op: 'syncSolve', rest: 'newer' })
  assert.deepEqual([now().open.length, now().settled.length], [0, 5])
  settleSample(a, { op: 'syncUndo', gaps: ids(now().settled) })
  assert.deepEqual([now().open.length, routes[0].enabled], [5, false])
  settleSample(a, { op: 'syncLeave', gap: first.open[0].id })
  assert.deepEqual([now().open.length, ids(now().settled)], [4, [first.open[0].id]])
  settleSample(a, { op: 'syncLeave', gap: first.open[0].id, back: true })
  assert.equal(now().open.length, 5)
})

test('the Overview warns about instructions and skills, with a rule only about what no rule decides', () => {
  const versions = [side('claude'), side('codex')]
  const gaps = [
    gap('told'),
    gap('two', { state: 'differs', sides: versions, without: [], safe: false, choice: true }),
    gap('hard', { state: 'differs', sides: versions, without: [], safe: false }),
    gap('skill', { area: 'skills' }),
    gap('server', { area: 'servers' }),
    gap('done', { status: 'solved' }),
  ]
  const drift = (auto, own = ['claude', 'codex']) =>
    driftOf({ clients: own, same: 0, gaps }, { events: [] }, own, auto)
  assert.deepEqual(drift(false), { instructions: 3, skills: 1 })
  assert.deepEqual(drift(true), { instructions: 1, skills: 0 })
  // Before the service has answered, nothing is known, so nothing is wrong.
  assert.deepEqual(driftOf(undefined, { events: [] }, ['claude'], false), { instructions: 0, skills: 0 })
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

test('in the sample a rule settles what is there, and a server waits', () => {
  const routes = [{ key: '3'.repeat(32), name: 'docs', origin: 'opencode', enabled: false }]
  const a = { id: 'demo-0', rev: 1, events: [], freehand: { routes }, kit: { skills: [{}] } }
  settleSample(a, { op: 'syncAuto', rule: 'newer' })
  const { open } = sumUp(alikeSample(a), a, ['claude', 'codex'])
  assert.deepEqual([open.map((g) => g.area), a.sync.rule, routes[0].enabled], [['servers'], 'newer', false])
  settleSample(a, { op: 'syncAuto' })
  assert.equal(a.sync.rule, undefined)
})
