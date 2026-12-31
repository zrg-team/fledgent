import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { checkCatalog } from './market.mjs'
import { program, remove } from './program.mjs'
import { python } from './python.mjs'

function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'route tests ')))
  t.after(() => remove(base))
  function dir(n) {
    const d = path.join(base, n)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
  const root = dir("project's folder")
  const env = {
    ...process.env,
    HOME: base,
    USERPROFILE: base,
    FLEDGENT_HOME: dir('state'),
    CLAUDE_CONFIG_DIR: dir('.claude'),
    CODEX_HOME: dir('.codex'),
    XDG_CONFIG_HOME: dir('.config'),
    FREEHAND_HOME: dir('.freehand'),
    OPENCODE_CONFIG: '',
    OPENCODE_CONFIG_CONTENT: '',
  }
  const run = (...args) => {
    const child = spawnSync(program, args, {
      env,
      cwd: root,
      encoding: 'utf8',
    })
    assert.equal(child.status, 0, child.stderr)
    return JSON.parse(child.stdout)
  }
  const id = run('init', '--name', 'demo', '--client', 'claude')
  // These tests are about sessions with Bash that load the servers of the project on demand.
  assert.equal(run('freehand', 'on').settings.freehand, true)
  const file = path.join(base, 'echo.cjs')
  fs.writeFileSync(
    file,
    `const fs=require('node:fs')
 require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params}=JSON.parse(line)
 if(id===undefined)return
 fs.appendFileSync(__filename+'.log',method+'\\n')
 const result=method==='initialize'?{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'local',version:'1'}}:method==='tools/list'?{tools:['ping','blocked'].map(name=>({name,description:'echo input',inputSchema:{type:'object',properties:{msg:{type:'string'}}}}))}:{content:[{type:'text',text:[params.arguments.msg,process.cwd(),process.env.FLEDGENT_SESSION_CLIENT].join('|')}],isError:params.arguments.fail===true}
 console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
 })`,
  )
  const spec = { command: process.execPath, args: [file] }
  const config = path.join(env.CODEX_HOME, 'config.toml')
  const toml =
    '[mcp_servers.tools_local]\ncommand=' +
    JSON.stringify(process.execPath) +
    '\nargs=' +
    JSON.stringify([file]) +
    '\ndisabled_tools=["blocked"]\n[mcp_servers.tools_local.env]\nEXAMPLE_SECRET="private-string"\n'
  fs.writeFileSync(config, toml)
  async function launch(client) {
    const child = spawn(
      env.FLEDGENT_PYTHON || python,
      ['-ISB', '-X', 'utf8', path.resolve('dist/freehand.pyz'), root, client, id, program],
      { cwd: root, env, stdio: ['pipe', 'pipe', 'inherit'] },
    )
    t.after(() => {
      if (child.exitCode === null) child.kill()
    })
    let idCounter = 0
    const stream = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    async function send(method, params = {}) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++idCounter, method, params }) + '\n')
      const msg = JSON.parse((await stream.next()).value)
      assert.equal(msg.id, idCounter)
      return msg.result
    }
    await send('initialize', { protocolVersion: '2025-06-18' })
    const name = client === 'claude' ? 'Bash' : 'bash'
    assert.deepEqual(
      (await send('tools/list')).tools.map((t) => t.name),
      [name],
    )
    const bash = async (command, fail = false) => {
      const res = await send('tools/call', { name, arguments: { command } })
      const text = res.content[0].text
      assert.equal(res.isError, fail, text)
      return text.split('\n[exit')[0].trim()
    }
    return {
      bash,
      close: async () => {
        const done = once(child, 'exit')
        child.stdin.end()
        assert.equal((await done)[0], 0)
      },
    }
  }
  return { env, root, run, dir, launch, config, file, toml, spec }
}
test('servers in the settings of OpenCode 2 are found, and those of OpenCode 1 still are', (t) => {
  const { run, dir, spec } = fixture(t)
  const local = { type: 'local', command: [spec.command, ...spec.args] }
  const file = path.join(dir('.config/opencode'), 'opencode.json')
  const found = (mcp) => {
    fs.writeFileSync(file, JSON.stringify({ mcp }))
    const rows = run('mcp', 'list').routes.filter((r) => r.origin === 'opencode')
    return Object.fromEntries(rows.map((r) => [r.name, !r.issue]))
  }
  const two = { servers: { neo: local, off: { ...local, disabled: true } }, timeout: { startup: 9000 } }
  assert.deepEqual(found(two), { neo: true, off: false })
  assert.deepEqual(found({ old: local, servers: { neo: local } }), { old: true, neo: true })
  assert.deepEqual(found({ servers: local, timeout: { ...local, enabled: false } }), {
    timeout: false,
    servers: true,
  })
})
test('discover names only, owner approval is agent-scoped and bound to the config', async (t) => {
  const { env, run, dir, launch, config, toml, file, spec } = fixture(t)
  fs.writeFileSync(
    path.join(env.CLAUDE_CONFIG_DIR, '.claude.json'),
    JSON.stringify({ mcpServers: { repo: spec, off: spec }, disabledMcpServers: ['off'] }),
  )
  fs.writeFileSync(
    path.join(dir('.config/opencode'), 'opencode.jsonc'),
    '// settings\n' +
      JSON.stringify({ mcp: { repo: { type: 'local', command: [spec.command, ...spec.args] } } }),
  )
  fs.writeFileSync(
    path.join(env.FREEHAND_HOME, 'config.json'),
    JSON.stringify({
      mcp_servers: {
        docs: { url: 'https://example.invalid/mcp', headers: { Authorization: 'private-header' } },
      },
    }),
  )
  const { routes } = run('mcp', 'list')
  assert.deepEqual(
    routes
      .filter((x) => x.origin !== 'builtin')
      .map((x) => x.name)
      .sort(),
    ['claude.user.repo', 'docs', 'off', 'opencode.user.repo', 'tools_local'],
  )
  assert.ok(routes.find((x) => x.name === 'off').issue)
  assert.ok(!routes.some((x) => x.enabled))
  assert.doesNotMatch(
    JSON.stringify(run('list')),
    /private-string|private-header|EXAMPLE_SECRET|echo\.cjs/,
  )
  assert.ok(!fs.existsSync(file + '.log'))
  const { bash, close } = await launch('claude')
  await bash('freehand mcp call tools_local ping', true)
  assert.ok(!fs.existsSync(file + '.log'))
  run('mcp', 'enable', 'tools_local')
  const other = dir('different')
  run('init', other, '--name', 'different', '--client', 'claude')
  assert.equal(
    run('mcp', 'list', '--root', other).routes.some((x) => x.enabled),
    false,
  )
  assert.equal(await bash('freehand mcp'), '["tools_local"]')
  assert.doesNotMatch(await bash('freehand mcp tools tools_local'), /inputSchema|blocked/)
  assert.match(await bash('freehand mcp tools tools_local ping'), /inputSchema/)
  await bash('freehand mcp call tools_local blocked', true)
  await bash("freehand mcp call tools_local ping '[]'", true)
  await bash('freehand mcp call tools_local ping \'{"fail":true}\'', true)
  run('mcp', 'disable', 'tools_local')
  await bash('freehand mcp call tools_local ping', true)
  run('mcp', 'enable', 'tools_local')
  fs.writeFileSync(config, toml.replace('private-string', 'new-value'))
  assert.equal(await bash('freehand mcp'), '[]')
  await bash('freehand mcp call tools_local ping', true)
  assert.equal(fs.readFileSync(file + '.log', 'utf8').match(/tools\/call/g)?.length, 1)
  await close()
})
for (const client of ['claude', 'codex', 'opencode'])
  test(client + ' → Freehand Bash → Codex configured stdio MCP → same folder and session', async (t) => {
    const { run, launch, root } = fixture(t)
    run('mcp', 'enable', 'tools_local')
    const { bash, close } = await launch(client)
    assert.match(await bash('freehand profile'), /the fledgent MCP server/)
    assert.doesNotMatch(await bash('freehand skills'), /private-string/)
    const text = await bash('freehand mcp call tools_local ping \'{"msg":"hello $HOME ; echo 1"}\'')
    assert.equal(text, 'hello $HOME ; echo 1|' + root + '|' + client)
    await close()
  })
