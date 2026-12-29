// Every client of a project knows the same: one memory for all of them, and what their instructions,
// skills and MCP servers do not have in common.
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
  /** What Fledgent starts for a session of this client. */
  const plan = (client) => {
    const { status, stdout, stderr } = run(['run', '--client', client], {
      env: { FLEDGENT_PLAN: 'terminal' },
    })
    assert.equal(status, 0, stderr)
    return JSON.parse(stdout)
  }
  /** Everything with which it starts. */
  const start = (client) => {
    const { run: line, env } = plan(client)
    return [...line, ...Object.values(env)].join('\n').replaceAll('\\n', '\n').replaceAll('\\"', '"')
  }
  /** How long its command line is, with every quote written as Windows needs it. */
  const length = (client) =>
    plan(client)
      .run.map((x) => JSON.stringify(x))
      .join(' ').length
  return { ...h, id, root, folder, ok, cli: run, session, files, agent, send, start, length }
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
  assert.match(
    stdout,
    /^# Ports\nports · feedback · .* · by Claude Code\nLeads to: tests\n\nThe server is/,
  )
  assert.match(s.session('codex', 'memory', 'find', 'make').stdout, /^- tests — Run the tests with make/)

  const added = s.session('codex', 'memory', 'add', 'project', 'Prices', 'Prices are in cents.')
  assert.equal(added.stdout, 'Saved as prices. Every client of this project knows it from now on.\n')
  assert.match(s.files()['prices.md'], /  by: codex\n  originSessionId: thread-7\n/)
  assert.match(s.files()['MEMORY.md'], /\n- \[Prices\]\(prices\.md\) — Prices are in cents\n$/)
  assert.match(s.start('opencode'), /- prices — Prices are in cents/)
  assert.match(s.session('opencode', 'memory', 'prices').stdout, /by Codex in session thread-7/)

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

const rules = `# Shop

- Run the tests before every commit
- Write short sentences in documents
- Use npm

## Release

Before a release:

- Ask the owner first
`
const skill = (name, text) => `---\nname: ${name}\ndescription: How to ${name}.\n---\n${text}\n`
const key = 'sk-made-up-0123456789abcdef'
/** One mismatch of each kind. */
function drift(h) {
  h.put('shop/pnpm-lock.yaml', '')
  h.put('shop/CLAUDE.md', rules)
  const other = rules.replace('Use npm', 'Use pnpm').replace('short sentences', 'short simple sentences')
  h.put('shop/AGENTS.md', other + '- Tag the version\n')
  h.put('shop/.claude/skills/deploy/SKILL.md', skill('deploy', 'Push, then wait.'))
  h.put('shop/.agents/skills/deploy/SKILL.md', skill('deploy', 'Push.'))
  h.put('shop/.claude/skills/invoice/SKILL.md', skill('invoice', 'Add the tax.'))
  h.put('shop/.agents/skills/broken/SKILL.md', 'No head at all\n')
  const args = ['-y', 'notes@1.0.0']
  const servers = { notes: { command: 'npx', args, env: { NOTES_KEY: key } } }
  h.put('claude/.claude.json', JSON.stringify({ mcpServers: servers }))
  h.put(
    'shop/.mcp.json',
    JSON.stringify({ mcpServers: { theirs: { command: 'node', args: ['x.js'] } } }),
  )
}
/** Every file below these folders, with its text. */
const everything = (h, ...folders) =>
  Object.fromEntries(
    folders.flatMap((name) => {
      const top = path.join(h.base, name)
      const all = fs.readdirSync(top, { recursive: true, withFileTypes: true })
      const files = all.filter((x) => x.isFile()).map((x) => path.join(x.parentPath, x.name))
      return files.map((file) => [path.relative(h.base, file), fs.readFileSync(file, 'latin1')])
    }),
  )

