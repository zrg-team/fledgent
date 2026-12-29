// The client of a new project when nobody has named one. No client is a fixed first choice.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { test } from 'node:test'
import { home } from './home.mjs'
import { program } from './program.mjs'

/** An app without a skill or a server from the network. */
const small = 'logo'

async function setup(t, clients) {
  const w = await home(t, clients)
  w.start()
  const run = (...args) => {
    const env = { ...w.env, FLEDGENT_SKILLS_URL: 'http://127.0.0.1:9' }
    return spawnSync(program, args, { cwd: w.dir('work'), env, encoding: 'utf8' })
  }
  const clientOf = async (name) =>
    (await w.ask({ op: 'list' })).agents.find((a) => a.name === name)?.client
  return { ...w, run, clientOf }
}

test('a new project gets the installed client that most projects use', async (t) => {
  const w = await setup(t, { claude: '', codex: '' })
  const add = (name, ...more) => {
    const made = w.run('init', w.dir('work', name), '--name', name, ...more)
    assert.equal(made.status, 0, made.stderr)
  }
  add('one', '--client', 'claude')
  add('two')
  assert.equal(await w.clientOf('two'), 'claude')
  for (const name of ['three', 'four', 'five']) add(name, '--client', 'codex')
  assert.equal((await w.ask({ op: 'machine' })).client, 'codex')
  add('six')
  assert.equal(await w.clientOf('six'), 'codex')
  // The page can leave it to the app as well, and so can the command for a new folder.
  await w.ask({ op: 'create', name: 'seven', root: w.dir('work', 'seven') })
  assert.equal(await w.clientOf('seven'), 'codex')
  const made = w.run('apps', 'new', small, 'eight', '--no-git')
  assert.equal(made.status, 0, made.stderr)
  assert.equal(await w.clientOf('eight'), 'codex')
})

test('before the first project, the only client is taken, whichever it is', async (t) => {
  const w = await setup(t, { codex: '' })
  const { client, clients } = await w.ask({ op: 'machine' })
  assert.deepEqual([client, clients.claude, clients.codex], ['codex', false, true])
  await w.ask({ op: 'create', name: 'first', root: w.dir('work', 'first') })
  assert.equal(await w.clientOf('first'), 'codex')
})

test('without a client nothing is chosen, and nothing is made', async (t) => {
  const w = await setup(t)
  assert.equal('client' in (await w.ask({ op: 'machine' })), false)
  const root = w.dir('work', 'none')
  assert.equal((await w.reply({ op: 'create', name: 'none', root })).message.code, 'noClient')
  for (const args of [
    ['init', root],
    ['apps', 'new', small, 'fresh', '--no-git'],
  ])
    assert.equal(w.run(...args).status, 1)
  assert.equal(fs.existsSync(w.base + '/work/fresh'), false)
  assert.deepEqual((await w.ask({ op: 'list' })).agents, [])
  // Whoever names one gets it. It can be installed later.
  await w.ask({ op: 'create', name: 'none', root, client: 'opencode' })
  assert.equal(await w.clientOf('none'), 'opencode')
})
