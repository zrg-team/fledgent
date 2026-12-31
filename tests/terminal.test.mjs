// The terminal inside the app: a client answers the questions of a draft while a page watches.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'
import { draw, rows, state } from './screen.mjs'
import { eachLine, program, remove } from './program.mjs'

const clientFile = /^(?:claude|codex|opencode)(?:\.exe|\.cmd)?$/i
/** The real clients must never answer a test. */
const safePath = (process.env.PATH ?? '').split(path.delimiter).filter((dir) => {
  try {
    return !fs.readdirSync(dir).some((name) => clientFile.test(name))
  } catch {
    return false
  }
})

/**
 * A stand-in for Claude Code in a terminal. It registers itself and writes a log like the real one,
 * says how it was started, and answers each line. After "work" it draws the same screen many times.
 */
const session = String.raw`
const fs = require('fs'), path = require('path')
const home = process.env.CLAUDE_CONFIG_DIR, args = process.argv.slice(2)
const old = args.indexOf('--resume')
const key = old < 0 ? require('crypto').randomUUID() : args[old + 1]
const dir = path.join(home, 'projects', 'terminal'), log = path.join(dir, key + '.jsonl')
const mine = path.join(home, 'sessions', process.pid + '.json')
for (const d of [dir, path.dirname(mine)]) fs.mkdirSync(d, { recursive: true })
const startedAt = Date.now()
const state = (status) =>
  fs.writeFileSync(mine, JSON.stringify({ pid: process.pid, sessionId: key, cwd: process.cwd(), startedAt, status }))
const note = (row) =>
  fs.appendFileSync(log, JSON.stringify({ sessionId: key, cwd: process.cwd(), timestamp: new Date().toISOString(), ...row }) + '\n')
const task = args.includes('--') ? args.at(-1) : ''
if (task) {
  note({ type: 'user', message: { role: 'user', content: task } })
  note({ type: 'ai-title', aiTitle: 'A title' })
}
state(task ? 'waiting' : 'idle')
const names = Object.keys(process.env).filter((k) => /^(CLAUDECODE|CLAUDE_CODE_SESSION_ID|npm_)/i.test(k))
const say = (o) => process.stdout.write(JSON.stringify(o) + '\r\n')
say({ pid: process.pid })
say({ task })
say({ resumed: old < 0 ? '' : key })
say({ names })
say({ columns: process.stdout.columns })
process.stdin.setRawMode(true)
const frame = (n) =>
  '\x1b[H\x1b[38;5;208m● Step ' + n + '\x1b[m\x1b[K\r\n\x1b[2m' + '─'.repeat(80) + '\x1b[m\r\n' +
  '  \x1b[48;2;40;60;40m+ xin chào 👋 a\u2028b\x1b[m\x1b[K\r\n'
process.stdin.on('data', (d) => {
  if (d.toString() !== 'work') return say({ heard: d.toString() })
  process.stdout.write('\x1b[?1049h\x1b[?2004h\x1b[?1002h\x1b[?1006h\x1b[2J')
  for (let i = 0; i < 9000; i++) process.stdout.write(frame(i))
  say({ worked: true })
})
`