test('HTTP MCP is contacted on demand with configured header and JSON only', async (t) => {
  const { run, env, launch } = fixture(t)
  let calls = 0
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const buf of req) body += buf
    const { id, method, params } = JSON.parse(body)
    if (id === undefined) {
      res.writeHead(202)
      res.end()
      return
    }
    assert.equal(req.headers.authorization, 'Bearer fixture-token')
    if (method === 'tools/call') calls++
    const result =
      method === 'initialize'
        ? {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'mock', version: '1' },
          }
        : { content: [{ type: 'text', text: params.arguments.msg }] }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  env.NO_PROXY = env.no_proxy = '127.0.0.1'
  env.ROUTE_TEST = 'fixture-token'
  fs.writeFileSync(
    path.join(env.CLAUDE_CONFIG_DIR, '.claude.json'),
    JSON.stringify({
      mcpServers: {
        remote: {
          type: 'http',
          url: 'http://127.0.0.1:' + server.address().port + '/mcp',
          headers: { Authorization: 'Bearer ${ROUTE_TEST}' },
        },
      },
    }),
  )
  run('mcp', 'enable', 'remote')
  const { bash, close } = await launch('codex')
  assert.equal(calls, 0)
  assert.equal(await bash('freehand mcp call remote echo \'{"msg":"Xin chào"}\''), 'Xin chào')
  assert.equal(calls, 1)
  await close()
})
test('project MCP only after explicit opt-in, changed entries and stale approvals rejected', async (t) => {
  const { run, root, env, launch, spec } = fixture(t)
  const p = path.join(root, '.mcp.json')
  fs.writeFileSync(p, JSON.stringify({ mcpServers: { fromrepo: spec } }))
  const agent = run('list').agents[0]
  const row = agent.freehand.routes.find((x) => x.name === 'fromrepo')
  assert.equal(row.projectFile, '.mcp.json')
  assert.equal(row.enabled, false)
  const { bash, close } = await launch('opencode')
  await bash('freehand mcp call fromrepo ping', true)
  const change = (version) =>
    JSON.parse(
      spawnSync(program, ['_ask'], {
        cwd: root,
        env,
        encoding: 'utf8',
        input: JSON.stringify({ op: 'route', id: agent.id, version, key: row.key, enabled: true }),
      }).stdout,
    )
  const reply = change(agent.version)
  assert.ok(reply.ok)
  assert.match(await bash('freehand mcp call fromrepo ping'), /opencode/)
  fs.writeFileSync(p, JSON.stringify({ mcpServers: { fromrepo: { ...spec, env: { EXAMPLE: 'new' } } } }))
  assert.equal(change(reply.data.agents[0].version).ok, false)
  await bash('freehand mcp call fromrepo ping', true)
  await close()
})

