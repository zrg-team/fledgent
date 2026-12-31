// The MCP servers of a project that are not loaded on demand: every client starts them itself, with
// nothing secret in what it gets. Real programs of this app, stand-ins for the clients and servers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { home } from './home.mjs'
import { program } from './program.mjs'

const secret = 'private-0123456789'
/** Says what it was started with. */
const client = `const args = process.argv.slice(2)
if (args.includes('--version')) console.log('1.19.6')
else if (args.includes('mcp')) console.log('[]')
else console.log(JSON.stringify({ args, config: process.env.OPENCODE_CONFIG_CONTENT }))`
/** An MCP server that says which key it has. */
const echo = `require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line)
  if (id === undefined) return
  const text = [process.env.OWN_KEY, process.env.OTHER_KEY, process.cwd()].join('|')
  const result = method === 'initialize'
    ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'e', version: '1' } }
    : { content: [{ type: 'text', text }] }
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }))
})`

/** What each client is told to start, by the name of the server. */
const handed = {
  claude: ({ args }) => {
    const at = args.indexOf('--mcp-config')
    return at < 0 ? {} : JSON.parse(args[at + 1]).mcpServers
  },
  codex: ({ args }) => {
    const rows = args.map((x) =>
      /^mcp_servers\.([\w-]+)=\{command=(".*?"),args=(\[.*?\]),env_vars/.exec(x),
    )
    return Object.fromEntries(
      rows
        .filter(Boolean)
        .map(([, name, command, list]) => [
          name,
          { command: JSON.parse(command), args: JSON.parse(list) },
        ]),
    )
  },
  opencode: ({ config }) =>
    Object.fromEntries(
      Object.entries(JSON.parse(config).mcp ?? {}).map(([name, x]) => [
        name,
        { command: x.command[0], args: x.command.slice(1) },
      ]),
    ),
}

async function world(t) {
  const h = await home(t, { claude: client, codex: client, opencode: client })
  const id = h.init('shop'),
    root = path.join(h.base, 'shop')
  h.env.OTHER_KEY = 'of-another-program'
  const site = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    const { id, method } = body ? JSON.parse(body) : {}
    const fine = req.headers.authorization === 'Bearer ' + secret && req.url === '/mcp?key=' + secret
    if (!fine) return res.writeHead(401).end()
    if (id === undefined) return res.writeHead(202).end()
    const result =
      method === 'initialize'
        ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'w', version: '1' } }
        : { content: [{ type: 'text', text: 'from the web' }] }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 's1' })
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`)
  })
  await new Promise((done) => site.listen(0, '127.0.0.1', done))
  t.after(() => site.close())
  const file = h.put('echo.cjs', echo)
  // One server is in the settings of Claude Code, and another one in those of Codex.
  const mine = { command: process.execPath, args: [file], env: { OWN_KEY: secret } }
  h.put('claude/.claude.json', JSON.stringify({ mcpServers: { mine } }))
  const url = `http://127.0.0.1:${site.address().port}/mcp?key=${secret}`
  h.put(
    'codex/config.toml',
    `[mcp_servers.web]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${secret}" }\n`,
  )
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(program, args, {
      cwd: root,
      env: h.env,
      encoding: 'utf8',
    })
    assert.equal(status, 0, stderr)
    return JSON.parse(stdout)
  }
  const on = () => {
    const { routes } = run('mcp', 'list')
    return routes.filter((r) => r.enabled).map((r) => r.name)
  }
  /** What a session of this client gets. Nothing in it is secret. */
  const session = (name) => {
    const said = run('run', '--client', name, '--task', 'hello')
    assert.doesNotMatch(JSON.stringify(said), new RegExp(secret))
    return handed[name](said)
  }
  /** Does what a client does with a server. */
  const start = async ({ command, args }) => {
    const child = spawn(command, args, { cwd: root, env: h.env, stdio: ['pipe', 'pipe', 'pipe'] })
    t.after(() => child.kill())
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    let n = 0
    const send = async (method, params = {}) => {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) + '\n')
      const { value, done } = await lines.next()
      assert.ok(!done, 'the server ended')
      const { id, result, error } = JSON.parse(value)
      assert.equal(id, n)
      assert.equal(error, undefined)
      return result
    }
    assert.equal(
      (await send('initialize', { protocolVersion: '2025-06-18' })).protocolVersion,
      '2025-06-18',
    )
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    return {
      send,
      close: async () => {
        const end = once(child, 'exit')
        child.stdin.end()
        await end
      },
    }
  }
  run('on-demand', 'off')
  return { ...h, id, root, file, run, on, session, open: start }
}
const clients = Object.keys(handed)