/** A repo with a draft from three sessions, a stand-in for Codex and the process of the app. */
async function world(t, delay = 0, claude = false) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-term-test-')))
  const dir = (...p) => {
    const d = path.join(base, ...p)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const root = dir('repo'),
    bin = dir('bin'),
    log = path.join(base, 'calls')
  // The first call can fail or take long. Each call notes its process.
  const script = `const fs=require('fs'),s=fs.readFileSync(0,'utf8');fs.appendFileSync(${JSON.stringify(log)},process.pid+'\\n')
if(fs.existsSync(${JSON.stringify(path.join(base, 'broken'))}))process.exit(3)
const text=s.includes('actionable-feedback')?JSON.stringify([{op:'add',content:'Use pnpm test for unit checks.'}]):s.includes('Use pnpm test')?'pnpm test':'npm test'
setTimeout(()=>{console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}}))
console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:9,cached_input_tokens:1,output_tokens:5}}))},${delay})`
  if (process.platform === 'win32') {
    const pkg = dir('bin', 'node_modules', '@openai', 'codex')
    fs.writeFileSync(path.join(bin, 'codex.cmd'), '@exit 1')
    fs.writeFileSync(
      path.join(pkg, 'package.json'),
      JSON.stringify({ name: '@openai/codex', bin: { codex: 'codex.js' } }),
    )
    fs.writeFileSync(path.join(pkg, 'codex.js'), script)
    if (claude) {
      const pkg = dir('bin', 'node_modules', '@anthropic-ai', 'claude-code')
      fs.writeFileSync(path.join(bin, 'claude.cmd'), '@exit 1')
      fs.writeFileSync(
        path.join(pkg, 'package.json'),
        JSON.stringify({ name: '@anthropic-ai/claude-code', bin: { claude: 'claude.js' } }),
      )
      fs.writeFileSync(path.join(pkg, 'claude.js'), session)
    }
  } else {
    const put = (name, text) =>
      fs.writeFileSync(path.join(bin, name), '#!/usr/bin/env node\n' + text, { mode: 0o755 })
    put('codex', script)
    if (claude) put('claude', session)
  }
  const env = {
    ...process.env,
    PATH: [bin, ...safePath].join(path.delimiter),
    FLEDGENT_HOME: dir('db'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    XDG_CONFIG_HOME: dir('cfg'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    OPENCODE_CONFIG: '',
    // What an agent that starts the app leaves behind must not reach the agents in it.
    CLAUDECODE: '1',
    CLAUDE_CODE_SESSION_ID: 'outer',
    npm_lifecycle_event: 'dev',
  }
  // Windows spells it "Path", and both would be passed on.
  for (const key of Object.keys(env)) if (key !== 'PATH' && /^path$/i.test(key)) delete env[key]
  for (const name of ['login', 'sidebar', 'search']) {
    const line = (type, content) =>
      JSON.stringify({
        type,
        sessionId: name,
        cwd: root,
        timestamp: '2026-12-01T10:00:00.000Z',
        message: { role: type, content },
      })
    const rows = [
      line('user', `Run unit tests for the ${name} module.`),
      line('assistant', [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'pnpm test' } }]),
      line('user', [{ type: 'tool_result', tool_use_id: 'c', content: 'done', is_error: false }]),
    ]
    fs.writeFileSync(path.join(dir('claude', 'projects', 'x'), name + '.jsonl'), rows.join('\n'))
  }
  for (const args of [
    ['init', '--client', 'claude'],
    ['sleep', 'start'],
  ]) {
    const r = spawnSync(program, args, { cwd: root, env, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
  }
  let child
  const open = new Map()
  function start() {
    child = spawn(program, ['--session'], {
      stdio: ['pipe', 'pipe', 'inherit'],
      cwd: base,
      env,
    })
    eachLine(child.stdout, (line) => {
      const { call, reply } = JSON.parse(line)
      open.get(call)(reply)
    })
  }
  async function close() {
    child.stdin.end()
    if (child.exitCode === null) await new Promise((done) => child.once('close', done))
  }
  start()
  t.after(async () => {
    // Agents outlive the app, so they have to be ended one by one.
    if (child.exitCode !== null) start()
    for (const x of (await ask({ op: 'terminalList' })).data)
      await ask({ op: 'terminalClose', id: x.id })
    await close()
    remove(base)
  })
  let n = 0
  const ask = (message) =>
    new Promise((done) => {
      open.set(++n, done)
      child.stdin.write(JSON.stringify({ call: n, message }) + '\n')
    })
  const agent = async () => (await ask({ op: 'list' })).data.agents[0]
  return {
    ask,
    agent,
    root,
    base,
    env,
    close,
    start,
    async drive(more = {}) {
      const a = await agent()
      return ask({ op: 'drive', client: 'codex', id: a.id, version: a.version, ...more })
    },
    /** Reads the terminal like a page does, until `enough` or its end. */
    async read(id, enough = () => false) {
      const parts = []
      for (let from = 0; ; from = parts.at(-1).to) {
        const reply = await ask({ op: 'terminalRead', id, from })
        assert.equal(reply.ok, true, JSON.stringify(reply))
        parts.push(reply.data)
        const text = stripVTControlCharacters(parts.map((p) => p.text).join('')).replaceAll('\0', '')
        if (reply.data.ended || enough(text)) return { text, parts, ended: reply.data.ended }
      }
    },
    calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(Number) : []),
  }
}
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
/** Waits for the end of a process. Its number can soon belong to another one, so it looks often. */
async function gone(pid) {
  for (let i = 0; i < 200; i++) {
    if (!alive(pid)) return
    await sleep(10)
  }
  assert.fail('still running: ' + pid)
}

test('a run without a limit ends by itself and can be read again', { timeout: 60000 }, async (t) => {
  const w = await world(t)
  assert.equal((await w.agent()).terminal, undefined)
  const started = await w.drive({ locale: 'vi', size: { cols: 100, rows: 30 } })
  assert.equal(started.ok, true, JSON.stringify(started))
  const { id, client } = (await w.agent()).terminal
  assert.equal(client, 'codex')
  const { text, parts } = await w.read(id)
  const seen = rows(draw(parts))
  assert.match(text, /Kiểm tra skill bằng Codex/)
  assert.match(text, /Không giới hạn lượt gọi/)
  assert.match(text, /Run unit tests for the login module\./)
  assert.match(text, /Use pnpm test for unit checks\./)
  assert.deepEqual(parts[0].size, { cols: 100, rows: 30 })
  const a = await w.agent()
  // The skill did better, so the agent has it now without another question.
  assert.equal(a.trial, undefined)
  assert.equal(a.policy.skills.length, 1)
  const run = a.evaluation.sessions
  assert.deepEqual([run.client, run.auto, run.items[0].state], ['codex', false, 'added'])
  assert.ok(run.ended && run.items[0].after > run.items[0].before)
  assert.equal(run.items[0].step, w.calls().length)
  assert.equal(a.terminal.ended.code, 0)
  assert.equal(a.terminal.ended.stopped, undefined)
  assert.ok(w.calls().length >= 5)
  // Each question can be read as well, with the request that it is about.
  const [{ agent, run: asks }] = (await w.ask({ op: 'terminalList' })).data
  assert.deepEqual([agent, asks.op, asks.ended.how], [a.id, 'drive', 'done'])
  assert.deepEqual([asks.asked.length, asks.of], [w.calls().length, w.calls().length])
  assert.deepEqual([...new Set(asks.asked.map((q) => q.about))].sort(), [
    'Run unit tests for the login module.',
    'Run unit tests for the search module.',
    'Run unit tests for the sidebar module.',
    // It also writes the draft again.
    null,
  ])
  // It cannot be asked any more, but its last picture stays.
  assert.deepEqual(rows(draw((await w.read(id)).parts)), seen)
})

test('Stop ends the client too, and the next run goes on', { timeout: 60000 }, async (t) => {
  const w = await world(t, 60000)
  await w.drive({ locale: 'en' })
  const { id } = (await w.agent()).terminal
  while (!w.calls().length) await sleep(50)
  assert.equal((await w.drive()).ok, false, 'an agent has one terminal at a time')
  assert.equal((await w.ask({ op: 'terminalSize', id, cols: 60, rows: 12 })).ok, true)
  assert.equal((await w.ask({ op: 'terminalStop', id })).ok, true)
  const { parts, ended } = await w.read(id)
  assert.ok(ended)
  assert.deepEqual(parts.at(-1).size, { cols: 60, rows: 12 })
  const a = await w.agent()
  assert.equal(a.terminal.ended.stopped, true)
  assert.equal(a.trial.state, 'waiting')
  await gone(w.calls().at(-1))
  // Closing the app ends a run as well.
  assert.equal((await w.drive({ limit: 1000 })).ok, true)
  while (w.calls().length < 2) await sleep(50)
  await w.close()
  await gone(w.calls().at(-1))
})

test('a run says why it could not finish', { timeout: 60000 }, async (t) => {
  const w = await world(t)
  fs.writeFileSync(path.join(w.base, 'broken'), '')
  await w.drive({ locale: 'en' })
  const { text } = await w.read((await w.agent()).terminal.id)
  assert.match(text.replace(/\s+/g, ' '), /did not answer\. Check that you are signed in/)
  assert.match(text, /Finished rounds are saved/)
  const failed = await w.agent()
  assert.equal(failed.terminal.ended.code, 1)
  assert.equal(failed.trial.state, 'waiting')
  fs.rmSync(path.join(w.base, 'broken'))
  // The three questions of a round do not fit into a limit of two.
  await w.drive({ locale: 'en', limit: 2 })
  const limited = await w.agent()
  await w.read(limited.terminal.id)
  const a = await w.agent()
  assert.equal(a.terminal.ended.code, 1)
  assert.equal(w.calls().length, 1)
  assert.equal(a.evaluation.sessions.items[0].state, 'failed')
  // What it shows belongs to the draft and goes with it.
  assert.equal((await w.ask({ op: 'resolve', accept: false, id: a.id, version: a.version })).ok, true)
  assert.equal((await w.agent()).terminal, undefined)
  assert.equal((await w.ask({ op: 'terminalRead', id: a.terminal.id, from: 0 })).ok, false)
})

test('agents go on while the app is closed', { timeout: 60000 }, async (t) => {
  const w = await world(t, 0, true)
  const a = await w.agent()
  const begin = (more = {}) => w.ask({ op: 'terminalStart', agent: a.id, client: 'claude', ...more })
  const list = async () => (await w.ask({ op: 'terminalList' })).data
  assert.deepEqual(await list(), [])
  assert.equal((await begin()).ok, false, 'the profile comes first')
  const ref = { id: a.id, version: a.version }
  assert.equal((await w.ask({ op: 'install', client: 'claude', ...ref })).ok, true)
  // Quotes, signs of a shell and new lines arrive as they were typed.
  const task = 'Say "hi" & <that> 100% of $HOME\nand \\\\ more'
  const started = await begin({ task, size: { cols: 90, rows: 24 } })
  assert.equal(started.ok, true, JSON.stringify(started))
  const one = started.data,
    two = (await begin()).data
  /** What the stand-in says about itself. The terminal can wrap its lines. */
  const said = async (id, key) => {
    const mark = '{"' + key + '":'
    const { text } = await w.read(id, (s) => s.includes(mark) && /[}]\s*$/.test(s))
    const line = text.slice(text.lastIndexOf(mark)).replace(/[\r\n]/g, '')
    return JSON.parse(line.slice(0, line.indexOf('}') + 1))[key]
  }
  const pid = await said(one, 'pid')
  assert.equal(await said(one, 'columns'), 90)
  assert.equal(await said(one, 'task'), task)
  assert.deepEqual(await said(one, 'names'), [])

  // Its state, its name and the way back come from what the client writes down.
  let x
  for (let i = 0; i < 60 && !x?.look; i++) {
    await sleep(250)
    x = (await list()).find((x) => x.id === one)
  }
  assert.equal(x.look?.state, 'waiting')
  assert.equal(x.title, 'A title')
  assert.equal(x.task, 'Say "hi" & <that> 100% of $HOME')
  assert.match(x.resume, /^[\da-f-]{36}$/)
  assert.deepEqual(
    (await list()).map((x) => [x.id, x.agent]),
    [one, two].map((id) => [id, a.id]),
  )

  const seen = async () => (await w.read(one, (s) => s.includes('columns'))).text.trimEnd()
  const before = await seen()
  await w.close()
  assert.ok(alive(pid), 'closing the app leaves an agent running')
  // The icon beside the clock looks after them now, and must understand what the app answers.
  const icon = path.join(path.dirname(program), 'fledgent-tray' + path.extname(program))
  const now = () => JSON.parse(spawnSync(icon, ['--now'], { env: w.env, encoding: 'utf8' }).stdout)
  // An answer does not wait for a slow first look, and then says "open". The icon asks again, too.
  let shown = now()
  for (let i = 0; i < 10 && shown.some((x) => x.mood === 'open'); i++) shown = now()
  assert.deepEqual(
    shown.map((x) => [x.id, x.name, x.mood]),
    [
      [one, 'A title', 'waiting'],
      [two, 'claude', 'idle'],
    ],
  )
  w.start()
  assert.deepEqual(
    (await list()).map((x) => [x.id, x.title, !!x.ended]),
    [
      [one, 'A title', false],
      [two, undefined, false],
    ],
  )
  assert.equal(await seen(), before)
  // Nothing is said for a while, and the line stays open.
  await sleep(6000)
  assert.equal((await w.ask({ op: 'terminalWrite', id: one, text: 'xin chào 👋' })).ok, true)
  assert.equal(await said(one, 'heard'), 'xin chào 👋')

  assert.equal((await w.ask({ op: 'terminalStop', id: one })).ok, true)
  assert.equal((await w.read(one)).ended, true)
  await gone(pid)
  x = (await list()).find((x) => x.id === one)
  assert.equal(x.ended.stopped, true)
  const three = (await begin({ resume: x.resume })).data
  assert.equal(await said(three, 'resumed'), x.resume)
  assert.equal((await list()).find((x) => x.id === three).title, 'A title')

  // Closing takes a terminal off the list and ends what runs in it.
  const last = await said(three, 'pid')
  assert.equal((await w.ask({ op: 'terminalClose', id: three })).ok, true)
  await gone(last)
  assert.equal((await w.ask({ op: 'terminalRead', id: three, from: 0 })).ok, false)
  assert.deepEqual(
    (await list()).map((x) => x.id),
    [one, two],
  )
})

