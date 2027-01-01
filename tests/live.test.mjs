import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { program, remove } from './program.mjs'

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
// Programs belong to a session by this id, so two runs on one computer need two of them.
const session = randomUUID()
const windows = process.platform === 'win32'
/** Ends a program with all that it has started. Elsewhere than on Windows it has a group of its own. */
function endAll(child) {
  if (windows) return spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // They have all ended already.
  }
}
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
    id,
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
    id: 'msg-' + id,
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
  const claude = w.run([client], {
    cwd: root,
    detached: !windows,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  t.after(() => endAll(claude))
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
  const entry = (status, waitingFor) =>
    w.put(
      `claude/sessions/${claude.pid}.json`,
      JSON.stringify({
        pid: claude.pid,
        sessionId: session,
        cwd: root,
        startedAt: Date.now(),
        ...{ status, waitingFor },
        name: 'repo-1',
      }),
    )
  entry('busy')

  const { live, ask, child, id } = app(w, root, t)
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
    lines([
      result(root, 'c3', {}),
      call(root, 'c4', 'AskUserQuestion', {
        questions: [
          { question: 'Which color?', multiSelect: false, options: [{ label: 'Red' }, { label: 'Blue' }] },
        ],
      }),
    ]),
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
  const { asks } = later.sessions[0]
  assert.deepEqual(
    [asks.id, asks.kind, asks.questions[0].text, asks.questions[0].options.map((o) => o.label)],
    ['c4', 'question', 'Which color?', ['Red', 'Blue']],
  )
  // This client is in no terminal of the app, and nobody can answer for it from here.
  const answer = { op: 'liveAnswer', id, terminal: '0'.repeat(16), ask: asks.id, answers: [{ picks: [0] }] }
  assert.equal((await ask(answer)).message.code, 'askGone')

  // It gets the answer, and then wants a permission. Only its screen knows what can be chosen.
  fs.appendFileSync(log, lines([result(root, 'c4', {}), call(root, 'c5', 'Bash', { command: 'pnpm build' })]))
  entry('waiting', 'permission prompt')
  const permit = (await until(live, (x) => x.sessions[0].asks?.kind === 'approval')).sessions[0]
  assert.deepEqual([permit.state, permit.asks.text, permit.asks.questions], ['waiting', 'pnpm build', []])
  entry('busy')
  assert.equal((await until(live, (x) => x.sessions[0].state === 'working')).sessions[0].asks, undefined)

  // The client ends. What it leaves behind is not called its work any more.
  claude.kill()
  const after = await until(live, (x) => x.sessions.length === 0)
  assert.ok(after.programs.some((p) => p.label === 'node alone.js'))
  assert.equal((await ask({ op: 'live', id: 'ra-000000000000000000000000' })).ok, false)
  child.stdin.end()
  await new Promise((done) => child.on('exit', done))
})

