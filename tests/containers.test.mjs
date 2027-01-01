import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eachLine, program, remove } from './program.mjs'

const windows = process.platform === 'win32'
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const idOf = (n) => String(n).repeat(64).slice(0, 64)
const seconds = (ago) => Math.floor(Date.now() / 1000) - ago
const iso = (ago) => new Date(Date.now() - ago * 1000).toISOString()

/** An engine that answers like Docker, at a place of its own. It keeps what it was asked to change. */
async function engine(t, base, all) {
  const at = windows ? `\\\\.\\pipe\\fl-${randomUUID()}` : path.join(base, 'd.sock')
  const acts = []
  let used = 0
  const server = createServer((q, r) => {
    const say = (body, code = 200) => {
      r.writeHead(code, { 'content-type': 'application/json', 'api-version': '1.47' })
      // Without a length it comes in pieces, like a long list from the real one.
      const text = JSON.stringify(body)
      r.write(text.slice(0, 9))
      r.end(text.slice(9))
    }
    if (q.url === '/_ping') return r.writeHead(200, { 'api-version': '1.47' }).end('OK')
    const { pathname, searchParams } = new URL(q.url, 'http://docker')
    if (!pathname.startsWith('/v1.47/')) return say({ message: 'client version is too old' }, 400)
    if (pathname.endsWith('/containers/json')) return say(all.map(({ about: _, log: __, ...c }) => c))
    const [, , , id, what] = pathname.split('/')
    const c = all.find((x) => x.Id === id)
    if (!c) return say({ message: 'No such container: ' + id }, 404)
    if (q.method === 'POST') {
      acts.push([what, c.Names[0]])
      if (c.stuck) return say({ message: 'driver failed: port is already allocated' }, 500)
      c.State = what === 'stop' ? 'exited' : 'running'
      c.Status = what === 'stop' ? 'Exited (0) 1 second ago' : 'Up 1 second'
      return r.writeHead(204).end()
    }
    if (what === 'json') return say({ Config: { Env: ['DB_PASSWORD=hunter2hunter2'] }, ...c.about })
    if (what === 'stats') {
      // Each question takes a tenth of a second of processor time more.
      used += 1e8
      return say({
        cpu_stats: { cpu_usage: { total_usage: used } },
        memory_stats: { usage: 90e6, stats: { inactive_file: 30e6 } },
        pids_stats: { current: 4 },
      })
    }
    const since = Number(searchParams.get('since') ?? 0)
    r.writeHead(200)
    for (const [time, line] of c.log ?? []) {
      if (Date.parse(time) / 1000 < since) continue
      const text = Buffer.from(time + ' ' + line + '\n')
      const head = Buffer.alloc(8)
      head[0] = 1
      head.writeUInt32BE(text.length, 4)
      r.write(Buffer.concat([head, text]))
    }
    r.end()
  })
  await new Promise((done) => server.listen(at, done))
  t.after(() => server.close())
  const host = windows ? 'npipe:////./pipe/' + at.split('\\').at(-1) : 'unix://' + at
  return { host, acts }
}
function app(t, base, root, env) {
  const made = spawnSync(program, ['init', '--name', 'boxes', '--client', 'claude'], {
    cwd: root,
    env,
    encoding: 'utf8',
  })
  assert.equal(made.status, 0, made.stderr)
  const id = JSON.parse(made.stdout)
  const stdio = ['pipe', 'pipe', 'inherit']
  const child = spawn(program, ['--session'], { cwd: base, env, stdio, windowsHide: true })
  const open = new Map()
  let n = 0
  eachLine(child.stdout, (line) => {
    if (!line) return
    const { call, reply } = JSON.parse(line)
    open.get(call)(reply)
  })
  const ask = (message) =>
    new Promise((done) => {
      open.set(++n, done)
      child.stdin.write(JSON.stringify({ call: n, message: { id, ...message } }) + '\n')
    })
  const ended = new Promise((done) => child.on('exit', done))
  const close = async () => {
    child.stdin.end()
    await ended
  }
  return { ask, close }
}
function world(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fl-box-')))
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true })
    fs.writeFileSync(path.join(base, file), text)
  }
  put('repo/.git/HEAD', 'ref: refs/heads/main\n')
  put('repo/compose.yaml', 'services: {}\n')
  put('other/compose.yaml', 'services: {}\n')
  fs.mkdirSync(path.join(base, 'repo/data'))
  const env = { ...process.env, HOME: base, USERPROFILE: base, OPENCODE_CONFIG: '' }
  for (const [name, dir] of [
    ['FLEDGENT_HOME', 'state'],
    ['CLAUDE_CONFIG_DIR', 'claude'],
    ['CODEX_HOME', 'codex'],
    ['FREEHAND_HOME', 'fh'],
    ['XDG_CONFIG_HOME', 'cfg'],
    ['DOCKER_CONFIG', 'docker'],
  ])
    fs.mkdirSync((env[name] = path.join(base, dir)))
  env.OPENCODE_DB = path.join(base, 'opencode.db')
  delete env.DOCKER_HOST
  t.after(() => remove(base))
  const context = (name, host) =>
    put(
      `docker/contexts/meta/${name}/meta.json`,
      JSON.stringify({ Name: name, Metadata: {}, Endpoints: { docker: { Host: host } } }),
    )
  return { base, root: path.join(base, 'repo'), put, env, context }
}

