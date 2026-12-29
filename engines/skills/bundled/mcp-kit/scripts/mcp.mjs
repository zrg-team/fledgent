#!/usr/bin/env node
/*
 * Starts MCP servers and tries their tools without an agent. Needs Node.js 22 or later. `new` downloads
 * two packages with npm, about 10 MB. Nothing is sent anywhere else.
 *
 *   mcp.mjs new NAME        a small server to start from, in servers/NAME
 *   mcp.mjs tools DIR       starts it, lists its tools as a model sees them, and what is wrong with them
 *   mcp.mjs try DIR         does the calls in DIR/calls.json and compares the answers
 *   mcp.mjs call DIR TOOL '{"text":"rye"}'     one call, to look at the whole answer
 *   mcp.mjs add DIR         writes the server into .mcp.json of this project
 *
 * DIR/calls.json says how it starts: "start": ["node", "server.mjs"], and "env" for values that are no
 * secrets. A server that is written in another language works in the same way.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [command, target, ...rest] = process.argv.slice(2)
const wrong = []
const fail = (text) => {
  console.error('ERROR: ' + text)
  process.exit(1)
}
const note = (text) => wrong.includes(text) || wrong.push(text)
/** About four letters are one token. */
const tokens = (value) => Math.ceil(JSON.stringify(value).length / 4)

/** File by file: cpSync of Node 22 goes wrong on Windows when a folder has accents in its name. */
function copy(from, to) {
  fs.mkdirSync(to, { recursive: true })
  for (const x of fs.readdirSync(from, { withFileTypes: true })) {
    const [a, b] = [path.join(from, x.name), path.join(to, x.name)]
    if (x.isDirectory()) copy(a, b)
    else fs.copyFileSync(a, b)
  }
}
function create() {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(target ?? '')) fail('Give it a name such as notes.')
  const dir = path.resolve('servers', target)
  if (fs.existsSync(path.join(dir, 'calls.json'))) fail(dir + ' has a server already.')
  copy(path.join(import.meta.dirname, 'start'), dir)
  for (const name of ['package.json', 'server.mjs']) {
    const file = path.join(dir, name)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('NEW-SERVER', target))
  }
  // Without a shell and without install scripts of the packages.
  const npm = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
    what = ['install', '--ignore-scripts', '--no-audit', '--no-fund']
  const done = fs.existsSync(npm)
    ? spawnSync(process.execPath, [npm, ...what], { cwd: dir, encoding: 'utf8' })
    : spawnSync('npm', what, { cwd: dir, encoding: 'utf8' })
  console.log('Made ' + path.relative('.', dir))
  if (done.status) console.log('CHECK: The packages were not installed. Run npm install there.\n' + (done.stderr ?? '').slice(-400)) // prettier-ignore
  console.log('Next: tools and try, then replace the example with your own tools.')
}
function read() {
  if (!target) fail('Name the folder of the server, for example servers/notes.')
  const dir = path.resolve(target),
    file = path.join(dir, 'calls.json')
  if (!fs.existsSync(file)) fail(`There is no calls.json in ${dir}. It says how the server starts.`)
  try {
    const { start, calls = [], env = {} } = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!Array.isArray(start) || !start.length)
      fail('calls.json needs "start", a list such as ["node", "server.mjs"].')
    return { dir, start, calls, env }
  } catch (e) {
    fail('calls.json can not be read: ' + e.message)
  }
}

