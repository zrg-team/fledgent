// Each member of a team has a memory of its own. A session keeps it when the app that started it closes.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { home, until } from './home.mjs'
import { program } from './program.mjs'

/** Leaves what it was started with, and goes on until its terminal ends. */
const client = String.raw`
const fs = require('node:fs'), path = require('node:path')
const args = process.argv.slice(2)
if (!process.stdin.isTTY || args.includes('-p') || args[0] === '--version') process.exit(0)
const name = process.env.FLEDGENT_SESSION_MEMBER || 'nobody'
const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'started-' + name + '.json')
fs.writeFileSync(file + '.new', JSON.stringify({ args, env: process.env }))
fs.renameSync(file + '.new', file)
process.stdout.write('ready\r\n')
process.stdin.on('data', (data) => String(data).includes('/exit') && process.exit(0))
setInterval(() => {}, 1000)
`
const member = (id, project) => ({
  ...{ id, name: 'Member ' + id, client: 'claude', title: 'Reviewer', role: 'reviewer' },
  ...{ defaults: 'reviewer@1', look: { hat: 'hat' }, memory: { project }, prompt: 'Role', always: [] },
  skills: { project: false, own: [], off: [], texts: {} },
  servers: { project: false, own: [], off: [], right: 'ask', rights: {}, tools: {} },
})
const off = 'CLAUDE_CODE_DISABLE_AUTO_MEMORY'

