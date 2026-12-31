// Adding a project: the folders in which clients have worked, a look at one of them, and one request
// with everything that the user has chosen for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { client, clients, drift, everything } from './drift.mjs'
import { age, home } from './home.mjs'
import { note } from './notes.mjs'
import { program } from './program.mjs'

const id = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`
/** A computer on which people have worked in some folders, and none of them is a project yet. */
async function desk(t) {
  const h = await home(t, Object.fromEntries(clients.map((name) => [name, client])))
  const root = h.dir('shop')
  h.talk(id(1), root, ['the invoice'], 2)
  h.talk(id(2), root, ['the header'], 9)
  const notes = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-') + '/memory/'
  age(h.put(notes + 'ports.md', note('ports', 'The server is on port 4000.')), 3)
  h.start()
  const agent = async () => (await h.ask({ op: 'list' })).agents[0]
  /** Everything with which a session of this client starts. */
  const start = (client) => {
    const { status, stdout, stderr } = spawnSync(program, ['run', '--client', client], {
      cwd: root,
      encoding: 'utf8',
      env: { ...h.env, FLEDGENT_LOCALE: 'en', FLEDGENT_PLAN: 'terminal' },
    })
    assert.equal(status, 0, stderr)
    const { run, env } = JSON.parse(stdout)
    return [...run, ...Object.values(env)].join('\n').replaceAll('\\n', '\n')
  }
  const send = async (op, more) => {
    const { id, version } = await agent()
    return h.ask({ op, id, version, ...more })
  }
  const create = (root, more) => h.ask({ op: 'create', root, name: 'shop', client: 'claude', ...more })
  return { ...h, root, agent, start, send, create }
}
const open = (gaps) => gaps.filter((g) => g.status === 'open').map((g) => g.title)

test('folders in which somebody has worked are found', { timeout: 120000 }, async (t) => {
  const h = await desk(t)
  const blog = h.dir('blog')
  h.talk(id(3), blog, ['the footer'], 1)
  // Neither is a project: one is gone, and the other one is for everything.
  h.talk(id(4), path.join(h.base, 'gone'), ['the menu'], 1)
  h.talk(id(5), h.base, ['the weather'], 1)
  const found = await h.ask({ op: 'setupFound' })
  assert.deepEqual(
    found.map((f) => [f.name, f.path, f.clients, f.sessions, f.memories]),
    [
      ['blog', blog, ['claude'], 1, 0],
      ['shop', h.root, ['claude'], 2, 1],
    ],
  )
  assert.ok(found[0].used > found[1].used)
  await h.create(h.root)
  const left = await h.ask({ op: 'setupFound' })
  assert.deepEqual(
    left.map((f) => f.name),
    ['blog'],
  )
})

test('a look at a folder saves nothing', { timeout: 120000 }, async (t) => {
  const h = await desk(t)
  drift(h)
  const before = everything(h, 'shop', 'claude', 'codex'),
    // The app keeps what it has read of the skills, and outside Windows the PATH of the shell. Its own
    // database has more than one file.
    known = /^((skills|agents)\.db|path\.txt$)/,
    saved = () => fs.readdirSync(path.join(h.base, 'state')).filter((x) => !known.test(x)),
    kept = saved()
  const look = await h.ask({ op: 'setupLook', root: h.root })
  assert.deepEqual(everything(h, 'shop', 'claude', 'codex'), before)
  assert.deepEqual(saved(), kept)
  assert.deepEqual([look.name, look.root, look.agent], ['shop', h.root, undefined])
  assert.deepEqual([look.found.sessions, look.memories], [2, { claude: 1 }])
  assert.deepEqual(
    look.guides.map((g) => [g.label, g.scope]),
    [
      ['CLAUDE.md', 'project'],
      ['AGENTS.md', 'project'],
    ],
  )
  assert.deepEqual(look.sync.clients, clients)
  assert.equal(look.sync.gaps.length, 8)
  // Whoever has the memories can show them before there is a project.
  const { list } = await h.ask({ op: 'memoryPlace', place: look.place })
  assert.deepEqual(
    list.map((m) => m.clients),
    [['claude']],
  )
  // The page does not know the rules, so each of them says which side it takes.
  const { by, sides } = look.sync.gaps.find((g) => g.title === 'deploy')
  assert.deepEqual(Object.keys(by).sort(), ['claude', 'codex', 'most', 'newer', 'opencode'])
  assert.ok(sides[by.codex].clients.includes('codex') && sides[by.claude].clients.includes('claude'))
  assert.equal(look.sync.gaps.find((g) => g.title === 'Use npm').by, undefined)

  await h.create(h.root)
  const { id } = await h.agent()
  assert.equal((await h.ask({ op: 'setupLook', root: h.root })).agent, id)
  assert.equal((await h.ask({ op: 'setupLook', root: h.dir('shop/part') })).agent, id)
  const wrong = await h.reply({ op: 'setupLook', root: h.dir('state') })
  assert.equal(wrong.ok, false)
})

test(
  'one request sets up everything, and later nothing drifts apart',
  { timeout: 180000 },
  async (t) => {
    const h = await desk(t)
    drift(h)
    const before = everything(h, 'shop', 'codex')
    const { sync } = await h.ask({ op: 'setupLook', root: h.root })
    const gap = Object.fromEntries(sync.gaps.map((g) => [g.title, g]))
    await h.create(h.root)
    const deploy = gap.deploy.sides.findIndex((s) => s.clients.includes('codex'))
    await h.send('setUp', {
      ...{ clients, rest: 'claude', alike: true, sessions: false, freehand: true },
      ...{ tidy: { language: 'English' }, instructions: 'Phones come first.' },
      // One was chosen by hand, one stays, and one is gone meanwhile.
      picks: [
        { gap: gap.deploy.id, side: gap.deploy.sides[deploy].key },
        { gap: '0123456789abcdef', side: 'x' },
      ],
      left: [gap['Tag the version'].id],
    })
    const now = await h.agent()
    assert.equal(now.policy.instructions, 'Phones come first.')
    assert.equal(now.memoryAuto, true)
    assert.ok(clients.every((c) => now.profiles[c].state === 'ready'))
    assert.deepEqual([now.sync.share, now.sync.rule], [true, 'claude'])
    assert.deepEqual(now.sync.left, [gap['Tag the version'].id])
    assert.equal(now.routeKeys.length, 1)
    const look = await h.ask({ op: 'syncLook', id: now.id })
    // Only people decide about these two.
    assert.deepEqual(open(look.gaps), ['broken', 'theirs'])
    assert.equal(now.events.filter((e) => e.kind === 'setUp').length, 1)
    await h.send('freehand', { enabled: false })
    const codex = h.start('codex')
    assert.match(codex, /Write short sentences in documents/)
    assert.match(codex, /- ports — /)
    assert.match(codex, /Phones come first\./)
    assert.match(h.start('claude'), /- deploy — /)
    await h.send('freehand', { enabled: true })

    // Somebody changes a file later.
    h.put('shop/CLAUDE.md', before[path.join('shop', 'CLAUDE.md')] + '- Never deploy on a Friday\n')
    await h.send('freehand', { enabled: false })
    assert.match(h.start('codex'), /Never deploy on a Friday/)
    await h.send('freehand', { enabled: true })
    const kept = await h.agent()
    assert.deepEqual(kept.events.find((e) => e.kind === 'syncKept').detail, '1')
    // And a client gets a new server.
    h.put(
      'claude/.claude.json',
      JSON.stringify({ mcpServers: { prices: { command: 'npx', args: ['-y', 'prices@1.0.0'] } } }),
    )
    const later = (await h.ask({ op: 'syncLook', id: now.id })).gaps
    // A server starts a program, so it waits for the user.
    assert.ok(open(later).includes('prices'))

    // What the user takes back stays so, also with the rule.
    const friday = later.find((g) => g.title === 'Never deploy on a Friday')
    await h.send('syncUndo', { gaps: [friday.id] })
    await h.send('freehand', { enabled: false })
    assert.doesNotMatch(h.start('codex'), /Never deploy on a Friday/)
    assert.ok((await h.agent()).sync.left.includes(friday.id))
    await h.send('syncAuto', {})
    assert.equal((await h.agent()).sync.rule, undefined)
    h.put('shop/CLAUDE.md', before[path.join('shop', 'CLAUDE.md')])
    // No file of the user has changed. Each client has got one of its own.
    const after = everything(h, 'shop', 'codex')
    const added = clients.map((c) => path.normalize('shop/' + now.profiles[c].path))
    assert.deepEqual(
      Object.keys(after)
        .filter((x) => !(x in before))
        .sort(),
      added.sort(),
    )
    assert.deepEqual({ ...after, ...before }, after)
  },
)

test('without a history there is only what the user says', { timeout: 120000 }, async (t) => {
  const h = await desk(t)
  const root = path.join(h.dir('work'), 'trips')
  await h.create(root, { name: 'trips', make: { git: false } })
  await h.send('setUp', {
    clients: ['codex'],
    alike: false,
    freehand: false,
    instructions: 'A trip planner.',
  })
  const now = await h.agent()
  assert.deepEqual([now.name, now.settings.freehand], ['trips', false])
  assert.deepEqual([now.sync.share, now.sync.rule], [false, undefined])
  assert.deepEqual(
    clients.map((c) => now.profiles[c].state),
    ['absent', 'ready', 'absent'],
  )
  assert.equal(fs.readdirSync(root).includes('CLAUDE.md'), false)
})

test(
  'a server that was chosen reaches every client without the features',
  { timeout: 120000 },
  async (t) => {
    const h = await desk(t)
    drift(h)
    const { sync } = await h.ask({ op: 'setupLook', root: h.root })
    const server = sync.gaps.find((g) => g.area === 'servers' && g.how)
    await h.create(h.root)
    await h.send('setUp', {
      ...{ clients: ['codex'], picks: [{ gap: server.id, side: server.sides[0].key }] },
      ...{ rest: 'newer', alike: true, freehand: false, onDemand: false },
    })
    const now = await h.agent()
    assert.deepEqual([now.routeKeys.length, now.profiles.codex.state], [1, 'ready'])
    // It was chosen before there was a project, and is still the one that was chosen.
    assert.equal(now.sync.solved.find((s) => s.area === 'servers').side, now.routeKeys[0])
    // Only those get it that do not have it by themselves.
    const [key] = now.routeKeys
    assert.deepEqual(
      clients.filter((c) => h.start(c).includes(key)).sort(),
      clients.filter((c) => !server.sides[0].clients.includes(c)).sort(),
    )
  },
)

test('a server that was left alone stays with its client', { timeout: 120000 }, async (t) => {
  const h = await desk(t)
  drift(h)
  const { sync } = await h.ask({ op: 'setupLook', root: h.root })
  const server = sync.gaps.find((g) => g.area === 'servers' && g.how)
  await h.create(h.root)
  // The rule is for everything else.
  await h.send('setUp', {
    ...{ clients: ['codex'], picks: [], left: [server.id] },
    ...{ rest: 'newer', alike: true, freehand: false, onDemand: true },
  })
  const now = await h.agent()
  assert.deepEqual(now.routeKeys ?? [], [])
  assert.ok(now.sync.solved.length > 0 && now.sync.solved.every((s) => s.area !== 'servers'))
  const { gaps } = await h.ask({ op: 'syncLook', id: now.id })
  assert.equal(gaps.find((g) => g.title === server.title).status, 'left')
})