/** The server as a program, and a way to ask it. */
async function open({ dir, start, env }) {
  const began = Date.now(),
    [program, ...args] = start
  const child = spawn(program === 'node' ? process.execPath : program, args, {
    cwd: dir,
    env: { ...process.env, ...env },
  })
  let said = '',
    text = '',
    last = 0,
    ended = false
  const waiting = new Map()
  child.on('error', (e) => fail(`It does not start: ${e.message}`))
  child.stdin.on('error', () => {})
  child.stderr.on('data', (x) => (said = (said + x).slice(-4000)))
  child.on('exit', (code) => {
    ended = true
    if (waiting.size) fail(`The server ended (${code}).\n${said.slice(-1500)}`)
  })
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (x) => {
    const lines = (text + x).split('\n')
    text = lines.pop()
    for (const line of lines.filter((l) => l.trim())) {
      let m
      try {
        m = JSON.parse(line)
      } catch {
        note(
          'Standard output has a line that is not the protocol. Clients break on it: ' +
            line.slice(0, 100),
        )
        continue
      }
      const one = waiting.get(m.id)
      if (!one || m.method) continue
      waiting.delete(m.id)
      m.error ? one.no(Error(m.error.message)) : one.ok(m.result)
    }
  })
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
  const ask = (method, params, ms = 60000) =>
    new Promise((ok, no) => {
      const id = ++last,
        stop = setTimeout(
          () => (
            waiting.delete(id),
            no(Error(`no answer to ${method} within ${ms / 1000} seconds\n${said.slice(-800)}`))
          ),
          ms,
        )
      const end = (then) => (x) => (clearTimeout(stop), then(x))
      waiting.set(id, { ok: end(ok), no: end(no) })
      send({ id, method, params })
    })
  const hello = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp-kit', version: '1' } }).catch((e) => fail(e.message)) // prettier-ignore
  send({ method: 'notifications/initialized' })
  const tools = []
  for (let cursor; ; ) {
    const page = await ask('tools/list', cursor ? { cursor } : {}).catch((e) => fail(e.message))
    tools.push(...page.tools)
    if (!(cursor = page.nextCursor)) break
  }
  return {
    hello,
    tools,
    took: Date.now() - began,
    call: (name, args) => ask('tools/call', { name, arguments: args ?? {} }),
    async close() {
      if (ended) return
      const gone = new Promise((ok) => child.on('exit', ok))
      child.stdin.end()
      const stop = setTimeout(
        () => (
          note('It does not end when the client goes away. Agents would leave it running.'),
          child.kill()
        ),
        3000,
      )
      await gone
      clearTimeout(stop)
    },
  }
}
const plain = (r) => (r.content ?? []).map((c) => c.text ?? `[${c.type}]`).join('\n')