test(
  'a page that comes later sees what one sees that was always there',
  { timeout: 60000 },
  async (t) => {
    const w = await world(t, 0, true)
    const a = await w.agent()
    assert.equal(
      (await w.ask({ op: 'install', client: 'claude', id: a.id, version: a.version })).ok,
      true,
    )
    const start = { op: 'terminalStart', agent: a.id, client: 'claude', size: { cols: 90, rows: 24 } }
    const id = (await w.ask(start)).data
    const ready = (s) => s.includes('"columns"')
    await w.read(id, ready)
    const [always] = await Promise.all([
      w.read(id, (s) => s.includes('"worked"')),
      w.ask({ op: 'terminalWrite', id, text: 'work' }),
    ])
    const worked = (s) => s.includes('"worked"')
    const real = state(draw(always.parts))
    assert.equal(real.modes.bracketedPasteMode, true)
    assert.match(rows(draw(always.parts))[0], /^● Step 8999$/)
    const again = async () => {
      const { parts, text } = await w.read(id, worked)
      assert.ok(text.length < 3000, String(text.length))
      assert.deepEqual(state(draw(parts)), real)
      return parts.at(-1).to
    }
    const last = await again()
    // Nobody looks for a while. Then a page goes on where it was, and gets the picture instead.
    await sleep(3500)
    const { data } = await w.ask({ op: 'terminalRead', id, from: last })
    assert.ok(data.from > last)
    assert.deepEqual(state(draw([data])), real)
    await w.close()
    w.start()
    await w.agent()
    assert.ok((await again()) > data.to)
  },
)

