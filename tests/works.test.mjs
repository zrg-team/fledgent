// The list of running work: which project it is for, and how far it is.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { program, remove } from './program.mjs'

/** Answers the questions of a skill test after a while, like a real client. */
const client = `const prompt = require('fs').readFileSync(0, 'utf8')
const three = (value) => [value, value, value]
function answer() {
  if (prompt.startsWith('You are writing a small test'))
    return { tasks: three({ task: 'A task', checks: three('A check') }), yes: three('yes'), no: three('no') }
  if (prompt.startsWith('Follow this skill')) return { answers: three('helped') }
  if (prompt.startsWith('Answer each task')) return { answers: three('plain') }
  if (prompt.startsWith('An agent can load')) {
    const name = prompt.match(/^- ([^:]+):/m)[1]
    return { skills: [...prompt.matchAll(/^\\d\\. (yes|no)$/gm)].map((m) => (m[1] === 'yes' ? name : 'none')) }
  }
  const met = (side) => [...prompt.matchAll(RegExp('<' + side + '>\\\\n(.*)', 'g'))].map((m) => m[1] === 'helped')
  const y = met('y')
  return { results: met('x').map((x, i) => ({ x: three(x), y: three(y[i]) })) }
}
setTimeout(() => {
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(answer()) } }))
  console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 1 } }))
}, 700)`
const about = 'Checks each screen for contrast and spacing. Use when you change a component.'
const body = '# Steps\n\n' + '1. Open the page and compare it with the design.\n'.repeat(6)

function setup(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'ra-works-')))
  const write = (name, text) => {
    const file = path.join(base, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    return file
  }
  const dir = (name) => {
    fs.mkdirSync(path.join(base, name), { recursive: true })
    return path.join(base, name)
  }
  if (process.platform === 'win32') {
    write('bin/codex.cmd', '')
    write('bin/node_modules/@openai/codex/package.json', '{"name":"@openai/codex","bin":"codex.js"}')
    write('bin/node_modules/@openai/codex/codex.js', client)
  } else fs.chmodSync(write('bin/codex', '#!/usr/bin/env node\n' + client), 0o755)
  const PATH = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const env = {
    ...process.env,
    [PATH]: path.join(base, 'bin') + path.delimiter + process.env[PATH],
    HOME: dir('home'),
    USERPROFILE: dir('home'),
    FLEDGENT_HOME: dir('db'),
    CLAUDE_CONFIG_DIR: dir('home/.claude'),
    CODEX_HOME: dir('home/.codex'),
    XDG_CONFIG_HOME: dir('home/.config'),
    OPENCODE_DB: path.join(base, 'opencode.db'),
  }
  const open = []
  /** One program of the app. Two of them share only the database. */
  function start() {
    const app = spawn(program, ['--session'], { env })
    const waiting = new Map()
    createInterface({ input: app.stdout }).on('line', (line) => {
      const { call, reply } = JSON.parse(line)
      waiting.get(call)(reply)
    })
    open.push(app)
    let calls = 0
    return (message) =>
      new Promise((resolve) => {
        waiting.set(++calls, resolve)
        app.stdin.write(JSON.stringify({ call: calls, message }) + '\n')
      })
  }
  t.after(async () => {
    for (const app of open) {
      app.stdin.end()
      if (app.exitCode === null) await new Promise((resolve) => app.on('exit', resolve))
    }
    remove(base)
  })
  return { start, write, dir }
}

test('work of several projects runs side by side, and every window sees it', async (t) => {
  const { start, write, dir } = setup(t)
  const app = start(),
    other = start()
  for (const name of ['first', 'second']) {
    write(
      `${name}/.claude/skills/screen-${name}/SKILL.md`,
      `---\nname: screen-${name}\ndescription: ${about}\n---\n${body}`,
    )
    const made = await app({ op: 'create', name, root: dir(name), client: 'codex' })
    assert.equal(made.ok, true, made.error)
  }
  const { agents } = (
    await app({ op: 'checkSkills', id: (await app({ op: 'list' })).data.agents[0].id, version: 0 })
  ).data
  assert.deepEqual((await app({ op: 'progress' })).data, [])

  let ended = 0
  const tests = agents.map(async ({ id, version, kit }) => {
    const skill = kit.skills.find((s) => s.name.startsWith('screen-'))
    const reply = await app({ op: 'testSkills', id, version, client: 'codex', ids: [skill.id] })
    ended++
    assert.equal(reply.ok, true, reply.error)
  })
  /** A busy computer takes longer for the first answer, so this waits for both to have one. */
  async function underWay(ask) {
    for (let i = 0; i < 200; i++) {
      const works = (await ask({ op: 'progress' })).data
      if (works.length === 2 && works.every((w) => w.step)) return works
      await sleep(100)
    }
    assert.fail('Both tests should be running')
  }
  for (const ask of [app, other]) {
    const works = await underWay(ask)
    assert.equal(ended, 0)
    assert.deepEqual(
      works.map((w) => [w.id, w.op, w.phase, w.steps, w.agent]).sort(),
      agents.map((a) => [a.id, 'testSkills', 'testing', 5, 'screen-' + a.name]).sort(),
    )
    assert.ok(works.every((w) => w.step < 5 && !w.auto && w.since <= Date.now()))
  }
  await Promise.all(tests)
  for (const ask of [app, other]) assert.deepEqual((await ask({ op: 'progress' })).data, [])
})