async function tools() {
  const own = read(),
    server = await open(own)
  console.log(
    `${server.hello.serverInfo?.name} ${server.hello.serverInfo?.version}, ready after ${server.took} ms`,
  )
  for (const t of server.tools) {
    const fields = Object.entries(t.inputSchema?.properties ?? {}),
      must = t.inputSchema?.required ?? [],
      hints = t.annotations ?? {}
    const kind = hints.readOnlyHint ? 'reads' : hints.destructiveHint === false ? 'adds' : 'changes'
    console.log(`\n${t.name}  (${kind}, ${tokens(t)} tokens)\n  ${t.description ?? ''}`)
    for (const [name, f] of fields)
      console.log(
        `  - ${name}${must.includes(name) ? '' : '?'}: ${f.type ?? 'any'}  ${f.description ?? ''}`,
      )
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(t.name))
      note(`${t.name}: some clients take only letters, numbers, _ and -, at most 64.`)
    if (!/[_-]/.test(t.name))
      note(`${t.name}: a name with a verb and a thing is easier to choose, such as search_notes.`)
    if ((t.description ?? '').length < 40)
      note(
        `${t.name}: say when to use it and what comes back. The description is all that a model knows.`,
      )
    if ((t.description ?? '').length > 900)
      note(
        `${t.name}: the description has ${t.description.length} letters. It is read in every session.`,
      )
    if (!t.annotations)
      note(
        `${t.name}: say with annotations whether it only reads (readOnlyHint) or can destroy something (destructiveHint).`,
      )
    else if (
      hints.readOnlyHint &&
      /^(create|delete|remove|write|update|send|set|add|move)[_-]/.test(t.name)
    )
      note(`${t.name}: it says that it only reads, but its name does not.`)
    for (const [name, f] of fields) {
      if (!f.description) note(`${t.name}: the field "${name}" has no description with an example.`)
      if (/^(path|file|dir|folder|sql|query|command|cmd|url)$/i.test(name))
        note(
          `${t.name}: "${name}" comes from a model, which can be led by a text it has read. Limit it in the server, and try a wrong one in calls.json.`,
        )
      if (/key|token|secret|password/i.test(name))
        note(
          `${t.name}: never take "${name}" from the model. It would be in every record. Use an environment variable.`,
        )
    }
    if (!own.calls.some((c) => c.tool === t.name)) note(`${t.name}: no call in calls.json tries it.`)
  }
  await server.close()
  const all = tokens(server.tools)
  console.log(`\n${server.tools.length} tools, about ${all} tokens in every session`)
  if (!server.tools.length) note('It has no tools.')
  if (server.tools.length > 12)
    note(
      `${server.tools.length} tools are hard to choose from. Join those that are used one after the other.`,
    )
  if (all > 5000) note(`The tools cost ${all} tokens in every session. Shorten names, texts and fields.`)
  if (server.took > 5000)
    note(`It needs ${(server.took / 1000).toFixed(1)} seconds to start. Do slow work at the first call.`)
  end()
}
async function attempt() {
  const own = read(),
    server = await open(own)
  let bad = 0
  for (const [i, c] of own.calls.entries()) {
    const began = Date.now(),
      name = `${c.tool} ${JSON.stringify(c.with ?? {})}`
    let answer, broken
    try {
      const r = await server.call(c.tool, c.with)
      answer = plain(r)
      broken = !!r.isError
    } catch (e) {
      answer = e.message
      broken = true
    }
    const wanted = c.error ?? c.see ?? '',
      right =
        broken === (c.error !== undefined) &&
        answer.includes(wanted) &&
        !(c.not && answer.includes(c.not))
    console.log(
      `  ${right ? 'ok    ' : 'FAILED'}  ${name}   ${Date.now() - began} ms, ${tokens(answer)} tokens`,
    )
    if (!right) {
      bad++
      console.log(
        `          wanted ${c.error !== undefined ? 'an error' : 'an answer'}${wanted ? ` with "${wanted}"` : ''}, got ${broken ? 'an error' : 'an answer'}:\n          ${answer.slice(0, 500).replaceAll('\n', '\n          ')}`,
      )
    }
    if (tokens(answer) > 10000)
      note(`Call ${i + 1} gives ${tokens(answer)} tokens. Give a limit and say how to get the rest.`)
  }
  await server.close()
  if (!own.calls.some((c) => c.error !== undefined))
    note('No call in calls.json is wrong on purpose. Try a missing thing and a path that leads out.')
  console.log(
    bad
      ? `${bad} of ${own.calls.length} calls are not as they should be.`
      : `All ${own.calls.length} calls answer as they should.`,
  )
  end()
  if (bad) process.exit(1)
}
async function one() {
  const own = read(),
    [tool, json] = rest
  if (!tool) fail('Name the tool, and its values as JSON.')
  let values
  try {
    values = JSON.parse(json ?? '{}')
  } catch (e) {
    fail('The values are not JSON: ' + e.message)
  }
  const server = await open(own)
  const r = await server.call(tool, values).catch((e) => fail(e.message))
  console.log(plain(r))
  if (r.isError) console.log('(an error for the model)')
  await server.close()
  end()
}
function add() {
  const { dir, start, env } = read(),
    file = path.resolve('.mcp.json')
  const now = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const from = path.relative('.', dir).replaceAll('\\', '/')
  if (from.startsWith('..')) fail('The server has to be inside of this project.')
  // Files of the server are named from the project, because clients start it there.
  const args = start
    .slice(1)
    .map((x) => (fs.existsSync(path.join(dir, x)) && !path.isAbsolute(x) ? `${from}/${x}` : x))
  now.mcpServers = {
    ...now.mcpServers,
    [path.basename(dir)]: { command: start[0], args, ...(Object.keys(env).length ? { env } : {}) },
  }
  fs.writeFileSync(file, JSON.stringify(now, null, 2) + '\n')
  console.log(`.mcp.json has "${path.basename(dir)}": ${start[0]} ${args.join(' ')}`)
  console.log(
    'Secrets do not belong into this file. Codex and OpenCode have files of their own: see references/clients.md.',
  )
}
const end = () => wrong.forEach((x) => console.log('CHECK: ' + x))

const commands = { new: create, tools, try: attempt, call: one, add }
if (!commands[command]) {
  console.log(fs.readFileSync(import.meta.filename, 'utf8').match(/\/\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '')) // prettier-ignore
  process.exit(command ? 1 : 0)
}
await commands[command]()
process.exit(0)