test('The work in a session, what it has changed, and how the user ends something', async (t) => {
  const w = world(t)
  const root = w.dir('repo')
  w.put('repo/.git/HEAD', 'ref: refs/heads/main\n')
  const file = w.put('repo/src/list.ts', 'const size = 50\nexport default size\n')
  // The session has started a website and a program of its own runs beside it.
  const site = w.put(
    'repo/site.js',
    `require('node:http').createServer((q, r) => r.setHeader('content-type', 'text/html').end('<h1>Hello</h1>'))
       .listen(0, '127.0.0.1', function () { console.log('http://localhost:' + this.address().port) })`,
  )
  const alone = w.put('repo/alone.js', 'setInterval(() => {}, 1000)')
  const output = path.join(w.base, 'out.txt')
  const client = w.put(
    'claude-code/cli.js',
    `const { spawn } = require('node:child_process')
     const env = { ...process.env, CLAUDE_CODE_SESSION_ID: '${session}', CLAUDE_PID: String(process.pid) }
     const out = require('node:fs').openSync(${JSON.stringify(output)}, 'w')
     spawn(process.execPath, [${JSON.stringify(site)}], { env, stdio: ['ignore', out, 'ignore'] })
     setInterval(() => {}, 1000)`,
  )
  const claude = w.run([client], { cwd: root, detached: !windows })
  t.after(() => endAll(claude))
  const other = w.run([alone], { cwd: root })
  const edit = { file_path: file, old_string: 'const size = 20', new_string: 'const size = 50' }
  w.put(
    `claude/projects/repo/${session}.jsonl`,
    lines([
      { type: 'user', timestamp: stamp(60000), cwd: root, message: { content: 'Show 50 of them' } },
      call(root, 'c1', 'Edit', edit, 50000),
      {
        ...result(root, 'c1', {
          filePath: file,
          structuredPatch: [
            {
              ...{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2 },
              lines: ['-const size = 20', '+const size = 50', ' export default size'],
            },
          ],
        }),
        timestamp: stamp(48000),
      },
      call(root, 'c2', 'Bash', { command: 'node site.js', description: 'Start the site' }),
      result(root, 'c2', { backgroundTaskId: 'b1', backgroundOutputPath: output }),
    ]),
  )
  w.put(
    `claude/sessions/${claude.pid}.json`,
    JSON.stringify({
      pid: claude.pid,
      sessionId: session,
      cwd: root,
      startedAt: Date.now(),
      status: 'busy',
    }),
  )
  const { live, ask, id } = app(w, root, t)
  const told = async (message) => {
    const reply = await ask({ id, ...message })
    assert.equal(reply.ok, true, JSON.stringify(reply))
    return reply.data
  }
  const now = await until(live, (x) => x.programs.length > 0 && x.sessions[0]?.tasks[0]?.port)
  const [s] = now.sessions
  // Every total is the sum of the programs that belong to it.
  const sum = (list, name) => list.reduce((n, p) => n + p[name], 0)
  assert.equal(s.load.memory, sum(s.processes, 'memory'))
  assert.equal(s.load.threads, sum(s.processes, 'threads'))
  assert.equal(s.load.count, s.processes.length)
  const own = s.processes.filter((p) => p.task === 'b1')
  assert.equal(s.tasks[0].load.memory, sum(own, 'memory'))
  assert.ok(own.length > 0 && now.room > s.load.memory)

  const sessions = [{ client: 'claude', key: session, runs: true }]
  const { sessions: all, more } = await told({ op: 'liveWork', sessions })
  assert.equal(more, false)
  const [{ work, files, changed }] = all
  assert.deepEqual([work.turns, work.read, changed], [1, 2000, 1])
  assert.deepEqual(
    files.map((f) => [f.path, f.how, f.more, f.less]),
    [['src/list.ts', 'changed', 1, 1]],
  )
  const { file: read } = await told({ op: 'liveFile', sessions, path: 'src/list.ts' })
  assert.deepEqual(read.patch, [
    [1, '-const size = 20'],
    [1, '+const size = 50'],
    [2, ' export default size'],
  ])
  assert.match(read.text, /size = 50/)
  assert.equal((await told({ op: 'liveFile', sessions, path: '../out.txt' })).file, null)
  assert.deepEqual(
    (await told({ op: 'liveUsual' })).sessions.map((x) => [x.key, x.work.turns, x.changed]),
    [[session, 1, 1]],
  )

  // The website is shown inside the app, also when it listens at only one address.
  const page = await told({ op: 'livePage', port: s.tasks[0].port })
  assert.match(await (await fetch(page + '/')).text(), /<h1>Hello/)

  // Only what the user has chosen ends.
  const [left] = now.programs
  assert.equal(left.label, 'node alone.js')
  const gone = { op: 'liveEndProgram', pid: left.pid, since: left.since }
  await told({ ...gone, since: left.since - 5000 })
  assert.equal(other.exitCode ?? other.signalCode, null, 'an older program had this number')
  await told(gone)
  await told({ op: 'liveEndTask', session: s.id, task: 'b1' })
  const after = await until(live, (x) => !x.programs.length && !x.sessions[0]?.tasks.length)
  assert.deepEqual([after.sessions.length, claude.exitCode], [1, null])
  assert.equal((await ask({ id, op: 'liveShow', port: 0 })).ok, false)
})

