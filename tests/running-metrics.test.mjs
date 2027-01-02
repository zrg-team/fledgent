import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export { maxLive } from '@fledgent/contracts'",
      "export { sessionOf } from './ownRuns'",
      "export { groupSessions, originOf, treePort, morePort, rowOf } from './groups'",
      "export { count, endLabel, keepEnded, spotOf } from './model'",
      "export { programOf } from '../terminals/model'",
      "export { loadOf, groupsOf, wholeOf } from './resources'",
      "export { fileSummary, linesOf, orderedFiles } from './files'",
      "export { workList, workBatches, fileList, recordWork } from './useWork'",
    ].join('\n'),
    resolveDir: 'apps/ui/src/features/running',
    loader: 'ts',
  },
  plugins: [
    {
      name: 'no-live-client',
      setup(build) {
        build.onResolve({ filter: /\/services\/api$/ }, ({ path }) => ({ path, namespace: 'sample' }))
        build.onLoad({ filter: /.*/, namespace: 'sample' }, () => ({
          contents: 'export const running = {}, demo = false, native = false',
        }))
      },
    },
  ],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
})
const {
  maxLive,
  sessionOf,
  groupSessions,
  originOf,
  treePort,
  morePort,
  rowOf,
  count,
  endLabel,
  keepEnded,
  spotOf,
  programOf,
  loadOf,
  groupsOf,
  wholeOf,
  fileSummary,
  linesOf,
  orderedFiles,
  workList,
  workBatches,
  fileList,
  recordWork,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

test('project usage counts each process and the full load of a Fledgent run once', () => {
  const load = { cpu: 1, memory: 300, count: 4, threads: 6 }
  const run = sessionOf(
    { id: 'run', client: 'codex', op: 'testSkills', asked: [], since: 10, load },
    () => '',
  )
  const program = (pid, parent, task) => ({ pid, parent, task, cpu: 0.25, memory: 10, threads: 2 })
  const s = {
    id: 'terminal',
    terminal: null,
    tasks: [{ id: 'web' }],
    processes: [program(1, null, null), program(3, 2, 'web'), program(2, 1, 'web')],
  }
  assert.deepEqual(loadOf(run), load)
  assert.deepEqual(loadOf(s), { cpu: 0.75, memory: 30, count: 3, threads: 6 })
  assert.deepEqual(
    groupsOf(s)[1].list.map(({ p, depth }) => [p.pid, depth]),
    [
      [2, 0],
      [3, 1],
    ],
  )
  const cycle = [program(1, 2, null), program(2, 1, null)]
  assert.equal(groupsOf({ ...s, processes: cycle })[0].list.length, 2)
  const live = { programs: [{ load: { cpu: 2, memory: 20, count: 2, threads: 4 } }] }
  const total = wholeOf(live, [s, run, { ...run, ended: 20 }, { ...s, ended: 20 }])
  assert.deepEqual(total, { cpu: 3.75, memory: 350, count: 9, threads: 16 })
})

test('generated files stay separate and partial totals distinguish known zeroes from unknowns', () => {
  const t = (key, { count }) => [key, count]
  const generated = { path: 'Cargo.lock', made: true, more: 18, less: 3 }
  const image = { path: 'img.png', more: null, less: null }
  const code = { path: 'src/x.ts', more: 0, less: 3 }
  assert.deepEqual(fileSummary([generated], t).title, ['running.fileCount', 1])
  const mixed = fileSummary([image, generated, code], t)
  assert.deepEqual(mixed.title, ['running.files', 2])
  assert.deepEqual(mixed.lines, { more: 0, less: 3, partial: true })
  assert.deepEqual(linesOf([image]), { more: null, less: null, partial: false })
  assert.deepEqual(linesOf([code]), { more: 0, less: 3, partial: false })
  const small = [generated, image, code]
  assert.deepEqual(orderedFiles(small), small)
  const big = [
    ...small,
    ...Array.from({ length: 5 }, (_, i) => ({ ...code, path: 'src/' + i, more: i })),
  ]
  assert.equal(orderedFiles(big)[0].path, 'src/4')
  assert.equal(orderedFiles(big).at(-1), generated)
  assert.equal(big[0], generated)
})

test('log reads ignore reordered and duplicate windows and keep the right file owner first', () => {
  const session = (key) => ({ key, client: 'codex', files: [] })
  const selected = { ...session('Zed'), ended: 20 }
  const peer = { ...session('Zoe'), files: [{ path: 'app.ts' }] }
  const many = Array.from({ length: maxLive + 20 }, (_, i) => session('A' + i))
  const sessions = [...many, selected, session(null), peer, peer, { ...peer, client: 'claude' }]
  const asked = workList(sessions)
  assert.equal(asked.length, many.length + 2)
  assert.deepEqual(asked, workList(sessions.toReversed()))
  const batches = workBatches(asked)
  assert.deepEqual(
    batches.map((xs) => xs.length),
    [maxLive, 22],
  )
  assert.deepEqual(batches.flat(), asked)
  const file = fileList(selected, sessions, 'app.ts')
  assert.equal(file.length, maxLive)
  assert.deepEqual(file[0], { client: 'codex', key: 'Zed' })
  assert.deepEqual(
    file.slice(1, 3).map((s) => s.key),
    ['Zoe', 'Zoe'],
  )
  assert.deepEqual(file, fileList(selected, sessions.toReversed(), 'app.ts'))
})

test('a finished empty reply clears old results and a partial read leaves them intact', () => {
  const asked = [{ client: 'codex', key: 'a' }]
  const done = { ...asked[0], files: [{ path: 'a' }] }
  const complete = { sessions: [done], more: false }
  const pending = { sessions: [null], more: true }
  const missing = { sessions: [null], more: false }
  const first = recordWork(undefined, 'project', asked, complete)
  assert.equal(first.all.get('codex:a'), done)
  assert.equal(recordWork(first, 'project', asked, structuredClone(complete)), first)
  assert.equal(recordWork(first, 'project', asked, pending), first)
  assert.equal(recordWork(first, 'project', asked, missing).all.get('codex:a'), null)
  assert.equal(recordWork(first, 'next', asked, pending).all.size, 0)
})

const t = (key) => key
const session = (id, fields = {}) => ({
  id,
  state: 'idle',
  tree: null,
  terminal: null,
  tasks: [],
  past: [],
  files: [],
  ...fields,
})

test('Running names the host like the outside sessions list and prefers verified terminal IDs', () => {
  for (const app of ['wu', 'code', 'code - insiders', 'cursor', 'electron']) {
    const host = originOf({ host: 'app', app }, t)
    assert.equal(host.name, programOf(app))
    assert.ok(!host.id.includes(' '))
  }
  assert.equal(originOf({ app: 'wu', host: 'terminal' }, t).name, 'Wu')
  assert.equal(originOf({ app: 'wu', terminal: 'here' }, t).name, 'Fledgent')
  assert.equal(originOf({ host: 'agent', app: 'wu' }, t).name, 'running.hostAgent')
  assert.equal(originOf({ host: 'app', app: null }, t).name, 'running.hostUnknown')
  assert.equal(originOf({ host: 'terminal' }, t).name, 'running.hostTerminal')
})

test('checkouts with the same branch stay separate, even after a tree disappears', () => {
  const trees = ['a', 'b'].map((id) => ({ id, branch: 'same', path: '/trees/' + id }))
  const list = [
    session('s1', { tree: 'b', app: 'wu' }),
    session('s2', { tree: 'a', app: 'wu' }),
    session('s3', { tree: 'gone' }),
    session('private', { terminal: 'private' }),
    session('main', { terminal: 'here' }),
  ]
  const { places, hosts } = groupSessions(list, trees, t)
  assert.deepEqual(
    places.map((p) => p.id),
    ['project', treePort('b'), treePort('a'), treePort('gone'), 'runs'],
  )
  assert.equal(places[3].missing, 'gone')
  assert.deepEqual(
    hosts.map((h) => [h.name, h.count]),
    [
      ['Wu', 2],
      ['running.hostUnknown', 1],
      ['Fledgent', 2],
    ],
  )
  assert.equal(spotOf(list[2], '/root', trees), null)
  assert.equal(spotOf(list[3], '/root', trees), null)
  assert.equal(spotOf({ ...list[0], folder: 'src' }, '/root', trees).path, '/trees/b/src')
})

test('large groups retain counts, all waiting sessions, selected details and links to folded sessions', () => {
  const list = Array.from({ length: 24 }, (_, i) =>
    session('s' + i, { app: i === 8 ? 'wu' : 'cursor', state: i === 19 ? 'waiting' : 'working' }),
  )
  const {
    places: [place],
    hosts,
  } = groupSessions(list, [], t, new Set(), 's17')
  assert.deepEqual(place.sessions, ['s0', 's1', 's2', 's3', 's4', 's5', 's17', 's19'])
  assert.equal(place.count, 24)
  assert.equal(place.more, 16)
  assert.deepEqual(hosts[1].sessions, [morePort('project')])
  const open = groupSessions(list, [], t, new Set(['project']), 's17')
  assert.equal(open.places[0].sessions.length, 24)
  assert.deepEqual(open.hosts[1].sessions, ['s8'])
  assert.equal(groupSessions(list.slice(0, 10), [], t).places[0].more, 0)
})

test('the map keeps schedules and their owners visible before any expansion', () => {
  const commands = Array.from({ length: 6 }, (_, i) => ({ id: 'cmd' + i, kind: 'command' }))
  const tasks = [
    ...commands,
    { id: 'flow', kind: 'workflow' },
    { id: 'agent', kind: 'agent', parent: 'flow' },
    { id: 'nested', kind: 'timer', parent: 'agent' },
    { id: 'direct', kind: 'timer' },
    { id: 'past', kind: 'timer', ended: 1 },
  ]
  const owner = session('owner', { tasks })
  const list = Array.from({ length: 12 }, (_, i) => session('s' + i))
  const old = session('old', { tasks: [tasks.at(-1)] })
  const {
    places: [place],
  } = groupSessions([...list, owner, old], [], t)
  assert.ok(place.sessions.includes('owner'))
  assert.ok(!place.sessions.includes('old'))
  assert.equal(place.more, 7)

  const row = rowOf(owner, false)
  const ids = (row) => row.shown.flatMap(({ task, kids }) => [task.id, ...kids.map((k) => k.task.id)])
  assert.deepEqual(ids(row), ['flow', 'agent', 'nested', 'direct', 'cmd0', 'cmd1', 'cmd2'])
  assert.equal(row.more, 4)
  assert.equal(rowOf(owner, false, 'nested').expanded, false)
  assert.equal(rowOf(owner, false, 'cmd5').expanded, true)
  assert.deepEqual(ids(rowOf(owner, true)).sort(), tasks.map((task) => task.id).sort())
})

test('departing rows leave totals immediately, retain their real outcome and expire', () => {
  const task = { id: 'job', kind: 'command', since: 100 }
  const old = [session('s', { tasks: [task] }), session('gone', { state: 'working', app: 'wu' })]
  const live = {
    at: 1000,
    sessions: [session('s', { state: 'unknown', past: [{ ...task, ended: 900, failed: true }] })],
  }
  const kept = keepEnded(old, live)
  assert.deepEqual(count(kept), { working: 0, waiting: 0, resting: 0, unknown: 1, kinds: [] })
  assert.equal(groupSessions(kept, [], t).places[0].count, 1)
  assert.equal(endLabel(kept[0].tasks[0]), 'terminals.mood_failed')
  assert.equal(endLabel(task), 'running.state_ended')
  assert.equal(task.ended, undefined)
  assert.deepEqual(keepEnded(kept, { ...live, at: 7000 }), live.sessions)
})

test('a partial task tree keeps orphans, cycles and deep work reachable alongside files and servers', () => {
  const tasks = ['orphan', 'kid', 'deep', 'next', 'last', 'cycle1', 'cycle2'].map((id, i) => ({
    id,
    kind: 'command',
    parent: ['missing', 'orphan', 'kid', 'deep', 'next', 'cycle2', 'cycle1'][i],
  }))
  const s = session('s', { tasks: [...tasks, { id: 'mcp', kind: 'server' }], files: [{ path: 'code' }] })
  const row = rowOf(s, false)
  assert.equal(row.more, 4)
  assert.equal(row.shown[0].kids.length, 2)
  assert.equal(row.to, 's/orphan s/:more~ s/:files~ s/:servers~')
  assert.equal(rowOf(s, false, 'unrelated').expanded, false)
  assert.equal(rowOf(s, false, 'kid').expanded, false)
  const selected = rowOf(s, false, 'last')
  assert.equal(selected.expanded, true)
  assert.deepEqual(
    selected.shown.flatMap((b) => [b.task.id, ...b.kids.map((k) => k.task.id)]),
    tasks.map((x) => x.id),
  )
})

test('a task can use another worktree without moving or counting its parent again', () => {
  const tasks = [
    { id: 'active', tree: 'b' },
    { id: 'past', tree: 'b', ended: 1 },
    { id: 'own', tree: 'a' },
  ]
  const trees = ['a', 'b'].map((id) => ({ id, branch: id, path: '/tmp/' + id }))
  const { places, hosts } = groupSessions([session('first', { tree: 'a', tasks })], trees, t)
  assert.equal(hosts[0].count, 1)
  assert.deepEqual(
    places.map((p) => [p.tree.id, p.count, p.linked]),
    [
      ['a', 1, []],
      ['b', 0, ['first']],
    ],
  )
})
