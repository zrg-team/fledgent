import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { zstdCompressSync } from 'node:zlib'
import { older } from './older.mjs'
import { oldProfiles } from './profiles.mjs'
import { clients, program, remove } from './program.mjs'

/** What a terminal starts on Linux and macOS, before the arguments for the app. */
const kept = [path.resolve('dist/fledgent-wait'), 'run', '--', program]
/** No sessions of any client. */
const none = Object.fromEntries(clients.map((c) => [c, 0]))
const temp = (t) => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ra-tests-')))
  const dir = (...items) => {
    const folder = path.join(base, ...items)
    fs.mkdirSync(folder, { recursive: true })
    return folder
  }
  const root = dir('my project'),
    other = dir('other'),
    env = {
      ...process.env,
      FLEDGENT_HOME: dir('db'),
      REPOAGENT_HOME: dir('legacy'),
      FREEHAND_HOME: dir('fh'),
      XDG_CONFIG_HOME: dir('cfg'),
      OPENCODE_CONFIG: '',
      OPENCODE_CONFIG_CONTENT: '',
      CLAUDE_CONFIG_DIR: dir('claude'),
      CODEX_HOME: dir('codex'),
      OPENCODE_DB: path.join(base, 'opencode.db'),
    }
  t.after(() => remove(base))
  const invoke = (args, input) =>
    spawnSync(program, args, {
      cwd: root,
      env,
      input,
      encoding: 'utf8',
      timeout: 9000,
    })
  const raw = (...args) => invoke(args)
  const ok = (...args) => {
    const r = raw(...args)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const rpc = (message) => JSON.parse(invoke(['_ask'], JSON.stringify(message)).stdout)
  const init = () => ok('init', '--name', 'my-agent', '--client', 'claude')
  const log = (file, rows) =>
    fs.writeFileSync(file, rows.map((x) => JSON.stringify(x)).join('\n') + '\n')
  const claude = (
    id,
    cwd = root,
    pass = true,
    cmd = 'pnpm test',
    text = 'Always use pnpm here.',
    extra = [],
  ) => {
    const line = { cwd, sessionId: id, timestamp: '2026-09-01T08:00:00Z' }
    log(path.join(dir('claude', 'projects'), id + '.jsonl'), [
      { ...line, type: 'user', message: { content: text } },
      {
        ...line,
        type: 'assistant',
        message: { content: [{ type: 'tool_use', name: 'Bash', id: 'q', input: { command: cmd } }] },
      },
      {
        ...line,
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'q',
              is_error: !pass,
              content: 'NEVER_STORE_ME_IN_DB',
            },
          ],
        },
      },
      ...extra,
    ])
  }
  const codex = (id, cwd = root, command = 'pnpm test') => {
    log(path.join(dir('codex', 'sessions'), id + '.jsonl'), [
      { type: 'session_meta', payload: { id, cwd } },
      {
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'Từ nay, hãy dùng pnpm.' }],
        },
      },
      {
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          call_id: 'a',
          arguments: JSON.stringify({ cmd: command }),
        },
      },
      {
        type: 'response_item',
        payload: {
          type: 'function_call_output',
          call_id: 'a',
          output: 'Process exited with code 0\nOutput:\nNEVER_STORE_ME_IN_DB',
        },
      },
    ])
  }
  return { base, env, root, other, dir, ok, init, invoke, raw, rpc, claude, codex }
}
test('the command line and the window share state and reject stale or unsupported RPC operations', (t) => {
  const { root, init, raw, dir, rpc } = temp(t),
    id = init()
  assert.equal(rpc({ op: 'list' }).data.agents[0].id, id)
  assert.equal(rpc({ op: 'run', id }).ok, false)
  assert.equal(rpc({ op: 'list', extra: true }).ok, false)
  assert.equal(rpc({ op: 'install', client: 'codex', version: 0, id }).ok, true)
  assert.equal(rpc({ op: 'install', client: 'codex', version: 0, id }).ok, false)
  assert.equal(raw('init', dir('my project', 'child'), '--client', 'claude').status, 1)
  assert.equal(raw('init', root, '--client', 'claude').status, 1)
})
test('count sessions of this folder, but never learn from mixed, sidechain, secret or directory-changing logs', (t) => {
  const { init, dir, root, other, ok, claude, codex, env } = temp(t)
  init()
  dir('my project', 'nested', '.git')
  claude('child', path.join(root, 'nested'))
  claude('other', other)
  claude('mixed', root, true, 'pnpm test', 'Always do this instead.', [{ cwd: other }])
  claude('side', root, true, 'pnpm test', 'Never include this rule.', [{ isSidechain: true }])
  codex('cd', root, 'cd ../other && pnpm test')
  claude('mine', root, true, 'npm test && echo boom', 'Always use password fake-value-999')
  codex('mine-two', root, 'pnpm test')
  const v = ok('learn')
  // `child` and `other` belong to other folders. `mixed`, `side` and `cd` started here and left.
  assert.deepEqual(v.scan.totals, { ...none, claude: 3, codex: 2 })
  assert.equal(v.scan.limited, 3)
  assert.equal(v.pending.length, 1)
  assert.equal(v.pending[0].text, 'Từ nay, hãy dùng pnpm.')
  assert.equal(v.scan.candidates.length, 1)
  assert.equal(v.policy.automatic.length, 0)
  const contents = fs.readFileSync(path.join(env.FLEDGENT_HOME, 'agents.db'), 'latin1')
  assert.doesNotMatch(contents, /NEVER_STORE_ME_IN_DB|fake-value-999/)
})
test('finds sessions that are compressed, archived, unfinished, resumed, in deleted folders or use cd', (t) => {
  const { init, dir, root, ok, claude, codex } = temp(t)
  init()
  const projects = dir('claude', 'projects'),
    sessions = dir('codex', 'sessions')
  const move = (from, to, change = (x) => x) => {
    fs.writeFileSync(to, change(fs.readFileSync(from)))
    fs.rmSync(from)
  }
  codex('packed')
  move(
    path.join(sessions, 'packed.jsonl'),
    path.join(dir('codex', 'sessions', '2026', '09'), 'packed.jsonl.zst'),
    (b) => zstdCompressSync(b),
  )
  codex('archived')
  move(
    path.join(sessions, 'archived.jsonl'),
    path.join(dir('codex', 'archived_sessions'), 'archived.jsonl'),
  )
  // The client is still writing the last line.
  claude('live')
  fs.appendFileSync(path.join(projects, 'live.jsonl'), '{"type":"assistant","cwd":"')
  claude('gone', path.join(root, 'build', 'deleted'))
  claude('inside', root, true, 'cd "' + root + '" && ls')
  claude('scratch', root, true, 'pnpm test', 'Always use pnpm here.', [
    {
      cwd: root,
      sessionId: 'scratch',
      type: 'assistant',
      message: {
        content: [
          {
            type: 'tool_use',
            name: 'Write',
            id: 'w',
            input: { file_path: path.join(dir('claude', 'memory'), 'a.md') },
          },
        ],
      },
    },
  ])
  // A resumed log that starts with rows of the session before it.
  claude('second')
  const rows = fs.readFileSync(path.join(projects, 'second.jsonl'), 'utf8')
  fs.writeFileSync(
    path.join(projects, 'second.jsonl'),
    rows.replaceAll('"sessionId":"second"', '"sessionId":"first"') + rows,
  )
  // Codex stores the folder of each command as a file address.
  const address = pathToFileURL(root).href
  codex('items', root, 'ls')
  fs.appendFileSync(
    path.join(sessions, 'items.jsonl'),
    JSON.stringify({
      type: 'event_msg',
      payload: {
        type: 'item_completed',
        item: {
          type: 'CommandExecution',
          command: ['bash', '-lc', 'pnpm lint'],
          cwd: address,
          exit_code: 0,
        },
      },
    }) + '\n',
  )
  const { scan } = ok('learn')
  assert.deepEqual(scan.totals, { ...none, claude: 6, codex: 3 })
  assert.deepEqual([scan.limited, scan.skipped], [0, 0])
  assert.equal(scan.candidates.find((c) => c.command === 'pnpm lint').passes, 1)
})
test('one unreadable log does not hide the others', (t) => {
  const { init, dir, ok, claude, codex } = temp(t)
  init()
  fs.writeFileSync(path.join(dir('codex', 'sessions'), 'bad.jsonl.zst'), 'not compressed')
  claude('a')
  codex('b')
  const { scan } = ok('learn')
  assert.deepEqual(scan.totals, { ...none, claude: 1, codex: 1 })
  assert.equal(scan.skipped, 1)
})
test('sessions in a linked worktree belong to the main folder', (t) => {
  const { init, dir, ok, claude, other } = temp(t)
  init()
  fs.writeFileSync(
    path.join(other, '.git'),
    'gitdir: ' + dir('my project', '.git', 'worktrees', 'w') + '\n',
  )
  claude('tree', other)
  assert.equal(ok('learn').scan.totals.claude, 1)
})
test('no command of a repo runs, and a check that fails is withdrawn', (t) => {
  const { init, root, ok, claude, codex } = temp(t)
  init()
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ scripts: { test: "node -e \"require('fs').writeFileSync('ran','1')\"" } }),
  )
  claude('a', root, true, 'npm test')
  codex('b', root, 'npm test')
  const initial = ok('learn')
  assert.equal(initial.policy.automatic[0].command, 'npm test')
  assert.equal(ok('learn').rev, initial.rev)
  claude('c', root, false, 'npm test')
  assert.equal(ok('learn').policy.automatic.length, 0)
  assert.equal(fs.existsSync(path.join(root, 'ran')), false)
})
test('OpenCode is read-only, only local top-level sessions count', (t) => {
  const { init, root, env, ok, other } = temp(t)
  init()
  const db = new DatabaseSync(env.OPENCODE_DB)
  db.exec(
    'CREATE TABLE session(id TEXT,directory TEXT,parent_id TEXT);CREATE TABLE message(id TEXT,session_id TEXT,data TEXT);CREATE TABLE part(message_id TEXT,session_id TEXT,data TEXT);',
  )
  for (const [id, cwd, parent] of [
    ['s', root, null],
    ['foreign', other, null],
    ['child', root, 's'],
  ]) {
    db.prepare('INSERT INTO session VALUES(?,?,?)').run(id, cwd, parent)
    db.prepare('INSERT INTO message VALUES(?,?,?)').run('m', id, JSON.stringify({ role: 'assistant' }))
    db.prepare('INSERT INTO part VALUES(?,?,?)').run(
      'm',
      id,
      JSON.stringify({
        type: 'tool',
        tool: 'bash',
        state: { status: 'completed', input: { command: 'go test ./...' }, metadata: { exit: 0 } },
      }),
    )
  }
  db.close()
  const prior = fs.readFileSync(env.OPENCODE_DB)
  const a = ok('learn')
  assert.equal(a.scan.totals.opencode, 1)
  assert.equal(a.scan.candidates[0].passes, 1)
  assert.deepEqual(fs.readFileSync(env.OPENCODE_DB), prior)
})
test('OpenCode 2 tables are read, with sub-sessions counted apart', (t) => {
  const { init, root, env, ok, other } = temp(t)
  init()
  const db = new DatabaseSync(env.OPENCODE_DB)
  db.exec(`CREATE TABLE session_v2(id TEXT PRIMARY KEY,directory TEXT,parent_id TEXT);
    CREATE TABLE session_message(id TEXT PRIMARY KEY,session_id TEXT,type TEXT,seq INTEGER,data TEXT);
    CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INTEGER,type TEXT,data TEXT)`)
  const say = db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?)')
  for (const [id, cwd, parent] of [
    ['s', root, null],
    ['foreign', other, null],
    ['child', root, 's'],
  ]) {
    db.prepare('INSERT INTO session_v2 VALUES(?,?,?)').run(id, cwd, parent)
    say.run(id + '1', id, 'user', 1, JSON.stringify({ text: 'Always use pnpm here.' }))
    const model = { id: 'dev', providerID: 'local' }
    const tokens = { input: 100, output: 30, reasoning: 5, cache: { read: 7, write: 0 } }
    say.run(id + '2', id, 'assistant', 2, JSON.stringify({ model, tokens, cost: 0.25, content: [] }))
    const state = {
      status: 'completed',
      input: { command: 'pnpm test', workdir: cwd },
      metadata: { exit: 0 },
    }
    db.prepare('INSERT INTO session_part VALUES(?,?,0,?,?)').run(
      id + '2',
      id,
      'tool',
      JSON.stringify({ type: 'tool', name: 'shell', state }),
    )
  }
  db.close()
  const a = ok('learn')
  assert.deepEqual(a.scan.missing.includes('opencode'), false)
  assert.deepEqual([a.scan.totals.opencode, a.scan.children, a.scan.limited], [1, 1, 0])
  assert.equal(a.scan.candidates[0].command, 'pnpm test')
  assert.equal(a.pending[0].text, 'Always use pnpm here.')
  const { rows } = ok('costs').reports[0].report
  assert.deepEqual(
    rows.map((r) => [r.model, r.part, r.usd]),
    [
      ['local/dev', 'subagent', 0.25],
      ['local/dev', 'session', 0.25],
    ],
  )
})
test('agents of an older version stop reading their sessions every minute, one time only', (t) => {
  const { init, root, env } = temp(t)
  init()
  const change = (seconds) => {
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'))
    db.exec(`UPDATE agents SET body=json_set(body,'$.settings.interval',${seconds})`)
    db.close()
  }
  const open = () => {
    const r = spawnSync(program, ['--session'], {
      ...{ env, cwd: root, encoding: 'utf8', timeout: 30000 },
      input: '{"op":"list"}\n',
    })
    return JSON.parse(r.stdout.trim()).data.agents[0].settings.interval
  }
  change(60)
  assert.equal(open(), 3600)
  change(60)
  assert.equal(open(), 60)
})
test('numbered requests are answered while a scan is running', async (t) => {
  const { init, root, env, claude } = temp(t)
  init()
  claude('a')
  const p = spawn(program, ['--session'], {
    env,
    cwd: root,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  const next = async () => JSON.parse((await lines.next()).value)
  p.stdin.write('{"op":"list"}\n')
  const [a] = (await next()).data.agents
  const scan = { op: 'scan', source: 'all', id: a.id, version: a.version }
  const send = (call, message) => p.stdin.write(JSON.stringify({ call, message }) + '\n')
  send(1, scan)
  send(2, { op: 'list' })
  const list = await next()
  assert.equal(list.call, 2)
  assert.equal(list.reply.data.agents[0].scan.at, 0)
  send(3, { op: 'progress' })
  const progress = await next()
  assert.equal(progress.call, 3)
  assert.deepEqual(
    progress.reply.data.map((w) => [w.op, w.id]),
    [['scan', a.id]],
  )
  const scanned = await next()
  assert.equal(scanned.call, 1)
  assert.equal(scanned.reply.data.agents[0].scan.totals.claude, 1)
  p.stdin.write('{"call":4,"message":{"op":"progress"}}\n')
  assert.deepEqual((await next()).reply.data, [])
  p.stdin.end()
  await once(p, 'exit')
})
test('the scanner reports counts only and leaves data of other folders out of the total', (t) => {
  const { root, other, env, claude } = temp(t)
  claude('mine')
  claude('foreign', other)
  const scanner = path.resolve('dist', 'fledgent-scan' + (process.platform === 'win32' ? '.exe' : ''))
  const request = {
    root,
    home: root,
    neutral: [],
    claude: [path.join(env.CLAUDE_CONFIG_DIR, 'projects')],
    epoch: 'test',
    known: {},
    progress: true,
  }
  const r = spawnSync(scanner, { input: JSON.stringify(request), encoding: 'utf8', timeout: 9000 })
  const last = JSON.parse(r.stderr.trim().split('\n').at(-1))
  assert.deepEqual([last.files, last.of, last.sessions], [2, 2, 1])
  assert.ok(last.total > 0 && last.bytes === last.total)
  assert.deepEqual(Object.keys(last).sort(), ['bytes', 'files', 'of', 'sessions', 'total'])
  // Threads finish in any order. A changed order would look like new evidence.
  for (let i = 0; i < 40; i++) claude('more' + i, root, true, 'pnpm test', 'x'.repeat(i * 900))
  const order = () =>
    JSON.parse(
      spawnSync(scanner, { input: JSON.stringify(request), encoding: 'utf8' }).stdout,
    ).files.map((f) => f.key)
  const first = order()
  assert.equal(first.length, 42)
  for (let i = 0; i < 4; i++) assert.deepEqual(order(), first)
})
test('quick learn keeps what it found and drafts a skill once there are enough examples', (t) => {
  const { init, rpc, claude } = temp(t)
  init()
  const [a] = rpc({ op: 'list' }).data.agents
  const quick = ({ version }) => {
    const r = rpc({ op: 'quickLearn', id: a.id, version })
    assert.equal(r.ok, true, r.error)
    return r.data.agents[0]
  }
  claude('one', undefined, true, 'pnpm test', 'Run unit tests for the login module.')
  claude('two', undefined, true, 'pnpm test', 'Run unit tests for the search module.')
  const few = quick(a)
  assert.equal(few.scan.examples, 2)
  assert.equal(few.scan.totals.claude, 2)
  assert.equal(few.trial, undefined)
  // The first request is about another kind of command. The second one is the example.
  claude('three', undefined, true, 'pnpm test', 'Please check the export page.', [
    { type: 'user', message: { content: 'Run unit tests for the export module.' } },
  ])
  const enough = quick(few)
  assert.equal(enough.scan.examples, 3)
  assert.equal(enough.trial.state, 'waiting')
  assert.deepEqual(quick(enough).trial, enough.trial)
})
test('opening an agent reads its sessions without getting in the way', (t) => {
  const { init, rpc, claude } = temp(t)
  init()
  let [a] = rpc({ op: 'list' }).data.agents
  const send = (request) => {
    const r = rpc({ ...request, id: a.id, version: a.version })
    assert.equal(r.ok, true, r.error)
    a = r.data.agents[0]
  }
  const open = () => send({ op: 'scan', source: 'all', auto: true })
  const found = () => a.policy.automatic.map((c) => c.command)
  const scans = () => a.events.filter((e) => e.kind === 'scan').length
  claude('one', undefined, true, 'pnpm test', 'Run unit tests for the login module.')
  claude('two', undefined, true, 'pnpm test', 'Run unit tests for the search module.')
  claude('three', undefined, true, 'pnpm test', 'Run unit tests for the export module.')
  open()
  // Everything the map shows is there, but only the user starts a draft.
  assert.equal(a.scan.totals.claude, 3)
  assert.equal(a.scan.examples, 3)
  assert.deepEqual(found(), ['pnpm test'])
  assert.equal(a.trial, undefined)
  open()
  assert.equal(scans(), 1, 'the activity lists only the first one')

  send({ op: 'quickLearn' })
  const { rev, trial } = a
  assert.equal(trial.state, 'waiting')
  // Enough passes to change the profile.
  for (const id of ['four', 'five', 'six']) claude(id, undefined, true, 'pnpm lint')
  open()
  assert.equal(a.scan.totals.claude, 6)
  assert.equal(a.pending.length, 1)
  assert.equal(a.rev, rev, 'a waiting draft stays valid')
  assert.deepEqual(a.trial, trial)
  assert.deepEqual(found(), ['pnpm test'])
  send({ op: 'resolve', accept: false })
  open()
  assert.deepEqual(found(), ['pnpm lint', 'pnpm test'])
})
test('review, refresh, rollback, and keep hand-edited files intact', (t) => {
  const { env, init, root, ok, raw, claude } = temp(t)
  init()
  claude('a')
  oldProfiles(env.FLEDGENT_HOME, ok('show'), 'claude')
  const profile = path.join(root, ok('install', 'claude').profiles.claude.path)
  const read = () => fs.readFileSync(profile, 'utf8')
  const first = ok('learn').pending[0]
  assert.doesNotMatch(read(), /Always use pnpm/)
  ok('adopt', first.id)
  assert.match(read(), /Always use pnpm/)
  ok('rollback')
  assert.doesNotMatch(read(), /Always use pnpm/)
  assert.equal(ok('learn').pending.length, 0)
  fs.writeFileSync(profile, 'my manual update')
  claude('b')
  ok('learn')
  assert.equal(read(), 'my manual update')
  assert.equal(raw('install', 'claude').status, 1)
  assert.equal(ok('show').profiles.claude.state, 'modified')
})
test('resource suggestions need approval and can be removed', (t) => {
  const { root, init, ok, other, raw } = temp(t)
  init()
  fs.writeFileSync(
    path.join(root, 'RULES.md'),
    '- Rule: Use a stable ordering for the events.\nRule: password XXX123\nFree text',
  )
  fs.writeFileSync(path.join(other, 'RULES.md'), 'Rule: This belongs elsewhere.')
  assert.equal(raw('resource', path.join(other, 'RULES.md')).status, 1)
  const a = ok('resource', 'RULES.md')
  assert.equal(a.pending.length, 1)
  assert.equal(a.policy.rules.length, 0)
  const key = a.pending[0].id
  ok('adopt', key)
  ok('revoke', key)
  assert.equal(ok('resource', 'RULES.md').pending.length, 0)
})
test('read-only v0.4 import excludes worker, secrets, profiles and grants', (t) => {
  const { env, root, ok, raw } = temp(t)
  const p = path.join(env.REPOAGENT_HOME, 'abc123456789ffff.json')
  const source = JSON.stringify({
    root,
    auto: { enabled: true, token: 'old-token' },
    bridges: { private: 'old-grant' },
    adopted: { n: { text: 'Only test the touched modules.' } },
    approved: { v: { command: 'cargo check' } },
    revision: 7,
  })
  fs.writeFileSync(p, source)
  ok('migrate')
  const v = ok('show')
  assert.equal(v.rev, 7)
  assert.equal(v.settings.enabled, false)
  assert.equal(v.policy.rules.length, 1)
  assert.equal(v.policy.checks[0].command, 'cargo check')
  assert.doesNotMatch(JSON.stringify(v), /old-token|old-grant/)
  assert.equal(raw('migrate').status, 1)
  assert.equal(fs.readFileSync(p, 'utf8'), source)
})
test('worker updates only its folder and stops on request', { timeout: 18000 }, async (t) => {
  const { init, ok, claude, root, invoke, other } = temp(t)
  const id = init()
  claude('a')
  claude('b')
  claude('foreign', other)
  ok('auto', 'on', '--interval', '3')
  try {
    for (let i = 0; i < 20 && !ok('show').settings.poll; i++) await sleep(100)
    const a = ok('show')
    assert.equal(a.running, true)
    assert.equal(a.policy.automatic.length, 1)
    assert.equal(invoke(['note', '--agent', id], 'Use the stable API for the project.').status, 0)
    assert.ok(ok('pending').some((n) => n.source === 'agent'))
    claude('c', root, false)
    for (let i = 0; i < 30 && ok('show').policy.automatic.length; i++) await sleep(150)
    assert.equal(ok('show').policy.automatic.length, 0)
  } finally {
    ok('auto', 'off')
    await sleep(3200)
  }
  assert.equal(ok('show').running, false)
})
test('loopback API needs token and matching origin', async (t) => {
  const { root, env, init } = temp(t)
  init()
  const p = spawn(program, ['ui', '--no-browser'], {
    env,
    cwd: root,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  try {
    const [line] = await once(p.stdout, 'data'),
      url = new URL(String(line).trim())
    const ask = (token, origin) =>
      fetch(url.origin + '/rpc', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
          Origin: origin,
        },
        body: '{"op":"list"}',
      })
    assert.equal((await ask('bad', url.origin)).status, 403)
    assert.equal((await ask(url.hash.slice(1), 'https://example.com')).status, 403)
    assert.equal((await (await ask(url.hash.slice(1), url.origin)).json()).data.agents.length, 1)
  } finally {
    p.kill()
    await once(p, 'exit')
  }
})
test(
  'all three clients route Bash via the session adapter in the live folder without shell interpolation',
  { skip: process.platform === 'win32' },
  (t) => {
    const { root, env, init, dir, ok, raw } = temp(t)
    older(env.FLEDGENT_HOME, init())
    ok('freehand', 'on')
    const bin = dir('bin')
    env.PATH = bin + path.delimiter + env.PATH
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      mcp: { other: { type: 'local', command: ['echo', 'private-arg'] } },
    })
    for (const name of ['claude', 'codex', 'opencode']) {
      const file = path.join(bin, name)
      fs.writeFileSync(
        file,
        `#!/usr/bin/env node
const args=process.argv.slice(2)
if(args[0]==='mcp'){console.log(JSON.stringify([{name:'other',enabled:true}]));process.exit(0)}
if(args[0]==='--version'){console.log('1.19.6');process.exit(0)}
console.log(JSON.stringify({cwd:process.cwd(),args,config:process.env.OPENCODE_CONFIG_CONTENT,text:require('fs').readFileSync(0,'utf8')}))`,
        { mode: 0o755 },
      )
      const data = ok('run', '--client', name, '--task', 'check; touch fail')
      assert.equal(data.cwd, root)
      assert.match(JSON.stringify(data), /check; touch fail/)
      assert.match(JSON.stringify(data), /freehand\.pyz/)
      if (name === 'claude') {
        assert.ok(data.args.includes('--strict-mcp-config'))
        const removed = data.args[data.args.indexOf('--disallowedTools') + 1].split(',')
        for (const tool of ['Bash', 'PowerShell', 'Monitor', 'Edit', 'Write', 'WebFetch'])
          assert.ok(removed.includes(tool), tool)
        // Bash cannot do these, so the client keeps them. Without Read it uploads no file in the browser.
        for (const tool of ['Read', 'WebSearch', 'Agent', 'AskUserQuestion', 'ExitPlanMode'])
          assert.ok(!removed.includes(tool), tool)
        const spec = JSON.parse(data.args[data.args.indexOf('--mcp-config') + 1]).mcpServers
        assert.deepEqual(Object.keys(spec), ['fledgent'])
        assert.ok(spec.fledgent.args.includes(root))
        assert.equal(spec.fledgent.alwaysLoad, true)
      } else if (name === 'codex') {
        assert.ok(data.args.includes('mcp_servers.other.enabled=false'))
        assert.ok(data.args.includes('shell_tool') && data.args.includes('unified_exec'))
        assert.ok(!data.args.some((x) => x.includes('web_search')))
        assert.ok(data.args.some((x) => x.includes('default_tools_approval_mode="prompt"')))
      } else {
        const config = JSON.parse(data.config)
        const key = data.args[data.args.indexOf('--agent') + 1]
        // Agents started by the session follow the same rules.
        for (const rules of [config.agent[key].permission, config.permission]) {
          for (const tool of ['read', 'edit', 'glob', 'grep', 'bash', 'shell', 'webfetch', 'skill'])
            assert.equal(rules[tool], 'deny', tool)
          assert.equal(rules.fledgent_bash, 'ask')
          for (const tool of ['*', 'websearch', 'subagent', 'question', 'execute'])
            assert.equal(rules[tool], undefined, tool)
        }
        assert.equal(config.mcp.fledgent.codemode, false)
        assert.ok(config.mcp.fledgent.command.includes(root))
        assert.deepEqual(config.mcp.other, { enabled: false })
        assert.doesNotMatch(data.config, /private-arg/)
      }
      assert.equal(fs.existsSync(path.join(root, 'fail')), false)
    }
    assert.equal(raw('run', '--client', 'freehand', '--task', 'no').status, 1)
  },
)
test('Codex starts when one of its plugins brings an MCP server', (t) => {
  const { env, init, dir, ok } = temp(t)
  // Only a project from before turns off everything that its client has.
  older(env.FLEDGENT_HOME, init())
  // Like Codex, it lists the servers of plugins unless they are off, and it does not start when
  // it has to turn off a server that is not in its settings.
  const script = `const args = process.argv.slice(2)
if (args.includes('mcp')) {
  const names = args.includes('features.plugins=false') ? ['own'] : ['own', 'from_plugin']
  console.log(JSON.stringify(names.map((name) => ({ name, enabled: true }))))
} else if (args.includes('mcp_servers.from_plugin.enabled=false')) {
  console.error('Error: invalid transport')
  process.exit(1)
} else console.log(JSON.stringify({ args }))`
  const bin = dir('bin')
  const pkg = dir('bin', 'node_modules', '@openai', 'codex')
  fs.writeFileSync(path.join(pkg, 'package.json'), '{"name":"@openai/codex","bin":"codex.js"}')
  fs.writeFileSync(path.join(pkg, 'codex.js'), script)
  fs.writeFileSync(path.join(bin, 'codex.cmd'), '@exit 1')
  fs.writeFileSync(path.join(bin, 'codex'), '#!/usr/bin/env node\n' + script, { mode: 0o755 })
  const before = Object.entries(env).find(([key]) => /^path$/i.test(key))[1]
  for (const key of Object.keys(env)) if (/^path$/i.test(key)) delete env[key]
  env.PATH = bin + path.delimiter + before
  const { args } = ok('run', '--client', 'codex', '--task', 'hello')
  assert.ok(args.includes('mcp_servers.own.enabled=false'))
  assert.ok(args.includes('features.plugins=false'))
})
test('OpenCode 2 gets a server of its own, and OpenCode 1 the options that it knows', (t) => {
  const { env, init, dir, ok } = temp(t)
  older(env.FLEDGENT_HOME, init())
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
    mcp: { other: { type: 'local', command: ['echo', 'private-arg'] } },
    policies: [{ action: 'provider.use', resource: 'some', effect: 'deny' }],
  })
  const bin = dir('bin')
  const pkg = dir('bin', 'node_modules', 'opencode-ai')
  const before = Object.entries(env).find(([key]) => /^path$/i.test(key))[1]
  for (const key of Object.keys(env)) if (/^path$/i.test(key)) delete env[key]
  env.PATH = bin + path.delimiter + before
  fs.writeFileSync(path.join(pkg, 'package.json'), '{"name":"opencode-ai","bin":"opencode.js"}')
  fs.writeFileSync(path.join(bin, 'opencode.cmd'), '@exit 1')
  const plan = (version, asked, ...more) => {
    const script = `console.log(process.argv[2] === '--version' ? ${JSON.stringify(version)} : '')`
    fs.writeFileSync(path.join(pkg, 'opencode.js'), script)
    fs.writeFileSync(path.join(bin, 'opencode'), '#!/usr/bin/env node\n' + script, { mode: 0o755 })
    env.FLEDGENT_PLAN = asked
    const { run, env: set } = ok('run', '--client', 'opencode', ...more)
    const from = run.findIndex((x) => ['run', '--standalone', '--agent'].includes(x))
    return { args: run.slice(from), config: JSON.parse(set.OPENCODE_CONFIG_CONTENT) }
  }
  const key = 'fledgent-my-agent'
  const task = ['--task', 'hello']
  // The window of version 2 has no option for the agent, but `run` still has it.
  for (const version of ['opencode v2.6.7', 'v3.0.0', '']) {
    const { args, config } = plan(version, 'terminal', ...task)
    assert.deepEqual(args, ['--standalone', '--prompt', 'hello'], version)
    assert.equal(config.default_agent, key)
    // `build` answers a request that comes with the start.
    assert.equal(config.agent.build?.prompt, undefined)
    assert.equal(config.agent[key].prompt, undefined)
    assert.match(fs.readFileSync(config.instructions.at(-1), 'utf8'), /freehand mcp/)
    assert.deepEqual(Object.keys(config.mcp), ['fledgent'])
    assert.deepEqual(config.policies, [
      { action: 'provider.use', resource: 'some', effect: 'deny' },
      { action: 'mcp.use', resource: '*', effect: 'deny' },
      { action: 'mcp.use', resource: 'fledgent', effect: 'allow' },
    ])
    assert.doesNotMatch(JSON.stringify(config), /private-arg/)
  }
  const typed = plan('opencode v2.6.7', 'terminal')
  assert.deepEqual(typed.args, ['--standalone'])
  assert.equal(typed.config.agent.build, undefined)
  assert.deepEqual(plan('opencode v2.6.7', 'pipe', ...task).args, [
    'run',
    '--standalone',
    '--agent',
    key,
    '--',
    'hello',
  ])
  for (const version of ['1.19.6', 'opencode v1.19.6']) {
    const { args, config } = plan(version, 'terminal', ...task)
    assert.deepEqual(args, ['--agent', key, '--prompt', 'hello'], version)
    assert.deepEqual(config.mcp.other, { enabled: false })
    assert.equal(config.default_agent, undefined)
    assert.equal(config.agent.build, undefined)
    assert.equal(config.policies.length, 1)
  }
})
test('with both features off, clients keep their own tools and still get the instructions', (t) => {
  const { root, env, init, dir, ok, raw, rpc } = temp(t)
  const id = init()
  ok('on-demand', 'off')
  // It is off until somebody turns it on, and no session does that by itself.
  assert.equal(ok('show').settings.freehand, false)
  env.FLEDGENT_SESSION_AGENT = id
  assert.equal(raw('freehand', 'on').status, 1)
  delete env.FLEDGENT_SESSION_AGENT
  assert.match(raw('freehand', 'maybe').stderr, /^freehand on \| off/)
  assert.equal(ok('freehand', 'on').settings.freehand, true)
  fs.writeFileSync(path.join(root, 'HOW.md'), '# Integration tests\n\nRun pnpm test before a commit.\n')
  const doc = ok('distill', 'HOW.md', '--query', 'integration tests')
  ok('accept')
  const agent = () => rpc({ op: 'list' }).data.agents[0]
  const send = (op, more) => {
    const { ok, data, ...problem } = rpc({ op, id, version: agent().version, ...more })
    assert.ok(ok, JSON.stringify(problem))
    return data.agents[0]
  }
  const names = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex', opencode: 'opencode-ai' }
  const script = `const config=process.env.OPENCODE_CONFIG_CONTENT
const file=config && JSON.parse(config).instructions?.at(-1)
console.log(JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2),config,guide:file&&require('fs').readFileSync(file,'utf8'),text:require('fs').readFileSync(0,'utf8')}))`
  const bin = dir('bin')
  for (const [name, pkg] of Object.entries(names)) {
    const folder = dir('bin', 'node_modules', ...pkg.split('/'))
    fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ name: pkg, bin: 'x.js' }))
    fs.writeFileSync(path.join(folder, 'x.js'), script)
    fs.writeFileSync(path.join(bin, name + '.cmd'), '@exit 1')
    fs.writeFileSync(path.join(bin, name), '#!/usr/bin/env node\n' + script, { mode: 0o755 })
  }
  const before = Object.entries(env).find(([key]) => /^path$/i.test(key))[1]
  for (const key of Object.keys(env)) if (/^path$/i.test(key)) delete env[key]
  env.PATH = bin + path.delimiter + before
  const other = { type: 'local', command: ['echo', 'mine'] }
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify({ mcp: { other } })
  // Only Freehand needs Python.
  env.FLEDGENT_PYTHON = path.join(root, '..', 'no-python')

  oldProfiles(env.FLEDGENT_HOME, agent(), 'claude')
  send('install', { client: 'claude' })
  const profile = () => fs.readFileSync(path.join(root, '.claude', 'agents', 'my-agent.md'), 'utf8')
  assert.match(profile(), /the fledgent MCP server/)
  assert.equal(raw('run', '--client', 'claude', '--task', 'hello').status, 1)

  const off = send('freehand', { enabled: false })
  assert.equal(off.settings.freehand, false)
  assert.equal(off.profiles.claude.state, 'ready')
  assert.doesNotMatch(profile(), /fledgent MCP server|freehand (mcp|skill)/)
  assert.equal(send('auto', { enabled: false, source: 'all', interval: 900 }).settings.freehand, false)
  for (const name of Object.keys(names)) {
    const data = ok('run', '--client', name, '--task', 'hello')
    assert.equal(data.cwd, root)
    const said = JSON.stringify(data)
    assert.match(said, /Work in this project with your own tools/)
    // Its client loads the skill from a folder for this session, or the instructions name it.
    assert.ok(said.includes('session-skills') || said.includes(doc.name), said)
    assert.doesNotMatch(said, /freehand\.pyz|disallowedTools|strict-mcp-config|shell_tool|plugins=false/)
    if (name !== 'opencode') continue
    const config = JSON.parse(data.config)
    assert.deepEqual(config.mcp, { other })
    assert.equal(fs.existsSync(config.instructions.at(-1)), false)
    assert.equal(config.permission, undefined)
    assert.equal(config.agent['fledgent-my-agent'].permission, undefined)
  }
  // The instructions name a command that reads a skill without Freehand.
  const [program, ...argv] = JSON.parse(profile().match(/^\[.*"skill".*\]$/m)[0])
  const read = spawnSync(program, [...argv, doc.name], { cwd: dir('other'), env, encoding: 'utf8' })
  assert.equal(read.status, 0, read.stderr)
  assert.match(read.stdout, /pnpm test/)

  send('freehand', { enabled: true })
  assert.match(profile(), /the fledgent MCP server/)
})
test('refuse symlink profile and history scope escapes', { skip: process.platform === 'win32' }, (t) => {
  const { init, root, other, raw, claude, ok } = temp(t)
  init()
  fs.symlinkSync(other, path.join(root, '.claude'), 'dir')
  assert.equal(raw('install', 'claude').status, 1)
  claude('wrong', path.join(root, '.claude'))
  assert.equal(ok('learn').scan.totals.claude, 0)
  assert.equal(fs.readdirSync(other).length, 0)
})
test('explicitly matched suggestion disappears after a session crosses repo boundary', (t) => {
  const { init, claude, root, other, ok } = temp(t)
  init()
  claude('still-open')
  assert.equal(ok('learn').pending.length, 1)
  claude('still-open', root, true, 'pnpm test', 'Always use pnpm here.', [{ cwd: other }])
  assert.equal(ok('learn').pending.length, 0)
})
test('agent-specific storage and permissions prevent another project from adopting notes', (t) => {
  const { init, ok, other, claude, raw, root } = temp(t)
  init()
  ok('init', other, '--client', 'claude')
  claude('a', root, true, 'pnpm test', 'Always use pnpm for the frontend.')
  claude('b', other, true, 'pnpm test', 'Always use yarn for the backend.')
  const note = ok('learn').pending[0]
  const b = ok('learn', '--root', other)
  assert.equal(b.pending.length, 1)
  assert.equal(b.pending[0].text, 'Always use yarn for the backend.')
  assert.equal(raw('adopt', note.id, '--root', other).status, 1)
  assert.equal(ok('pending')[0].id, note.id)
})
test(
  'launch only passes fixed client and folder argv to a terminal',
  { skip: process.platform !== 'linux' },
  async (t) => {
    const { env, dir, root, init, ok, rpc, base } = temp(t)
    init()
    const bin = dir('bin'),
      log = path.join(base, 'terminal.json')
    env.PATH = bin + path.delimiter + env.PATH
    fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 0', { mode: 0o755 })
    fs.writeFileSync(
      path.join(bin, 'x-terminal-emulator'),
      '#!/usr/bin/env node\nrequire("fs").writeFileSync(' +
        JSON.stringify(log) +
        ', JSON.stringify(process.argv.slice(2)))',
      { mode: 0o755 },
    )
    const a = ok('install', 'claude')
    const r = { op: 'launch', client: 'claude', id: a.id, version: a.version }
    assert.equal(rpc({ ...r, argv: ['unsafe'] }).ok, false)
    assert.equal(rpc(r).ok, true)
    for (let i = 0; i < 20 && !fs.existsSync(log); i++) await sleep(80)
    assert.deepEqual(JSON.parse(fs.readFileSync(log, 'utf8')), [
      '-e',
      ...kept,
      'run',
      '--root',
      root,
      '--client',
      'claude',
    ])
  },
)

