// Every client of a project knows the same: one memory for all of them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { age, home } from './home.mjs'
import { note } from './notes.mjs'
import { program } from './program.mjs'

const clients = ['claude', 'codex', 'opencode']
/** It is never started. Only its version is asked for. */
const client = `console.log(process.argv[2] === '--version' ? 'v2.6.7' : '')`

/** A project in which Claude Code has noted two things. */
async function shop(t) {
  const h = await home(t, Object.fromEntries(clients.map((name) => [name, client])))
  const id = h.init('shop'),
    root = path.join(h.base, 'shop')
  const folder = 'claude/projects/' + root.replace(/[^a-zA-Z0-9]/g, '-') + '/memory/'
  const notes = {
    'ports.md': note(
      'ports',
      'The server is on port 4000. See [[tests]].',
      'The server is on port 4000',
    ),
    'tests.md': note('tests', 'Run the tests with make.'),
    'MEMORY.md': '- [Tests](tests.md) — with make, never with npm\n- [Ports](ports.md)\n',
  }
  for (const [name, text] of Object.entries(notes)) age(h.put(folder + name, text), 1)
  const run = (args, more = {}) => {
    const { env, ...options } = more
    return spawnSync(program, args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...h.env, FLEDGENT_LOCALE: 'en', ...env },
      ...options,
    })
  }
  const ok = (...args) => {
    const { status, stdout, stderr } = run(args)
    assert.equal(status, 0, stderr)
    return stdout
  }
  /** What the Bash of Freehand does for a session of this client. */
  const session = (client, ...words) => {
    const env = { FLEDGENT_SESSION_AGENT: id, FLEDGENT_SESSION_CLIENT: client }
    if (client === 'codex') env.CODEX_THREAD_ID = 'thread-7'
    const input = words.map((word) => word + '\0').join('')
    return run(['_gateway', '--root', root, '--agent', id, '--client', client], { env, input })
  }
  const files = () => {
    const dir = path.join(h.base, folder)
    const all = fs.existsSync(dir) ? fs.readdirSync(dir) : []
    return Object.fromEntries(all.map((x) => [x, fs.readFileSync(path.join(dir, x), 'utf8')]))
  }
  h.start()
  const agent = async () => (await h.ask({ op: 'list' })).agents[0]
  const send = async (op, more) => h.ask({ op, id, version: (await agent()).version, ...more })
  /** Everything with which a session of this client starts. */
  const start = (client) => {
    const { status, stdout, stderr } = run(['run', '--client', client], {
      env: { FLEDGENT_PLAN: 'terminal' },
    })
    assert.equal(status, 0, stderr)
    const { run: line, env } = JSON.parse(stdout)
    return [...line, ...Object.values(env)].join('\n').replaceAll('\\n', '\n').replaceAll('\\"', '"')
  }
  return { ...h, id, root, folder, ok, session, files, agent, send, start }
}

