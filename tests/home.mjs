// A home of its own with stand-ins for the clients, and the app process in it. No test may read
// or change the sessions of the person who runs it.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { program, remove } from './program.mjs'

const clientFile = /^(?:claude|codex|opencode)(?:\.exe|\.cmd)?$/i
const packages = {
  claude: '@anthropic-ai/claude-code',
  codex: '@openai/codex',
  opencode: 'opencode-ai',
}
/** The real clients must never answer a test. */
const safePath = (process.env.PATH ?? '').split(path.delimiter).filter((dir) => {
  try {
    return !fs.readdirSync(dir).some((name) => clientFile.test(name))
  } catch {
    return false
  }
})

/**
 * `clients` has the script of each stand-in. Some clients are known by the name of their file, which
 * `files` can give them.
 */
export async function home(t, clients = {}, files = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-home-test-')))
  const dir = (...p) => {
    const d = path.join(base, ...p)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const put = (file, text, mode) => {
    const p = path.join(dir(path.dirname(file)), path.basename(file))
    fs.writeFileSync(p, text, { mode })
    return p
  }
  const scripts = {}
  for (const [name, script] of Object.entries(clients)) {
    const folder = 'bin/node_modules/' + packages[name],
      file = files[name] ?? 'x.js'
    if (process.platform === 'win32') {
      put('bin/' + name + '.cmd', '@exit 1')
      put(folder + '/package.json', JSON.stringify({ name: packages[name], bin: { [name]: file } }))
      scripts[name] = put(folder + '/' + file, script)
    } else if (files[name]) {
      // The process has the name of the script then, as with an installed client.
      scripts[name] = put(folder + '/' + file, script)
      put('bin/' + name, `#!/bin/sh\nexec node "${scripts[name]}" "$@"\n`, 0o755)
    } else scripts[name] = put('bin/' + name, '#!/usr/bin/env node\n' + script, 0o755)
  }
  const env = {
    ...process.env,
    PATH: [dir('bin'), ...safePath].join(path.delimiter),
    HOME: base,
    USERPROFILE: base,
    LOCALAPPDATA: dir('local'),
    TEMP: dir('temp'),
    TMP: dir('temp'),
    TMPDIR: dir('temp'),
    FLEDGENT_HOME: dir('state'),
    CLAUDE_CONFIG_DIR: dir('claude'),
    CODEX_HOME: dir('codex'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    OPENCODE_CONFIG: '',
    // As in a terminal. Without it, a Mac makes its own PATH, with the real programs in front.
    TERM: 'xterm-256color',
    XDG_CONFIG_HOME: dir('cfg'),
    XDG_CACHE_HOME: dir('cache'),
    XDG_STATE_HOME: dir('xstate'),
  }
  for (const key of Object.keys(env)) {
    // Windows spells it "Path", and both would be passed on.
    if (key !== 'PATH' && /^path$/i.test(key)) delete env[key]
    // The tests can run inside a session or a terminal of the app themselves.
    if (/^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_PID|CODEX_THREAD_ID|FLEDGENT_TERMINAL)$/.test(key))
      delete env[key]
  }
  const start = (file, args, options) =>
    spawn(file, args, { stdio: 'ignore', windowsHide: true, env, ...options })
  const run = (args, options) => start(process.execPath, args, options)
  const outside = [],
    windows = []
  /** Asks the newest window. */
  const reply = (message) => windows.at(-1).reply(message)
  const ask = (message) => windows.at(-1).ask(message)
  const there = ({ child }) => child.exitCode === null && !child.signalCode
  t.after(async () => {
    for (const x of outside) x.kill()
    const left = windows.filter(there)
    if (left.length) {
      const { ask } = left.at(-1)
      // Agents outlive the app, so they have to be ended one by one.
      for (const x of await ask({ op: 'terminalList' })) await ask({ op: 'terminalClose', id: x.id })
    }
    for (const w of left) {
      w.child.stdin.end()
      if (there(w)) await new Promise((done) => w.child.once('close', done))
    }
    await sleep(100)
    remove(base)
  })
  return {
    base,
    dir,
    put,
    ask,
    reply,
    env,
    /** Adds a folder as a project. Resolves with its ID. */
    init(name, client = 'claude') {
      const made = spawnSync(program, ['init', '--name', name, '--client', client], {
        cwd: dir(name),
        env,
        encoding: 'utf8',
      })
      assert.equal(made.status, 0, made.stderr)
      return JSON.parse(made.stdout)
    },
    /** Makes it a project of this type. */
    async mode(id, mode) {
      const { version } = (await ask({ op: 'list' })).agents.find((x) => x.id === id)
      return ask({ op: 'setMode', id, version, mode })
    },
    /** Opens a window of the app. Several of them share everything on the disk. */
    start(executable = program) {
      const child = start(executable, ['--session'], {
        stdio: ['pipe', 'pipe', 'inherit'],
        cwd: base,
      })
      const open = new Map()
      let n = 0
      createInterface({ input: child.stdout }).on('line', (line) => {
        const { call, reply } = JSON.parse(line)
        open.get(call)(reply)
      })
      /** Asks the app process the way the desktop window does. */
      const reply = (message) =>
        new Promise((done) => {
          open.set(++n, done)
          child.stdin.write(JSON.stringify({ call: n, message }) + '\n')
        })
      const ask = async (message) => {
        const { ok, data, ...more } = await reply(message)
        assert.equal(ok, true, JSON.stringify({ message, ...more }))
        return data
      }
      windows.push({ child, ask, reply })
      return windows.at(-1)
    },
    /** A stand-in in a window outside the app. */
    elsewhere(name, cwd, ...args) {
      const x = run([scripts[name], ...args], { cwd })
      outside.push(x)
      return x
    },
    /** The log of a Claude Code session that was last used some days ago. */
    talk(key, cwd, requests, days = 0) {
      const line = (row) => JSON.stringify({ sessionId: key, cwd, timestamp: ago(days), ...row })
      const said = (role, content) => line({ type: role, message: { role, content } })
      const rows = requests.flatMap((text, i) => [
        said('user', text),
        ...(i ? [] : [line({ type: 'ai-title', aiTitle: 'About ' + text })]),
        said('assistant', [{ type: 'text', text: 'Done with ' + text }]),
      ])
      const file = put(`claude/projects/${folderName(cwd)}/${key}.jsonl`, rows.join('\n') + '\n')
      age(file, days)
      return file
    },
  }
}
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString()
/** How Claude Code names the folder with the logs of a project. */
const folderName = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, '-')
export function age(file, days) {
  const time = Date.now() / 1000 - days * 86400
  fs.utimesSync(file, time, time)
}
/** Looks until there is an answer. */
export async function until(look, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
    const found = await look()
    if (found) return found
  }
  assert.fail('waited too long for ' + what)
}