test('a terminal from before an update goes on', { timeout: 60000 }, async (t) => {
  const w = await world(t)
  const a = await w.agent()
  await w.close()
  // It says all of its output again to each app that connects, and knows nothing of pictures.
  const said = []
  const server = createServer((socket) => {
    const tell = (what) => socket.write(JSON.stringify(what) + '\n')
    socket.on('error', () => {})
    eachLine(socket, (line) => {
      said.push(line)
      if (said.length > 1) return tell({ data: 'heard it\r\n' })
      tell({ proof: 'p'.repeat(64) })
      tell({ from: 7, cols: 70, rows: 20 })
      tell({ data: 'an earlier word\r\n' })
    })
  })
  t.after(() => server.close())
  const port = await new Promise((done) =>
    server.listen(0, '127.0.0.1', () => done(server.address().port)),
  )
  const id = 'c'.repeat(16),
    cards = path.join(w.base, 'db', 'terminals')
  fs.mkdirSync(cards, { recursive: true })
  const at = { port, key: 'k'.repeat(64), proof: 'p'.repeat(64) }
  const card = { agent: a.id, client: 'claude', kind: 'agent', id, since: Date.now(), at }
  fs.writeFileSync(path.join(cards, id + '.json'), JSON.stringify(card))
  w.start()
  const { parts } = await w.read(id, (s) => s.includes('earlier'))
  assert.deepEqual(parts.at(-1).size, { cols: 70, rows: 20 })
  assert.equal(parts.at(-1).to, 7 + 'an earlier word\r\n'.length)
  const more = w.ask({ op: 'terminalRead', id, from: parts.at(-1).to })
  assert.equal((await w.ask({ op: 'terminalWrite', id, text: 'hi' })).ok, true)
  assert.equal((await more).data.text, 'heard it\r\n')
  assert.deepEqual(said, [at.key, '{"write":"hi"}'])
})

