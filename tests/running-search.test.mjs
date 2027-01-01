import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { searchNodes } from './searchNodes'
      export { combine, explain, scopeOf, searchPlan, sourcesOf } from './searchMatches'
      export { treePort } from './groups'
      export { taskPort, filesPort, serversPort } from './nodes'
      export { createTranslator } from '@fledgent/i18n'
    `,
    resolveDir: 'apps/ui/src/features/running',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const {
  searchNodes,
  treePort,
  taskPort,
  filesPort,
  serversPort,
  createTranslator,
  combine,
  explain,
  scopeOf,
  searchPlan,
  sourcesOf,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const en = createTranslator('en')
const vi = createTranslator('vi')
const session = (id, more = {}) => ({
  id,
  client: 'codex',
  state: 'working',
  host: 'app',
  app: 'wu',
  tasks: [],
  files: [],
  steps: [],
  processes: [],
  ...more,
})
const task = (id, kind, more = {}) => ({ id, kind, title: id, phases: [], steps: [], ...more })
const tree = { id: 't 1', branch: 'feature/find', path: 'C:/Work/shop-search' }
const live = { trees: [tree], programs: [], branch: 'main' }
const nodesOf = (sessions, t = en, extra = {}) =>
  searchNodes('C:/Work/shop', { ...live, ...extra }, sessions, t)
const get = (nodes, id) => {
  const node = nodes.find((n) => n.id === id)
  assert.ok(node, id)
  return node
}
const parents = (nodes, id) => get(nodes, id).parents.map((n) => nodes[n].id)

test('folded work keeps its real port, checkout, app and full task ancestry', () => {
  const old = session('old', { ended: 42, app: 'stale' })
  const s = session('s', {
    tree: tree.id,
    folder: 'src/app',
    branch: tree.branch,
    title: 'Sửa đăng nhập',
    key: 'unique-thread',
    prompt: 'Find cookies',
    name: 'shop-7',
    member: { name: 'Hạnh', role: 'tester', prompt: 'private-profile' },
    state: 'waiting',
    model: 'gpt-5',
    steps: [{ act: 'read', label: 'Review routes', took: 25 }],
    tasks: [
      task('child', 'command', { parent: 'review', detail: 'pnpm vitest', port: 5173, line: 'RERUN 2' }),
      task('review', 'agent', { parent: 'workflow', model: 'helper' }),
      task('workflow', 'workflow'),
      task('timer', 'timer'),
      task('monitor', 'monitor'),
      task('stale', 'command', { ended: 1 }),
      task('pg', 'server'),
      task('docs', 'server'),
    ],
    files: Array.from({ length: 1500 }, (_, i) => ({
      path: 'src/checkout/components/editor-' + i + '.tsx',
    })),
    processes: [
      { task: 'child', pid: 3211, name: 'node', command: 'node vitest' },
      { task: 'pg', pid: 54, name: 'psql' },
      { task: null, pid: 20, name: 'codex' },
    ],
  })
  const many = Array.from({ length: 15 }, (_, i) => session('tab' + i, { tree: tree.id }))
  const nodes = nodesOf([old, ...many, s], vi)
  const base = ['folder', 'app:wu', treePort(tree.id), 's']
  assert.equal(new Set(nodes.map((x) => x.id)).size, nodes.length)
  assert.deepEqual(parents(nodes, taskPort('s', 'child')), [...base, 's/workflow', 's/review'])
  assert.deepEqual(parents(nodes, filesPort('s')), base)
  assert.deepEqual(parents(nodes, serversPort('s')), base)
  assert.equal(get(nodes, 'app:wu').fields.app, 'Wu')
  assert.equal(get(nodes, treePort(tree.id)).fields.branch, 'feature/find')
  const owner = get(nodes, 's')
  assert.equal(owner.session, 's')
  assert.equal(owner.fields.app, undefined)
  assert.equal(owner.fields.branch, undefined)
  assert.match(owner.fields.path, /shop-search\/src\/app/)
  assert.match(owner.fields.member, /Hạnh/)
  assert.match(owner.fields.state, /Cần bạn/)
  assert.match(owner.fields.state, /waiting/)
  assert.match(owner.fields.client, /Codex/)
  assert.equal(owner.fields.model, 'gpt-5')
  assert.equal(owner.fields.pid, '20')
  for (const text of [s.name, s.title, s.prompt, s.key, s.steps[0].label])
    assert.ok(owner.fields.session.includes(text))
  const child = get(nodes, 's/child')
  assert.deepEqual([child.session, child.task], ['s', 'child'])
  assert.equal(child.fields.pid, '3211')
  assert.equal(child.fields.program, 'node')
  assert.equal(child.fields.port, '5173')
  assert.match(child.fields.command, /pnpm vitest\nRERUN 2\nnode vitest/)
  const files = get(nodes, filesPort('s'))
  assert.ok(files.fields.file.endsWith('editor-1499.tsx'))
  assert.equal(files.fields.session, undefined)
  const servers = get(nodes, serversPort('s'))
  assert.equal(servers.fields.pid, '54')
  assert.match(servers.fields.mcp, /pg\ndocs/)
  assert.doesNotMatch(JSON.stringify(nodes), /private-profile|stale/)
})

test('private runs, linked checkouts and outside programs have distinct owners', () => {
  const nodes = nodesOf(
    [
      session('run', { terminal: 'run', app: 'unused' }),
      session('s', { app: 'code', tasks: [task('helper', 'agent', { tree: tree.id })] }),
    ],
    en,
    {
      programs: [
        { label: 'npm run dev', pid: 12, port: 80 },
        { label: 'build', pid: 123, port: 801 },
      ],
    },
  )
  assert.deepEqual(parents(nodes, 'run'), ['folder', 'host:fledgent', 'runs'])
  assert.match(get(nodes, 'runs').fields.folder, /Fledgent/)
  assert.match(get(nodes, 'app:code').fields.app, /VS Code/)
  assert.deepEqual(parents(nodes, 's/helper'), ['folder', 'app:code', 'project', 's', treePort(tree.id)])
  const outside = get(nodes, 'outside')
  assert.deepEqual(parents(nodes, 'outside'), ['folder'])
  assert.equal(outside.fields.port, '80\n801')
  assert.equal(outside.fields.pid, '12\n123')
  assert.match(outside.fields.command, /npm run dev/)
})

test('clock ticks and resource updates do not invalidate an active search', () => {
  const read = (n) =>
    nodesOf(
      [
        session('one', {
          since: n,
          load: { memory: n },
          beat: [n],
          doing: { act: 'run', label: 'pnpm compile', at: n },
          tasks: [task('run', 'monitor', { since: n, load: { cpu: n } })],
        }),
      ],
      en,
      { at: n },
    )
  assert.deepEqual(read(12), read(98))
})

test('very deep or cyclic task records keep bounded, backward-only context', () => {
  const tasks = Array.from({ length: 600 }, (_, i) =>
    task('step' + i, 'agent', { parent: 'step' + (i - 1) }),
  )
  tasks[0].parent = 'step599'
  const nodes = nodesOf([session('s', { tasks })])
  assert.equal(nodes.filter((n) => n.task).length, 600)
  nodes.forEach((node, i) => {
    if (!node.parents) return
    assert.ok(node.parents.length <= 20)
    assert.ok(node.parents.every((j) => j < i))
  })
  assert.ok(parents(nodes, 's/step599').includes('s/step598'))
})

test('large prompts and command details cannot corrupt Unicode or hide the current output', () => {
  const prompt = 'x'.repeat(1023) + '🚀'
  const nodes = nodesOf([
    session('s', { prompt, tasks: [task('c', 'command', { detail: prompt.repeat(5), line: 'ready' })] }),
  ])
  assert.ok(get(nodes, 's').fields.session.isWellFormed())
  const command = get(nodes, 's/c').fields.command
  assert.ok(command.isWellFormed())
  assert.ok(command.endsWith('ready'))
})

test('search separates node filters from conversation words, URLs and Windows drives', () => {
  const ordinary = { filters: '', text: 'wu', tools: false, only: false }
  assert.deepEqual(searchPlan('  wu  '), ordinary)
  assert.deepEqual(searchPlan('app:code  state:waiting'), {
    ...ordinary,
    text: '',
    filters: 'app:code state:waiting',
  })
  assert.deepEqual(searchPlan('App:code MESSAGE:Wu   reported\nclient:codex'), {
    filters: 'App:code client:codex',
    text: 'Wu reported',
    tools: false,
    only: true,
  })
  const text = 'C:\\Work\\index.ts http://localhost:5173'
  assert.deepEqual(searchPlan(text), { ...ordinary, text })
  assert.deepEqual(searchPlan('branch:feature TOOLS:' + text), {
    filters: 'branch:feature',
    text,
    tools: true,
    only: true,
  })
})

test('an app, checkout or nested task restricts search to its own conversations', () => {
  const sessions = [
    session('lead', {
      key: 'chat',
      tasks: [
        task('flow', 'workflow'),
        task('review', 'agent', { parent: 'flow', tree: tree.id }),
        task('helper', 'agent', { parent: 'review' }),
        task('sibling', 'agent'),
      ],
    }),
    session('other', { key: 'other-chat', tree: tree.id, app: 'code' }),
  ]
  const nodes = nodesOf(sessions)
  const scoped = (...ids) => {
    const indices = ids.map((id) => nodes.indexOf(get(nodes, id)))
    const allowed = new Set(scopeOf(nodes, indices))
    return sourcesOf(sessions, allowed).map((source) => source.id)
  }
  assert.deepEqual(scoped(), [])
  assert.deepEqual(scoped('app:code'), ['other'])
  assert.deepEqual(scoped('lead/flow'), ['lead/review', 'lead/helper'])
  assert.deepEqual(scoped('lead/helper'), ['lead/helper'])
  assert.deepEqual(scoped('app:wu', 'lead/flow'), ['lead', 'lead/review', 'lead/helper', 'lead/sibling'])
  assert.deepEqual(scoped(treePort(tree.id)), ['lead/review', 'lead/helper', 'other'])
})

test('search reads live chats, sub-agent logs and each Fledgent run only once', () => {
  const sessions = [
    session('waiting-for-key', { terminal: 'terminal-1', key: null }),
    session('ended', { key: 'old', ended: 123, tasks: [task('old', 'agent')] }),
    session('s', {
      key: 'thread',
      since: 41,
      tasks: [
        task('review', 'agent'),
        task('done', 'agent', { ended: 12 }),
        task('shell', 'command'),
        task('docs', 'server'),
      ],
    }),
    session('run', {
      key: null,
      terminal: 'run',
      client: 'claude',
      since: 72,
      tasks: [task('1', 'question'), task('2', 'question')],
    }),
  ]
  const base = { client: 'codex', key: 'thread', session: 's', since: 41 }
  assert.deepEqual(sourcesOf(sessions), [
    { ...base, id: 's' },
    { ...base, id: 's/review', task: 'review' },
    { client: 'claude', id: 'run', key: 'run', session: 'run', since: 72 },
  ])
})

test('new replies invalidate a cached miss even during the same turn', () => {
  const running = session('s', { key: 'chat', since: 1, work: { turns: 4, out: 200, active: 1000 } })
  const source = (s) => sourcesOf([s])[0]
  const initial = source(running)
  assert.deepEqual(source({ ...running, work: { ...running.work, active: 2000 } }), initial)
  assert.notDeepEqual(source({ ...running, work: { ...running.work, out: 245 } }), initial)
})
test('a conversation takes priority over a matching app without duplicating the session', () => {
  const owner = { id: 'lead', session: 'lead' }
  const child = { id: 'lead/task', session: 'lead', task: 'task' }
  const file = { id: filesPort('lead'), session: 'lead' }
  const hit = { id: 'reply', kind: 'say', at: 20, place: 4, text: 'Wu', marks: [[0, 2]] }
  const message = { hits: [hit], text: 'wu', count: 3 }
  const matching = { ...owner, message }
  const nested = { ...child, message }
  const app = { id: 'app:wu' }
  assert.deepEqual(combine([app], [matching]), [matching, app])
  assert.deepEqual(combine([file, owner, app], [nested, matching]), [nested, matching, file, app])
  assert.deepEqual(combine([file, owner], []), [file, owner])
  assert.deepEqual(combine([], [matching, nested]), [matching, nested])
})

const marked = (row) => row.marks.map(([start, end]) => row.text.slice(start, end))

test('excerpts preserve Windows separators, accents and offsets after trimming long paths', () => {
  const prefix = 'C:\\Work\\' + 'packages\\'.repeat(10)
  const nodes = nodesOf([
    session('s', { app: 'code', files: [{ path: 'other.ts' }, { path: prefix + 'src\\Đăng.ts' }] }),
  ])
  const id = filesPort('s')
  const rows = explain(nodes, id, 'path:src/dang.ts app:code')
  const file = rows.find((row) => row.field === 'file')
  assert.ok(file.text.startsWith('…'))
  assert.deepEqual(marked(file), ['src\\Đăng.ts'])
  assert.deepEqual(marked(rows.find((row) => row.field === 'app')), ['Code'])
  assert.deepEqual(marked(explain(nodes, id, 'C:\\Work')[0]), ['C:\\Work'])
  assert.deepEqual(explain(nodes, id, 'message:code tools:src'), [])
  assert.deepEqual(explain(nodes, 'gone', 'app:code'), [])
})

test('numeric explanations select the exact port and PID even after longer lines', () => {
  const nodes = nodesOf([], en, {
    programs: [
      { label: 'web', pid: 1234, port: 8080 },
      { label: 'proxy', pid: 123, port: 80 },
    ],
  })
  const rows = explain(nodes, 'outside', 'pid:123 port:80')
  assert.deepEqual(marked(rows.find((row) => row.field === 'port')), ['80'])
  assert.deepEqual(marked(rows.find((row) => row.field === 'pid')), ['123'])
  assert.deepEqual(explain(nodes, 'outside', 'port:808 pid:12'), [])
  const mixed = [{ id: 'shell', fields: { command: 'listen 8080 then 80' } }]
  assert.deepEqual(explain(mixed, 'shell', 'command:80')[0].marks, [[17, 19]])
})

test('the containers are one box, found by their service, image, port and state', () => {
  const one = { health: null, failed: false, stack: 'shop', service: null, ports: [] }
  const containers = [
    { ...one, name: 'shop-db-1', service: 'db', image: 'postgres:17', state: 'running' },
    { ...one, name: 'cache', image: 'redis:8', state: 'exited', stack: null, failed: true, code: 3 },
  ]
  containers[0].ports = [{ port: 5433, inside: 5432, page: false }]
  const seen = { containers: { at: 1, containers } }
  const all = searchNodes('C:/Work/shop', live, [], en, seen)
  const { fields, parents } = get(all, 'containers')
  assert.deepEqual(parents, [0])
  assert.deepEqual(fields.container.split('\n'), [
    'db',
    'shop-db-1',
    'postgres:17',
    'shop',
    'cache',
    'redis:8',
  ])
  assert.deepEqual([fields.port, fields.state], ['5433', 'Running\nEnded with error 3'])
  assert.deepEqual(explain(all, 'containers', 'container:redis')[0].text, 'redis:8')
  assert.ok(
    !searchNodes('C:/Work/shop', live, [], en, { containers: { at: 1, containers: [] } }).some(
      (n) => n.id === 'containers',
    ),
  )
})

test('CI runs and services are found by their name, branch, commit and port', () => {
  const build = { name: 'Checks', title: 'Add a filter', commit: 'abcdef1234', branch: 'side' }
  const builds = { at: 1, on: true, runs: [{ ...build, state: 'failed', why: { kind: 'branch' } }] }
  const services = [
    { id: 'localhost:5432', name: 'PostgreSQL', program: 'postgres', host: null, port: 5432, by: [] },
  ]
  const all = searchNodes('C:/Work/shop', live, [], en, { builds, services })
  const ci = get(all, 'builds').fields
  assert.deepEqual(ci.build.split('\n'), ['Checks', 'Add a filter', 'abcdef1234'])
  assert.deepEqual([ci.branch, ci.state], ['side', 'Failed'])
  const used = get(all, 'services').fields
  assert.deepEqual([used.service, used.port], ['PostgreSQL\nlocalhost:5432', '5432'])
  assert.equal(explain(all, 'builds', 'build:filter')[0].text, 'Add a filter')
  assert.equal(explain(all, 'services', 'service:postgres')[0].text, 'PostgreSQL')
})

test('Source control is found by its branch, a commit and a changed file', () => {
  const place = (more) => ({
    files: [],
    commits: [],
    incoming: [],
    path: 'C:/Work/shop',
    ...more,
  })
  const source = {
    system: 'Git',
    places: [
      place({
        id: '',
        branch: 'main',
        commits: [{ id: 'abcdef1234567', title: 'Sửa giỏ hàng' }],
        files: [
          { path: 'src/cart.ts', at: 5 },
          { path: 'src/theirs.ts', at: 5 },
        ],
      }),
      place({ id: 't', branch: 'feature/find', path: 'C:/Work/shop-search' }),
    ],
  }
  const s = session('s', { files: [{ path: 'src/theirs.ts', at: 5, tree: null }] })
  const node = get(searchNodes('C:/Work/shop', live, [s], en, { source }), 'source')
  assert.match(node.fields.branch, /main[^]*feature\/find/)
  assert.match(node.fields.commit, /Sửa giỏ hàng[^]*abcdef1/)
  // A file of a running session is found there, and not a second time here.
  assert.equal(node.fields.file, 'src/cart.ts')
  const without = searchNodes('C:/Work/shop', live, [], en, {
    source: { system: null, places: [] },
  })
  assert.ok(!without.some((n) => n.id === 'source'))
})