test('Running offers a paged source or preview for the file a session actually changed', async (t) => {
  const w = world(t)
  const root = w.dir('repo')
  const examples = {
    'docs/mock.html': '<!doctype html>\n' + 'x'.repeat(3 << 20),
    'docs/icon.svg': '<svg/>',
    'docs/photo.png': Buffer.from([137, 80, 78, 71, 0]),
    'docs/movie.mp4': Buffer.from([0, 0, 0, 24]),
    'src/demo.js': 'console.log(1)',
    '.hidden.html': '<html/>',
  }
  const changes = Object.entries(examples).flatMap(([name, content], i) => {
    const filePath = w.put('repo/' + name, content)
    return [
      call(root, String(i), 'Write', { file_path: filePath }),
      result(root, String(i), { filePath, type: 'create', structuredPatch: [] }),
    ]
  })
  w.put(`claude/projects/repo/${session}.jsonl`, lines(changes))
  const { id, ask } = app(w, root, t)
  const sessions = [{ client: 'claude', key: session }]
  const read = async (path) => {
    const reply = await ask({ op: 'liveFile', id, sessions, path })
    assert.equal(reply.ok, true)
    return reply.data
  }
  const { file, project } = await read('docs/mock.html')
  assert.equal(file, null)
  assert.equal(project.kind, 'page')
  assert.equal(project.external, true)
  assert.deepEqual(project.source, { paged: true })
  const page = await ask({ op: 'filesLines', id, path: project.path, stamp: project.stamp, from: 0 })
  assert.deepEqual(page.data.lines[0], [1, '<!doctype html>'])
  for (const [name, kind] of [['docs/photo.png', 'picture'], ['docs/movie.mp4', 'video']]) {
    const { file, project } = await read(name)
    assert.equal(file, null)
    assert.equal(project.kind, kind)
    assert.equal(project.external, true)
    assert.equal(project.source, undefined)
  }
  const svg = await read('docs/icon.svg')
  assert.equal(svg.project.kind, 'picture')
  assert.deepEqual(svg.file.patch, [[1, '+<svg/>']])
  assert.equal(svg.project.source, undefined, 'inline text is only sent once')
  assert.equal((await read('src/demo.js')).project.external, false)
  assert.equal((await read('.hidden.html')).project, undefined)
  w.put('repo/unrelated.html', '<html/>')
  assert.deepEqual(await read('unrelated.html'), { file: null })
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

test('A Codex session belongs to the program that has its log open', async (t) => {
  const w = world(t)
  const root = w.dir('repo')
  const { live, ask } = app(w, root, t)
  // It opens the logs it is given, like a client that has loaded these threads.
  const codex = w.put(
    'codex/bin/codex.js',
    `for (const file of process.argv.slice(2).filter((a) => a.endsWith('.jsonl')))
       require('node:fs').openSync(file, 'a')
     setInterval(() => {}, 1000)`,
  )
  const start = { timestamp: stamp(), type: 'event_msg', payload: { type: 'task_started' } }
  const log = (n) => w.put(`codex/sessions/2026/12/30/rollout-${n}.jsonl`, lines([start]))
  const [own, other] = [log(1), log(2)]
  // The desktop app of Codex has several programs of the same name. One works in this very folder.
  for (let i = 0; i < 3; i++) w.run([codex, 'exec-server'], { cwd: w.base })
  const server = w.run([codex, 'app-server', other], { cwd: root })
  const env = { ...w.env, FLEDGENT_TERMINAL: 'terminal-1' }
  const shown = w.run([codex, own], { cwd: root, env })

  const db = new DatabaseSync(path.join(w.base, 'codex', 'state_5.sqlite'))
  db.exec(
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)',
  )
  const now = Math.floor(Date.now() / 1000) + 1
  const add = db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,0)')
  // On Windows it writes folders down in their long form.
  const dir = windows ? '\\\\?\\' + root : root
  add.run('thread-1', own, now, now, 'cli', dir, 'In the app')
  // macOS does not say who has a file open. There only the folder tells it.
  const says = process.platform !== 'darwin'
  if (says) add.run('thread-2', other, now, now, 'vscode', dir, 'In the other app')
  db.close()

  const { sessions } = await until(live, (x) => x.sessions.some((s) => s.key === 'thread-1'))
  const about = (key) => {
    const s = sessions.find((s) => s.key === key)
    return [s.pid, s.terminal, s.closes]
  }
  assert.deepEqual(about('thread-1').slice(0, 2), [shown.pid, 'terminal-1'])
  if (says) {
    assert.equal(about('thread-1')[2], true)
    assert.deepEqual(about('thread-2'), [server.pid, null, false])
  }
  // The terminal is not there a second time, without a conversation.
  assert.deepEqual(sessions.map((s) => s.key).sort(), says ? ['thread-1', 'thread-2'] : ['thread-1'])
  // And what runs in the app is not in another window.
  const outside = await ask({ op: 'terminalElsewhere' })
  assert.equal(outside.ok, true, JSON.stringify(outside))
  assert.deepEqual(
    outside.data.map((s) => [s.key, s.host]),
    says ? [['thread-2', 'app']] : [],
  )
  // Running and the outside sessions list should agree even when the host executable is unknown.
  if (says) {
    const other = sessions.find((s) => s.key === 'thread-2')
    assert.equal(other.host, outside.data[0].host)
    assert.equal(other.app, outside.data[0].app ?? null)
    assert.equal(other.dir, undefined)
  }
})