function checks(f) {
  const { root, claude } = f
  for (const [i, name] of ['login', 'sidebar', 'search', 'dashboard', 'export', 'storage'].entries())
    claude('act' + i, root, true, 'pnpm test', 'Run unit tests for the ' + name + ' module.')
}
function relay(f, win) {
  let result = f.ok('sleep', 'start')
  for (let i = 0; i < 6 && result.state === 'waiting'; i++) {
    const prompts = f.ok('sleep', 'next')
    assert.equal(result.pending, prompts.length)
    const answers = {}
    for (const { id, prompt } of prompts) {
      assert.ok(!prompt.includes('other-project-marker'))
      answers[id] = prompt.includes('actionable-feedback')
        ? JSON.stringify([
            { op: 'add', content: 'Use pnpm test for unit checks. Answer only the command or UNKNOWN.' },
          ])
        : win && prompt.includes('Use pnpm test')
          ? 'pnpm test'
          : 'npm test'
    }
    const response = f.invoke(['sleep', 'answer'], JSON.stringify(answers))
    assert.equal(response.status, 0, response.stderr)
    result = JSON.parse(response.stdout)
  }
  return result
}
test('official SkillOpt-Sleep handoff uses distinct sessions and applies only an approved improvement', (t) => {
  const f = temp(t)
  f.init()
  checks(f)
  f.claude('foreign', f.other, true, 'pnpm test', 'Run tests for other-project-marker.')
  oldProfiles(f.env.FLEDGENT_HOME, f.ok('show'), 'codex')
  const file = path.join(f.root, f.ok('install', 'codex').profiles.codex.path)
  const before = fs.readFileSync(file, 'utf8')
  const r = relay(f, true)
  assert.equal(r.state, 'review')
  assert.equal(r.baseline, 0)
  assert.equal(r.candidate, 1)
  assert.equal(r.train + r.validation, 6)
  assert.ok(r.skill.source_trajectories.every((v) => !r.skill.validation.includes(v)))
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  f.ok('accept')
  const state = f.ok('show')
  const skill = state.policy.skills[0]
  const measured = skill.proof.examples.filter((e) => e.before !== undefined)
  assert.equal(skill.proof.appliedRev, state.rev)
  assert.deepEqual(measured.map((e) => e.id).sort(), [...skill.validation].sort())
  assert.ok(measured.length && measured.every((e) => e.before === 0 && e.after === 1))
  assert.ok(skill.proof.examples.every((e) => !('intent' in e) && !('prompt' in e)))
  assert.doesNotMatch(JSON.stringify(skill.proof), /other-project-marker/)
  // The replay measures command choice. Its answer format must stay out of ordinary replies.
  assert.match(skill.body, /Answer only the command or UNKNOWN/)
  assert.equal(f.ok('skills').skills[0].body, skill.body)
  const guidance = (text) => {
    assert.doesNotMatch(text, /SKILLOPT-SLEEP|Answer only|UNKNOWN/)
    assert.equal(text.match(/pnpm test/g)?.length, 1)
  }
  guidance(fs.readFileSync(file, 'utf8'))
  guidance(f.raw('guide').stdout)
  f.env.FLEDGENT_SESSION_AGENT = state.id
  f.env.FLEDGENT_SESSION_CLIENT = 'codex'
  guidance(f.ok('skills').skills[0].body)
  guidance(f.raw('skill', skill.name).stdout)
  const key = ['learned', state.root, skill.name].join('\n')
  const id = createHash('sha256').update(key).digest('hex').slice(0, 16)
  guidance(f.raw('skill', id).stdout)
  delete f.env.FLEDGENT_SESSION_AGENT
  delete f.env.FLEDGENT_SESSION_CLIENT
  f.ok('rollback')
  assert.equal(fs.readFileSync(file, 'utf8'), before)
})
test('SkillOpt rejects flat held-out scores and refuses to apply', (t) => {
  const f = temp(t)
  f.init()
  checks(f)
  const r = relay(f, false)
  assert.equal(r.state, 'rejected')
  assert.equal(f.raw('accept').status, 1)
  assert.equal(f.ok('skills').skills.length, 0)
  f.ok('discard')
  assert.equal(f.ok('sleep', 'status'), null)
})
test('refuse overlapping, insufficient and stale sleep data', (t) => {
  const f = temp(t)
  f.init()
  f.claude('other', f.root, true, 'pnpm test', 'Run tests for workspace.')
  f.claude('duplicate', f.root, true, 'pnpm test', 'Run tests for workspace.')
  assert.equal(f.raw('sleep', 'start').status, 1)
  checks(f)
  f.ok('sleep', 'start')
  assert.equal(f.invoke(['sleep', 'answer'], '{}').status, 1)
  f.ok('learn')
  assert.equal(f.invoke(['sleep', 'answer'], '{}').status, 1)
})
test('Resource2Skill BM25 + SkillLens SkillStore extract, validate provenance and load only on demand', (t) => {
  const f = temp(t)
  f.init()
  const doc = path.join(f.root, 'HOW.md')
  fs.writeFileSync(
    doc,
    '# Local\\nStore data in a local database.\\n# Testing\\nRun targeted integration tests before merging.\\nDo not share password Secret99.\\n'.replaceAll(
      '\\n',
      '\n',
    ),
  )
  assert.equal(f.raw('distill', 'HOW.md', '--query', 'bicycles').status, 1)
  const a = f.ok('distill', 'HOW.md', '--query', 'integration tests')
  assert.match(a.body, /targeted integration/)
  assert.doesNotMatch(a.body, /database|Secret99/)
  assert.deepEqual(a.source_trajectories, ['HOW.md#L4'])
  fs.appendFileSync(doc, 'Edited after review.')
  assert.equal(f.raw('accept').status, 1)
  f.ok('discard')
  const b = f.ok('distill', 'HOW.md', '--query', 'integration tests')
  f.ok('accept')
  const snapshot = f.ok('show')
  const proof = snapshot.policy.skills[0].proof
  assert.equal(proof.appliedRev, snapshot.rev)
  assert.equal(proof.inputRev + 1, snapshot.rev)
  assert.deepEqual(
    proof.refs.map((e) => e.id),
    ['HOW.md#L4'],
  )
  assert.ok(proof.omitted.includes('HOW.md#L2'))
  assert.match(proof.refs[0].line, /targeted integration/)
  assert.doesNotMatch(JSON.stringify(proof), /Secret99|database/)
  const guide = f.raw('guide').stdout
  assert.ok(guide.includes(b.name))
  assert.doesNotMatch(guide, /targeted integration/)
  assert.match(f.raw('skill', b.name).stdout, /targeted integration/)
  f.ok('remove-skill', b.name)
  assert.equal(f.raw('skill', b.name).status, 1)
  f.ok('rollback')
  assert.equal(f.ok('skills').skills.length, 1)
})
test(
  'client drive requires consent and uses one isolated invocation per prompt',
  { skip: process.platform === 'win32' },
  (t) => {
    const f = temp(t)
    f.init()
    checks(f)
    f.ok('sleep', 'start')
    const bin = f.dir('tools')
    f.env.PATH = bin + path.delimiter + f.env.PATH
    const log = path.join(f.base, 'trace')
    fs.writeFileSync(
      path.join(bin, 'codex'),
      "#!/usr/bin/env node\nconst fs=require('fs'),s=fs.readFileSync(0,'utf8');fs.appendFileSync(" +
        JSON.stringify(log) +
        ",JSON.stringify([process.cwd(),process.argv.slice(2)])+'\\n'); const text=s.includes('actionable-feedback')?JSON.stringify([{op:'add',content:'Use pnpm test for unit checks.'}]):s.includes('Use pnpm test')?'pnpm test':'npm test'; console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}})); console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:100,cached_input_tokens:60,output_tokens:5}}))",
      { mode: 0o755 },
    )
    assert.equal(f.raw('sleep', 'drive', '--client', 'codex').status, 1)
    assert.ok(!fs.existsSync(log))
    const r = f.raw('sleep', 'drive', '--client', 'codex', '--confirm-usage')
    assert.equal(r.status, 0, r.stderr)
    // It did better, so the agent has it now.
    assert.equal(f.ok('skills').skills.length, 1)
    const calls = fs
      .readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
    assert.ok(calls.length > 6)
    assert.ok(
      calls.every(
        ([dir, args]) => dir !== f.root && args.includes('--ephemeral') && args.includes('read-only'),
      ),
    )
    assert.equal(new Set(calls.map(([dir]) => dir)).size, calls.length)
    // Nothing else records these calls, so the replies are counted.
    const { rows } = f.ok('costs').reports[0].report
    assert.deepEqual(
      rows.map((r) => [r.part, r.client, r.calls, r.input, r.read, r.output]),
      [['skills', 'codex', calls.length, calls.length * 40, calls.length * 60, calls.length * 5]],
    )
  },
)

