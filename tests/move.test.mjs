// Sessions of other windows and old ones go on in the app.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { home, until } from './home.mjs'

const id = (n) => `bbbbbbbb-0000-4000-8000-00000000000${n}`
/**
 * A stand-in for Claude Code. Outside the app it is told its session and its request. It works
 * until there is a file "done", and closes like the real one on Ctrl+C. With --editor another
 * program has started it, and a copy gets an ID of its own.
 */
const claude = String.raw`
const fs = require('fs'), path = require('path')
const home = process.env.CLAUDE_CONFIG_DIR, args = process.argv.slice(2)
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : '')
const fork = args.includes('--fork-session')
const key = fork ? 'bbbbbbbb-0000-4000-8000-0000000000ff' : value('--resume') || value('--session-id')
const mine = path.join(home, 'sessions', process.pid + '.json'), startedAt = Date.now()
fs.mkdirSync(path.dirname(mine), { recursive: true })
const state = (status) =>
  fs.writeFileSync(mine, JSON.stringify({ pid: process.pid, sessionId: key, cwd: process.cwd(), startedAt, name: 'shop-85', status, entrypoint: args.includes('--editor') ? 'sdk-ts' : 'cli' }))
const end = () => { fs.rmSync(mine, { force: true }); process.exit(0) }
process.on('SIGINT', end)
process.on('SIGTERM', end)
const done = path.join(process.cwd(), 'done')
state(args.includes('--work') ? 'busy' : 'idle')
setInterval(() => { if (fs.existsSync(done)) state('idle') }, 200)
process.stdout.write(JSON.stringify({ resumed: value('--resume'), fork, cwd: path.basename(process.cwd()) }) + '\r\n')
`
const alive = (x) => x.exitCode === null && x.signalCode === null

test('a session moves from another window into the app', { timeout: 180000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop'),
    blog = w.dir('blog')
  w.dir('blog', '.git')
  w.talk(id(1), root, ['the invoice'], 1)
  // This one has started a sub-agent.
  const log = w.talk(id(2), blog, ['the header'], 1),
    parts = path.join(log.slice(0, -6), 'subagents')
  const line = (content) =>
    JSON.stringify({
      ...{ type: 'assistant', sessionId: id(2), cwd: blog, timestamp: new Date().toISOString() },
      message: { role: 'assistant', content: [content] },
    }) + '\n'
  const one = w.elsewhere('claude', root, '--session-id', id(1)),
    two = w.elsewhere('claude', blog, '--session-id', id(2), '--work')
  // Its files are newer than the session, or they would belong to an earlier one.
  const input = { description: 'Look at the colors', prompt: 'p' }
  fs.appendFileSync(log, line({ type: 'tool_use', id: 'c1', name: 'Agent', input }))
  fs.mkdirSync(parts, { recursive: true })
  fs.writeFileSync(
    path.join(parts, 'agent-a1.jsonl'),
    line({ type: 'text', text: 'The colors are fine' }),
  )
  const meta = { agentType: 'Explore', description: input.description, toolUseId: 'c1' }
  fs.writeFileSync(path.join(parts, 'agent-a1.meta.json'), JSON.stringify(meta))
  w.start()
  const outside = () => w.ask({ op: 'terminalElsewhere' })
  const found = await until(async () => {
    const list = await outside()
    return list.length === 2 && list
  }, 'both sessions')
  const about = (key) => found.find((s) => s.key === key)
  assert.equal(about(id(1)).title, 'About the invoice', 'its own title, not the name of its folder')
  assert.equal(about(id(1)).agent, shop)
  assert.equal(about(id(1)).host, 'terminal')
  assert.deepEqual([about(id(2)).agent, about(id(2)).state], [undefined, 'working'])
  const page = await w.ask({ op: 'terminalView', client: 'claude', key: id(1), from: 0 })
  assert.match(JSON.stringify(page), /Done with the invoice/)
  // What a session of another window runs hangs on it, also in a folder without a project.
  const part = await until(async () => {
    const other = (await outside()).find((s) => s.key === id(2))
    return other?.look?.tasks.find((t) => t.kind === 'agent')
  }, 'its sub-agent')
  assert.equal(part.title, 'Look at the colors')
  const words = await w.ask({ op: 'terminalView', client: 'claude', key: id(2), task: part.id, from: 0 })
  assert.match(JSON.stringify(words), /The colors are fine/)

  const move = (key, more = {}) =>
    w.ask({ op: 'terminalMove', client: 'claude', key, busy: 'wait', ...more })
  const said = async (terminal) => {
    const { text } = await w.ask({ op: 'terminalRead', id: terminal, from: 0 })
    return /\{"resumed".*?\}/.exec(text.replace(/[\r\n]/g, ''))?.[0]
  }
  // This one works, so it only waits. The user can change their mind.
  assert.equal(await move(id(2)), null)
  const waits = async () => (await outside()).find((s) => s.key === id(2))?.waits
  assert.equal(await waits(), true)
  await w.ask({ op: 'terminalStay', client: 'claude', key: id(2) })
  assert.equal(await waits(), undefined)
  assert.equal(await move(id(2)), null)

  const here = await move(id(1))
  assert.ok(!alive(one), 'it does not run twice')
  assert.ok(alive(two))
  assert.equal(await move(id(1)), here, 'moving it again only shows it')
  const list = () => w.ask({ op: 'terminalList' })
  const [first] = await list()
  assert.deepEqual([first.id, first.agent, first.resume], [here, shop, id(1)])
  assert.equal(first.title, 'About the invoice')
  const start = await until(() => said(here), 'the start')
  assert.deepEqual(JSON.parse(start), { resumed: id(1), fork: false, cwd: 'shop' })

  w.put('blog/done', '')
  const second = await until(async () => (await list()).find((x) => x.resume === id(2)), 'the other one')
  assert.ok(!alive(two))
  const { agents } = await w.ask({ op: 'list' })
  assert.equal(agents.find((a) => a.id === second.agent).root, blog, 'its folder became a project')
  assert.deepEqual(await outside(), [])
})