test('each client starts what it does not have itself', { timeout: 120000 }, async (t) => {
  const w = await world(t)
  for (const name of ['repo-files', 'mine', 'web'])
    assert.deepEqual(w.run('mcp', 'enable', name), { name, enabled: true })
  const all = Object.fromEntries(clients.map((name) => [name, w.session(name)]))
  assert.deepEqual(
    clients.map((name) => Object.keys(all[name]).sort()),
    [
      ['repo-files', 'web'],
      ['mine', 'repo-files'],
      ['mine', 'repo-files', 'web'],
    ],
  )

  const files = await w.open(all.claude['repo-files'])
  const { tools } = await files.send('tools/list')
  assert.equal(tools.length, 1)
  await files.close()

  // The key only gets to the server itself, which gets nothing from other programs.
  const mine = await w.open(all.codex.mine)
  const said = await mine.send('tools/call', { name: 'x' })
  assert.equal(said.content[0].text, [secret, '', w.root].join('|'))
  await mine.close()

  const web = await w.open(all.opencode.web)
  assert.equal((await web.send('tools/call', { name: 'x' })).content[0].text, 'from the web')
  await web.close()

  // A session that is still open cannot start a server any more that the user has turned off.
  w.run('mcp', 'disable', 'mine')
  const { command, args } = all.codex.mine
  const late = spawnSync(command, args, { cwd: w.root, env: w.env, encoding: 'utf8', input: '' })
  assert.equal(late.status, 1)
  assert.deepEqual(Object.keys(w.session('codex')), ['repo-files'])
})

test('a protected key and a list of tools only work on demand', { timeout: 120000 }, async (t) => {
  const w = await world(t)
  // Only a window of the app can protect a key.
  w.start()
  const agent = async () => (await w.ask({ op: 'list' })).agents[0]
  const send = async (order) => w.ask({ id: w.id, version: (await agent()).version, ...order })
  const spec = { name: 'safe', transport: 'stdio', command: process.execPath, args: [w.file] }
  const protect = { consent: true, variable: 'OWN_KEY', secret, passphrase: 'ten plus characters' }
  await send({ op: 'saveMcp', spec: { ...spec, env: ['OWN_KEY'] }, protect })
  w.put('codex/config.toml', `[mcp_servers.few]\ncommand = 'few'\nenabled_tools = ['a']\n`)
  for (const name of ['safe', 'few']) {
    const { needs } = w.run('mcp', 'enable', name)
    assert.equal(needs, 'fledgent on-demand on')
  }
  for (const name of clients) assert.deepEqual(w.session(name), {})
  const why = (await agent()).freehand.routes.filter((r) => r.enabled).map((r) => [r.name, r.bound.code])
  assert.deepEqual(why.sort(), [
    ['few', 'mcpToolsOnDemand'],
    ['safe', 'mcpKeyOnDemand'],
  ])
  // Asked for directly, it does not start either.
  const { key } = (await agent()).freehand.routes.find((r) => r.name === 'safe')
  const asked = spawnSync(program, ['_server', w.id, key], { env: w.env, encoding: 'utf8', input: '' })
  assert.equal(asked.status, 1)
  assert.doesNotMatch(asked.stdout + asked.stderr, new RegExp(secret))
  // Bash is another feature, and does not help here.
  await send({ op: 'freehand', enabled: true })
  assert.equal(w.run('mcp', 'enable', 'safe').needs, 'fledgent on-demand on')
  await send({ op: 'onDemand', enabled: true })
  assert.equal(w.run('mcp', 'enable', 'safe').needs, undefined)
})
