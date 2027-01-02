// The two features that make requests smaller. Each works without the other, only new sessions change,
// and nothing of the user is ever written. Real programs of this app, stand-ins for the clients.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { bundle } from './bundle.mjs'
import { home } from './home.mjs'
import { older } from './older.mjs'
import { program } from './program.mjs'

/** Says what it was started with. With WAIT it stays open, like a session that somebody works in. */
const client = `const args = process.argv.slice(2)
if (args.includes('--version')) console.log('1.19.6')
else if (args.includes('mcp')) console.log('[]')
else {
  console.log(JSON.stringify({ args, config: process.env.OPENCODE_CONFIG_CONTENT }))
  if (process.env.WAIT) setInterval(() => {}, 1000)
}`
const clients = ['claude', 'codex', 'opencode']
const skill = (name, more = '') =>
  `---\nname: ${name}\ndescription: What ${name} does\n${more}---\n\nDo it\n`

/** Each client has a server and a skill of its own, one that is off, and rules for another one. */
async function world(t) {
  const h = await home(t, { claude: client, codex: client, opencode: client })
  const server = (name) => ({ command: process.execPath, args: ['--version', name] })
  h.put(
    'claude/.claude.json',
    JSON.stringify({
      mcpServers: { 'c-docs': server('c-docs'), 'c-ruled': server('c-ruled'), 'c-off': server('c-off') },
      disabledMcpServers: ['c-off'],
    }),
  )
  h.put(
    'claude/settings.json',
    JSON.stringify({ permissions: { deny: ['mcp__c-ruled__write'], allow: ['Bash(ls:*)'] } }),
  )
  h.put('claude/skills/c-skill/SKILL.md', skill('c-skill'))
  h.put('claude/skills/c-own/SKILL.md', skill('c-own', 'context: fork\n'))
  h.put(
    'codex/config.toml',
    `# my notes\n[mcp_servers.x-docs]\ncommand = 'x-docs'\n[mcp_servers.x-off]\ncommand = 'x-off'\nenabled = false\n`,
  )
  h.put('codex/auth.json', '{"token":"private-0123456789"}')
  h.put('codex/skills/x-skill/SKILL.md', skill('x-skill'))
  h.put(
    'cfg/opencode/opencode.json',
    `{ // mine\n  "mcp": { "o-docs": { "type": "local", "command": ["o-docs"] },\n    "o-off": { "type": "local", "command": ["o-off"], "enabled": false } } }`,
  )
  h.put('cfg/opencode/skills/o-skill/SKILL.md', skill('o-skill'))
  const id = h.init('shop')
  const run = (...args) => {
    const from = path.join(h.base, 'shop')
    const said = spawnSync(program, args, { cwd: from, env: h.env, encoding: 'utf8' })
    assert.equal(said.status, 0, said.stderr)
    return JSON.parse(said.stdout)
  }
  const session = (name) => {
    const said = JSON.stringify(run('run', '--client', name, '--task', 'hello'))
    assert.doesNotMatch(said, /private-0123456789/)
    return seen[name](JSON.parse(said))
  }
  const set = (onDemand, freehand) => {
    run('on-demand', onDemand ? 'on' : 'off')
    run('freehand', freehand ? 'on' : 'off')
  }
  return { ...h, id, run, session, set, root: path.join(h.base, 'shop') }
}
const after = (args, name) => args[args.indexOf(name) + 1]
/** What a session is told about tools, servers and skills, in the same words for all clients. */
const seen = {
  claude({ args }) {
    const set = args.includes('--settings') ? JSON.parse(after(args, '--settings')) : {}
    const { mcpServers = {} } = args.includes('--mcp-config')
      ? JSON.parse(after(args, '--mcp-config'))
      : {}
    return {
      native: !args.includes('--disallowedTools') || !after(args, '--disallowedTools').includes('Edit'),
      hidden: (set.deniedMcpServers ?? []).map((x) => x.serverName).sort(),
      skills: Object.keys(set.skillOverrides ?? {}).sort(),
      given: Object.keys(mcpServers).sort(),
      shut: args.includes('--strict-mcp-config'),
      text: after(args, '--append-system-prompt'),
      all: args.join('\n'),
    }
  },
  codex({ args }) {
    const all = args.join('\n')
    return {
      native: !args.includes('shell_tool'),
      hidden: [...all.matchAll(/^mcp_servers\.([\w-]+)\.enabled=false$/gm)].map((m) => m[1]).sort(),
      skills: [...(/^skills\.config=(.*)$/m.exec(all)?.[1] ?? '').matchAll(/name="([\w-]+)"/g)]
        .map((m) => m[1])
        .sort(),
      given: [...all.matchAll(/^mcp_servers\.([\w-]+)=\{command/gm)].map((m) => m[1]).sort(),
      shut: all.includes('features.plugins=false'),
      text: all,
      all,
    }
  },
  opencode({ config }) {
    const { mcp = {}, permission = {}, ...more } = JSON.parse(config)
    const names = (on) =>
      Object.keys(mcp)
        .filter((name) => (mcp[name].enabled !== false) === on)
        .sort()
    return {
      native: permission.read !== 'deny',
      hidden: names(false),
      skills: Object.keys(typeof permission.skill === 'object' ? permission.skill : {}).sort(),
      given: names(true),
      shut: permission.skill === 'deny',
      text: (more.instructions ?? []).join('\n'),
      all: config,
    }
  },
}
/** What each client has itself, and what of it can be loaded on demand. */
const own = {
  claude: { hidden: ['c-docs'], skills: ['c-skill'], stays: ['c-ruled', 'c-own'], foreign: /[xo]-docs/ },
  // It reads its skills when it needs them, so they stay with it.
  codex: { hidden: ['x-docs'], skills: [], stays: ['x-skill'], foreign: /[co]-docs/ },
  opencode: { hidden: ['o-docs'], skills: ['o-skill'], stays: [], foreign: /[cx]-docs/ },
}
/** Every file outside the folder of Fledgent, with what is in it. */
function files(h) {
  const all = {}
  const look = (dir) => {
    for (const e of fs.readdirSync(path.join(h.base, dir), { withFileTypes: true })) {
      const file = path.join(dir, e.name)
      if (e.isDirectory()) look(file)
      else
        all[file] = createHash('sha256')
          .update(fs.readFileSync(path.join(h.base, file)))
          .digest('hex')
    }
  }
  for (const dir of ['claude', 'codex', 'cfg', 'shop']) look(dir)
  return all
}
const states = [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
]

test(
  'each of the four combinations gives a session exactly its parts',
  { timeout: 180000 },
  async (t) => {
    const w = await world(t)
    const before = files(w)
    for (const [onDemand, freehand] of states) {
      w.set(onDemand, freehand)
      for (const name of clients) {
        const got = w.session(name),
          { hidden, skills, stays, foreign } = own[name],
          about = [name, onDemand, freehand].join(' ')
        assert.equal(got.native, !freehand, about)
        assert.deepEqual(got.hidden, onDemand ? hidden : [], about)
        assert.deepEqual(got.skills, onDemand ? skills : [], about)
        // Its own settings still count, so what has rules there stays with the client.
        assert.equal(got.shut, false, about)
        for (const x of stays) assert.ok(!got.hidden.includes(x) && !got.skills.includes(x), about)
        const given = [freehand && 'fledgent', onDemand && 'fledgent_tools'].filter(Boolean)
        assert.deepEqual(got.given, given, about)
        // Nothing of another client, and nothing that is off.
        assert.doesNotMatch(got.all, foreign, about)
        assert.doesNotMatch(got.all, /[cxo]-off/, about)
      }
    }
    assert.deepEqual(files(w), before)
  },
)

test('any order of switches leaves every file and choice as it was', { timeout: 240000 }, async (t) => {
  const w = await world(t)
  const before = files(w)
  // A server for all clients, one that this project does without, and a skill, too.
  w.run('mcp', 'enable', 'repo-files')
  w.run('mcp', 'leave', 'c-docs')
  const choices = () => {
    const { routes } = w.run('mcp', 'list')
    return routes.map((r) => [r.name, r.enabled, r.used]).sort()
  }
  const chosen = choices(),
    first = clients.map((name) => w.session(name))
  for (let i = 0; i < 6; i++) {
    w.set(i % 2 === 1, i % 3 === 0)
    if (i === 2) for (const name of clients) w.session(name)
    assert.deepEqual(choices(), chosen)
  }
  w.set(true, false)
  // The same again, with nothing left over and nothing twice.
  const strip = ({ all, text, ...rest }) => rest
  assert.deepEqual(clients.map((name) => w.session(name)).map(strip), first.map(strip))
  // The project goes without it in both states, and its client still has it.
  assert.deepEqual(w.session('claude').hidden, ['c-docs'])
  assert.doesNotMatch(w.session('claude').text, /c-docs/)
  w.set(false, false)
  assert.deepEqual(w.session('claude').hidden, ['c-docs'])
  assert.deepEqual(w.session('claude').given, ['repo-files'])
  assert.deepEqual(files(w), before)
  w.run('mcp', 'use', 'c-docs')
  assert.deepEqual(w.session('claude').hidden, [])
})

test(
  'what the user changes in a client counts, and one project says nothing about another',
  { timeout: 180000 },
  async (t) => {
    const w = await world(t)
    w.init('other')
    const other = (...args) => {
      const from = path.join(w.base, 'other')
      const said = spawnSync(program, args, { cwd: from, env: w.env, encoding: 'utf8' })
      assert.equal(said.status, 0, said.stderr)
      return JSON.parse(said.stdout)
    }
    const there = () => seen.claude(other('run', '--client', 'claude', '--task', 'hello'))
    w.set(false, true)
    other('on-demand', 'on')
    assert.deepEqual([w.session('claude').hidden, there().hidden], [[], ['c-docs']])
    assert.deepEqual([w.session('claude').native, there().native], [false, true])

    // Installed, changed and removed outside, while the feature is on in one of them.
    const file = path.join(w.base, 'claude/.claude.json'),
      state = JSON.parse(fs.readFileSync(file, 'utf8'))
    state.mcpServers['c-new'] = { command: 'c-new' }
    delete state.mcpServers['c-docs']
    state.disabledMcpServers = []
    const text = JSON.stringify(state)
    fs.writeFileSync(file, text)
    fs.rmSync(path.join(w.base, 'claude/skills/c-skill'), { recursive: true })
    assert.deepEqual([there().hidden, there().skills], [['c-new', 'c-off'], []])
    other('on-demand', 'off')
    assert.deepEqual([there().hidden, there().given], [[], []])
    // No old copy has come back.
    assert.equal(fs.readFileSync(file, 'utf8'), text)
    assert.equal(fs.existsSync(path.join(w.base, 'claude/skills/c-skill')), false)
  },
)

test('a session that breaks off leaves nothing to repair', { timeout: 120000 }, async (t) => {
  const w = await world(t)
  w.set(true, true)
  const before = files(w)
  const windows = process.platform === 'win32'
  for (const name of clients) {
    const open = spawn(program, ['run', '--client', name], {
      cwd: w.root,
      env: { ...w.env, WAIT: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
      detached: !windows,
    })
    const closed = once(open, 'close')
    let stopped = false
    const stop = () => {
      if (stopped || !open.pid) return
      stopped = true
      if (windows) {
        spawnSync('taskkill', ['/PID', String(open.pid), '/T', '/F'], { stdio: 'ignore' })
      } else {
        // The client inherits stdout. Killing only its launcher leaves the pipe open.
        try {
          process.kill(-open.pid, 'SIGKILL')
        } catch (error) {
          if (error.code !== 'ESRCH') throw error
        }
      }
    }
    t.after(stop)
    const output = once(open.stdout, 'data')
    const [said] = await Promise.race([output, closed.then(() => [])])
    assert.match(String(said), /args/)
    // As when the computer loses its power. The setting changes while it is still open, too.
    w.run('on-demand', name === 'codex' ? 'on' : 'off')
    stop()
    await closed
    assert.deepEqual(files(w), before)
  }
  w.run('on-demand', 'on')
  assert.deepEqual(w.session('codex').hidden, ['x-docs'])
})

test(
  'a project from before goes on as it did until somebody changes it',
  { timeout: 120000 },
  async (t) => {
    const w = await world(t)
    const old = (settings) => older(path.join(w.base, 'state'), w.id, settings)
    // With Freehand, only what was turned on for all clients is in a session.
    old({})
    let got = w.session('claude')
    assert.deepEqual([got.native, got.shut, got.given], [false, true, ['fledgent']])
    // Without it, the client loads everything.
    old({ freehand: false })
    got = w.session('claude')
    assert.deepEqual([got.native, got.shut, got.given, got.hidden], [true, false, [], []])
    // Turning Bash on does not bring the other one along.
    w.run('freehand', 'on')
    got = w.session('claude')
    assert.deepEqual([got.native, got.shut, got.hidden], [false, false, []])
    // And turning Bash off leaves the servers as they were.
    old({})
    w.run('freehand', 'off')
    got = w.session('claude')
    assert.deepEqual([got.native, got.shut], [true, true])
  },
)

test('the tool map shows what each session really gets', { timeout: 240000 }, async (t) => {
  const w = await world(t)
  const { createTranslator, sessionOf, suppliesOf } = await bundle(`
      export { createTranslator } from '@fledgent/i18n'
      export { sessionOf } from './features/freehand/counts'
      export { suppliesOf } from './features/demand/rows'
    `)
  const words = createTranslator('en')
  w.run('mcp', 'enable', 'repo-files')
  w.run('mcp', 'leave', 'c-ruled')
  w.start()
  const project = async () => (await w.ask({ op: 'list' })).agents.find((a) => a.id === w.id)
  const { version } = await project()
  await w.ask({ op: 'checkSkills', id: w.id, version })
  for (const [onDemand, freehand] of states) {
    w.set(onDemand, freehand)
    const a = await project()
    for (const name of clients) {
      const got = w.session(name),
        now = sessionOf(a, name),
        { servers, skills } = suppliesOf(a, name, words),
        about = [name, onDemand, freehand].join(' ')
      const of = (list, ...ways) => list.filter((x) => ways.includes(x.way)).map((x) => x.of.name)
      assert.equal(now.bash, got.given.includes('fledgent'), about)
      assert.equal(now.looksUp, got.given.includes('fledgent_tools'), about)
      const added = got.given.filter((x) => !x.startsWith('fledgent'))
      assert.deepEqual(of(servers, 'given'), added, about)
      // A client starts what is not hidden from it. One that is off there is never in a session.
      const mine = servers.filter((x) => x.of.origin === name)
      for (const x of mine)
        assert.equal(got.hidden.includes(x.of.name), x.way !== 'client', about + ' ' + x.name)
      assert.ok(mine.length && !servers.some((x) => /-off$/.test(x.name)), about)
      assert.equal(of(servers, 'demand').includes('repo-files'), onDemand, about)
      assert.deepEqual(of(skills, 'demand').sort(), got.skills, about)
    }
  }
})