test('a first task can bring files along', { timeout: 60000 }, async (t) => {
  const w = await world(t, 0, true)
  const off = await w.agent()
  // Only the Bash of Freehand can show a picture, so only then does the task say how.
  const turnOn = { op: 'freehand', enabled: true, id: off.id, version: off.version }
  assert.equal((await w.ask(turnOn)).ok, true)
  const a = await w.agent()
  const begin = (more) => w.ask({ op: 'terminalStart', agent: a.id, client: 'claude', ...more })
  const kept = () => fs.readdirSync(tmpdir()).filter((name) => name.startsWith('fledgent-files-'))
  const picture = Buffer.from('89504e470d0a1a0a00ff', 'hex')
  const files = [
    { name: 'image.png', data: picture.toString('base64') },
    { name: 'image.png', data: '' },
    { name: '../../ghi chú "1" $HOME.txt', data: Buffer.from('xin chào').toString('base64') },
  ]
  const before = kept()
  assert.equal((await begin({ files })).ok, false, 'the profile comes first')
  assert.deepEqual(kept(), before, 'files of a session that did not start are deleted')
  assert.equal((await w.ask({ op: 'install', client: 'claude', id: a.id, version: a.version })).ok, true)

  const started = await begin({ task: 'Look at this', files, size: { cols: 400, rows: 24 } })
  assert.equal(started.ok, true, JSON.stringify(started))
  const { text } = await w.read(started.data, (s) => s.includes('"columns"'))
  const line = text.slice(text.indexOf('{"task":')).replace(/[\r\n]/g, '')
  const { task } = JSON.parse(line.slice(0, line.indexOf('}') + 1))
  const paths = [...task.matchAll(/^- (.+)$/gm)].map((m) => m[1])
  t.after(() => fs.rmSync(path.dirname(paths[0]), { recursive: true, force: true }))
  assert.match(task, /^Look at this\n\nAttached files:\n- [^\\]+\n/)
  assert.match(task, /freehand look FILE/)
  assert.deepEqual(
    paths.map((file) => path.basename(file)),
    ['1-image.png', '2-image.png', '3-..-..-ghi-chú-1-HOME.txt'],
  )
  assert.equal(new Set(paths.map((file) => path.dirname(file))).size, 1)
  assert.deepEqual(fs.readFileSync(paths[0]), picture)
  assert.equal(fs.readFileSync(paths[2], 'utf8'), 'xin chào')
  const find = async () => (await w.ask({ op: 'terminalList' })).data.find((x) => x.id === started.data)
  assert.equal((await find()).task, 'Look at this')

  const many = Array.from({ length: 11 }, () => files[0])
  assert.equal((await begin({ files: many })).ok, false)
  const large = { name: 'a.bin', data: 'A'.repeat(14e6) }
  assert.equal((await begin({ files: [large, large] })).ok, false, 'the limit is for all together')
})

