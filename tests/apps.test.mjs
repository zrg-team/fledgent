// Apps: a ready-made way of working is set up in a new or an old project, and taken out again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { oldProfiles } from './profiles.mjs'
import { clients, program, remove } from './program.mjs'

const skill = (name, more = '') =>
  `---\nname: ${name}\ndescription: Checks each screen for contrast and spacing. Use when you change a component.\nlicense: MIT\n---\n# Steps\n\n` +
  '1. Open the page and compare it with the design.\n'.repeat(6) +
  more
const landing = [
  'anthropics/skills/frontend-design',
  'vercel-labs/agent-skills/web-design-guidelines',
  'coreyhaines31/marketingskills/copywriting',
]
const page = (id, more) => ({
  files: [{ path: 'SKILL.md', contents: skill(id.split('/').at(-1), more) }],
})

/** The app with an empty home folder. `site` answers for the registries. */
async function setup(t, site = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-apps-')))
  const server = createServer((req, res) => {
    const answer = site[req.url.split('?')[0]]
    res.writeHead(answer === undefined ? 404 : 200)
    res.end(JSON.stringify(answer))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const dir = (name) => {
    fs.mkdirSync(path.join(base, name), { recursive: true })
    return path.join(base, name)
  }
  const env = {
    ...process.env,
    HOME: dir('home'),
    USERPROFILE: dir('home'),
    FLEDGENT_HOME: dir('db'),
    FLEDGENT_SKILLS_URL: `http://127.0.0.1:${server.address().port}`,
    CLAUDE_CONFIG_DIR: dir('home/.claude'),
    CODEX_HOME: dir('home/.codex'),
    XDG_CONFIG_HOME: dir('home/.config'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
    NO_PROXY: '127.0.0.1',
    HTTP_PROXY: '',
    http_proxy: '',
    NODE_NO_WARNINGS: '1',
  }
  const app = spawn(program, ['--session'], { env })
  const waiting = new Map()
  createInterface({ input: app.stdout }).on('line', (line) => {
    const { call, reply } = JSON.parse(line)
    waiting.get(call)(reply)
  })
  t.after(async () => {
    app.stdin.end()
    await new Promise((resolve) => (app.exitCode === null ? app.on('exit', resolve) : resolve()))
    server.close()
    remove(base)
  })
  let calls = 0
  const rpc = (message) =>
    new Promise((resolve) => {
      const call = calls++
      waiting.set(call, resolve)
      app.stdin.write(JSON.stringify({ call, message }) + '\n')
    })
  const code = (reply) => reply.message?.code ?? reply.error
  let agent
  const create = async (name, more = {}) => {
    const root = path.join(base, name)
    const reply = await rpc({ op: 'create', name, root, client: 'claude', ...more })
    if (!reply.ok) return { failed: code(reply) }
    return (agent = reply.data.agents.find((a) => a.name === name))
  }
  const send = async (op, more = {}) => {
    const reply = await rpc({ op, id: agent.id, version: agent.version, ...more })
    if (!reply.ok) return { failed: code(reply) }
    return (agent = reply.data.agents.find((a) => a.id === agent.id))
  }
  const at = (...names) => path.join(base, ...names)
  const read = (...names) => fs.readFileSync(at(...names), 'utf8')
  /** The program for the terminal, with the same data. */
  const cli = (...args) =>
    new Promise((resolve) => {
      const child = spawn(program, args, { env, cwd: base })
      let out = '',
        err = ''
      child.stdout.on('data', (data) => (out += data))
      child.stderr.on('data', (data) => (err += data))
      child.on('exit', (status) => resolve({ status, err, data: status ? undefined : JSON.parse(out) }))
    })
  /** It was there before the files of a project had a place, so its clients have a profile. */
  const before = async (...clients) => {
    oldProfiles(env.FLEDGENT_HOME, agent, ...clients)
    const { data } = await rpc({ op: 'list' })
    return (agent = data.agents.find((a) => a.id === agent.id))
  }
  return { base, rpc, create, before, send, at, read, dir, cli }
}
const on = (agent) =>
  agent.freehand.routes
    .filter((r) => r.enabled)
    .map((r) => r.name)
    .sort()
const names = (list) => list.map((x) => x.name).sort()
const profile = '.claude/agents/'

test('a new project gets its folder, a Git repository and everything the app brings', async (t) => {
  const { create, before, send, at, read } = await setup(t)
  const made = await create('taxi', { make: { git: true } })
  await before('claude')
  assert.ok(fs.statSync(at('taxi', '.git')).isDirectory())
  assert.equal(made.policy.apps, undefined)
  const a = await send('useApp', { app: 'sprite-stack', client: 'claude' })
  const [use] = a.policy.apps
  assert.deepEqual([use.id, use.missed], ['sprite-stack', []])
  assert.deepEqual(names(use.skills), ['sprite-stack'])
  // The skill comes out of the program itself. The stand-in for the network has nothing.
  assert.ok(fs.existsSync(at('taxi', '.claude/skills/sprite-stack/scripts/stack.mjs')))
  assert.deepEqual(on(a), names(use.tools))
  assert.equal(on(a).length, 2)
  const text = read('taxi', profile + 'taxi.md')
  assert.match(text, /\[App: sprite-stack\]\nRole: pixel artist/)
  assert.match(text, /freehand look FILE/)
  assert.ok(a.events.some((e) => e.kind === 'useApp' && e.detail === 'sprite-stack'))
})

test('a project can add a game translation checker and remove it without touching a setup', async (t) => {
  const { create, before, send, at, read } = await setup(t)
  await create('studio', { make: { git: false } })
  await before('claude')
  const client = 'claude'
  const a = await send('useApp', { app: 'game-localization', client })
  const [check] = a.policy.apps
  assert.deepEqual(check.missed, [])
  assert.deepEqual(names(check.skills), ['game-localization'])
  const checker = at('studio', '.claude/skills/game-localization/scripts/check.py')
  assert.ok(fs.existsSync(checker))
  const b = await send('useApp', { app: 'animated-series', client })
  const [series] = b.policy.apps
  assert.deepEqual(series.missed, [])
  assert.equal(b.policy.apps.length, 2)
  assert.deepEqual(names(series.skills), ['short-video', 'sound-kit'])
  assert.equal(names(series.tools).filter((tool) => tool === 'repo-color').length, 1)
  assert.match(read('studio', profile + 'studio.md'), /\[App: animated-series\]/)
  const left = await send('dropApp', { app: 'game-localization', skills: true, tools: true })
  assert.deepEqual(left.policy.apps.map((app) => app.id), ['animated-series'])
  assert.equal(fs.existsSync(checker), false)
  assert.ok(on(left).includes('repo-images'))
  assert.ok(fs.existsSync(at('studio', '.claude/skills/short-video/SKILL.md')))
})

test('a folder that holds something is refused, and a failed start leaves nothing behind', async (t) => {
  const { create, dir, at, rpc } = await setup(t)
  fs.writeFileSync(path.join(dir('full'), 'notes.txt'), 'mine')
  assert.equal((await create('full', { make: { git: false } })).failed, 'folderNotEmpty')
  assert.deepEqual(fs.readdirSync(at('full')), ['notes.txt'])
  await create('deep/one', { name: 'one', make: { git: false } })
  assert.equal(fs.existsSync(at('deep/one/.git')), false)
  // Git stops at this file, and then the folders that were made for the project go away again.
  fs.writeFileSync(path.join(dir('home'), '.gitconfig'), 'broken [')
  assert.equal((await create('new/two', { name: 'two', make: { git: true } })).failed, 'gitFailed')
  assert.equal(fs.existsSync(at('new')), false)
  assert.equal((await create('deep/two', { name: 'two', make: { git: true } })).failed, 'gitFailed')
  assert.deepEqual(fs.readdirSync(at('deep')), ['one'])
  const inside = await rpc({
    op: 'create',
    name: 'one',
    root: 'relative',
    client: 'claude',
    make: { git: false },
  })
  assert.equal(inside.message.code, 'absolutePathRequired')
})

test('parts that fail do not stop the others, and a second try adds only them', async (t) => {
  const site = {
    ['/skills/download/' + landing[0]]: page(landing[0]),
    ['/skills/download/' + landing[2]]: page(landing[2]),
  }
  const { create, send, dir, at } = await setup(t, site)
  dir('shop')
  await create('shop')
  let a = await send('useApp', { app: 'landing-page', client: 'claude' })
  let [use] = a.policy.apps
  assert.deepEqual(names(use.skills), ['copywriting', 'frontend-design'])
  assert.deepEqual(
    use.missed.filter((m) => m.kind === 'skill').map((m) => [m.id, m.why.code]),
    [[landing[1], 'marketMissing']],
  )
  const { rev } = a
  site['/skills/download/' + landing[1]] = page(landing[1])
  a = await send('useApp', { app: 'landing-page', client: 'claude' })
  ;[use] = a.policy.apps
  assert.equal(use.missed.filter((m) => m.kind === 'skill').length, 0)
  assert.equal(use.skills.length, 3)
  assert.ok(use.skills.every((s) => s.own))
  assert.equal(a.policy.apps.length, 1)
  assert.equal(a.rev, rev, 'the instructions are the same, so there is no new version')
  assert.ok(fs.existsSync(at('shop', '.claude/skills/web-design-guidelines/SKILL.md')))
})

test('only what the user wants is added, own text is kept, and going back removes it', async (t) => {
  const { create, before, send, dir, read } = await setup(t)
  dir('shop')
  await create('shop')
  await before('claude')
  const brief = 'Role: my own way of working.'
  let a = await send('useApp', {
    app: 'sprite-stack',
    client: 'claude',
    brief,
    skills: [],
    tools: ['repo-color'],
  })
  assert.deepEqual([a.policy.apps[0].skills, on(a)], [[], ['repo-color']])
  assert.match(read('shop', profile + 'shop.md'), /my own way of working/)
  assert.doesNotMatch(read('shop', profile + 'shop.md'), /pixel artist/)
  a = await send('useApp', { app: 'sprite-stack', client: 'claude', tools: ['repo-color'], skills: [] })
  assert.equal(a.policy.apps[0].brief, brief, 'setting it up again does not replace the text')
  a = await send('rollback')
  assert.ok(a.policy, JSON.stringify(a))
  assert.equal(a.policy.apps?.length ?? 0, 0)
  assert.doesNotMatch(read('shop', profile + 'shop.md'), /my own way of working/)
})

test('removing an app takes away what it brought and nothing else', async (t) => {
  const { create, send, at, dir } = await setup(t)
  dir('shop')
  await create('shop')
  let a = await send('useApp', { app: 'sprite-stack', client: 'claude' })
  // Both apps use the tool for colours, and it stays until the last one is gone.
  a = await send('useApp', { app: 'logo', client: 'claude' })
  assert.deepEqual(
    a.policy.apps.map((u) => u.id),
    ['logo', 'sprite-stack'],
  )
  a = await send('dropApp', { app: 'logo', skills: true, tools: true })
  assert.deepEqual(on(a), ['repo-color', 'repo-images'])
  assert.equal(fs.existsSync(at('shop', '.claude/skills/logo-kit')), false)
  assert.ok(fs.existsSync(at('shop', '.claude/skills/sprite-stack/SKILL.md')))
  a = await send('dropApp', { app: 'sprite-stack', skills: false, tools: false })
  assert.deepEqual([a.policy.apps, on(a)], [[], ['repo-color', 'repo-images']])
  assert.ok(fs.existsSync(at('shop', '.claude/skills/sprite-stack/SKILL.md')))
  assert.equal((await send('dropApp', { app: 'logo', skills: true, tools: true })).failed, 'appNotUsed')
})

test('a project has at most three apps, and an unknown one is refused', async (t) => {
  const { create, send, dir } = await setup(t)
  dir('shop')
  await create('shop')
  const only = { client: 'claude', skills: [], tools: [] }
  for (const app of ['logo', 'slides', 'short-video']) await send('useApp', { app, ...only })
  assert.equal((await send('useApp', { app: 'diagram', ...only })).failed, 'appsFull')
  assert.equal((await send('useApp', { app: 'slides', ...only })).policy.apps.length, 3)
  assert.equal((await send('useApp', { app: 'cooking', ...only })).failed, 'appMissing')
})

test('the page learns which programs this computer has', async (t) => {
  const { rpc } = await setup(t)
  const { data } = await rpc({ op: 'machine' })
  assert.match(data.programs.node.version, /^\d+\.\d+/)
  assert.deepEqual(Object.keys(data.clients).sort(), [...clients].sort())
})

test('a new project is offered the places where projects are, then the usual folders', async (t) => {
  const { rpc, create, at, dir } = await setup(t)
  const places = async () => (await rpc({ op: 'machine' })).data.places
  // Nothing is known yet. This folder is offered although it has to be made.
  assert.deepEqual((await places())[0], { path: at('home', 'Projects'), projects: 0 })
  assert.equal(fs.existsSync(at('home', 'Projects')), false)
  dir('home/Code')
  for (const name of ['work/one', 'work/two', 'home/Code/three'])
    await create(name, { name: path.basename(name), make: { git: false } })
  const found = await places()
  assert.deepEqual(found.slice(0, 3), [
    { path: at('home', 'Code'), projects: 1 },
    { path: at('work'), projects: 2 },
    { path: at('home', 'Projects'), projects: 0 },
  ])
  assert.ok(found.length <= 6)
  assert.equal(new Set(found.map((x) => x.path)).size, found.length)
  assert.ok(found.every((x) => x.path === at('home', 'Projects') || fs.existsSync(x.path)))
})

test('the terminal can do everything that the page does', async (t) => {
  const { cli, at } = await setup(t)
  const list = (await cli('apps')).data
  assert.ok(list.length > 10 && list.every((x) => x.name && x.about && !x.projects.length))
  const { data: shown } = await cli('apps', 'show', 'logo')
  assert.deepEqual([shown.skills, shown.requests.length], [['fledgent/logo-kit'], 3])
  const made = (await cli('apps', 'new', 'logo', 'brand', '--no-git', '--client', 'claude')).data
  assert.deepEqual([made.app, made.skills, made.missed], ['logo', ['logo-kit'], []])
  assert.equal(fs.existsSync(at('brand/.git')), false)
  assert.deepEqual((await cli('apps')).data.find((x) => x.id === 'logo').projects, [made.project])
  const used = (await cli('--root', 'brand', 'apps', 'use', 'slides')).data
  assert.deepEqual(used.skills, ['slide-deck'])
  const left = (await cli('--root', 'brand', 'apps', 'remove', 'logo')).data
  assert.deepEqual(left.apps, ['slides'])
  assert.equal(fs.existsSync(at('brand/.claude/skills/logo-kit')), false)
  assert.notEqual((await cli('apps', 'use', 'cooking')).status, 0)
})