test('The containers of a project, why they are in it, and how they are stopped', async (t) => {
  const w = world(t)
  const compose = (dir, service) => ({
    'com.docker.compose.project': dir,
    'com.docker.compose.service': service,
    'com.docker.compose.project.working_dir': path.join(w.base, dir),
    'com.docker.compose.project.config_files': path.join(w.base, dir, 'compose.yaml'),
  })
  const up = { State: 'running', Status: 'Up 2 minutes', Labels: {}, Mounts: [], Ports: [] }
  const began = { State: { StartedAt: iso(120), FinishedAt: '0001-01-01T00:00:00Z', ExitCode: 0 } }
  const one = (n, name, more) => ({
    ...{ Id: idOf(n), Names: ['/' + name], Image: 'nginx:alpine', Created: seconds(120) },
    ...{ ...up, about: began, ...more },
  })
  const log = [
    [iso(60), 'ready'],
    [iso(50), 'API_KEY=abcdefgh12345678'],
  ]
  const all = [
    one(1, 'repo-web-1', {
      Labels: compose('repo', 'web'),
      Ports: [{ IP: '0.0.0.0', PrivatePort: 80, PublicPort: 8088, Type: 'tcp' }],
      log,
    }),
    one(2, 'repo-job-1', {
      Labels: compose('repo', 'job'),
      ...{ State: 'exited', Status: 'Exited (3) 1 minute ago', stuck: true },
      about: { State: { StartedAt: iso(70), FinishedAt: iso(60), ExitCode: 3 } },
    }),
    one(3, 'files', {
      Mounts: [{ Type: 'bind', Source: path.join(w.root, 'data'), Destination: '/data' }],
      about: { ...began, HostConfig: { AutoRemove: true } },
    }),
    one(4, 'cache'),
    one(5, 'bold_hopper', { Image: 'redis:8', Command: 'docker-entrypoint.sh redis-server' }),
    // These belong to somebody else.
    one(6, 'other-web-1', { Labels: compose('other', 'web') }),
    one(7, 'stranger', { Image: 'mysql:9' }),
    // The same image at the same time, but the command of the session has no such name or argument.
    one(8, 'queue', { Image: 'redis:8' }),
    one(9, 'calm_curie', { Image: 'redis:8', Command: 'redis-server --port 7000' }),
  ]
  const key = randomUUID()
  const call = (ago, id, command) =>
    JSON.stringify({
      ...{ type: 'assistant', sessionId: key, cwd: w.root, timestamp: iso(ago) },
      message: {
        ...{
          id,
          role: 'assistant',
          model: 'claude-opus-5-6',
          usage: { input_tokens: 5, output_tokens: 1 },
        },
        content: [{ type: 'tool_use', id, name: 'Bash', input: { command, description: 'Start it' } }],
      },
    })
  const asked = JSON.stringify({
    ...{ type: 'user', sessionId: key, cwd: w.root, timestamp: iso(200), uuid: '1' },
    message: { role: 'user', content: 'Start a cache' },
  })
  const calls = [
    call(125, 't1', 'docker run -d --name cache nginx:alpine'),
    call(122, 't2', 'docker run -d redis:8 docker-entrypoint.sh'),
  ]
  w.put(`claude/projects/repo/${key}.jsonl`, [asked, ...calls, ''].join('\n'))

  const docker = await engine(t, w.base, all)
  w.context('small', docker.host)
  // The same one by another name, one that is off, and one on another computer.
  w.context('again', docker.host)
  w.context('off', windows ? 'npipe:////./pipe/fl-none' : 'unix:///none.sock')
  w.context('far', 'ssh://me@example.invalid')

  const { ask, close } = app(t, w.base, w.root, w.env)
  const told = async (message) => {
    const reply = await ask(message)
    assert.equal(reply.ok, true, JSON.stringify(reply))
    return reply.data
  }
  const first = await told({ op: 'liveContainers' })
  const names = (x) => x.containers.map((c) => c.name).sort()
  assert.deepEqual(names(first), ['files', 'repo-job-1', 'repo-web-1'])
  assert.deepEqual([first.problem, first.file], [null, 'compose.yaml'])
  assert.ok(first.unsure > 0, 'some can only be known from the logs')

  await wait(800)
  const found = await told({ op: 'liveContainers', search: true })
  assert.deepEqual(names(found), ['bold_hopper', 'cache', 'files', 'repo-job-1', 'repo-web-1'])
  // What was found once is known from now on.
  const again = await told({ op: 'liveContainers' })
  assert.deepEqual([names(again), again.unsure], [names(found), null])
  assert.ok(!JSON.stringify([first, found, again]).includes('hunter2'), 'its variables stay there')

  const of = (name) => found.containers.find((c) => c.name === name)
  const web = of('repo-web-1')
  assert.deepEqual(web.why, { kind: 'compose', path: 'compose.yaml' })
  assert.deepEqual([web.stack, web.service, web.state, web.engine], ['repo', 'web', 'running', 'again'])
  assert.deepEqual(web.ports, [{ port: 8088, inside: 80, page: true }])
  assert.deepEqual([web.load.memory, web.load.threads], [60e6, 4])
  assert.ok(web.load.cpu > 0 && web.load.cpu <= 100)
  const job = of('repo-job-1')
  assert.deepEqual([job.failed, job.code, job.load], [true, 3, null])
  assert.deepEqual([of('files').why, of('files').temporary], [{ kind: 'mount', path: 'data' }, true])
  for (const name of ['cache', 'bold_hopper']) {
    const { kind, client, key: by, title } = of(name).why
    assert.deepEqual([kind, client, by, title], ['session', 'claude', key, 'Start a cache'])
  }

  const read = (from) => told({ op: 'liveContainerLog', container: web.id, from })
  const said = await read(0)
  assert.match(said.text, /^ready\nAPI_KEY=/)
  assert.ok(!said.text.includes('abcdefgh12345678'), 'a key in a log is hidden')
  assert.deepEqual(await read(said.to), { from: said.to, to: said.to, text: '' })

  // Only what belongs to the project can be stopped, whoever asks.
  const act = (container, how) => ask({ op: 'liveContainer', container, how })
  for (const n of [6, 7, 8, 9, 'a']) {
    const reply = await act(idOf(n), 'stop')
    assert.equal(reply.ok, false)
    assert.match(JSON.stringify(reply), /containerGone/)
  }
  assert.equal((await act('../images/x', 'stop')).ok, false)
  assert.deepEqual(docker.acts, [])
  for (const [name, how] of [
    ['cache', 'stop'],
    ['cache', 'start'],
  ]) {
    assert.equal((await act(of(name).id, how)).ok, true)
    const now = await told({ op: 'liveContainers' })
    const { state } = now.containers.find((c) => c.name === name)
    assert.equal(state, how === 'stop' ? 'exited' : 'running')
  }
  assert.deepEqual(docker.acts, [
    ['stop', '/cache'],
    ['start', '/cache'],
  ])
  assert.match(JSON.stringify(await act(job.id, 'start')), /port is already allocated/)
  await close()
})

test('Without an engine the page says what it cannot know', async (t) => {
  const w = world(t)
  w.context('off', windows ? 'npipe:////./pipe/fl-none' : 'unix:///none.sock')
  const { ask, close } = app(t, w.base, w.root, w.env)
  const began = Date.now()
  const { ok, data } = await ask({ op: 'liveContainers' })
  assert.equal(ok, true)
  assert.deepEqual([data.containers, data.file], [[], 'compose.yaml'])
  // The computer that runs this test can have an engine of its own.
  assert.ok([null, 'off', 'denied'].includes(data.problem))
  assert.ok(Date.now() - began < 7000)
  await close()
})
