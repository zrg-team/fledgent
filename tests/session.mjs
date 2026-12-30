// A session of a stand-in client for `scripts/try-icon.mjs`, started like the page starts one. Nothing here
// belongs to an open window, so only the icon can notice how the session is doing.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

const windows = process.platform === 'win32'
/** It writes down where it is and what it does, like Claude Code. The trial changes what it does. */
const client = String.raw`#!/usr/bin/env node
const fs = require('fs'), path = require('path')
const home = process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude')
const sessionId = require('crypto').randomUUID(), cwd = process.cwd()
const log = path.join(home, 'projects', 'trial'), mine = path.join(home, 'sessions')
for (const dir of [log, mine]) fs.mkdirSync(dir, { recursive: true })
const rows = [
  { type: 'user', message: { role: 'user', content: process.argv.at(-1) } },
  { type: 'ai-title', aiTitle: 'Add a column' },
].map((row) => JSON.stringify({ sessionId, cwd, timestamp: new Date().toISOString(), ...row }) + '\n')
fs.writeFileSync(path.join(log, sessionId + '.jsonl'), rows.join(''))
const file = path.join(mine, process.pid + '.json')
fs.writeFileSync(file, JSON.stringify({ pid: process.pid, sessionId, cwd, startedAt: Date.now(), status: 'busy' }))
console.log('Working on it. ' + file)
setInterval(() => {}, 1000)
`
/** Puts it where Fledgent looks for the real one, in the way that npm installs it. */
function put(bin) {
  if (!windows) {
    fs.mkdirSync(bin, { recursive: true })
    return fs.writeFileSync(path.join(bin, 'claude'), client, { mode: 0o755 })
  }
  const place = path.join(bin, 'node_modules/@anthropic-ai/claude-code')
  fs.mkdirSync(place, { recursive: true })
  fs.writeFileSync(path.join(bin, 'claude.cmd'), '@exit 1')
  const about = { name: '@anthropic-ai/claude-code', bin: { claude: 'claude.js' } }
  fs.writeFileSync(path.join(place, 'package.json'), JSON.stringify(about))
  fs.writeFileSync(path.join(place, 'claude.js'), client)
}

/** `dir` has the programs of the app. Returns the number of the session and how to change its state. */
export async function startSession(dir, env = process.env) {
  // On Windows the usual folder can have a short name (RUNNER~1), and a project has its real path.
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fledgent-trial-')))
  const root = path.join(base, 'shop'),
    bin = path.join(base, 'bin')
  fs.mkdirSync(root)
  put(bin)
  const own = { ...env }
  // Windows spells it "Path", and both would be passed on.
  for (const key of Object.keys(own)) if (/^path$/i.test(key)) delete own[key]
  own.PATH = [bin, env.PATH ?? env.Path].join(path.delimiter)
  const app = spawn(path.join(dir, `fledgent-app${windows ? '.exe' : ''}`), ['--session'], {
    ...{ cwd: dir, env: own, stdio: ['pipe', 'pipe', 'inherit'] },
  })
  const waiting = []
  createInterface(app.stdout).on('line', (line) => waiting.shift()?.(JSON.parse(line).reply))
  const ask = async (message) => {
    const reply = await new Promise((done) => {
      waiting.push(done)
      app.stdin.write(JSON.stringify({ call: 1, message }) + '\n')
    })
    if (!reply.ok) throw Error(`${message.op}: ${reply.error}`)
    return reply.data
  }
  await ask({ op: 'create', root, name: 'shop', client: 'claude' })
  const { id: agent, version } = (await ask({ op: 'list' })).agents.find((x) => x.root === root)
  await ask({ op: 'install', client: 'claude', id: agent, version })
  const id = await ask({
    op: 'terminalStart',
    agent,
    client: 'claude',
    task: 'Add a column to the list',
  })
  let text = '',
    file
  for (let from = 0; !file; ) {
    const part = await ask({ op: 'terminalRead', id, from })
    if (part.ended) throw Error('The session has ended: ' + text)
    ;[from, text] = [part.to, text + part.text]
    // The terminal can break the line anywhere.
    const number = text.replace(/\s/g, '').match(/(\d+)\.json/)?.[1]
    const home = own.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
    if (number) file = path.join(home, 'sessions', number + '.json')
  }
  return {
    id,
    be: (status) =>
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), status })),
    async close() {
      await ask({ op: 'terminalClose', id })
      app.stdin.end()
    },
  }
}