test('all clients read and write one memory', { timeout: 120000 }, async (t) => {
  const s = await shop(t)
  const before = s.files()
  // Nobody has decided yet, so everything is as it was.
  assert.match(s.session('codex', 'memory').stderr, /do not share their memory/)
  await s.send('freehand', { enabled: false })
  assert.doesNotMatch(s.start('codex'), /\[Memory\]/)

  // A session cannot decide who gets the notes of the user.
  const refused = s.session('codex', 'sync', 'memory', 'on')
  assert.equal(refused.status, 1)
  assert.equal((await s.agent()).sync, undefined)
  assert.deepEqual(JSON.parse(s.ok('sync', 'memory', 'on')), { memory: 'on' })
  assert.deepEqual((await s.agent()).sync, { share: true })

  for (const client of ['codex', 'opencode']) {
    const text = s.start(client)
    assert.match(
      text,
      /\[Memory\]\n.*\n- tests — with make, never with npm \(\d{4}-\d\d-\d\d\)\n/,
      client,
    )
    assert.match(text, /- ports — The server is on port 4000/, client)
  }
  // Claude Code starts with these notes by itself.
  assert.doesNotMatch(s.start('claude'), /\[Memory\]/)

  const { stdout } = s.session('codex', 'memory', 'ports')
  assert.match(stdout, /^# Ports\nports · feedback · .* · by claude\nLeads to: tests\n\nThe server is/)
  assert.match(s.session('codex', 'memory', 'find', 'make').stdout, /^- tests — Run the tests with make/)

  const added = s.session('codex', 'memory', 'add', 'project', 'Prices', 'Prices are in cents.')
  assert.equal(added.stdout, 'Saved as prices. Every client of this project knows it from now on.\n')
  assert.match(s.files()['prices.md'], /  by: codex\n  originSessionId: thread-7\n/)
  assert.match(s.files()['MEMORY.md'], /\n- \[Prices\]\(prices\.md\) — Prices are in cents\n$/)
  assert.match(s.start('opencode'), /- prices — Prices are in cents/)
  assert.match(s.session('opencode', 'memory', 'prices').stdout, /by codex in session thread-7/)

  const wrong = s.session(
    'codex',
    'memory',
    'add',
    'project',
    'Key',
    'It is ghp_0123456789abcdefghijABCDEFGHIJ012345',
  )
  assert.match(wrong.stderr, /password or key/)
  assert.match(s.session('codex', 'memory', 'add', 'note', 'A', 'B').stderr, /memory add KIND/)
  assert.match(s.session('codex', 'memory', 'nothing').stderr, /not there/)
  assert.equal(s.session('opencode', 'memory', 'change', 'prices', 'Prices are in euros.').status, 0)
  assert.match(s.files()['prices.md'], /Prices are in euros\./)
  assert.equal(s.session('opencode', 'memory', 'remove', 'prices').status, 0)
  assert.deepEqual(s.files(), before)

  // The page shows who knows it, and what a session has removed.
  const page = await s.ask({ op: 'memoryPlace', place: s.id })
  assert.ok(page.list.every((m) => m.clients.join() === clients.join()))
  assert.deepEqual(
    Object.values(page.ways).map((w) => w.how),
    ['note', 'note', 'note'],
  )
  assert.deepEqual(
    page.gone.map((g) => g.title),
    ['Prices'],
  )
  s.ok('sync', 'memory', 'off')
  assert.doesNotMatch(s.start('codex'), /\[Memory\]/)
  assert.deepEqual(s.files(), before)
})

test('what Fledgent told so far becomes notes and comes back', { timeout: 120000 }, async (t) => {
  const s = await shop(t)
  const before = s.files()
  const text = 'Never push on a Friday.'
  await s.ask({ op: 'memorySave', place: s.id, kind: 'feedback', clients: ['codex'], text })
  const told = (await s.agent()).memories
  assert.equal(told.length, 1)
  const { memory } = await s.send('syncShare', { on: true })
  const now = await s.agent()
  assert.deepEqual([now.memories, now.sync], [undefined, { share: true }])
  assert.match(s.files()['never-push-on-a-friday.md'], /Never push on a Friday\./)
  await s.ask({ op: 'memoryRestore', token: memory.token })
  assert.deepEqual([(await s.agent()).memories, s.files()], [told, before])
})

test('without the notes of a client there is a folder of its own', { timeout: 120000 }, async (t) => {
  const s = await shop(t)
  s.put('claude/settings.json', '{"autoMemoryEnabled":false}')
  const before = s.files()
  s.ok('sync', 'memory', 'on')
  // The user writes one in a terminal.
  assert.match(s.ok('memory', 'add', 'user', 'Language', 'I read Vietnamese.'), /^Saved as language/)
  assert.deepEqual(s.files(), before)
  const own = path.join(s.base, 'state/memory/projects', s.id)
  assert.match(fs.readFileSync(path.join(own, 'language.md'), 'utf8'), /  by: user\n/)
  // It does not read its own notes any more, so it is told about them like the others.
  await s.send('freehand', { enabled: false })
  for (const client of clients) {
    const text = s.start(client)
    assert.match(text, /- language — I read Vietnamese/, client)
    assert.match(text, /- tests — with make/, client)
  }
})