test('a session that an editor keeps open goes on as one copy', { timeout: 180000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop')
  const log = w.talk(id(9), root, ['the menu'], 1),
    before = fs.readFileSync(log, 'utf8')
  const editor = w.elsewhere('claude', root, '--session-id', id(9), '--editor')
  w.start()
  const outside = () => w.ask({ op: 'terminalElsewhere' })
  const [found] = await until(async () => {
    const list = await outside()
    return list.length && list
  }, 'the session of the editor')
  assert.deepEqual([found.host, found.copy], ['app', undefined])
  const move = () => w.ask({ op: 'terminalMove', client: 'claude', key: id(9), busy: 'wait' })
  const copy = await move()
  assert.ok(alive(editor))
  const x = await until(async () => {
    const [x] = await w.ask({ op: 'terminalList' })
    return x.resume && x
  }, 'the ID of the copy')
  assert.deepEqual([x.id, x.agent, x.copyOf, x.title], [copy, shop, id(9), 'About the menu'])
  assert.notEqual(x.resume, id(9))
  assert.equal((await outside())[0].copy, copy, 'the original knows its copy')
  assert.equal(await move(), copy, 'there is no second copy')
  assert.equal((await w.ask({ op: 'terminalList' })).length, 1)
  assert.equal(fs.readFileSync(log, 'utf8'), before)
  // Without the copy the original can go on here again.
  await w.ask({ op: 'terminalClose', id: copy })
  assert.equal((await outside())[0].copy, undefined)
})

test('an old session goes on in the app', { timeout: 180000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop'),
    root = path.join(w.base, 'shop')
  const log = w.talk(id(3), root, ['the prices'], 50)
  w.talk(id(4), w.base, ['the whole folder'], 2)
  const lost = w.dir('lost')
  w.talk(id(5), lost, ['the lost one'], 2)
  fs.rmdirSync(lost)
  w.talk(id(6), w.dir('bin'), ['the programs'], 2)
  w.start()
  // A compressed one is put back first, because the client cannot read it.
  const { ids } = await w.ask({ op: 'storageIds', text: 'prices' })
  assert.equal((await w.ask({ op: 'storageChange', act: 'pack', ids })).storage.done, 1)
  assert.ok(!fs.existsSync(log))
  const move = (key, more = {}) => w.reply({ op: 'terminalMove', client: 'claude', key, ...more })
  const moved = await move(id(3))
  assert.equal(moved.ok, true, JSON.stringify(moved))
  assert.ok(fs.existsSync(log))
  const code = async (reply) => (await reply).message?.code
  assert.equal(await code(move(id(4))), 'moveChoose', 'its folder holds a project')
  assert.equal(await code(move(id(5))), 'sessionFolderGone')
  assert.equal(await code(move(id(7))), 'moveMissing')
  // The client that a folder brings itself is not used. What is in the home folder is the user's.
  assert.equal(await code(move(id(6), { agent: shop })), 'clientNotFound')
  const chosen = await move(id(4), { agent: shop })
  assert.equal(chosen.ok, true, JSON.stringify(chosen))
  const list = await w.ask({ op: 'terminalList' })
  assert.deepEqual(
    list.map((x) => [x.agent, x.resume, x.title]),
    [
      [shop, id(3), 'About the prices'],
      [shop, id(4), 'About the whole folder'],
    ],
  )
  assert.equal((await w.ask({ op: 'list' })).agents.length, 1)
})

test('a session of a worktree goes on in its project', { timeout: 180000 }, async (t) => {
  const w = await home(t, { claude })
  const shop = w.init('shop')
  const tree = w.dir('filters'),
    git = path.join(w.base, 'shop/.git/worktrees/filters')
  w.put('shop/.git/HEAD', 'ref: refs/heads/main\n')
  w.put('shop/.git/worktrees/filters/HEAD', 'ref: refs/heads/feature/filters\n')
  w.put('shop/.git/worktrees/filters/gitdir', path.join(tree, '.git') + '\n')
  w.put('shop/.git/worktrees/filters/commondir', '../..\n')
  w.put('filters/.git', 'gitdir: ' + git + '\n')
  w.talk(id(8), tree, ['the filters'], 1)
  w.start()
  await w.ask({ op: 'terminalMove', client: 'claude', key: id(8) })
  const x = await until(
    async () => (await w.ask({ op: 'terminalList' })).find((x) => x.look),
    'its state',
  )
  assert.deepEqual([x.agent, x.dir, x.look.tree], [shop, tree, 'feature/filters'])
  assert.equal(x.title, 'About the filters')
})
