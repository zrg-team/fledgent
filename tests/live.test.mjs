import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { program, remove } from './program.mjs'

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const session = 'aaaaaaaa-0000-4000-8000-000000000001'
/** A folder with a repo, a worktree, a home and programs that stand for the clients. */
function world(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-live-test-')))
  const started = []
  t.after(async () => {
    for (const child of started) child.kill()
    await wait(200)
    remove(base)
  })
  const put = (file, text = '') => {
    const p = path.join(base, file)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, text)
    return p
  }
  const dir = (name) => {
    const p = path.join(base, name)
    fs.mkdirSync(p, { recursive: true })
    return p
  }
  const env = {
    ...process.env,
    HOME: base,
    USERPROFILE: base,
    FLEDGENT_HOME: dir('state'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    FREEHAND_HOME: dir('fh'),
    XDG_CONFIG_HOME: dir('cfg'),
    OPENCODE_CONFIG: '',
  }
  // The tests can run inside a session themselves.
  for (const key of ['CLAUDE_CODE_SESSION_ID', 'CLAUDE_PID', 'CODEX_THREAD_ID']) delete env[key]
  const start = (program, args, options) => {
    const child = spawn(program, args, { stdio: 'ignore', windowsHide: true, env, ...options })
    started.push(child)
    return child
  }
  const run = (args, options) => start(process.execPath, args, options)
  return { base, put, dir, env, run, start }
}
/** The app process, asked the way the desktop window asks it. */
function app(w, root, t) {
  const made = spawnSync(program, ['init', '--name', 'live', '--client', 'claude'], {
    cwd: root,
    env: w.env,
    encoding: 'utf8',
  })
  assert.equal(made.status, 0, made.stderr)
  const id = JSON.parse(made.stdout)
  const child = w.start(program, ['--session'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    cwd: w.base,
  })
  const open = new Map()
  createInterface({ input: child.stdout }).on('line', (line) => {
    const { call, reply } = JSON.parse(line)
    open.get(call)(reply)
  })
  let n = 0
  const ask = (message) =>
    new Promise((done) => {
      open.set(++n, done)
      child.stdin.write(JSON.stringify({ call: n, message }) + '\n')
    })
  t.after(() => child.stdin.end())
  return {
    ask,
    child,
    async live() {
      const reply = await ask({ op: 'live', id })
      assert.equal(reply.ok, true, JSON.stringify(reply))
      return reply.data
    },
  }
}
/** Asks until the picture is as expected. The list of programs is a few seconds old at most. */
async function until(live, right) {
  let now
  for (let i = 0; i < 30; i++) {
    now = await live()
    if (right(now)) return now
    await wait(400)
  }
  assert.fail('Never seen: ' + right + '\n' + JSON.stringify(now, null, 1))
}
const lines = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
const stamp = (ago = 0) => new Date(Date.now() - ago).toISOString()
const call = (cwd, id, name, input, ago = 0) => ({
  type: 'assistant',
  timestamp: stamp(ago),
  cwd,
  message: {
    model: 'claude-opus-5-6',
    stop_reason: 'tool_use',
    usage: { input_tokens: 5, cache_read_input_tokens: 1000 },
    content: [{ type: 'tool_use', id, name, input }],
  },
})
const result = (cwd, id, toolUseResult) => ({
  type: 'user',
  timestamp: stamp(),
  cwd,
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
  toolUseResult,
})