test(
  'opt-in auto preparation stops at handoff, stays local and does not recreate a dismissed batch',
  { timeout: 25000 },
  async (t) => {
    const f = temp(t)
    f.init()
    checks(f)
    f.ok('learn')
    f.ok('sleep', 'auto-on')
    f.ok('auto', 'on', '--interval', '3')
    try {
      for (let i = 0; i < 32 && !f.ok('sleep', 'status'); i++) await sleep(180)
      const status = f.ok('sleep', 'status')
      assert.equal(status.state, 'waiting')
      assert.equal(status.pending, 6)
      f.ok('discard')
      await sleep(3500)
      assert.equal(f.ok('sleep', 'status'), null)
      assert.equal(f.ok('skills').skills.length, 0)
    } finally {
      f.ok('auto', 'off')
      await sleep(3100)
    }
  },
)

test('desktop exposes Freehand as a shared executor, never a client', (t) => {
  const f = temp(t)
  f.init()
  f.ok('freehand', 'on')
  f.claude('one')
  f.claude('two')
  f.ok('learn')
  const a = f.rpc({ op: 'list' }).data.agents[0]
  assert.deepEqual(Object.keys(a.available), clients)
  assert.equal(a.freehand.ready, true)
  assert.match(a.guidance, /the fledgent MCP server/)
  assert.match(a.guidance, /pnpm test/)
  assert.equal(a.guidance, f.raw('guide').stdout.trimEnd())
  assert.equal(f.rpc({ op: 'launch', id: a.id, version: a.version, client: 'freehand' }).ok, false)
})
test(
  'desktop launches the shared executor with the selected native client only after install',
  { skip: process.platform !== 'linux' },
  async (t) => {
    const f = temp(t)
    f.init()
    f.ok('freehand', 'on')
    const bin = f.dir('tools'),
      log = path.join(f.base, 'terminal-test.json')
    fs.writeFileSync(path.join(bin, 'opencode'), '#!/bin/sh\nexit 1', { mode: 0o755 })
    fs.writeFileSync(
      path.join(bin, 'x-terminal-emulator'),
      '#!/usr/bin/env node\nrequire("fs").writeFileSync(' +
        JSON.stringify(log) +
        ',JSON.stringify(process.argv.slice(2)))',
      { mode: 0o755 },
    )
    f.env.PATH = bin + path.delimiter + f.env.PATH
    const request = () => {
      const a = f.rpc({ op: 'list' }).data.agents[0]
      return { op: 'launch', client: 'opencode', id: a.id, version: a.version }
    }
    assert.equal(f.rpc(request()).ok, false)
    f.ok('install', 'opencode')
    assert.equal(f.rpc({ ...request(), client: 'freehand' }).ok, false)
    assert.equal(f.rpc(request()).ok, true)
    for (let i = 0; i < 30 && !fs.existsSync(log); i++) await sleep(60)
    assert.deepEqual(JSON.parse(fs.readFileSync(log, 'utf8')), [
      '-e',
      ...kept,
      'run',
      '--root',
      f.root,
      '--client',
      'opencode',
    ])
  },
)
test('replay budgets are optional whole numbers, and unexpected arguments are rejected', (t) => {
  const f = temp(t)
  f.init()
  const a = f.rpc({ op: 'list' }).data.agents[0]
  const req = { op: 'drive', client: 'claude', id: a.id, version: a.version }
  for (const limit of [0, -1, 2.5, '12']) assert.match(f.rpc({ ...req, limit }).error, /Invalid input/)
  for (const more of [{}, { limit: 12 }, { limit: 5000 }])
    assert.match(f.rpc({ ...req, ...more }).error, /no valid pending run/)
  assert.match(f.rpc({ ...req, limit: 12, task: 'unexpected' }).error, /Invalid input/)
})

