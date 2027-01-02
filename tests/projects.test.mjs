// A project leaves the app, and what belongs to the user stays.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { home, until } from './home.mjs'
import { oldProfiles } from './profiles.mjs'
import { clients } from './program.mjs'

const id = (n) => `cccccccc-0000-4000-8000-00000000000${n}`
/** A stand-in for Claude Code that says which session it is, and stays open until it is closed. */
const claude = String.raw`
const fs = require('fs'), path = require('path')
const args = process.argv.slice(2)
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : '')
const key = value('--resume') || value('--session-id')
const mine = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions', process.pid + '.json')
fs.mkdirSync(path.dirname(mine), { recursive: true })
fs.writeFileSync(mine, JSON.stringify({ pid: process.pid, sessionId: key, cwd: process.cwd(), startedAt: Date.now(), status: 'idle', entrypoint: 'cli' }))
const end = () => { fs.rmSync(mine, { force: true }); process.exit(0) }
process.on('SIGINT', end)
process.on('SIGTERM', end)
setInterval(() => {}, 1000)
`
const agentOf = async (w, key) => {
  const { agents } = await w.ask({ op: 'list' })
  return agents.find((a) => a.id === key)
}

test('automatic profile updates catch up only unchanged files of an opted-in project', async (t) => {
  const w = await home(t)
  const id = w.init('shop'),
    other = w.init('blog')
  w.start()
  const project = () => agentOf(w, id)
  const send = async (op, more) => {
    const { version } = await project()
    const { agents } = await w.ask({ op, id, version, ...more })
    return agents.find((a) => a.id === id)
  }
  const toggle = (enabled) => send('autoProfiles', { enabled })
  const states = (a) => clients.map((c) => a.profiles[c].state)
  const ready = clients.map(() => 'ready')
  oldProfiles(w.env.FLEDGENT_HOME, await project(), ...clients)
  for (const client of clients) await send('install', { client })
  const before = await project()
  assert.equal(before.settings.autoProfiles, undefined)
  const files = clients.map((c) => path.join(w.base, 'shop', before.profiles[c].path))
  // Simulate a template change. The saved hashes and the files still agree with each other.
  function outdated(text) {
    const db = new DatabaseSync(path.join(w.env.FLEDGENT_HOME, 'agents.db'))
    try {
      db.prepare(
        "UPDATE agents SET body=json_set(body, '$.policy.instructions', ?, '$.version', json_extract(body, '$.version')+1) WHERE id=?",
      ).run(text, id)
    } finally {
      db.close()
    }
  }
  outdated('Use tabs.')
  w.start()
  assert.deepEqual(states(await project()), clients.map(() => 'stale'))
  const on = await toggle(true)
  assert.equal(on.settings.autoProfiles, true)
  assert.equal((await agentOf(w, other)).settings.autoProfiles, undefined)
  assert.deepEqual(states(on), ready)
  assert.equal(on.rev, before.rev)
  for (const file of files) assert.match(fs.readFileSync(file, 'utf8'), /Use tabs\./)
  w.start()
  assert.equal((await project()).version, on.version, 'no change when already current')

  outdated('Use spaces.')
  fs.writeFileSync(files[0], 'Keep this edit.')
  fs.unlinkSync(files[1])
  w.start()
  const next = await project()
  assert.deepEqual(states(next), ['modified', 'absent', ...ready.slice(2)])
  assert.equal(fs.readFileSync(files[0], 'utf8'), 'Keep this edit.')
  assert.equal(fs.existsSync(files[1]), false)
  assert.match(fs.readFileSync(files[2], 'utf8'), /Use spaces\./)
  assert.equal(next.events[0].kind, 'profileUpdated')

  outdated('Use two spaces.')
  const scan = { source: 'all', auto: true }
  assert.deepEqual(states(await send('scan', scan)), states(next))
  assert.match(fs.readFileSync(files[2], 'utf8'), /Use two spaces\./)
  await toggle(false)
  outdated('Use four spaces.')
  w.start()
  const off = await project()
  assert.equal(off.settings.autoProfiles, false)
  assert.equal(off.profiles[clients[2]].state, 'stale')
  assert.equal((await send('install', { client: clients[2] })).profiles[clients[2]].state, 'ready')
})