test('the app opens when the terminals of an earlier start are gone', { timeout: 60000 }, async (t) => {
  const w = await world(t)
  const a = await w.agent()
  await w.close()
  const listening = (server) =>
    new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)))
  // After a restart of the computer nobody listens, or another program does and hangs up.
  const nobody = createServer()
  const refused = await listening(nobody)
  await new Promise((done) => nobody.close(done))
  const rude = createServer((socket) => {
    socket.on('error', () => {})
    socket.once('data', () => socket.resetAndDestroy())
  })
  t.after(() => rude.close())
  const cards = path.join(w.base, 'db', 'terminals')
  fs.mkdirSync(cards, { recursive: true })
  const ports = { ['a'.repeat(16)]: refused, ['b'.repeat(16)]: await listening(rude) }
  for (const [id, port] of Object.entries(ports)) {
    const at = { port, key: 'k'.repeat(64), proof: 'p'.repeat(64) }
    const card = { agent: a.id, client: 'claude', kind: 'agent', id, since: Date.now(), at }
    fs.writeFileSync(path.join(cards, id + '.json'), JSON.stringify({ ...card, resume: 'earlier' }))
  }
  w.start()
  assert.equal((await w.agent()).id, a.id)
  let list = []
  for (let i = 0; i < 40 && !(list.length === 2 && list.every((x) => x.ended)); i++) {
    await sleep(100)
    list = (await w.ask({ op: 'terminalList' })).data
  }
  // They stay in the list, so that the user can go on with the sessions.
  assert.deepEqual(
    list.map((x) => [x.id, x.ended?.lost, x.resume]).sort(),
    Object.keys(ports).map((id) => [id, true, 'earlier']),
  )
})