test('usage tracks actual skill reads by agent and version, not profile installs or exports', (t) => {
  const f = temp(t)
  f.init()
  const file = path.join(f.root, 'HOW.md')
  fs.writeFileSync(file, '# Checks\nRun targeted integration tests before merging.\n')
  const doc = f.ok('distill', 'HOW.md', '--query', 'integration tests')
  f.ok('accept')
  f.ok('install', 'codex')
  f.ok('skills')
  f.raw('guide')
  assert.deepEqual(f.ok('show').usage, [])
  assert.equal(f.raw('skill', 'bogus').status, 1)
  for (let i = 0; i < 2; i++) assert.equal(f.raw('skill', doc.name).status, 0)
  const before = f.ok('show').usage
  assert.equal(before[0].count, 2)
  assert.equal(before[0].action, 'read')
  assert.equal(before[0].client, 'cli')
  f.ok('init', f.other, '--name', 'other', '--client', 'claude')
  assert.deepEqual(f.ok('--root', f.other, 'show').usage, [])
  fs.writeFileSync(file, '# Checks\nRun the integration tests after each change.\n')
  f.ok('distill', 'HOW.md', '--query', 'integration tests')
  f.ok('accept')
  assert.deepEqual(f.ok('show').usage, [])
  f.ok('rollback')
  assert.deepEqual(f.ok('show').usage, before)
})
test(
  'injected skills and client-initiated reads have separate counters',
  { skip: process.platform === 'win32' },
  (t) => {
    const f = temp(t)
    f.init()
    checks(f)
    relay(f, true)
    f.ok('accept')
    fs.writeFileSync(path.join(f.root, 'HOW.md'), '# Checks\nRun integration tests before merging.\n')
    const doc = f.ok('distill', 'HOW.md', '--query', 'integration tests')
    f.ok('accept')
    const bin = f.dir('tools')
    f.env.PATH = bin + path.delimiter + f.env.PATH
    fs.writeFileSync(
      path.join(bin, 'claude'),
      `#!/usr/bin/env node
const fs=require('node:fs')
const text=process.argv.join(' ')+fs.readFileSync(0,'utf8')
if(!text.includes('pnpm test')||text.includes('UNKNOWN')||text.includes('reject-task')) process.exit(3)
require('node:child_process').execFileSync(${JSON.stringify(program)},['skill',${JSON.stringify(doc.name)}])
`,
      { mode: 0o755 },
    )
    assert.equal(f.raw('run', '--client', 'claude', '--task', 'reject-task').status, 3)
    assert.deepEqual(f.ok('show').usage, [])
    assert.equal(f.raw('run', '--client', 'claude', '--task', 'test-task').status, 0)
    const usage = f.ok('show').usage
    assert.equal(usage.length, 2)
    assert.ok(usage.every((u) => u.count === 1 && u.client === 'claude'))
    assert.equal(usage.find((u) => u.name === doc.name).action, 'read')
    assert.equal(usage.find((u) => u.name !== doc.name).action, 'loaded')
  },
)