test('an icon belongs to one agent and can be reset without changing its policy', async (t) => {
  const w = await home(t)
  const shop = w.init('shop')
  w.start()
  const icon = { shape: 'fox', color: '#93b7FF', motion: 'float', speed: 'slow' }
  const { agents } = await w.ask({
    op: 'create',
    name: 'blog',
    root: w.dir('blog'),
    client: 'codex',
    icon,
  })
  const blog = agents.find((a) => a.name === 'blog')
  assert.deepEqual(blog.icon, icon)
  const before = await agentOf(w, shop)
  assert.equal(before.icon, undefined)

  const change = { op: 'setIcon', id: shop, version: before.version }
  for (const bad of [
    { color: 'red' },
    { color: '#12345678' },
    { shape: 'unknown' },
    { motion: 'unknown' },
    { speed: 'unknown' },
    { accent: 'black' },
    { eyes: '#ABC' },
    { face: 'unknown' },
    { hat: 'unknown' },
    { effect: 'unknown' },
    { hover: 'unknown' },
    { working: 'unknown' },
    { waiting: 'unknown' },
    { intensity: 24 },
    { intensity: 176 },
    { intensity: 120.5 },
    { blink: 'false' },
    { adaptive: 'false' },
    { pixels: '0'.repeat(256) },
    { pixels: '1'.repeat(255) },
    { pixels: '1'.repeat(257) },
    { pixels: '1'.repeat(255) + '5' },
    { pixels: '<svg/>' },
    { extra: true },
  ]) {
    const reply = await w.reply({ ...change, icon: { ...icon, ...bad } })
    assert.equal(reply.message?.code, 'invalidInput', JSON.stringify(bad))
  }
  const chosen = {
    shape: 'panda',
    color: '#007aff',
    motion: 'drift',
    speed: 'fast',
    accent: '#fff099',
    eyes: '#100a2d',
    face: 'wink',
    hat: 'headphones',
    effect: 'sparkles',
    hover: 'dance',
    working: 'jump',
    waiting: 'shake',
    intensity: 175,
    blink: false,
    adaptive: false,
    pixels: '01234000'.repeat(32),
  }
  await w.ask({ ...change, icon: chosen })
  const saved = await agentOf(w, shop)
  assert.deepEqual(saved.icon, chosen)
  assert.equal(saved.rev, before.rev)
  assert.equal(saved.canUndo, before.canUndo)
  const stale = await w.reply({ ...change, icon: null })
  assert.equal(stale.message?.code, 'versionChanged')
  await w.ask({ ...change, version: saved.version, icon: null })
  assert.equal((await agentOf(w, shop)).icon, undefined)
  assert.deepEqual((await agentOf(w, blog.id)).icon, icon)
})

test('deleting a project keeps its folder and its conversations', { timeout: 120000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop'),
    blog = w.init('blog'),
    root = path.join(w.base, 'shop')
  w.put('shop/index.html', '<h1>Shop</h1>')
  w.put('shop/.claude/settings.json', '{}')
  const log = w.talk(id(1), root, ['the prices'], 3)
  w.start()
  oldProfiles(w.env.FLEDGENT_HOME, await agentOf(w, shop), 'claude', 'codex')
  oldProfiles(w.env.FLEDGENT_HOME, await agentOf(w, blog), 'claude')
  for (const client of ['claude', 'codex']) {
    const { version } = await agentOf(w, shop)
    await w.ask({ op: 'install', id: shop, version, client })
  }
  // The user has changed one of the two profiles.
  const { profiles } = await agentOf(w, shop)
  const written = path.join(root, profiles.claude.path),
    edited = path.join(root, profiles.codex.path)
  assert.ok(fs.existsSync(written))
  fs.appendFileSync(edited, 'My own line\n')
  const other = await agentOf(w, blog)
  await w.ask({ op: 'install', id: blog, version: other.version, client: 'claude' })
  // One session runs in each project.
  const move = (key) => w.ask({ op: 'terminalMove', client: 'claude', key })
  w.talk(id(2), path.join(w.base, 'blog'), ['the header'], 1)
  await move(id(1))
  const stays = await move(id(2))

  const { version } = await agentOf(w, shop)
  const old = await w.reply({ op: 'removeAgent', id: shop, version: version - 1 })
  assert.equal(old.message?.code, 'versionChanged')
  const { agents } = await w.ask({ op: 'removeAgent', id: shop, version })
  assert.deepEqual(
    agents.map((a) => a.id),
    [blog],
  )
  assert.equal(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), '<h1>Shop</h1>')
  assert.ok(fs.existsSync(path.join(root, '.claude/settings.json')))
  assert.ok(!fs.existsSync(written), 'its profile would name an agent that is gone')
  assert.ok(!fs.existsSync(path.dirname(written)), 'the empty folder goes with it')
  assert.match(fs.readFileSync(edited, 'utf8'), /My own line/)
  assert.ok(fs.existsSync(log))
  assert.ok(fs.existsSync(path.join(w.base, 'blog', other.profiles.claude.path)))
  const list = await w.ask({ op: 'terminalList' })
  assert.deepEqual(
    list.map((x) => x.id),
    [stays],
    'only its own session has ended',
  )

  // The same folder can come back, with its sessions, and nothing of before is in the way.
  const again = await w.ask({ op: 'create', name: 'shop', root, client: 'claude' })
  const next = again.agents.find((a) => a.root === root)
  assert.notEqual(next.id, shop)
  const ready = await w.ask({ op: 'install', id: next.id, version: next.version, client: 'claude' })
  assert.equal(ready.agents.find((a) => a.id === next.id).profiles.claude.state, 'ready')
  const query = { op: 'storageSessions', agent: next.id, own: true, sort: 'new', count: 30 }
  const found = await w.ask(query)
  assert.deepEqual(
    found.list.map((s) => s.key),
    [id(1)],
  )
})

