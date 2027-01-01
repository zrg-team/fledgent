// The page and the command line start sessions with the same project defaults.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { home, until } from './home.mjs'
import { program } from './program.mjs'

const claude = { model: 'sonnet', effort: 'high' }
const codex = { model: 'gpt-6', effort: 'medium' }
const once = { model: 'opus', effort: 'low' }

async function desk(t) {
  const probe = `
    if (process.argv.includes('--append-system-prompt')) {
      const file = require('node:path').join(process.env.CLAUDE_CONFIG_DIR, process.argv.at(-1))
      const fs = require('node:fs')
      fs.writeFileSync(file + '.tmp', JSON.stringify(process.argv.slice(2)))
      fs.renameSync(file + '.tmp', file)
    }
  `
  const w = await home(t, { claude: probe, codex: 'console.log("[]")' })
  const id = w.init('shop')
  const other = w.init('blog')
  w.start()
  const project = async (key = id) => (await w.ask({ op: 'list' })).agents.find((a) => a.id === key)
  const save = async (client, options, makeDefault) =>
    w.ask({ op: 'runDefaults', id, version: (await project()).version, client, options, makeDefault })
  const run = (client, ...args) =>
    spawnSync(program, ['run', ...(client ? ['--client', client] : []), ...args], {
      cwd: path.join(w.base, 'shop'),
      encoding: 'utf8',
      env: { ...w.env, FLEDGENT_PLAN: 'terminal' },
    })
  const plan = (...args) => {
    const { status, stdout, stderr } = run(...args)
    assert.equal(status, 0, stderr)
    return JSON.parse(stdout).run
  }
  return { w, id, other, project, save, run, plan }
}

function check(args, { model, effort }) {
  for (const [flag, value] of [
    ['--model', model],
    ['--effort', effort],
  ]) {
    const given = args.flatMap((arg, i) => (arg === flag ? [args[i + 1]] : []))
    assert.deepEqual(given, value ? [value] : [], flag)
  }
}

test('defaults survive reopening and apply only to the chosen project and client', async (t) => {
  const { w, other, project, save, plan } = await desk(t)
  check(plan('claude'), {})
  await save('claude', claude)
  await save('codex', codex)
  w.start()
  assert.deepEqual((await project()).settings.runDefaults, { claude, codex })
  assert.equal((await project(other)).settings.runDefaults?.claude, undefined)
  check(plan('claude'), claude)
  const args = plan('codex')
  assert.equal(args[args.indexOf('--model') + 1], codex.model)
  assert.ok(args.includes('model_reasoning_effort="medium"'))

  check(plan('claude', '--model', once.model), { ...claude, model: once.model })
  check(plan('claude', '--effort=low', '--resume', 'last'), { ...claude, effort: once.effort })
  check(plan('claude', '--model=', '--effort='), {})
  check(plan('claude'), claude)

  await save('claude', {})
  check(plan('claude'), {})
  assert.deepEqual((await project()).settings.runDefaults, { codex })
})

test('changing just the default client persists and a plain run uses that project choice', async (t) => {
  const { w, id, other, project, save, plan } = await desk(t)
  await save('claude', claude)
  await save('codex', {}, true)
  w.start()
  assert.equal((await project()).client, 'codex')
  assert.equal((await project(other)).client, 'claude')
  assert.deepEqual((await project()).settings.runDefaults, { claude })
  await save('codex', codex)
  await save('claude', once)
  assert.equal((await project()).client, 'codex')
  assert.ok(plan().includes('model_reasoning_effort="medium"'))
  check(plan('claude'), once)

  const version = (await project()).version
  const invalid = { op: 'runDefaults', id, version, client: 'opencode', makeDefault: true }
  assert.equal((await w.reply({ ...invalid, options: { effort: 'high' } })).ok, false)
  assert.equal((await project()).client, 'codex')
  await save('claude', once, true)
  check(plan(), once)
  assert.deepEqual((await project()).settings.runDefaults, { claude: once, codex })
})

test('a terminal can inherit, override or clear both defaults for one task', async (t) => {
  const { w, id, project, save } = await desk(t)
  await save('claude', claude)
  await w.ask({ op: 'install', id, version: (await project()).version, client: 'claude' })
  const start = { op: 'terminalStart', agent: id, client: 'claude' }
  for (const [task, options] of Object.entries({ override: once, clear: {}, inherit: undefined })) {
    const terminal = await w.ask({ ...start, task, options })
    const file = path.join(w.env.CLAUDE_CONFIG_DIR, task)
    await until(() => fs.existsSync(file), 'arguments for ' + task, 15000)
    check(JSON.parse(fs.readFileSync(file, 'utf8')), options ?? claude)
    await w.ask({ op: 'terminalClose', id: terminal })
  }
  assert.deepEqual((await project()).settings.runDefaults, { claude })
})

test('continuing a stored session can override this project for one run', async (t) => {
  const { w, save, project } = await desk(t)
  const key = 'bbbbbbbb-0000-4000-8000-000000000024'
  w.talk(key, w.dir('shop'), ['Review the shelf'], 1)
  await save('claude', claude)
  await w.ask({ op: 'terminalMove', client: 'claude', key, options: once })
  const file = path.join(w.env.CLAUDE_CONFIG_DIR, key)
  await until(() => fs.existsSync(file), 'arguments for resumed session', 15000)
  const args = JSON.parse(fs.readFileSync(file, 'utf8'))
  check(args, once)
  assert.equal(args[args.indexOf('--resume') + 1], key)
  assert.deepEqual((await project()).settings.runDefaults, { claude })
})

test('invalid values cannot become defaults or client arguments', async (t) => {
  const { w, id, project, save, run } = await desk(t)
  await save('claude', claude)
  await w.ask({ op: 'install', id, version: (await project()).version, client: 'claude' })
  const version = (await project()).version
  for (const [client, options] of [
    ['claude', { effort: 'ultra' }],
    ['opencode', { model: 'no-provider' }],
    ['opencode', { effort: 'high' }],
  ]) {
    assert.equal((await w.reply({ op: 'runDefaults', id, version, client, options })).ok, false)
  }
  const start = { op: 'terminalStart', agent: id, client: 'claude', task: 'invalid' }
  for (const options of [{ model: '--help' }, { model: 'bad\nname' }, { effort: 'unknown' }]) {
    const reply = await w.reply({ op: 'runDefaults', id, version, client: 'claude', options })
    assert.equal(reply.ok, false)
    assert.equal((await w.reply({ ...start, options })).ok, false)
    const [name, value] = Object.entries(options)[0]
    assert.equal(run('claude', '--' + name + '=' + value).status, 1)
  }
  assert.deepEqual((await project()).settings.runDefaults, { claude })
})