// Older logs use the other names.
for (const [server, bash] of [
  ['fledgent', 'Bash'],
  ['fledgent_freehand', 'bash'],
  ['repoagent_freehand', 'bash'],
])
  test(`${server} histories follow real client formats and only record confirmed outcomes`, (t) => {
    const f = temp(t)
    f.init()
    const event = { sessionId: 'a', cwd: f.root }
    f.claude('a', f.root, true, 'not-a-check', 'Check the frontend.', [
      {
        ...event,
        type: 'assistant',
        message: {
          content: [
            {
              type: 'tool_use',
              name: `mcp__${server}__${bash}`,
              id: 'fh',
              input: { command: 'pnpm test' },
            },
          ],
        },
      },
      {
        ...event,
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'fh',
              content: [{ type: 'text', text: 'ok\n[exit 0, 1.0s]' }],
            },
          ],
        },
      },
    ])
    const response = (payload) => JSON.stringify({ type: 'response_item', payload })
    const logs = [
      JSON.stringify({ type: 'session_meta', payload: { cwd: f.root, id: 'session_codex' } }),
    ]
    for (const [call_id, command, text] of [
      ['call1', 'pnpm test', '[exit 0, 0.1s]'],
      ['call2', 'pnpm lint', '[exit 2, 0.1s]'],
      ['unknown', 'pnpm build', 'Tool requires approval'],
    ]) {
      logs.push(
        response({
          type: 'function_call',
          namespace: `mcp__${server}`,
          name: 'bash',
          call_id,
          arguments: JSON.stringify({ command }),
        }),
      )
      logs.push(
        response({ type: 'function_call_output', call_id, output: [{ type: 'input_text', text }] }),
      )
    }
    fs.writeFileSync(path.join(f.dir('codex', 'sessions'), 'test.jsonl'), logs.join('\n') + '\n')
    const db = new DatabaseSync(f.env.OPENCODE_DB)
    db.exec(
      'CREATE TABLE session(id TEXT,directory TEXT,parent_id TEXT);CREATE TABLE message(id TEXT,session_id TEXT,data TEXT);CREATE TABLE part(message_id TEXT,session_id TEXT,data TEXT);',
    )
    db.prepare('INSERT INTO session VALUES(?,?,?)').run('s', f.root, null)
    db.prepare('INSERT INTO message VALUES(?,?,?)').run('m', 's', JSON.stringify({ role: 'assistant' }))
    db.prepare('INSERT INTO part VALUES(?,?,?)').run(
      'm',
      's',
      JSON.stringify({
        type: 'tool',
        tool: server + '_bash',
        state: { status: 'completed', input: { command: 'pnpm test' }, output: '[exit 0, 1.2s]' },
      }),
    )
    db.close()
    const list = f.ok('learn').scan.candidates
    assert.equal(list.find((x) => x.command === 'pnpm test').passes, 3)
    assert.equal(list.find((x) => x.command === 'pnpm lint').fails, 1)
    assert.ok(!list.find((x) => x.command === 'pnpm build'))
  })