test('a new session of another window belongs to its project at once', { timeout: 60000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop')
  // It has not been asked anything, so there is no log that names its folder.
  w.elsewhere('claude', w.dir('shop', 'src'), '--session-id', id(3))
  w.elsewhere('claude', w.dir('notes'), '--session-id', id(4))
  w.start()
  const found = await until(async () => {
    const list = await w.ask({ op: 'terminalElsewhere' })
    return list.length === 2 && list
  }, 'both sessions')
  const agent = (key) => found.find((s) => s.key === key).agent
  assert.deepEqual([agent(id(3)), agent(id(4))], [shop, undefined])
})

test(
  'a missing project folder is named, and the project works again with it',
  { timeout: 120000 },
  async (t) => {
    const w = await home(t, { claude })
    const shop = w.init('shop'),
      root = path.join(w.base, 'shop'),
      away = path.join(w.base, 'away')
    w.start()
    oldProfiles(w.env.FLEDGENT_HOME, await agentOf(w, shop), 'claude')
    const first = await agentOf(w, shop)
    await w.ask({ op: 'install', id: shop, version: first.version, client: 'claude' })
    const before = await agentOf(w, shop)
    assert.equal(before.folderGone, undefined)

    fs.renameSync(root, away)
    // This asks right after the last answer, which is still remembered for what is around the agent.
    const gone = await agentOf(w, shop)
    assert.equal(gone.folderGone, true)
    assert.equal(gone.available.claude, true, 'the client is still installed')
    assert.equal(gone.profiles.claude.state, 'absent', 'nobody has edited the profile')
    const ref = { id: shop, version: gone.version, client: 'claude' }
    for (const request of [
      { op: 'useApp', ...ref, app: 'sprite-stack' },
      { op: 'install', ...ref },
      { op: 'launch', ...ref },
      { op: 'terminalStart', agent: shop, client: 'claude', size: { cols: 80, rows: 24 } },
    ]) {
      const { ok, message } = await w.reply(request)
      assert.equal(ok, false, request.op)
      assert.equal(message?.code, 'projectFolderGone', request.op)
      assert.equal(message.params.path, root)
    }
    assert.ok(!fs.existsSync(root), 'no empty folder takes its place')

    fs.renameSync(away, root)
    const back = await agentOf(w, shop)
    assert.equal(back.folderGone, undefined)
    assert.equal(back.profiles.claude.state, 'ready')

    // Without its folder a project can still be taken out of the app.
    fs.renameSync(root, away)
    const { agents } = await w.ask({ op: 'removeAgent', id: shop, version: back.version })
    assert.deepEqual(agents, [])
    assert.ok(fs.existsSync(path.join(away, back.profiles.claude.path)))
  },
)
