// What stays in memory while nothing happens: a small program in place of Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { program, remove } from './program.mjs'

const wait = path.resolve('dist', 'fledgent-wait' + (process.platform === 'win32' ? '.exe' : ''))
const clientFile = /^(?:claude|codex|opencode)(?:\.exe|\.cmd)?$/i
/** The real clients must never answer a test. */
const safePath = (process.env.PATH ?? '').split(path.delimiter).filter((dir) => {
  try {
    return !fs.readdirSync(dir).some((name) => clientFile.test(name))
  } catch {
    return false
  }
})
/** Lists no servers, says what it got, and ends with the code in the request. */
const codex = `const fs=require('fs')
if(process.argv.includes('mcp')){console.log('[]');process.exit(0)}
const text=fs.readFileSync(0,'utf8')
console.log(JSON.stringify({cwd:process.cwd(),plan:process.env.FLEDGENT_PLAN??null,agent:process.env.FLEDGENT_SESSION_AGENT,text}))
process.exit(Number(/exit (\\d)/.exec(text)[1]))`

function setup(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-wait-test-')))
  const dir = (...p) => {
    const d = path.join(base, ...p)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const root = dir('repo'),
    bin = dir('bin')
  if (process.platform === 'win32') {
    const pkg = dir('bin', 'node_modules', '@openai', 'codex')
    fs.writeFileSync(path.join(bin, 'codex.cmd'), '@exit 1')
    const about = { name: '@openai/codex', bin: { codex: 'codex.js' } }
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify(about))
    fs.writeFileSync(path.join(pkg, 'codex.js'), codex)
  } else fs.writeFileSync(path.join(bin, 'codex'), '#!/usr/bin/env node\n' + codex, { mode: 0o755 })
  const env = {
    ...process.env,
    PATH: [bin, ...safePath].join(path.delimiter),
    FLEDGENT_HOME: dir('db'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    XDG_CONFIG_HOME: dir('cfg'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    OPENCODE_CONFIG: '',
  }
  // Windows spells it "Path", and both would be passed on.
  for (const key of Object.keys(env)) if (key !== 'PATH' && /^path$/i.test(key)) delete env[key]
  const ok = (...args) => {
    const r = spawnSync(program, args, { cwd: root, env, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim() ? JSON.parse(r.stdout) : undefined
  }
  ok('init', '--name', 'waiter', '--client', 'claude')
  t.after(() => remove(base))
  return { base, root, env, ok }
}

test(
  'Node ends while an agent has nothing to do, and comes back for news',
  { timeout: 150000 },
  async (t) => {
    const { root, env, ok } = setup(t)
    const page = path.join(root, 'docs', 'page.md')
    fs.mkdirSync(path.dirname(page))
    fs.writeFileSync(page, '# Notes\nThe sky is blue.\n')
    ok('docs', 'add', 'docs')
    ok('grow', 'documents', 'on')
    const db = new DatabaseSync(path.join(env.FLEDGENT_HOME, 'agents.db'), { timeout: 8000 })
    const agent = () => JSON.parse(db.prepare('SELECT body FROM agents').get().body)
    const worker = () => db.prepare('SELECT generation,pulse FROM workers').get()
    const until = async (what, done, seconds = 40) => {
      for (let i = 0; i < seconds * 5; i++) {
        if (done()) return
        await sleep(200)
      }
      assert.fail(what)
    }
    try {
      // Takes over from the process that the command has started, so that its end can be seen.
      const turn = randomBytes(16).toString('hex')
      db.prepare('UPDATE workers SET generation=?').run(turn)
      const node = spawn(program, ['_watch', agent().id, turn], { env, stdio: 'ignore' })
      t.after(() => node.kill())
      await until('Node stays', () => node.exitCode !== null)
      assert.equal(node.exitCode, 0)
      // The agent is still awake, and the same turn goes on.
      const { pulse } = worker()
      await until('nobody keeps the agent awake', () => worker().pulse > pulse, 10)
      assert.equal(worker().generation, turn)
      assert.equal(ok('show').awake, true)

      // Other files change all the time and are no news.
      const { at } = agent().documents
      fs.writeFileSync(path.join(root, 'docs', 'build.log'), 'x')
      await sleep(3500)
      assert.equal(agent().documents.at, at)
      fs.writeFileSync(page, '# Notes\nThe sky is grey today.\n')
      await until('a changed document is not read', () => agent().documents.at > at)
      fs.writeFileSync(path.join(root, 'docs', 'more.md'), '# More\nThe sea is green.\n')
      await until('a new document is not read', () => Object.keys(agent().documents.files).length === 2)

      // The same with the files of the project. Only what belongs to it is news.
      const files = path.join(env.FLEDGENT_HOME, 'projects', agent().id, 'files')
      const { version } = agent()
      fs.writeFileSync(path.join(files, 'notes.txt'), 'x')
      await sleep(3500)
      assert.equal(agent().version, version)
      fs.writeFileSync(path.join(files, 'rules.md'), '- Always use tabs\n')
      await until('an edit in a file is not read', () => agent().policy.rules.length === 1)
      assert.equal(agent().policy.rules[0].text, 'Always use tabs')
    } finally {
      ok('grow', 'documents', 'off')
      const { pulse } = worker()
      await sleep(3600)
      // Turned off, nothing is left that could wake it.
      assert.equal(worker().pulse, pulse)
      db.close()
    }
  },
)

test('a client gets its request, and the terminal its exit code', async (t) => {
  const { root, env, ok } = setup(t)
  const { id } = ok('show')
  const run = (task) => {
    const args = ['run', '--', program, 'run', '--client', 'codex', '--task', task]
    return spawnSync(wait, args, { cwd: root, env, encoding: 'utf8', input: '' })
  }
  const good = run('Xin chào 👋 "quotes" & more, exit 0')
  assert.equal(good.status, 0, good.stderr)
  const said = JSON.parse(good.stdout.trim().split('\n').at(-1))
  assert.match(said.text, /Xin chào 👋 "quotes" & more, exit 0/)
  assert.deepEqual([said.cwd, said.plan, said.agent], [root, null, id])
  assert.equal(run('Do it, exit 7').status, 7)
  // What the app finds out before the client starts still reaches the user.
  const wrong = run(' ')
  assert.equal(wrong.status, 1)
  assert.notEqual(wrong.stderr.trim(), '')
})

test(
  'an app that shows the latest state is told so, and nothing else',
  { timeout: 60000 },
  async (t) => {
    const { env, ok } = setup(t)
    const app = spawn(program, ['--session'], { env })
    const open = new Map()
    createInterface({ input: app.stdout }).on('line', (line) => {
      const { call, reply } = JSON.parse(line)
      open.get(call)(reply)
    })
    let n = 0
    const ask = (message) =>
      new Promise((done) => {
        open.set(++n, done)
        app.stdin.write(JSON.stringify({ call: n, message }) + '\n')
      })
    try {
      // Reading the skills for the first time can end between two answers.
      let state = (await ask({ op: 'list' })).data
      for (let i = 0; i < 20; i++) {
        await sleep(200)
        const { data } = await ask({ op: 'list', seen: state.mark })
        if (data.unchanged) break
        state = data
      }
      assert.deepEqual((await ask({ op: 'list', seen: state.mark })).data, { unchanged: true })
      const [a] = state.agents
      const next = (await ask({ op: 'install', client: 'codex', id: a.id, version: a.version })).data
      assert.notEqual(next.mark, state.mark)
      assert.equal(next.agents[0].profiles.codex.state, 'ready')
      // Another program changes the agent, and the app hears of it at its next question.
      ok('auto', 'on')
      const { data } = await ask({ op: 'list', seen: next.mark })
      assert.equal(data.agents[0].settings.enabled, true)
    } finally {
      // First, so that the app also ends when the next line fails.
      app.stdin.end()
      ok('auto', 'off')
      if (app.exitCode === null) await new Promise((done) => app.once('close', done))
      // The background process looks every three seconds and has to close its files.
      await sleep(3600)
    }
  },
)