test(
  'each member builds up a memory of its own, also after the app was closed',
  { timeout: 90000 },
  async (t) => {
    const w = await home(t, { claude: client })
    const id = w.init('alpha'),
      root = path.join(w.base, 'alpha')
    const window = w.start()
    await w.ask({
      op: 'teamSave',
      id,
      revision: 0,
      members: [member('m-knows', true), member('m-alone', false)],
    })
    const change = async (request) => {
      const { version } = (await w.ask({ op: 'list' })).agents[0]
      await w.ask({ id, version, ...request })
    }
    await change({ op: 'install', client: 'claude' })
    await change({ op: 'syncShare', on: true })

    /** Starts a session. What it runs gets the variables that it has. */
    const open = async (who) => {
      const terminal = await w.ask({
        ...{ op: 'terminalStart', agent: id, client: 'claude' },
        ...(who && { member: who }),
      })
      const file = path.join(w.env.CLAUDE_CONFIG_DIR, `started-${who ?? 'nobody'}.json`)
      await until(() => fs.existsSync(file), 'the session of ' + who)
      const { args, env } = JSON.parse(fs.readFileSync(file, 'utf8'))
      const run = (words, more = {}, as = who) => {
        const to = ['--agent', id, '--client', 'claude', ...(as ? ['--member=' + as] : [])]
        const { status, stdout, stderr } = spawnSync(program, ['_gateway', '--root', root, ...to], {
          ...{ cwd: root, env: { ...env, ...more }, encoding: 'utf8', windowsHide: true },
          input: words.map((word) => word + '\0').join(''),
        })
        return { status, text: stdout + stderr }
      }
      const good = (...words) => {
        const { status, text } = run(['memory', ...words])
        assert.equal(status, 0, text)
        return text
      }
      return { terminal, args, env, run, good }
    }
    const settings = ({ args }) => {
      const at = args.indexOf('--settings')
      return at < 0 ? {} : JSON.parse(args[at + 1])
    }
    const knows = await open('m-knows'),
      alone = await open('m-alone'),
      nobody = await open()

    // Claude Code must not keep notes for a member as well. The programs of the session do not hear of it.
    for (const s of [knows, alone]) {
      assert.equal(settings(s).autoMemoryEnabled, false)
      assert.equal(s.env[off], undefined)
    }
    assert.equal(settings(nobody).autoMemoryEnabled, undefined)

    knows.good('own', 'add', 'feedback', 'Short reviews', 'Only what is wrong, with the line.')
    alone.good('own', 'add', 'feedback', 'Long reviews', 'Everything that was looked at.')
    assert.match(knows.good(), /own\/short-reviews/)
    assert.doesNotMatch(knows.good(), /long-reviews/)
    assert.doesNotMatch(alone.good(), /short-reviews/)
    assert.doesNotMatch(nobody.good(), /short-reviews|long-reviews/)
    assert.doesNotMatch(alone.good('find', 'reviews line'), /short-reviews/)

    // What a member writes for everyone goes where the notes of the project are, and not beside them.
    knows.good('add', 'project', 'Prices in cents', 'Never floats.')
    const notes = path.join(w.env.CLAUDE_CONFIG_DIR, 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'))
    assert.ok(
      fs.existsSync(path.join(notes, 'memory/prices-in-cents.md')),
      'in the notes of Claude Code',
    )
    const state = path.join(w.env.FLEDGENT_HOME, 'memory/projects', id)
    assert.ok(!fs.readdirSync(state).some((name) => name.endsWith('.md')), 'no second folder of notes')
    assert.match(nobody.good(), /prices-in-cents/)
    const refused = alone.run(['memory', 'add', 'project', 'For all', 'Not allowed.'])
    assert.notEqual(refused.status, 0)
    assert.doesNotMatch(alone.good(), /prices-in-cents/)

    // The page tells whose they are.
    const page = await w.ask({ op: 'memoryPlace', place: id })
    assert.deepEqual(
      new Map(page.list.map((m) => [m.title, m.member])),
      new Map([
        ['Short reviews', 'm-knows'],
        ['Long reviews', 'm-alone'],
        ['Prices in cents', undefined],
      ]),
    )

    // The sessions go on without the app, and so does their memory.
    await new Promise((done) => {
      window.child.once('close', done)
      window.child.stdin.end()
    })
    const late = alone.run(['memory', 'own', 'add', 'user', 'Language', 'Answers are in Vietnamese.'])
    // Without a window, a test that fails could not end the sessions.
    w.start()
    assert.equal(late.status, 0, late.text)
    assert.match(alone.good(), /own\/language/)
    knows.good('own', 'change', 'short-reviews', 'Only what is wrong, with the file and the line.')
    assert.match(knows.good('own', 'short-reviews'), /with the file and the line/)
    // A list names it like this, and so can the member.
    knows.good('change', 'own/short-reviews', 'Only what is wrong, and why.')
    assert.match(knows.good('own/short-reviews'), /and why/)

    // Nobody gets the notes of somebody else with a name alone.
    const names = [{ FLEDGENT_SESSION_MEMBER: 'm-knows' }, { FLEDGENT_SESSION_MEMBER: 'm-other' }]
    for (const more of names) {
      const { status, text } = alone.run(['memory'], more, more.FLEDGENT_SESSION_MEMBER)
      assert.notEqual(status, 0)
      assert.doesNotMatch(text, /reviews/)
    }
    const made = JSON.stringify({ endpoint: '1', token: 'f'.repeat(64) })
    assert.notEqual(knows.run(['memory'], { FLEDGENT_MCP_PIPE: made }).status, 0)
    assert.notEqual(nobody.run(['memory'], { FLEDGENT_SESSION_MEMBER: 'm-knows' }, 'm-knows').status, 0)

    // A new session ends with its badge.
    await w.ask({ op: 'terminalClose', id: knows.terminal })
    fs.rmSync(path.join(w.env.CLAUDE_CONFIG_DIR, 'started-m-knows.json'))
    const again = await open('m-knows')
    assert.match(again.args.join(' '), /own\/short-reviews/)
    assert.match(again.good('own'), /own\/short-reviews/)
    await w.ask({ op: 'terminalClose', id: again.terminal })
    await until(() => again.run(['memory', 'own']).status !== 0, 'the end of the badge', 15000)

    // One that has left the team keeps its notes, but no session reads them any more.
    const team = await w.ask({ op: 'teamRead', id })
    await w.ask({
      ...{ op: 'teamSave', id, revision: team.revision },
      members: team.members.filter((m) => m.id !== 'm-alone'),
    })
    assert.notEqual(alone.run(['memory', 'own']).status, 0)
  },
)