function sendSidecar(f, change) {
  const a = f.run('list').agents[0]
  const message = { id: a.id, version: a.version, ...change }
  const resp = spawnSync(program, ['_ask'], {
    cwd: f.root,
    env: f.env,
    encoding: 'utf8',
    input: JSON.stringify(message),
  })
  assert.equal(resp.status, 0, resp.stderr)
  return JSON.parse(resp.stdout)
}
test('catalog creates a private local entry, shares discovery, isolates grants and invalidates replacements', async (t) => {
  const f = fixture(t)
  const spec = {
    name: 'custom',
    description: 'my echo',
    transport: 'stdio',
    command: process.execPath,
    args: [f.file],
    env: [],
  }
  const other = f.dir('second')
  f.run('init', other, '--name', 'another', '--client', 'claude')
  const reply = sendSidecar(f, { op: 'saveMcp', spec })
  assert.ok(reply.ok, reply.error)
  assert.doesNotMatch(JSON.stringify(reply), /echo\.cjs/)
  const row = reply.data.agents[0].freehand.routes.find((x) => x.name === 'custom')
  assert.equal(row.enabled, false)
  assert.ok(row.localId)
  assert.equal(reply.data.agents[1].freehand.routes.find((x) => x.name === 'custom').enabled, false)
  assert.equal(fs.existsSync(f.file + '.log'), false)
  assert.equal(sendSidecar(f, { op: 'saveMcp', spec }).ok, false)
  f.run('mcp', 'enable', 'custom')
  assert.equal(
    f.run('mcp', 'list', '--root', other).routes.find((x) => x.name === 'custom').enabled,
    false,
  )
  const { bash, close } = await f.launch('claude')
  assert.match(await bash("freehand mcp call custom ping '{}'"), /claude/)
  assert.ok(sendSidecar(f, { op: 'saveMcp', spec, replace: row.localId }).ok)
  await bash("freehand mcp call custom ping '{}'", true)
  assert.equal(sendSidecar(f, { op: 'deleteMcp', localId: row.localId }).ok, false)
  assert.equal(f.run('mcp', 'remove', 'custom').removed, 'custom')
  assert.ok(!f.run('mcp', 'list').routes.some((r) => r.name === 'custom'))
  await close()
})
test('the catalog validates server name and transport, rejects inline HTTP credentials and raw env values', (t) => {
  const f = fixture(t)
  const spec = {
    transport: 'http',
    name: 'new',
    description: 'server',
    url: 'http://127.0.0.1:4010/mcp',
  }
  for (const bad of [
    { url: 'https://alice:password@localhost/mcp' },
    { url: 'file:///tmp/credentials' },
    { url: 'http://server.example/mcp' },
    { name: 'fledgent' },
    { name: 'fledgent_freehand' },
    { name: 'repoagent_freehand' },
    { url: 'https://test.invalid/mcp?token=wrong' },
    { bearer: 'not a variable' },
    { token: 'unwanted' },
  ]) {
    assert.equal(sendSidecar(f, { op: 'saveMcp', spec: { ...spec, ...bad } }).ok, false)
  }
  assert.ok(sendSidecar(f, { op: 'saveMcp', spec }).ok)
})
test('a server is saved and turned on in one step, for this agent only', (t) => {
  const f = fixture(t)
  const spec = {
    transport: 'http',
    name: 'context7',
    description: '',
    url: 'https://mcp.context7.com/mcp',
  }
  assert.ok(sendSidecar(f, { op: 'saveMcp', spec, enable: true }).ok)
  const row = f.run('mcp', 'list').routes.find((r) => r.name === 'context7')
  assert.equal(row.enabled, true)
  assert.equal(row.preset, 'context7')
  // Saving another one without the switch leaves it off and does not touch the first.
  assert.ok(sendSidecar(f, { op: 'saveMcp', spec: { ...spec, name: 'copy' } }).ok)
  const rows = f.run('mcp', 'list').routes
  assert.equal(rows.find((r) => r.name === 'copy').enabled, false)
  assert.equal(rows.find((r) => r.name === 'context7').enabled, true)
})
test('a command that npm installs as a script starts by its short name', async (t) => {
  const f = fixture(t)
  // npm writes both files on Windows. Only the one with an ending can be started there.
  const bin = f.dir('npm bin')
  const node = JSON.stringify(process.execPath)
  fs.writeFileSync(path.join(bin, 'runner'), `#!/bin/sh\nexec ${node} "$@"\n`, { mode: 0o755 })
  fs.writeFileSync(path.join(bin, 'runner.cmd'), `@echo off\r\n${node} %*\r\n`)
  const PATH = Object.keys(f.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  f.env[PATH] = bin + path.delimiter + f.env[PATH]
  const spec = {
    transport: 'stdio',
    name: 'short',
    description: '',
    command: 'runner',
    args: [f.file],
    env: [],
  }
  assert.ok(sendSidecar(f, { op: 'saveMcp', spec, enable: true }).ok)
  const row = f.run('mcp', 'list').routes.find((r) => r.name === 'short')
  assert.equal(row.issue, undefined)
  const { bash, close } = await f.launch('claude')
  assert.match(await bash('freehand mcp call short ping \'{"msg":"hello there"}\''), /hello there\|/)
  await close()
})
test('all bundled servers are real read-only MCPs usable via Freehand in the chosen checkout', async (t) => {
  const f = fixture(t)
  fs.writeFileSync(
    path.join(f.root, 'package.json'),
    JSON.stringify({ scripts: { test: 'touch SHOULD_NOT_RUN' }, dependencies: { mydep: '*' } }),
  )
  fs.writeFileSync(path.join(f.root, 'README.md'), 'hello\nfind-me')
  fs.writeFileSync(path.join(f.root, '.ignored.md'), 'find-me-secret')
  for (const name of ['repo-files', 'repo-docs', 'repo-packages']) f.run('mcp', 'enable', name)
  const { bash, close } = await f.launch('codex')
  assert.match(await bash('freehand mcp tools repo-docs'), /search_docs/)
  assert.match(await bash('freehand mcp call repo-files find_files \'{"query":"readme"}\''), /README.md/)
  const docs = await bash('freehand mcp call repo-docs search_docs \'{"query":"find-me"}\'')
  assert.match(docs, /README.md#L2/)
  assert.doesNotMatch(docs, /secret/)
  const pkg = await bash('freehand mcp call repo-packages inspect_package')
  assert.match(pkg, /mydep/)
  assert.doesNotMatch(pkg, /SHOULD_NOT_RUN/)
  assert.ok(!fs.existsSync(path.join(f.root, 'SHOULD_NOT_RUN')))
  await close()
})
test(
  'explicit consent only, no plaintext, shared password and session-only access',
  { skip: process.platform === 'win32' },
  (t) => {
    const f = fixture(t)
    const spec = {
      name: 'mytools',
      transport: 'stdio',
      command: process.execPath,
      args: [f.file],
      env: ['MY_TOKEN'],
    }
    const protect = {
      consent: true,
      variable: 'MY_TOKEN',
      secret: 'test-only-credential-379',
      passphrase: 'ten plus characters!',
    }
    const save = { op: 'saveMcp', spec, protect }
    assert.equal(sendSidecar(f, { ...save, protect: { ...protect, consent: false } }).ok, false)
    const reply = sendSidecar(f, save)
    assert.ok(reply.ok, reply.error)
    const row = reply.data.agents[0].freehand.routes.find((x) => x.name === 'mytools')
    assert.equal(row.locked, true)
    const db = path.join(f.env.FLEDGENT_HOME, 'local-mcps.db')
    const noSecret = (text) => {
      for (const s of [protect.secret, protect.passphrase]) assert.equal(text.includes(s), false)
    }
    noSecret(JSON.stringify(reply))
    noSecret(fs.readFileSync(db))
    const rejected = sendSidecar(f, {
      ...save,
      spec: { ...spec, name: 'another' },
      protect: { ...protect, passphrase: 'wrong test password' },
    })
    assert.equal(rejected.ok, false)
    noSecret(JSON.stringify(rejected))
    const bin = f.dir('bin')
    fs.writeFileSync(
      f.file,
      fs
        .readFileSync(f.file, 'utf8')
        .replace(
          'params.arguments.msg',
          'process.env.MY_TOKEN,process.env.FLEDGENT_MCP_PIPE?"unexpected":"scoped"',
        ),
    )
    fs.writeFileSync(
      path.join(bin, 'claude'),
      `#!/usr/bin/env node
 const {spawnSync}=require('node:child_process')
 console.log(JSON.stringify([process.env.MY_TOKEN,process.env.FLEDGENT_MCP_PIPE,process.argv]))
 if(!process.env.FLEDGENT_MCP_PIPE)process.exit()
 function tool(){
 const r=spawnSync(${JSON.stringify(program)},['_gateway','--root',process.cwd(),'--agent',process.env.FLEDGENT_SESSION_AGENT,'--client','claude'],{input:['mcp','call','mytools','ping','{}',''].join('\\0'),encoding:'utf8'})
 console.log(r.status,r.stdout)
 }
 tool();tool()
 require('node:child_process').execFileSync(${JSON.stringify(program)},['mcp','disable','mytools'],{env:{...process.env,FLEDGENT_SESSION_AGENT:'',FLEDGENT_SESSION_CLIENT:'',FLEDGENT_MCP_PIPE:''}})
 tool()
 `,
      { mode: 0o700 },
    )
    function run(password) {
      const c = spawnSync(program, ['run', '--client', 'claude', '--task', 'hello', '--unlock-stdin'], {
        cwd: f.root,
        env: { ...f.env, PATH: bin + path.delimiter + f.env.PATH },
        encoding: 'utf8',
        input: password + '\n',
        timeout: 20000,
      })
      noSecret(c.stdout + c.stderr)
      return c
    }
    assert.equal(run('no prompt while disabled').status, 0)
    f.run('mcp', 'enable', 'mytools')
    assert.notEqual(run('invalid passphrase').status, 0)
    assert.equal(fs.existsSync(f.file + '.log'), false)
    for (let i = 0; i < 2; i++) {
      f.run('mcp', 'enable', 'mytools')
      const result = run(protect.passphrase)
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stdout.split('[redacted]|scoped').length, 3, result.stdout.slice(-280))
      assert.match(result.stdout, /1\s*$/)
    }
    assert.ok(sendSidecar(f, { op: 'deleteMcp', localId: row.localId }).ok)
    assert.ok(
      sendSidecar(f, { ...save, protect: { ...protect, passphrase: 'different passphrase' } }).ok,
    )
  },
)
test('91 built-in schemas and 91 real calls via Freehand Bash', async (t) => checkCatalog(fixture(t)))
test(
  'HTTP key is injected only at the server and can be forgotten without removing its config',
  { skip: process.platform === 'win32' },
  async (t) => {
    const f = fixture(t)
    const token = 'sample-bearer-credential',
      passphrase = 'sample password!'
    const list = []
    const server = createServer(async (req, res) => {
      let body = ''
      for await (const chunk of req) body += chunk
      const { id, method } = JSON.parse(body)
      if (id === undefined) {
        res.writeHead(202)
        res.end()
        return
      }
      list.push(req.headers.authorization)
      const result =
        method === 'initialize'
          ? {
              protocolVersion: '2025-06-18',
              capabilities: { tools: {} },
              serverInfo: { name: 'test', version: '1' },
            }
          : { content: [{ type: 'text', text: 'accepted' }] }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const spec = {
      name: 'localhttp',
      transport: 'http',
      url: 'http://127.0.0.1:' + server.address().port + '/mcp',
      bearer: 'MCP_BEARER_TOKEN',
    }
    const protect = { consent: true, variable: spec.bearer, passphrase, secret: token }
    const saved = sendSidecar(f, { op: 'saveMcp', spec, protect })
    assert.ok(saved.ok, saved.error)
    const old = saved.data.agents[0].freehand.routes.find((x) => x.name === spec.name)
    f.run('mcp', 'enable', spec.name)
    const bin = f.dir('bin')
    fs.writeFileSync(
      path.join(bin, 'claude'),
      `#!/usr/bin/env node
 if(process.env.MCP_BEARER_TOKEN)process.exit(10)
 const result=require('node:child_process').spawnSync(${JSON.stringify(program)},['_gateway','--root',process.cwd(),'--agent',process.env.FLEDGENT_SESSION_AGENT,'--client','claude'],{input:['mcp','call','localhttp','ping','{}',''].join('\\0'),encoding:'utf8'})
 process.exit(result.status===0&&result.stdout.includes('accepted')?0:11)
 `,
      { mode: 0o700 },
    )
    const env = {
      ...f.env,
      PATH: bin + path.delimiter + f.env.PATH,
      NO_PROXY: '127.0.0.1',
      no_proxy: '127.0.0.1',
    }
    delete env.MCP_BEARER_TOKEN
    const child = spawn(program, ['run', '--client', 'claude', '--task', 'check', '--unlock-stdin'], {
      cwd: f.root,
      env,
      stdio: ['pipe', 'ignore', 'inherit'],
      timeout: 20000,
    })
    const exit = once(child, 'exit')
    child.stdin.end(passphrase + '\n')
    assert.equal((await exit)[0], 0)
    assert.deepEqual(list, ['Bearer ' + token, 'Bearer ' + token])
    const removed = sendSidecar(f, { op: 'forgetMcpKey', localId: old.localId })
    assert.ok(removed.ok, removed.error)
    const row = removed.data.agents[0].freehand.routes.find((x) => x.name === spec.name)
    assert.equal(row.enabled, false)
    assert.equal(row.locked, false)
    assert.notEqual(row.key, old.key)
    assert.equal(sendSidecar(f, { op: 'forgetMcpKey', localId: old.localId }).ok, false)
  },
)

async function appSession(f, t) {
  const child = spawn(program, ['--session'], {
    env: f.env,
    cwd: f.root,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  t.after(() => {
    if (child.exitCode === null) child.kill()
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  async function rpc(message) {
    child.stdin.write(JSON.stringify(message) + '\n')
    const line = (await lines.next()).value
    assert.ok(line, 'Missing reply')
    assert.doesNotMatch(line, /token-[XY]-sample|vault-pass-old|vault-pass-new/)
    return JSON.parse(line)
  }
  const list = () => rpc({ op: 'list' })
  const send = async (message, index = 0) => {
    const a = (await list()).data.agents[index]
    return rpc({ id: a.id, version: a.version, ...message })
  }
  const close = async () => {
    const done = once(child, 'exit')
    child.stdin.end()
    await done
  }
  return { send, list, close }
}
const firstPass = 'vault-pass-old',
  secondPass = 'vault-pass-new'
function protectedServer(f, name, passphrase) {
  const variable = 'PRIVATE_KEY'
  return {
    op: 'saveMcp',
    spec: { transport: 'stdio', name, command: process.execPath, args: [f.file], env: [variable] },
    protect: {
      consent: true,
      variable,
      secret: name === 'alpha' ? 'token-X-sample' : 'token-Y-sample',
      passphrase,
    },
  }
}
test('single vault covers every opted-in server and agent, explicit lock and restart require the same passcode', async (t) => {
  const f = fixture(t)
  f.run('init', f.dir('other-root'), '--name', 'other', '--client', 'claude')
  let app = await appSession(f, t)
  const a = protectedServer(f, 'alpha', firstPass)
  const b = protectedServer(f, 'beta')
  assert.equal((await app.send(b)).ok, false)
  const created = await app.send(a)
  assert.deepEqual(created.data.vault, { count: 1, unlocked: true })
  assert.equal((await app.send({ ...b, protect: { ...b.protect, consent: false } }, 1)).ok, false)
  assert.deepEqual((await app.send(b, 1)).data.vault, { count: 2, unlocked: true })
  const routes = (await app.list()).data.agents[0].freehand.routes
  assert.ok(routes.filter((x) => x.locked).every((x) => !x.enabled))
  const filename = path.join(f.env.FLEDGENT_HOME, 'local-mcps.db')
  for (const v of [firstPass, a.protect.secret, b.protect.secret])
    assert.equal(fs.readFileSync(filename).includes(v), false)
  assert.equal((await app.send({ op: 'lockVault' })).data.vault.unlocked, false)
  assert.equal((await app.send(protectedServer(f, 'gamma'))).ok, false)
  assert.equal((await app.send({ op: 'unlockVault', passphrase: secondPass })).ok, false)
  assert.equal(
    (await app.send({ op: 'unlockVault', passphrase: firstPass }, 1)).data.vault.unlocked,
    true,
  )
  assert.equal(
    (await app.send({ op: 'changePasscode', current: secondPass, next: firstPass })).ok,
    false,
  )
  const changed = await app.send({ op: 'changePasscode', current: firstPass, next: secondPass })
  assert.deepEqual(changed.data.vault, { count: 2, unlocked: true })
  assert.deepEqual(
    changed.data.agents[0].freehand.routes.filter((x) => x.locked),
    routes.filter((x) => x.locked),
  )
  await app.close()
  app = await appSession(f, t)
  assert.deepEqual((await app.list()).data.vault, { count: 2, unlocked: false })
  assert.equal((await app.send({ op: 'unlockVault', passphrase: firstPass })).ok, false)
  assert.equal((await app.send({ op: 'unlockVault', passphrase: secondPass })).ok, true)
  assert.equal((await app.send(protectedServer(f, 'gamma'))).data.vault.count, 3)
  assert.equal(fs.readFileSync(filename).includes(secondPass), false)
  await app.close()
})
test('the app lists the tools of a server in use on request, without calling one', async (t) => {
  const f = fixture(t)
  const app = await appSession(f, t)
  const log = f.file + '.log'
  const find = (reply, name) => reply.data.agents[0].freehand.routes.find((x) => x.name === name)
  const { key } = find(await app.list(), 'tools_local')
  // Codex starts it by itself, as long as this project does not go without it.
  await app.send({ op: 'serverUse', key, used: false })
  assert.equal((await app.send({ op: 'routeTools', key })).message.code, 'mcpNotEnabled')
  await app.send({ op: 'serverUse', key, used: true })
  assert.equal(find(await app.send({ op: 'route', key, enabled: true }), 'tools_local').tools, undefined)
  assert.ok(!fs.existsSync(log))

  const reply = await app.send({ op: 'routeTools', key })
  const tools = [
    {
      name: 'ping',
      description: 'echo input',
      args: [{ name: 'msg', type: 'string', required: false }],
    },
  ]
  assert.deepEqual(find(reply, 'tools_local').tools, tools)
  assert.deepEqual(find(await app.list(), 'tools_local').tools, tools)
  assert.doesNotMatch(JSON.stringify(reply), /private-string|echo\.cjs/)
  assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /tools\/call/)

  // Another command under the same name is another server, so its old list is not shown.
  fs.writeFileSync(f.config, f.toml.replace('disabled_tools=["blocked"]', ''))
  const changed = find(await app.list(), 'tools_local')
  assert.equal(changed.enabled, false)
  assert.equal(changed.tools, undefined)

  const saved = find(await app.send(protectedServer(f, 'alpha', firstPass)), 'alpha')
  await app.send({ op: 'route', key: saved.key, enabled: true })
  await app.send({ op: 'lockVault' })
  assert.equal((await app.send({ op: 'routeTools', key: saved.key })).message.code, 'vaultLocked')
  await app.send({ op: 'unlockVault', passphrase: firstPass })
  assert.equal(find(await app.send({ op: 'routeTools', key: saved.key }), 'alpha').tools.length, 2)
  await app.close()
})
test(
  'app launch shares the unlocked vault over a single-use handoff, manual lock revokes the active client',
  { skip: process.platform !== 'linux', timeout: 30000 },
  async (t) => {
    const f = fixture(t),
      bin = f.dir('bin')
    f.env.PATH = bin + path.delimiter + f.env.PATH
    const done = path.join(bin, 'result'),
      go = path.join(bin, 'next')
    fs.writeFileSync(
      f.file,
      fs.readFileSync(f.file, 'utf8').replace(
        'params.arguments.msg',
        'process.env.PRIVATE_KEY,({"token-X-sample":"alpha","token-Y-sample":"beta"})[process.env.PRIVATE_KEY]',
      ),
    )
    fs.writeFileSync(path.join(bin, 'x-terminal-emulator'), '#!/bin/sh\nshift\nexec "$@"\n', {
      mode: 0o755,
    })
    fs.writeFileSync(
      path.join(bin, 'claude'),
      `#!/usr/bin/env node
const fs=require('node:fs'),cp=require('node:child_process')
const result=${JSON.stringify(done)},next=${JSON.stringify(go)}
function call(server){
 const cmd=cp.spawnSync(${JSON.stringify(program)},['_gateway','--root',process.cwd(),'--agent',process.env.FLEDGENT_SESSION_AGENT,'--client','claude'],{input:['mcp','call',server,'ping','{}',''].join('\\0'),encoding:'utf8',timeout:5000})
 return [cmd.status,cmd.stdout.trim()]
}
fs.writeFileSync(result,JSON.stringify([call('alpha'),call('beta'),!!process.env.PRIVATE_KEY,process.argv.includes('--app-session')]))
const h=setInterval(()=>{if(fs.existsSync(next)){clearInterval(h);fs.writeFileSync(result+'2',JSON.stringify(call('alpha')));process.exit()}},40)
setTimeout(()=>process.exit(),16000)
`,
      { mode: 0o755 },
    )
    f.run('install', 'claude')
    const app = await appSession(f, t)
    await app.send(protectedServer(f, 'alpha', firstPass))
    await app.send(protectedServer(f, 'beta'))
    f.run('mcp', 'enable', 'alpha')
    f.run('mcp', 'enable', 'beta')
    await app.send({ op: 'changePasscode', current: firstPass, next: secondPass })
    const launch = await app.send({ op: 'launch', client: 'claude' })
    assert.ok(launch.ok, launch.error)
    async function read(p) {
      for (let i = 0; i < 180; i++) {
        if (fs.existsSync(p) && fs.statSync(p).size) return JSON.parse(fs.readFileSync(p, 'utf8'))
        await new Promise((r) => setTimeout(r, 50))
      }
      throw Error('Client failed to receive the vault session')
    }
    const results = await read(done)
    for (const [index, name] of ['alpha', 'beta'].entries()) {
      const [status, out] = results[index]
      assert.equal(status, 0, 'Could not call ' + name)
      assert.match(out, new RegExp(String.raw`^\[redacted\]\|` + name + String.raw`\|.*claude`))
    }
    assert.deepEqual(results.slice(2), [false, false])
    assert.ok((await app.send({ op: 'lockVault' })).ok)
    fs.writeFileSync(go, '')
    assert.notEqual((await read(done + '2'))[0], 0)
    assert.equal((await app.send({ op: 'launch', client: 'claude' })).ok, false)
    await app.close()
  },
)