test(
  'mismatches are found, solved without changing a file, and come back',
  { timeout: 120000 },
  async (t) => {
    const s = await shop(t)
    drift(s)
    // A whole second, so that it can be set again later.
    const agents = path.join(s.base, 'shop/AGENTS.md'),
      noon = new Date('2026-12-01T12:00:00Z')
    fs.utimesSync(agents, noon, noon)
    const before = everything(s, 'shop', 'claude', 'codex')
    const look = () => JSON.parse(s.ok('sync'))
    const rows = (gaps) => gaps.map((g) => [g.area, g.state, g.title, g.safe].join(' · '))
    const first = look()
    assert.deepEqual(first.clients, clients)
    assert.deepEqual(rows(first.gaps), [
      'instructions · differs · Write short sentences in documents · false',
      'instructions · differs · Use npm · true',
      'instructions · missing · Tag the version · true',
      'skills · differs · deploy · false',
      'skills · missing · invoice · true',
      'skills · unread · broken · false',
      'servers · missing · notes · true',
      'servers · missing · theirs · false',
    ])
    const gap = Object.fromEntries(first.gaps.map((g) => [g.title, g]))
    // Its lock file says what the project uses.
    assert.deepEqual(gap['Use npm'].likely, { side: 1, why: 'project' })
    assert.deepEqual(gap['Tag the version'].without, ['claude'])
    assert.equal(gap['Tag the version'].sides[0].above, 'Before a release:')
    assert.match(gap.broken.why, /SKILL\.md is not right/)
    assert.doesNotMatch(JSON.stringify(first), new RegExp(key))
    // The page gets the same.
    const page = await s.ask({ op: 'syncLook', id: s.id })
    assert.deepEqual(
      page.gaps.map((g) => g.id),
      first.gaps.map((g) => g.id),
    )

    // A session can look, but the user decides.
    const refused = s.cli(['sync', 'solve', '--all'], { env: { FLEDGENT_SESSION_AGENT: s.id } })
    assert.match(refused.stderr, /Only the user/)
    assert.equal(s.cli(['sync'], { env: { FLEDGENT_SESSION_AGENT: s.id } }).status, 0)

    const solved = JSON.parse(s.ok('sync', 'solve', '--all')).solved
    assert.equal(solved.length, 4)
    const open = (gaps) => gaps.filter((g) => g.status === 'open').map((g) => g.title)
    const people = ['Write short sentences in documents', 'deploy', 'broken', 'theirs']
    assert.deepEqual(open(look().gaps), people)
    assert.equal((await s.agent()).routeKeys.length, 1)
    assert.deepEqual(JSON.parse(s.ok('sync', 'solve', '--all')).solved, [], 'nothing is left')

    // One rule can decide everything that nothing shows, and all of it comes back at once.
    const ruled = JSON.parse(s.ok('sync', 'solve', '--all', '--rest', 'newer')).solved
    assert.deepEqual(ruled.toSorted(), [people[0], 'deploy'].map((name) => gap[name].id).toSorted())
    assert.deepEqual(open(look().gaps), ['broken', 'theirs'])
    await s.send('syncUndo', { gaps: ruled })
    assert.deepEqual(open(look().gaps), people)
    assert.match(s.cli(['sync', 'solve', '--all', '--rest', 'nobody']).stderr, /sync solve --all/)

    // Where nothing shows the right side, the user says which one counts.
    s.ok(
      'sync',
      'solve',
      gap.deploy.id,
      '--with',
      String(1 + gap.deploy.sides.findIndex((x) => x.places[0].file.startsWith('.claude'))),
    )
    s.ok('sync', 'leave', gap['Write short sentences in documents'].id)
    assert.match(s.cli(['sync', 'solve', gap.broken.id]).stderr, /SKILL\.md is not right/)
    assert.match(s.cli(['sync', 'solve', '0123456789abcdef']).stderr, /changed in the meantime/)
    assert.deepEqual(open(look().gaps), ['broken', 'theirs'])

    await s.send('freehand', { enabled: false })
    const claude = s.start('claude')
    assert.match(
      claude,
      /\[Shared instructions\]\n.*\nAGENTS\.md, “Shop”:\n- Use pnpm\nAGENTS\.md, “Release”:\n- Before a release: Tag the version\n\[\/Shared/,
    )
    assert.doesNotMatch(claude, /Shared skills|short simple/)
    const codex = s.start('codex')
    assert.doesNotMatch(codex, /Shared instructions/)
    assert.match(
      codex,
      /\[Shared skills\]\n.*\n- deploy — How to deploy\. .*\.claude.*SKILL\.md\n- invoice — How to/,
    )
    await s.send('freehand', { enabled: true })

    // A text that has changed since is another mismatch, and nobody is told the old one.
    fs.writeFileSync(agents, fs.readFileSync(agents, 'utf8').replace('Tag the', 'Name the'))
    assert.ok(open(look().gaps).includes('Name the version'))
    fs.writeFileSync(agents, before[path.join('shop', 'AGENTS.md')])
    fs.utimesSync(agents, noon, noon)

    for (const id of [...solved, gap.deploy.id, gap['Write short sentences in documents'].id])
      s.ok('sync', 'undo', id)
    assert.deepEqual(look(), first)
    const now = await s.agent()
    assert.deepEqual([now.routeKeys, now.sync.solved, now.sync.left], [[], undefined, undefined])
    assert.deepEqual(everything(s, 'shop', 'claude', 'codex'), before)
    // No key is in anything that Fledgent has saved.
    assert.doesNotMatch(JSON.stringify(everything(s, 'state')), new RegExp(key))
  },
)

test('a session can start with the longest texts', { timeout: 120000 }, async (t) => {
  const s = await shop(t)
  await s.send('freehand', { enabled: false })
  const line = (i) => `- Rule number ${i}: ${'write "clear" words, '.repeat(5)}and nothing else\n`
  s.put('shop/CLAUDE.md', '# Shop\n\n' + Array.from({ length: 400 }, (_, i) => line(i)).join(''))
  s.put('codex/config.toml', 'project_doc_fallback_filenames = []\n')
  s.ok('sync', 'memory', 'on')
  const { gaps } = JSON.parse(s.ok('sync'))
  assert.deepEqual([gaps.length, gaps[0].whole, gaps[0].without], [1, 400, ['codex']])
  s.ok('sync', 'solve', '--all')
  await s.send('instructions', { text: 'Use "short" names. '.repeat(300) })
  const text = s.start('codex')
  assert.match(text, /Read these files before you begin\..*: CLAUDE\.md\n/)
  // Windows allows this for a whole command line.
  assert.ok(s.length('codex') < 32767, String(s.length('codex')))
})