test('A Claude Code session with everything it runs, in the folder and in a worktree', async (t) => {
  const w = world(t)
  const root = w.dir('repo')
  w.put('repo/.git/HEAD', 'ref: refs/heads/main\n')
  const tree = w.dir('trees/filters')
  w.put('repo/.git/worktrees/filters/HEAD', 'ref: refs/heads/feature/filters\n')
  w.put('repo/.git/worktrees/filters/gitdir', path.join(tree, '.git') + '\n')
  const git = path.join(root, '.git', 'worktrees', 'filters')
  w.put('trees/filters/.git', 'gitdir: ' + git + '\n')

  // The client starts a background command and an MCP server. Another program is not its own.
  const idle = 'setInterval(() => {}, 1000)'
  const server = w.put('tools/my-mcp-server.js', idle),
    dev = w.put('repo/dev.js', idle),
    alone = w.put('repo/alone.js', idle)
  const client = w.put(
    'claude-code/cli.js',
    `const { spawn } = require('node:child_process')
     const own = { ...process.env, CLAUDE_CODE_SESSION_ID: '${session}' }
     const start = (file, env) => spawn(process.execPath, [file], { env, stdio: 'ignore' })
     const kids = [start(${JSON.stringify(server)}, own), start(${JSON.stringify(dev)}, { ...own, CLAUDE_PID: String(process.pid) })]
     process.on('message', () => kids[1].kill())
     setInterval(() => {}, 1000)`,
  )
  const claude = w.run([client], { cwd: root, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
  t.after(() => spawnSync('taskkill', ['/PID', String(claude.pid), '/T', '/F'], { stdio: 'ignore' }))
  w.run([alone], { cwd: root })

  const home = `claude/projects/repo/`
  const output = w.put('out/b1.output', 'starting\n\u001b[32mready on port 5173\u001b[0m\n')
  const runs = path.join(w.base, home, session, 'subagents', 'workflows', 'wf_1')
  const script = w.put(
    home + session + '/workflows/scripts/review.js',
    `export const meta = { name: 'review', description: 'd', phases: [{ title: 'Find' }, { title: 'Fix' }] }`,
  )
  const log = w.put(
    home + session + '.jsonl',
    lines([
      { type: 'user', timestamp: stamp(), cwd: root, message: { content: 'Make the list faster' } },
      { type: 'ai-title', aiTitle: 'Faster list', sessionId: session },
      call(root, 'c1', 'Bash', { command: 'node dev.js', description: 'Start the web app' }),
      result(root, 'c1', { backgroundTaskId: 'b1', backgroundOutputPath: output }),
      call(root, 'c2', 'Workflow', { name: 'review' }),
      result(root, 'c2', {
        status: 'async_launched',
        taskId: 'w1',
        runId: 'wf_1',
        workflowName: 'review',
        transcriptDir: runs,
        scriptPath: script,
      }),
      call(root, 'c3', 'Agent', { description: 'Look at the filters', prompt: 'p' }),
    ]),
  )
  const agents = home + session + '/subagents/'
  w.put(
    agents + 'agent-a1.jsonl',
    lines([call(tree, 'x1', 'Read', { file_path: path.join(tree, 'src/f.ts') })]),
  )
  w.put(
    agents + 'agent-a1.meta.json',
    JSON.stringify({ agentType: 'Explore', description: 'Look at the filters', toolUseId: 'c3' }),
  )
  w.put(agents + 'agent-old.jsonl', lines([call(root, 'x2', 'Read', { file_path: 'a' })]))
  w.put(agents + 'agent-old.meta.json', JSON.stringify({ description: 'Finished', finished: true }))
  w.put(
    agents + 'workflows/wf_1/journal.jsonl',
    lines([
      { type: 'launched' },
      { type: 'started', key: '1', agentId: 'f0', label: 'find', phase: 'Find' },
      { type: 'result', key: '1', agentId: 'f0', result: {} },
      { type: 'started', key: '2', agentId: 'f1', label: 'fix:cache', phase: 'Fix' },
    ]),
  )
  w.put(
    agents + 'workflows/wf_1/agent-f1.jsonl',
    lines([call(root, 'x3', 'Edit', { file_path: path.join(root, 'cache.ts') })]),
  )
  const entry = (status) =>
    w.put(
      `claude/sessions/${claude.pid}.json`,
      JSON.stringify({
        pid: claude.pid,
        sessionId: session,
        cwd: root,
        startedAt: Date.now(),
        status,
        name: 'repo-1',
      }),
    )
  entry('busy')

  const { live, ask, child } = app(w, root, t)
  const first = await until(live, (x) => x.programs.length > 0 && x.sessions[0]?.tasks.length === 5)
  assert.equal(first.branch, 'main')
  assert.deepEqual(
    first.trees.map((x) => [x.id, x.branch]),
    [['filters', 'feature/filters']],
  )
  assert.equal(first.sessions.length, 1)
  const [s] = first.sessions
  assert.deepEqual(
    [s.client, s.state, s.title, s.prompt, s.name, s.key, s.model, s.context, s.pid],
    [
      'claude',
      'working',
      'Faster list',
      'Make the list faster',
      'repo-1',
      session,
      'claude-opus-5-6',
      1005,
      claude.pid,
    ],
  )
  assert.deepEqual([s.doing.act, s.doing.label], ['agent', 'Look at the filters'])
  const task = (id) => s.tasks.find((x) => x.id === id)
  assert.deepEqual(
    [task('b1').kind, task('b1').title, task('b1').detail],
    ['command', 'Start the web app', 'node dev.js'],
  )
  assert.equal(task('b1').line, 'ready on port 5173')
  assert.ok(task('b1').load.memory > 0)
  assert.deepEqual([task('w1').kind, task('w1').done, task('w1').of], ['workflow', 1, 2])
  assert.deepEqual(task('w1').phases, [
    { title: 'Find', state: 'done' },
    { title: 'Fix', state: 'now' },
  ])
  assert.deepEqual(
    [task('f1').parent, task('f1').title, task('f1').doing.label],
    ['w1', 'fix:cache', 'cache.ts'],
  )
  assert.deepEqual(
    [task('a1').parent, task('a1').tree, task('a1').title],
    [null, 'filters', 'Look at the filters'],
  )
  assert.equal(task('old'), undefined)
  assert.deepEqual(
    s.tasks.filter((x) => x.kind === 'server').map((x) => x.title),
    ['my-mcp-server'],
  )
  assert.equal(s.tasks.length, 5)
  assert.deepEqual(
    first.programs.map((p) => [p.label, p.left, p.editor]),
    [['node alone.js', false, false]],
  )

  // The sub-agent answers, the user is asked something, and the background command ends by itself.
  fs.appendFileSync(
    log,
    lines([result(root, 'c3', {}), call(root, 'c4', 'AskUserQuestion', { questions: [] })]),
  )
  w.put(agents + 'agent-a1.meta.json', JSON.stringify({ toolUseId: 'c3', finished: true }))
  entry('waiting')
  claude.send('stop')
  const later = await until(
    live,
    (x) => !x.sessions[0].tasks.some((y) => y.id === 'b1' || y.id === 'a1'),
  )
  assert.equal(later.sessions[0].state, 'waiting')
  assert.equal(later.sessions[0].doing.act, 'ask')

  // The client ends. What it leaves behind is not called its work any more.
  claude.kill()
  const after = await until(live, (x) => x.sessions.length === 0)
  assert.ok(after.programs.some((p) => p.label === 'node alone.js'))
  assert.equal((await ask({ op: 'live', id: 'ra-000000000000000000000000' })).ok, false)
  child.stdin.end()
  await new Promise((done) => child.on('exit', done))
})

test('A Codex session, and a folder where nothing runs', async (t) => {
  const w = world(t)
  const root = w.dir('repo')
  const quiet = app(w, root, t)
  const none = await quiet.live()
  assert.deepEqual([none.sessions, none.programs, none.trees, none.unread], [[], [], [], []])

  // A client needs a program that runs. Without one, its database only holds the past.
  const now = Math.floor(Date.now() / 1000)
  const log = w.put(
    'codex/sessions/2026/12/28/rollout-1.jsonl',
    lines([
      {
        timestamp: stamp(),
        type: 'event_msg',
        payload: { type: 'task_started', model_context_window: 258400 },
      },
      {
        timestamp: stamp(),
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          arguments: '{"cmd":"npm test"}',
          call_id: '1',
        },
      },
    ]),
  )
  const db = new DatabaseSync(path.join(w.base, 'codex', 'state_5.sqlite'))
  db.exec(
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT,agent_nickname TEXT)',
  )
  const add = db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,0,NULL)')
  add.run('thread-1', log, now, now, 'cli', root, 'Keep the filters')
  assert.equal((await quiet.live()).sessions.length, 0)

  // The client keeps the log of a loaded thread open and adds to it.
  const codex = w.put(
    'codex/bin/codex.js',
    `const file = require('node:fs').openSync(process.argv[2], 'a')
     setTimeout(() => require('node:fs').writeSync(file, '{}\\n'), 1500)
     setInterval(() => {}, 1000)`,
  )
  w.run([codex, log], { cwd: root })
  // It also notes when it last worked on the thread, which is never before its own start.
  db.prepare('UPDATE threads SET updated_at=?').run(Math.floor(Date.now() / 1000))
  const seen = await until(quiet.live, (x) => !!x.sessions[0]?.key)
  const [s] = seen.sessions
  assert.deepEqual(
    [s.client, s.state, s.title, s.key, s.window],
    ['codex', 'working', 'Keep the filters', 'thread-1', 258400],
  )
  assert.deepEqual([s.doing.act, s.doing.label], ['run', 'npm test'])
  db.close()
})
